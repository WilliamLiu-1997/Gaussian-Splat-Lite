use std::array;

use gaussian_splat_lib::{
    decoder::{QuantizedProperty, ScalarLookup, SplatInit, SplatProps, SplatReceiver},
    splat_encode::{
        decode_quat_sog, decode_quat_spz_legacy, encode_splat_center, encode_splat_ln_scale,
        encode_splat_opacity, encode_splat_quat, encode_splat_rgb, encode_splat_rgb_ln_scale,
        encode_splat_scale, encode_splat_sh_rgb, get_splat_tex_size, repack_quat_spz,
    },
};
use js_sys::{Array, Float32Array, Object, Reflect, Uint32Array};
use wasm_bindgen::JsValue;

pub struct SplatsData {
    max_sh: usize,
    sh_palette: Option<Uint32Array>,
    sh_labels: Option<Uint32Array>,
    sh_degree: usize,
    blind: Vec<Uint32Array>,
    pub max_splats: usize,
    pub num_splats: usize,
    pub max_sh_degree: usize,
    pub splat_arrays: [Uint32Array; 2],
    pub sort_centers: Float32Array,
    pub sh_block0: Option<Uint32Array>,
    pub sh_block1: Option<Uint32Array>,
    pub sh_block2: Option<Uint32Array>,
    pub sh_block3: Option<Uint32Array>,
    pub sh_block4: Option<Uint32Array>,
    pub sh_block5: Option<Uint32Array>,
    buffer_a: Vec<u32>,
    buffer_b: Vec<u32>,
    buffer_base: usize,
    buffer_count: usize,
    buffer_dirty: [bool; 2],
}

impl SplatsData {
    pub fn new(max_sh: usize) -> Self {
        Self {
            max_sh,
            sh_palette: None,
            sh_labels: None,
            sh_degree: 0,
            blind: Vec::new(),
            max_splats: 0,
            num_splats: 0,
            max_sh_degree: 0,
            splat_arrays: [
                Uint32Array::new_with_length(0),
                Uint32Array::new_with_length(0),
            ],
            sort_centers: Float32Array::new_with_length(0),
            sh_block0: None,
            sh_block1: None,
            sh_block2: None,
            sh_block3: None,
            sh_block4: None,
            sh_block5: None,
            buffer_a: Vec::new(),
            buffer_b: Vec::new(),
            buffer_base: 0,
            buffer_count: 0,
            buffer_dirty: [false; 2],
        }
    }

