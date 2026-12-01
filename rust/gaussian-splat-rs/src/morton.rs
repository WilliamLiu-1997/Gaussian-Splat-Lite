use crate::bounds::SplatBounds;
use gaussian_splat_lib::splat_encode::decode_splat_center;
use js_sys::{Array, Float32Array, Function, Uint32Array};
use wasm_bindgen::prelude::*;

// Keep in sync with SPLAT_BOUNDS_BLOCK_SIZE in data/defines.js.
const BOUNDS_BLOCK_SIZE: usize = 256;

const fn interleave(value: u32) -> u32 {
    let mut bits = value & 0x3ff;
    bits = (bits | (bits << 16)) & 0x030000ff;
    bits = (bits | (bits << 8)) & 0x0300f00f;
    bits = (bits | (bits << 4)) & 0x030c30c3;
    (bits | (bits << 2)) & 0x09249249
}

// The 10-bit expansion is shared by all axes and computed at compile time.
static MORTON_BITS: [u32; 1024] = {
    let mut table = [0; 1024];
    let mut value = 0;
    while value < table.len() {
        table[value] = interleave(value as u32);
        value += 1;
    }
    table
};

fn position(packed: &[u32], index: u32) -> [f64; 3] {
    let offset = index as usize * 4;
    std::array::from_fn(|axis| f32::from_bits(packed[offset + axis]) as f64)
}

fn include_center(min: &mut [f64; 3], max: &mut [f64; 3], p: [f64; 3]) {
    if !(p[0] + p[1] + p[2]).is_finite() {
        return;
    }
    for axis in 0..3 {
        if p[axis] < min[axis] {
            min[axis] = p[axis];
        }
        if p[axis] > max[axis] {
            max[axis] = p[axis];
        }
    }
}

fn sort_range(
    packed: &[u32],
    order: &mut [u32],
    scratch: &mut [u32],
    keys: &mut [u32],
    key_scratch: &mut [u32],
    progress: Option<&Function>,
    total: f64,
) -> Result<([f64; 3], [f64; 3]), JsValue> {
    let count = order.len().max(1) as f64;
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    for &index in order.iter() {
        include_center(&mut min, &mut max, position(packed, index));
    }
    report_progress(progress, count, total)?;
    if min[0] > max[0] || min == max {
        report_progress(progress, 7.0 * count, total)?;
        return Ok((min, max));
    }
    // Match JS double precision, including large coordinates and cell boundaries.
    let scale: [f64; 3] = std::array::from_fn(|axis| {
        let extent = max[axis] - min[axis];
        if extent == 0.0 {
            0.0
        } else {
            1024.0 / extent
        }
    });
    // Each pass sees the same keys, so count all three digits during encoding.
    let mut histograms = [[0_usize; 1024]; 3];
    for (entry, &index) in order.iter().enumerate() {
        let p = position(packed, index);
        let key = if (p[0] + p[1] + p[2]).is_finite() {
            let cell: [u32; 3] = std::array::from_fn(|axis| {
                ((p[axis] - min[axis]) * scale[axis]).min(1023.0) as u32
            });
            MORTON_BITS[cell[0] as usize]
                | (MORTON_BITS[cell[1] as usize] << 1)
                | (MORTON_BITS[cell[2] as usize] << 2)
        } else {
            0x3fffffff
        };
        keys[entry] = key;
        for (pass, histogram) in histograms.iter_mut().enumerate() {
            histogram[((key >> (pass * 10)) & 1023) as usize] += 1;
        }
    }

    report_progress(progress, 2.0 * count, total)?;

    // Carry keys with indices so every pass reads them sequentially.
    // Stable three-pass radix sort; slices let every refined cell reuse storage.
    let mut source = &mut *order;
    let mut target = &mut *scratch;
    let mut source_keys = &mut *keys;
    let mut target_keys = &mut *key_scratch;
    for (pass, offsets) in histograms.iter_mut().enumerate() {
        let shift = pass * 10;
        let mut offset = 0;
        for size in offsets.iter_mut() {
            let count = *size;
            *size = offset;
            offset += count;
        }
        for (&index, &key) in source.iter().zip(source_keys.iter()) {
            let offset = &mut offsets[((key >> shift) & 1023) as usize];
            target[*offset] = index;
            target_keys[*offset] = key;
            *offset += 1;
        }
        std::mem::swap(&mut source, &mut target);
        std::mem::swap(&mut source_keys, &mut target_keys);
        report_progress(progress, (3 + pass) as f64 * count, total)?;
    }
    order.copy_from_slice(scratch);
    report_progress(progress, 6.0 * count, total)?;

    // Three passes leave the sorted keys in key_scratch; read them in place.
    let mut first = 0;
    while first < order.len() {
        let key = key_scratch[first];
        let mut next = first + 1;
        while next < order.len() && key_scratch[next] == key {
            next += 1;
        }
        if next - first > 256 {
            sort_range(
                packed,
                &mut order[first..next],
                &mut scratch[first..next],
                &mut keys[first..next],
                &mut key_scratch[first..next],
                None,
                total,
            )?;
        }
        if progress.is_some() && (next / 65536 != first / 65536 || next == order.len()) {
            report_progress(progress, 6.0 * count + next as f64, total)?;
        }
        first = next;
    }
    Ok((min, max))
}

