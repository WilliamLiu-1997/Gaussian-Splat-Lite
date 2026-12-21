use gaussian_splat_lib::splat_encode::encode_splat;
use wasm_bindgen::prelude::*;

fn attribute<const N: usize>(data: &[f32], index: usize, default: [f32; N]) -> [f32; N] {
    if data.is_empty() {
        default
    } else {
        std::array::from_fn(|k| data[index * N + k])
    }
}

/// Encode a batch of ordinary float attributes using the file decoder's record format.
#[wasm_bindgen]
pub fn encode_procedural_splats(
    centers: &[f32],
    scales: &[f32],
    colors: &[f32],
    quaternions: &[f32],
    opacities: &[f32],
    first: &mut [u32],
    second: &mut [u32],
) -> Result<(), JsError> {
    let count = centers.len() / 3;
    if !centers.len().is_multiple_of(3)
        || first.len() != count * 4
        || second.len() != count * 4
        || [(scales, 3), (colors, 3), (quaternions, 4), (opacities, 1)]
            .iter()
            .any(|(a, stride)| !a.is_empty() && a.len() != count * stride)
    {
        return Err(JsError::new("Incorrect procedural attribute length"));
    }
    for (i, (a, b)) in first
        .as_chunks_mut::<4>()
        .0
        .iter_mut()
        .zip(second.as_chunks_mut::<4>().0)
        .enumerate()
    {
        let p = attribute(centers, i, [0.0; 3]);
        let s = attribute(scales, i, [1.0; 3]);
        let [alpha] = attribute(opacities, i, [1.0]);
        if p.iter().any(|x| !x.is_finite())
            || s.iter().any(|&x| !x.is_finite() || x < 0.0)
            || !alpha.is_finite()
            || alpha < 0.0
        {
            return Err(JsError::new("Invalid procedural center, scale or opacity"));
        }
        encode_splat(
            a,
            b,
            p,
            alpha,
            attribute(colors, i, [1.0; 3]),
            s,
            attribute(quaternions, i, [0.0, 0.0, 0.0, 1.0]),
        );
    }
    Ok(())
}