    pub fn into_splat_object(self) -> Object {
        let object = Object::new();
        if !self.blind.is_empty() {
            let arrays = self.blind.iter().collect::<Array>();
            Reflect::set(&object, &"blindData".into(), &arrays).unwrap();
        }
        if let Some(labels) = &self.sh_labels {
            Reflect::set(&object, &"shLabels".into(), labels).unwrap();
            Reflect::set(
                &object,
                &"shDegree".into(),
                &JsValue::from(self.sh_degree as u32),
            )
            .unwrap();
            if let Some(palette) = &self.sh_palette {
                Reflect::set(&object, &"shPalette".into(), palette).unwrap();
            }
        }
        Reflect::set(
            &object,
            &JsValue::from_str("maxSplats"),
            &JsValue::from(self.max_splats as u32),
        )
        .unwrap();
        Reflect::set(
            &object,
            &JsValue::from_str("numSplats"),
            &JsValue::from(self.num_splats as u32),
        )
        .unwrap();
        Reflect::set(
            &object,
            &JsValue::from_str("maxShDegree"),
            &JsValue::from(self.max_sh_degree as u32),
        )
        .unwrap();
        Reflect::set(
            &object,
            &JsValue::from_str("splat0"),
            &JsValue::from(self.splat_arrays[0].clone()),
        )
        .unwrap();
        Reflect::set(
            &object,
            &JsValue::from_str("splat1"),
            &JsValue::from(self.splat_arrays[1].clone()),
        )
        .unwrap();
        Reflect::set(
            &object,
            &JsValue::from_str("sortCenters"),
            &JsValue::from(self.sort_centers.clone()),
        )
        .unwrap();
        if let Some(sh_block0) = self.sh_block0.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock0"),
                &JsValue::from(sh_block0),
            )
            .unwrap();
        }
        if let Some(sh_block1) = self.sh_block1.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock1"),
                &JsValue::from(sh_block1),
            )
            .unwrap();
        }
        if let Some(sh_block2) = self.sh_block2.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock2"),
                &JsValue::from(sh_block2),
            )
            .unwrap();
        }
        if let Some(sh_block3) = self.sh_block3.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock3"),
                &JsValue::from(sh_block3),
            )
            .unwrap();
        }
        if let Some(sh_block4) = self.sh_block4.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock4"),
                &JsValue::from(sh_block4),
            )
            .unwrap();
        }
        if let Some(sh_block5) = self.sh_block5.as_ref() {
            Reflect::set(
                &object,
                &JsValue::from_str("shBlock5"),
                &JsValue::from(sh_block5),
            )
            .unwrap();
        }
        object
    }

    fn ensure_buffers(&mut self, count: usize) {
        self.buffer_a.resize(count * 4, 0);
        self.buffer_b.resize(count * 4, 0);
    }

    fn ensure_buffer_a(&mut self, count: usize) {
        self.buffer_a.resize(count * 4, 0);
    }

    fn invalidate_buffers(&mut self) {
        let base = self.buffer_base;
        let count = self.buffer_count;
        for (index, buffer) in [&self.buffer_a, &self.buffer_b].into_iter().enumerate() {
            if self.buffer_dirty[index] {
                self.splat_arrays[index]
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_from(buffer);
                self.buffer_dirty[index] = false;
            }
        }
        self.buffer_base = 0;
        self.buffer_count = 0;
    }

    fn prepare_buffer(&mut self, base: usize, count: usize, index: usize, overwrite: bool) {
        if self.buffer_base != base || self.buffer_count != count {
            self.invalidate_buffers();
            self.buffer_base = base;
            self.buffer_count = count;
        }
        let buffer = if index == 0 {
            &mut self.buffer_a
        } else {
            &mut self.buffer_b
        };
        buffer.resize(count * 4, 0);
        if !overwrite && !self.buffer_dirty[index] {
            self.splat_arrays[index]
                .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                .copy_to(buffer);
        }
        self.buffer_dirty[index] = true;
    }

    fn copy_sort_centers(&self, base: usize, count: usize, centers: &[f32]) {
        self.sort_centers
            .subarray((base * 3) as u32, ((base + count) * 3) as u32)
            .copy_from(&centers[..count * 3]);
    }

    fn invalidate_zero_scale_sort_centers(
        &self,
        base: usize,
        count: usize,
        scales: &[f32],
        logarithmic: bool,
    ) {
        let disabled_scale = if logarithmic { f32::NEG_INFINITY } else { 0.0 };
        for index in 0..count {
            let i3 = index * 3;
            let disabled = scales[i3..i3 + 3]
                .iter()
                .all(|scale| *scale == disabled_scale);
            if disabled {
                let target = (base + index) * 3;
                for component in 0..3 {
                    self.sort_centers
                        .set_index((target + component) as u32, f32::NAN);
                }
            }
        }
    }

    fn set_batch_impl(
        &mut self,
        base: usize,
        count: usize,
        batch: &SplatProps,
        ln_scale: Option<&[f32]>,
    ) {
        match (
            batch.opacity_packed.is_empty(),
            batch.quat_packed.is_empty(),
        ) {
            (true, true) => self.write_batch::<false, false>(base, count, batch, ln_scale),
            (true, false) => self.write_batch::<false, true>(base, count, batch, ln_scale),
            (false, true) => self.write_batch::<true, false>(base, count, batch, ln_scale),
            (false, false) => self.write_batch::<true, true>(base, count, batch, ln_scale),
        }
    }

    fn write_batch<const PACKED_OPACITY: bool, const PACKED_QUAT: bool>(
        &mut self,
        base: usize,
        count: usize,
        batch: &SplatProps,
        ln_scale: Option<&[f32]>,
    ) {
        let scale = ln_scale.unwrap_or(batch.scale);
        if !batch.center.is_empty()
            && (PACKED_OPACITY || !batch.opacity.is_empty())
            && !batch.rgb.is_empty()
            && !scale.is_empty()
            && (PACKED_QUAT || !batch.quat.is_empty())
        {
            self.copy_sort_centers(base, count, batch.center);
            self.prepare_buffer(base, count, 0, true);
            self.prepare_buffer(base, count, 1, true);
            for i in 0..count {
                let [i3, i4] = [i * 3, i * 4];
                let center = array::from_fn(|d| batch.center[i3 + d]);
                let rgb = array::from_fn(|d| batch.rgb[i3 + d]);
                let scale = array::from_fn(|d| scale[i3 + d]);
                let a = &mut self.buffer_a[i4..i4 + 4];
                let b = &mut self.buffer_b[i4..i4 + 4];
                encode_splat_center(a, center);
                if PACKED_OPACITY {
                    a[3] = batch.opacity_packed[i];
                } else {
                    encode_splat_opacity(a, batch.opacity[i]);
                }
                let ln_scale = if ln_scale.is_some() {
                    scale
                } else {
                    scale.map(f32::ln)
                };
                encode_splat_rgb_ln_scale(b, rgb, ln_scale);
                if PACKED_QUAT {
                    b[3] = batch.quat_packed[i];
                } else {
                    encode_splat_quat(b, array::from_fn(|d| batch.quat[i4 + d]));
                }
            }
            self.invalidate_zero_scale_sort_centers(base, count, scale, ln_scale.is_some());
        } else {
            if !batch.center.is_empty() {
                self.set_center(base, count, batch.center);
            }
            if PACKED_OPACITY {
                self.prepare_buffer(base, count, 0, false);
                for i in 0..count {
                    self.buffer_a[i * 4 + 3] = batch.opacity_packed[i];
                }
            } else if !batch.opacity.is_empty() {
                self.set_opacity(base, count, batch.opacity);
            }
            if !batch.rgb.is_empty() {
                self.set_rgb(base, count, batch.rgb);
            }
            if !scale.is_empty() {
                if ln_scale.is_some() {
                    self.set_ln_scale(base, count, scale);
                } else {
                    self.set_scale(base, count, scale);
                }
            }
            if PACKED_QUAT {
                self.prepare_buffer(base, count, 1, false);
                for (output, &word) in self
                    .buffer_b
                    .as_chunks_mut::<4>()
                    .0
                    .iter_mut()
                    .zip(batch.quat_packed)
                {
                    output[3] = word;
                }
            } else if !batch.quat.is_empty() {
                self.set_quat(base, count, batch.quat);
            }
        }
        self.set_sh(base, count, batch.sh1, batch.sh2, batch.sh3, batch.sh4);
    }
}

