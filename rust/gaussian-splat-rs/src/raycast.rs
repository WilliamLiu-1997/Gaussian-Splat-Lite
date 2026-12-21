use gaussian_splat_lib::splat_encode::{
    decode_splat_alpha_shape_amount, decode_splat_center, decode_splat_quat,
};
use half::f16;

const F16_CODE_COUNT: usize = u16::MAX as usize + 1;
const F16_ONE_CODE: usize = 0x3c00;
const F16_UNIT_INTERVAL_CODE_COUNT: usize = F16_ONE_CODE + 1;

pub struct RaycastTables {
    min_opacity_bits: Option<u32>,
    alpha_radius_scales: Box<[f32; F16_UNIT_INTERVAL_CODE_COUNT]>,
    shape_amount_radius_scales: Box<[f32; F16_UNIT_INTERVAL_CODE_COUNT]>,
    scales: Box<[f32; F16_CODE_COUNT]>,
}

impl Default for RaycastTables {
    fn default() -> Self {
        Self {
            min_opacity_bits: None,
            alpha_radius_scales: vec![0.0; F16_UNIT_INTERVAL_CODE_COUNT]
                .into_boxed_slice()
                .try_into()
                .expect("alpha-radius table has a fixed size"),
            shape_amount_radius_scales: vec![0.0; F16_UNIT_INTERVAL_CODE_COUNT]
                .into_boxed_slice()
                .try_into()
                .expect("shape-amount-radius table has a fixed size"),
            scales: (0..F16_CODE_COUNT)
                .map(|code| f16::from_bits(code as u16).to_f32().exp())
                .collect::<Vec<_>>()
                .into_boxed_slice()
                .try_into()
                .expect("scale table has a fixed size"),
        }
    }
}

impl RaycastTables {
    fn get(
        &mut self,
        min_opacity: f32,
    ) -> (
        &[f32; F16_UNIT_INTERVAL_CODE_COUNT],
        &[f32; F16_UNIT_INTERVAL_CODE_COUNT],
        &[f32; F16_CODE_COUNT],
    ) {
        let min_opacity_bits = min_opacity.to_bits();
        if self.min_opacity_bits != Some(min_opacity_bits) {
            for code in 0..=F16_ONE_CODE {
                let value = f16::from_bits(code as u16).to_f32();
                self.alpha_radius_scales[code] =
                    splat_isosurface_radius(value, 0.0, min_opacity).unwrap_or(0.0);
                self.shape_amount_radius_scales[code] =
                    splat_isosurface_radius(1.0, value, min_opacity).unwrap_or(0.0);
            }
            self.min_opacity_bits = Some(min_opacity_bits);
        }
        (
            &self.alpha_radius_scales,
            &self.shape_amount_radius_scales,
            &self.scales,
        )
    }
}

#[allow(clippy::too_many_arguments)] // Flat arguments match the WASM/caller interface.
pub fn raycast_splat_ellipsoids(
    buffer: &[u32],
    buffer2: &[u32],
    distances: &mut Vec<f32>,
    indices: &mut Vec<u32>,
    origin: [f32; 3],
    dir: [f32; 3],
    min_opacity: f32,
    tables: &mut RaycastTables,
    near: f32,
    far: f32,
) {
    assert_eq!(buffer.len(), buffer2.len());
    if !min_opacity.is_finite() || min_opacity >= 1.0 || near > far {
        return;
    }
    let dir_length_squared = vec3_dot(dir, dir);
    if dir_length_squared <= f32::EPSILON || !dir_length_squared.is_finite() {
        return;
    }
    let inv_dir_length_squared = 1.0 / dir_length_squared;
    let (alpha_radius_scales, shape_amount_radius_scales, scale_table) = tables.get(min_opacity);

    for (index, (splat_a, splat_b)) in buffer
        .as_chunks::<4>()
        .0
        .iter()
        .zip(buffer2.as_chunks::<4>().0)
        .enumerate()
    {
        let alpha_code = splat_a[3] as u16 as usize;
        let shape_amount_code = (splat_a[3] >> 16) as u16 as usize;
        let radius_scale = if shape_amount_code == 0 && alpha_code <= F16_ONE_CODE {
            alpha_radius_scales[alpha_code]
        } else if alpha_code == F16_ONE_CODE && shape_amount_code <= F16_ONE_CODE {
            shape_amount_radius_scales[shape_amount_code]
        } else {
            let [alpha, shape_amount] = decode_splat_alpha_shape_amount(splat_a);
            splat_isosurface_radius(alpha, shape_amount, min_opacity).unwrap_or(0.0)
        };
        if radius_scale == 0.0 {
            continue;
        }

        let center = decode_splat_center(splat_a);
        let scale_codes = [
            (splat_b[1] >> 16) as u16,
            splat_b[2] as u16,
            (splat_b[2] >> 16) as u16,
        ];
        let longest_code = scale_codes
            .into_iter()
            .max_by_key(|&code| f16_order_key(code))
            .unwrap();
        let radius = scale_table[longest_code as usize] * radius_scale;
        if !raycast_sphere_may_hit(
            origin,
            dir,
            inv_dir_length_squared,
            center,
            radius,
            near,
            far,
        ) {
            continue;
        }

        let scale = scale_codes.map(|code| scale_table[code as usize] * radius_scale);
        let quat = decode_splat_quat(splat_b);
        if let Some(t) = raycast_ellipsoid(origin, dir, center, scale, quat, near, far) {
            distances.push(t);
            indices.push(index as u32);
        }
    }
}