fn report_progress(progress: Option<&Function>, loaded: f64, total: f64) -> Result<(), JsValue> {
    if let Some(progress) = progress {
        progress.call2(&JsValue::UNDEFINED, &loaded.into(), &total.into())?;
    }
    Ok(())
}

fn sort_center(record: &[u32], attributes: &[u32]) -> [f32; 3] {
    if attributes[1] >> 16 == 0xfc00 && attributes[2] == 0xfc00fc00 {
        [f32::NAN; 3]
    } else {
        decode_splat_center(record)
    }
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)] // Flat arguments match the WASM/caller interface.
pub fn morton_reorder(
    count: u32,
    arrays: Array,
    sort_centers: Float32Array,
    storage_order: Option<Uint32Array>,
    center_only_bounds: Float32Array,
    bounds: Float32Array,
    bounds_blocks: Option<Float32Array>,
    spatial_bounds: Float32Array,
    scalar_arrays: Array,
    progress: Option<Function>,
    input_to_storage: Option<Uint32Array>,
) -> Result<(), JsValue> {
    let words = count
        .checked_mul(4)
        .ok_or_else(|| js_sys::Error::new("Morton record count exceeds the array limit"))?;
    let block_count = (count as usize).div_ceil(BOUNDS_BLOCK_SIZE);
    let arrays = arrays
        .iter()
        .map(|array| array.dyn_into::<Uint32Array>())
        .collect::<Result<Vec<_>, _>>()?;
    let scalar_arrays = scalar_arrays
        .iter()
        .map(|array| array.dyn_into::<Uint32Array>())
        .collect::<Result<Vec<_>, _>>()?;
    // Validate before writing any attributes so malformed input cannot be partly reordered.
    if center_only_bounds.length() != 6 {
        return Err(js_sys::Error::new("Center bounds must contain six values").into());
    }
    if bounds.length() != 6 {
        return Err(js_sys::Error::new("Bounds must contain six values").into());
    }
    if bounds_blocks
        .as_ref()
        .is_some_and(|array| array.length() as usize != block_count * 12)
    {
        return Err(js_sys::Error::new("Incorrect Morton bounds block length").into());
    }
    if spatial_bounds.length() as usize != block_count * 6 {
        return Err(js_sys::Error::new("Incorrect spatial bounds block length").into());
    }
    if arrays.len() < 2
        || arrays.iter().any(|array| array.length() < words)
        || sort_centers.length() != count * 3
        || scalar_arrays.iter().any(|array| array.length() < count)
        || input_to_storage
            .as_ref()
            .is_some_and(|array| array.length() != count)
        || storage_order
            .as_ref()
            .is_some_and(|array| array.length() < count)
    {
        return Err(js_sys::Error::new(
            "Morton attribute arrays are shorter than the record count",
        )
        .into());
    }
    // Work units count sorting passes, attribute/bounds passes, and output copies.
    // Recursive cell refinement occupies the seventh sorting pass.
    let work_count = count.max(1) as f64;
    let total = (7 + arrays.len() + usize::from(storage_order.is_some()) + scalar_arrays.len() + 1)
        as f64
        * work_count;
    let progress = progress.as_ref();
    report_progress(progress, 0.0, total)?;
    let mut full_bounds = SplatBounds::new();
    let mut source = arrays[0].subarray(0, words).to_vec();
    let mut order: Vec<u32> = (0..count).collect();
    let mut scratch = vec![0; source.len()];
    // Reuse the record buffer for radix indices and both key buffers.
    let (radix_scratch, keys) = scratch.split_at_mut(count as usize);
    let (keys, key_scratch) = keys.split_at_mut(count as usize);
    let (min, max) = sort_range(
        &source,
        &mut order,
        radix_scratch,
        keys,
        &mut key_scratch[..count as usize],
        progress,
        total,
    )?;
    center_only_bounds.copy_from(&[
        min[0] as f32,
        min[1] as f32,
        min[2] as f32,
        max[0] as f32,
        max[1] as f32,
        max[2] as f32,
    ]);
    let mut completed = 7.0 * work_count;
    for (index, array) in arrays.iter().enumerate() {
        let array = array.subarray(0, words);
        if index > 0 {
            array.copy_to(&mut source);
        }
        if index == 1 {
            // Scratch still holds sorted centers. Build spatial bounds while
            // replacing them with the matching attributes for every load path.
            let mut xyz = [0.0; BOUNDS_BLOCK_SIZE * 3];
            let mut block_bounds = vec![0.0; block_count * 6];
            let mut output = bounds_blocks.as_ref().map(|_| vec![0.0; block_count * 12]);
            for (block_index, (centers, indices)) in scratch
                .chunks_mut(BOUNDS_BLOCK_SIZE * 4)
                .zip(order.chunks(BOUNDS_BLOCK_SIZE))
                .enumerate()
            {
                let mut center_min = [f64::INFINITY; 3];
                let mut center_max = [f64::NEG_INFINITY; 3];
                let mut local = SplatBounds::new();
                for (i, (record, &source_index)) in
                    centers.chunks_exact_mut(4).zip(indices).enumerate()
                {
                    let offset = source_index as usize * 4;
                    let attributes = &source[offset..offset + 4];
                    local.include(record, attributes);
                    xyz[i * 3..i * 3 + 3].copy_from_slice(&sort_center(record, attributes));
                    if output.is_some() {
                        include_center(&mut center_min, &mut center_max, position(record, 0));
                    }
                    record.copy_from_slice(attributes);
                }
                let start = (block_index * BOUNDS_BLOCK_SIZE * 3) as u32;
                let values = indices.len() * 3;
                sort_centers
                    .subarray(start, start + values as u32)
                    .copy_from(&xyz[..values]);
                block_bounds[block_index * 6..block_index * 6 + 6].copy_from_slice(&local.values);
                full_bounds.union(&local.values);
                if let Some(output) = &mut output {
                    let block = &mut output[block_index * 12..block_index * 12 + 12];
                    block[..3].copy_from_slice(&center_min.map(|value| value as f32));
                    block[3..6].copy_from_slice(&center_max.map(|value| value as f32));
                    block[6..].copy_from_slice(&local.values);
                }
                if progress.is_some() && (block_index + 1) % 256 == 0 {
                    report_progress(
                        progress,
                        completed
                            + ((block_index + 1) * BOUNDS_BLOCK_SIZE).min(count as usize) as f64,
                        total,
                    )?;
                }
            }
            spatial_bounds.copy_from(&block_bounds);
            if let Some((array, output)) = bounds_blocks.as_ref().zip(output) {
                array.copy_from(&output);
            }
        } else {
            permute::<4>(&source, &mut scratch, &order);
        }
        array.copy_from(&scratch);
        completed += work_count;
        report_progress(progress, completed, total)?;
    }
    bounds.copy_from(&full_bounds.values);
    for labels in scalar_arrays {
        let size = count as usize;
        let labels = labels.subarray(0, count);
        labels.copy_to(&mut source[..size]);
        permute::<1>(&source, &mut scratch, &order);
        labels.copy_from(&scratch[..size]);
        completed += work_count;
        report_progress(progress, completed, total)?;
    }
    if let Some(inverse) = input_to_storage {
        let indices = &mut scratch[..count as usize];
        for (storage, &input) in order.iter().enumerate() {
            indices[input as usize] = storage as u32;
        }
        inverse.copy_from(indices);
    }
    if let Some(storage_order) = storage_order {
        storage_order.subarray(0, count).copy_from(&order);
        completed += work_count;
        report_progress(progress, completed, total)?;
    }
    report_progress(progress, total, total)?;
    Ok(())
}

fn permute<const STRIDE: usize>(source: &[u32], target: &mut [u32], order: &[u32]) {
    for (record, &index) in target.chunks_exact_mut(STRIDE).zip(order) {
        let offset = index as usize * STRIDE;
        record.copy_from_slice(&source[offset..offset + STRIDE]);
    }
}