impl SplatReceiver for SplatsData {
    fn set_blind(&mut self, texture: usize, base: usize, words: &[u32]) {
        if texture == self.blind.len() {
            self.blind
                .push(Uint32Array::new_with_length(self.num_splats as u32));
        }
        self.blind[texture]
            .subarray(base as u32, (base + words.len()) as u32)
            .copy_from(words);
    }
    const PACKED_QUATERNIONS: bool = true;
    const SHARED_SH: bool = true;

    fn init_splats(&mut self, init: &SplatInit) -> anyhow::Result<()> {
        // Reject impossible counts before texture padding can wrap usize on WASM32.
        anyhow::ensure!(
            init.num_splats as u64 <= u64::from(u32::MAX) / 4,
            "packed output exceeds the typed-array length range"
        );
        let (_, _, _, max_splats) = get_splat_tex_size(init.num_splats);
        anyhow::ensure!(
            max_splats as u64 * 4 <= u32::MAX as u64,
            "packed output exceeds the typed-array length range"
        );
        self.max_splats = max_splats;
        self.num_splats = init.num_splats;
        self.max_sh_degree = init.max_sh_degree.min(self.max_sh);
        self.sh_labels = init
            .indexed_sh
            .then(|| Uint32Array::new_with_length(max_splats as u32));

        self.splat_arrays[0] = Uint32Array::new_with_length((max_splats * 4) as u32);
        self.splat_arrays[1] = Uint32Array::new_with_length((max_splats * 4) as u32);
        self.sort_centers = Float32Array::new_with_length((max_splats * 3) as u32);

        let sh_block = |degree| {
            (!init.indexed_sh && self.max_sh_degree >= degree)
                .then(|| Uint32Array::new_with_length((max_splats * 4) as u32))
        };
        self.sh_block0 = sh_block(1);
        self.sh_block1 = sh_block(2);
        self.sh_block2 = sh_block(3);
        self.sh_block3 = sh_block(3);
        self.sh_block4 = sh_block(4);
        self.sh_block5 = sh_block(4);

        self.buffer_base = 0;
        self.buffer_count = 0;
        self.buffer_dirty = [false; 2];

        Ok(())
    }