#[inline]
fn f16_order_key(bits: u16) -> u16 {
    bits ^ (((bits as i16 >> 15) as u16) | 0x8000)
}

/// Returns the standard-deviation radius whose rendered alpha equals the
/// opacity threshold. Shape amount zero selects the Gaussian kernel; positive
/// values map linearly to the alternate kernel's shape range from one to five.
#[inline]
pub(crate) fn splat_isosurface_radius(
    alpha: f32,
    shape_amount: f32,
    min_opacity: f32,
) -> Option<f32> {
    if !alpha.is_finite() || !shape_amount.is_finite() || alpha <= 0.0 {
        return None;
    }

    let center_opacity = alpha.min(1.0);
    // A zero cutoff would give a Gaussian infinite support. The smallest
    // positive f32 keeps that case finite while behaving as an effectively
    // disabled alpha cutoff.
    let relative_opacity = min_opacity.max(f32::MIN_POSITIVE) / center_opacity;
    if relative_opacity >= 1.0 {
        return None;
    }

    let gaussian_at_boundary = if shape_amount <= 0.0 {
        // alpha = center_opacity * exp(-0.5 * radius^2)
        relative_opacity
    } else {
        // Keep this decode and kernel inverse in sync with splatVertex.glsl
        // and splatFragment.glsl. Encoded shape amount is clamped to one.
        let kernel_shape = 1.0 + 4.0 * shape_amount.min(1.0);
        let power = ((kernel_shape * kernel_shape - 1.0) / std::f32::consts::E).exp();

        // alpha = 1 - (1 - exp(-0.5 * radius^2))^power
        // ln_1p/exp_m1 retain precision for small opacity thresholds.
        -((-relative_opacity).ln_1p() / power).exp_m1()
    };

    Some((-2.0 * gaussian_at_boundary.ln()).sqrt())
}

fn raycast_ellipsoid(
    origin: [f32; 3],
    dir: [f32; 3],
    center: [f32; 3],
    scale: [f32; 3],
    quat: [f32; 4],
    near: f32,
    far: f32,
) -> Option<f32> {
    let origin = std::array::from_fn(|i| origin[i] as f64 - center[i] as f64);
    let dir = dir.map(f64::from);
    let scale = scale.map(f64::from);
    let q = quat.map(f64::from);
    let inv_quat = [-q[0], -q[1], -q[2], q[3]];
    let local_origin = quat_vec64(inv_quat, origin);
    let local_dir = quat_vec64(inv_quat, dir);
    if scale.iter().filter(|&&value| value == 0.0).count() > 1 {
        return None;
    }
    if let Some(axis) = scale.iter().position(|&value| value == 0.0) {
        if local_dir[axis].abs() < 1e-6 {
            return None;
        }
        let t = -local_origin[axis] / local_dir[axis];
        let radius_squared: f64 = (0..3)
            .filter(|&i| i != axis)
            .map(|i| ((local_origin[i] + t * local_dir[i]) / scale[i]).powi(2))
            .sum();
        if radius_squared > 1.0 {
            return None;
        }
        return raycast_t_in_range64(t, near, far);
    }
    let o: [f64; 3] = std::array::from_fn(|i| local_origin[i] / scale[i]);
    let d: [f64; 3] = std::array::from_fn(|i| local_dir[i] / scale[i]);
    let a: f64 = d.iter().map(|v| v * v).sum();
    let b: f64 = o.iter().zip(d).map(|(o, d)| o * d).sum();
    // Lagrange's identity avoids subtracting two large quadratic terms.
    // Keep d unnormalized so t stays in world-distance units.
    let cross = [
        o[1] * d[2] - o[2] * d[1],
        o[2] * d[0] - o[0] * d[2],
        o[0] * d[1] - o[1] * d[0],
    ];
    let discriminant = a - cross.iter().map(|v| v * v).sum::<f64>();
    if discriminant < 0.0 {
        return None;
    }
    raycast_t_in_range64((-b - discriminant.sqrt()) / a, near, far)
}

fn quat_vec64(q: [f64; 4], v: [f64; 3]) -> [f64; 3] {
    let cross = |a: [f64; 3], b: [f64; 3]| {
        [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ]
    };
    let xyz = [q[0], q[1], q[2]];
    let uv = cross(xyz, v);
    let uuv = cross(xyz, uv);
    std::array::from_fn(|i| v[i] + 2.0 * (q[3] * uv[i] + uuv[i]))
}

#[inline]
fn raycast_t_in_range64(t: f64, near: f32, far: f32) -> Option<f32> {
    (t >= near as f64 && t <= far as f64).then_some(t as f32)
}

// Use the ellipsoid's longest semi-axis as a conservative bounding sphere.
// The direction is intentionally not assumed to be normalized: SplatMesh
// transforms it into mesh space without normalization so that `t` remains in
// the raycaster's world-distance units.
fn raycast_sphere_may_hit(
    origin: [f32; 3],
    dir: [f32; 3],
    inv_dir_length_squared: f32,
    center: [f32; 3],
    radius: f32,
    near: f32,
    far: f32,
) -> bool {
    if !radius.is_finite() {
        // Preserve the exact path for malformed data rather than introducing
        // a broad-phase false negative.
        return true;
    }

    let offset = vec3_sub(origin, center);
    let closest_t = (-vec3_dot(offset, dir) * inv_dir_length_squared)
        .max(near)
        .min(far);
    let closest = [
        offset[0] + closest_t * dir[0],
        offset[1] + closest_t * dir[1],
        offset[2] + closest_t * dir[2],
    ];
    vec3_dot(closest, closest) <= radius * radius
}

fn vec3_sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn vec3_dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