    fn finish(&mut self) -> anyhow::Result<()> {
        self.invalidate_buffers();
        self.buffer_a = Vec::new();
        self.buffer_b = Vec::new();
        Ok(())
    }

    fn set_batch(&mut self, base: usize, count: usize, batch: &SplatProps) {
        self.set_batch_impl(base, count, batch, None);
    }

    fn set_batch_ln_scale(
        &mut self,
        base: usize,
        count: usize,
        batch: &SplatProps,
        ln_scale: &[f32],
    ) {
        self.set_batch_impl(base, count, batch, Some(ln_scale));
    }

    fn set_center(&mut self, base: usize, count: usize, center: &[f32]) {
        self.copy_sort_centers(base, count, center);
        self.prepare_buffer(base, count, 0, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            encode_splat_center(
                &mut self.buffer_a[i4..i4 + 4],
                array::from_fn(|d| center[i3 + d]),
            );
        }
    }

    fn set_opacity(&mut self, base: usize, count: usize, opacity: &[f32]) {
        self.prepare_buffer(base, count, 0, false);
        for (i, value) in opacity.iter().enumerate().take(count) {
            let i4 = i * 4;
            encode_splat_opacity(&mut self.buffer_a[i4..i4 + 4], *value);
        }
    }

    fn set_rgb(&mut self, base: usize, count: usize, rgb: &[f32]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            encode_splat_rgb(
                &mut self.buffer_b[i4..i4 + 4],
                array::from_fn(|d| rgb[i3 + d]),
            );
        }
    }

    fn set_scale(&mut self, base: usize, count: usize, scale: &[f32]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            encode_splat_scale(
                &mut self.buffer_b[i4..i4 + 4],
                array::from_fn(|d| scale[i3 + d]),
            );
        }
        self.invalidate_zero_scale_sort_centers(base, count, scale, false);
    }

    fn set_ln_scale(&mut self, base: usize, count: usize, ln_scale: &[f32]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            encode_splat_ln_scale(
                &mut self.buffer_b[i4..i4 + 4],
                array::from_fn(|d| ln_scale[i3 + d]),
            );
        }
        self.invalidate_zero_scale_sort_centers(base, count, ln_scale, true);
    }

    fn set_quat(&mut self, base: usize, count: usize, quat: &[f32]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let i4 = i * 4;
            encode_splat_quat(
                &mut self.buffer_b[i4..i4 + 4],
                array::from_fn(|d| quat[i4 + d]),
            );
        }
    }

    fn set_quat_spz(&mut self, base: usize, count: usize, bytes: &[u8], _scratch: &mut Vec<f32>) {
        self.prepare_buffer(base, count, 1, false);
        for (output, input) in self
            .buffer_b
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip(bytes.as_chunks::<4>().0)
        {
            output[3] = repack_quat_spz(u32::from_le_bytes(*input));
        }
    }

    fn set_quat_spz_legacy(
        &mut self,
        base: usize,
        count: usize,
        bytes: &[u8],
        _scratch: &mut Vec<f32>,
    ) {
        self.prepare_buffer(base, count, 1, false);
        for (output, input) in self
            .buffer_b
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip(bytes.as_chunks::<3>().0)
        {
            encode_splat_quat(output, decode_quat_spz_legacy(*input));
        }
    }

    fn set_quat_sog<F: Fn(usize) -> [u8; 4]>(
        &mut self,
        base: usize,
        count: usize,
        code: F,
        _scratch: &mut Vec<f32>,
    ) -> anyhow::Result<()> {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let quat = decode_quat_sog(code(i))
                .ok_or_else(|| anyhow::anyhow!("invalid quaternion tag at splat {}", base + i))?;
            encode_splat_quat(&mut self.buffer_b[i * 4..i * 4 + 4], quat);
        }
        Ok(())
    }

    fn set_quat_from<F: Fn(usize) -> [f32; 4]>(
        &mut self,
        base: usize,
        count: usize,
        quat: F,
        _scratch: &mut Vec<f32>,
    ) {
        self.prepare_buffer(base, count, 1, false);
        // Small blocks preserve packing throughput without a full-batch float buffer.
        const BLOCK: usize = 64;
        let mut quats = [[0.0; 4]; BLOCK];
        for (block, output) in self.buffer_b.chunks_mut(BLOCK * 4).enumerate() {
            for (i, value) in quats.iter_mut().take(output.len() / 4).enumerate() {
                *value = quat(block * BLOCK + i);
            }
            for (output, quat) in output.as_chunks_mut::<4>().0.iter_mut().zip(&quats) {
                encode_splat_quat(output, *quat);
            }
        }
    }

    fn set_rgb_f16(&mut self, base: usize, count: usize, rgb: &[u16]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            self.buffer_b[i4] = u32::from(rgb[i3]) | (u32::from(rgb[i3 + 1]) << 16);
            self.buffer_b[i4 + 1] = (self.buffer_b[i4 + 1] & 0xffff0000) | u32::from(rgb[i3 + 2]);
        }
    }

    fn set_ln_scale_f16(&mut self, base: usize, count: usize, scales: &[u16]) {
        self.prepare_buffer(base, count, 1, false);
        for i in 0..count {
            let [i3, i4] = [i * 3, i * 4];
            self.buffer_b[i4 + 1] =
                (self.buffer_b[i4 + 1] & 0xffff) | (u32::from(scales[i3]) << 16);
            self.buffer_b[i4 + 2] = u32::from(scales[i3 + 1]) | (u32::from(scales[i3 + 2]) << 16);
            if scales[i3..i3 + 3]
                .iter()
                .all(|&bits| bits == half::f16::NEG_INFINITY.to_bits())
            {
                for d in 0..3 {
                    self.sort_centers
                        .set_index(((base + i) * 3 + d) as u32, f32::NAN);
                }
            }
        }
    }

    fn set_quantized<F: Fn(usize, usize) -> u8>(
        &mut self,
        base: usize,
        count: usize,
        property: QuantizedProperty,
        lookup: &[ScalarLookup],
        code: F,
    ) {
        let opacity = matches!(property, QuantizedProperty::Opacity);
        self.prepare_buffer(base, count, usize::from(!opacity), false);
        let buffer = if opacity {
            &mut self.buffer_a
        } else {
            &mut self.buffer_b
        };
        for i in 0..count {
            let words = &mut buffer[i * 4..i * 4 + 4];
            if opacity {
                words[3] = lookup[0].packed[code(i, 0) as usize];
                continue;
            }
            let codes: [usize; 3] = array::from_fn(|d| code(i, d) as usize);
            let packed: [u32; 3] = array::from_fn(|d| lookup[d % lookup.len()].packed[codes[d]]);
            match property {
                QuantizedProperty::Rgb => {
                    words[0] = packed[0] | (packed[1] << 16);
                    words[1] = (words[1] & 0xffff0000) | packed[2];
                }
                QuantizedProperty::LnScale => {
                    words[1] = (words[1] & 0xffff) | (packed[0] << 16);
                    words[2] = packed[1] | (packed[2] << 16);
                    if (0..3)
                        .all(|d| lookup[d % lookup.len()].values[codes[d]] == f32::NEG_INFINITY)
                    {
                        for d in 0..3 {
                            self.sort_centers
                                .set_index(((base + i) * 3 + d) as u32, f32::NAN);
                        }
                    }
                }
                QuantizedProperty::Opacity => unreachable!(),
            }
        }
    }

    fn set_sh_packed<F: Fn(usize, usize) -> u32>(
        &mut self,
        base: usize,
        count: usize,
        band: usize,
        word: F,
    ) {
        if band > self.max_sh_degree {
            return;
        }
        self.invalidate_buffers();
        self.ensure_buffer_a(count);
        // Coefficients are consecutive across blocks: SH2 starts at sh_block0.w,
        // SH4 at sh_block3.w. Partial writes must preserve the other band's words.
        let offsets = [0, 3, 8, 15, 24];
        let (start, end) = (offsets[band - 1], offsets[band]);
        let outputs = [
            &self.sh_block0,
            &self.sh_block1,
            &self.sh_block2,
            &self.sh_block3,
            &self.sh_block4,
            &self.sh_block5,
        ];
        for (block, output) in outputs
            .iter()
            .enumerate()
            .take((end - 1) / 4 + 1)
            .skip(start / 4)
        {
            let Some(output) = output else {
                continue;
            };
            let first = start.max(block * 4);
            let last = end.min(block * 4 + 4);
            let target = output.subarray((base * 4) as u32, ((base + count) * 4) as u32);
            if last - first < 4 {
                if (block == 0 && self.sh_block1.is_some())
                    || (block == 3 && self.sh_block4.is_some())
                {
                    target.copy_to(&mut self.buffer_a);
                } else {
                    self.buffer_a.fill(0);
                }
            }
            for i in 0..count {
                for k in first..last {
                    self.buffer_a[i * 4 + k % 4] = word(i, k - start);
                }
            }
            target.copy_from(&self.buffer_a);
        }
    }

    fn set_sh_palette(
        &mut self,
        base: usize,
        count: usize,
        degree: usize,
        palette: &[u32],
        labels: &[u32],
    ) {
        if self.sh_palette.is_none() {
            self.sh_palette = Some(Uint32Array::from(palette));
        }
        self.set_sh_labels(base, count, degree, labels);
    }

    fn set_sh_labels(&mut self, base: usize, count: usize, degree: usize, labels: &[u32]) {
        self.sh_degree = degree;
        self.sh_labels
            .as_ref()
            .unwrap()
            .subarray(base as u32, (base + count) as u32)
            .copy_from(&labels[..count]);
    }

    fn set_sh(
        &mut self,
        base: usize,
        count: usize,
        sh1: &[f32],
        sh2: &[f32],
        sh3: &[f32],
        sh4: &[f32],
    ) {
        if self.max_sh_degree >= 1 && !sh1.is_empty() {
            self.set_sh1(base, count, sh1);
        }
        if self.max_sh_degree >= 2 && !sh2.is_empty() {
            self.set_sh2(base, count, sh2);
        }
        if self.max_sh_degree >= 3 && !sh3.is_empty() {
            self.set_sh3(base, count, sh3);
        }
        if self.max_sh_degree >= 4 && !sh4.is_empty() {
            self.set_sh4(base, count, sh4);
        }
    }

    fn set_sh1(&mut self, base: usize, count: usize, sh1: &[f32]) {
        self.invalidate_buffers();
        self.ensure_buffer_a(count);
        if let Some(sh_block0) = self.sh_block0.as_ref() {
            let buffer = &mut self.buffer_a[0..count * 4];
            if self.sh_block1.is_some() {
                // The fourth word belongs to SH2 and must survive SH1 updates.
                sh_block0
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_to(buffer);
            } else {
                buffer.fill(0);
            }
            for i in 0..count {
                let [i3, i4] = [i * 3, i * 4];
                for k in 0..3 {
                    let k3 = (i3 + k) * 3;
                    buffer[i4 + k] = encode_splat_sh_rgb([sh1[k3], sh1[k3 + 1], sh1[k3 + 2]]);
                }
            }
            sh_block0
                .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                .copy_from(buffer);
        }
    }

    fn set_sh2(&mut self, base: usize, count: usize, sh2: &[f32]) {
        self.invalidate_buffers();
        self.ensure_buffers(count);
        if let Some(sh_block0) = self.sh_block0.as_ref() {
            if let Some(sh_block1) = self.sh_block1.as_ref() {
                let buffer_a = &mut self.buffer_a[0..count * 4];
                let buffer_b = &mut self.buffer_b[0..count * 4];
                sh_block0
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_to(buffer_a);
                for i in 0..count {
                    let [i4, i5] = [i * 4, i * 5];
                    let k3 = i5 * 3;
                    buffer_a[i4 + 3] = encode_splat_sh_rgb([sh2[k3], sh2[k3 + 1], sh2[k3 + 2]]);
                    for k in 1..5 {
                        let k3 = (i5 + k) * 3;
                        buffer_b[i4 + (k - 1)] =
                            encode_splat_sh_rgb([sh2[k3], sh2[k3 + 1], sh2[k3 + 2]]);
                    }
                }
                sh_block0
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_from(&self.buffer_a);
                sh_block1
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_from(&self.buffer_b);
            }
        }
    }

    fn set_sh3(&mut self, base: usize, count: usize, sh3: &[f32]) {
        self.invalidate_buffers();
        self.ensure_buffers(count);
        if let Some(sh_block2) = self.sh_block2.as_ref() {
            if let Some(sh_block3) = self.sh_block3.as_ref() {
                let buffer_a = &mut self.buffer_a[0..count * 4];
                let buffer_b = &mut self.buffer_b[0..count * 4];
                // The fourth word belongs to SH4 and must survive SH3 updates.
                if self.sh_block4.is_some() {
                    sh_block3
                        .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                        .copy_to(buffer_b);
                } else {
                    for words in buffer_b.as_chunks_mut::<4>().0 {
                        words[3] = 0;
                    }
                }
                for i in 0..count {
                    let [i4, i7] = [i * 4, i * 7];
                    for k in 0..4 {
                        let k3 = (i7 + k) * 3;
                        buffer_a[i4 + k] = encode_splat_sh_rgb([sh3[k3], sh3[k3 + 1], sh3[k3 + 2]]);
                    }
                    for k in 4..7 {
                        let k3 = (i7 + k) * 3;
                        buffer_b[i4 + (k - 4)] =
                            encode_splat_sh_rgb([sh3[k3], sh3[k3 + 1], sh3[k3 + 2]]);
                    }
                }
                sh_block2
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_from(&self.buffer_a);
                sh_block3
                    .subarray((base * 4) as u32, ((base + count) * 4) as u32)
                    .copy_from(&self.buffer_b);
            }
        }
    }

    fn set_sh4(&mut self, base: usize, count: usize, sh4: &[f32]) {
        self.set_sh_packed(base, count, 4, |i, k| {
            let offset = (i * 9 + k) * 3;
            encode_splat_sh_rgb([sh4[offset], sh4[offset + 1], sh4[offset + 2]])
        });
    }
}
