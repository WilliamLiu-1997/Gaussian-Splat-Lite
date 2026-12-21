use std::cell::RefCell;

use gaussian_splat_lib::decoder::{ChunkReceiver, MultiDecoder, SplatFileType};
use js_sys::{Float32Array, Uint32Array};
use wasm_bindgen::prelude::*;

use crate::{
    decoder::ChunkDecoder,
    raycast::{raycast_splat_ellipsoids, RaycastTables},
    splats::SplatsData,
};

fn parse_file_type(file_type: Option<String>) -> Result<Option<SplatFileType>, JsValue> {
    file_type
        .map(|file_type| {
            SplatFileType::from_enum_str(&file_type).map_err(|err| JsValue::from(err.to_string()))
        })
        .transpose()
}

#[wasm_bindgen]
pub fn decode_to_splats(
    file_type: Option<String>,
    path_name: Option<String>,
    max_sh: u32,
) -> Result<ChunkDecoder, JsValue> {
    let file_type = parse_file_type(file_type)?;
    if max_sh > 4 {
        return Err(JsValue::from_str("maxSh must be between 0 and 4"));
    }

    let decoder = MultiDecoder::new(
        SplatsData::new(max_sh as usize),
        file_type,
        path_name.as_deref(),
    );
    let on_finish = |receiver: Box<dyn ChunkReceiver>| {
        let decoder: Box<MultiDecoder<SplatsData>> = receiver.into_any().downcast().unwrap();
        Ok(decoder.into_splats().into_splat_object().into())
    };

    Ok(ChunkDecoder::new(Box::new(decoder), Box::new(on_finish)))
}

const RAYCAST_BUFFER_COUNT: usize = 65536;

struct RaycastBuffers {
    splats: Vec<u32>,
    splats2: Vec<u32>,
    distances: Vec<f32>,
    indices: Vec<u32>,
    tables: RaycastTables,
}

impl Default for RaycastBuffers {
    fn default() -> Self {
        Self {
            splats: vec![0; RAYCAST_BUFFER_COUNT * 4],
            splats2: vec![0; RAYCAST_BUFFER_COUNT * 4],
            distances: vec![0.0; RAYCAST_BUFFER_COUNT],
            indices: Vec::with_capacity(RAYCAST_BUFFER_COUNT),
            tables: RaycastTables::default(),
        }
    }
}

thread_local! {
    static RAYCAST_BUFFERS: RefCell<RaycastBuffers> = RefCell::new(RaycastBuffers::default());
}

#[wasm_bindgen]
pub fn get_raycast_buffer() -> Uint32Array {
    RAYCAST_BUFFERS.with_borrow_mut(|buffers| unsafe { Uint32Array::view(&buffers.splats) })
}

#[wasm_bindgen]
pub fn get_raycast_buffer2() -> Uint32Array {
    RAYCAST_BUFFERS.with_borrow_mut(|buffers| unsafe { Uint32Array::view(&buffers.splats2) })
}

/// Record indices corresponding one-for-one to the last raycast distances.
/// This view is valid until the next call to `raycast_splat_buffers`.
#[wasm_bindgen]
pub fn get_raycast_indices() -> Uint32Array {
    RAYCAST_BUFFERS.with_borrow(|buffers| unsafe { Uint32Array::view(&buffers.indices) })
}

#[wasm_bindgen]
#[allow(clippy::too_many_arguments)] // Flat arguments match the WASM/caller interface.
pub fn raycast_splat_buffers(
    origin_x: f32,
    origin_y: f32,
    origin_z: f32,
    dir_x: f32,
    dir_y: f32,
    dir_z: f32,
    min_opacity: f32,
    near: f32,
    far: f32,
    count: u32,
) -> Float32Array {
    if count as usize > RAYCAST_BUFFER_COUNT {
        wasm_bindgen::throw_str("Raycast count exceeds the input buffer capacity");
    }
    RAYCAST_BUFFERS.with_borrow_mut(|buffers| {
        let RaycastBuffers {
            splats,
            splats2,
            distances,
            indices,
            tables,
        } = &mut *buffers;
        distances.clear();
        indices.clear();
        let subbuffer = &splats[0..(4 * count as usize)];
        let subbuffer2 = &splats2[0..(4 * count as usize)];
        raycast_splat_ellipsoids(
            subbuffer,
            subbuffer2,
            distances,
            indices,
            [origin_x, origin_y, origin_z],
            [dir_x, dir_y, dir_z],
            min_opacity,
            tables,
            near,
            far,
        );

        unsafe { Float32Array::view(distances) }
    })
}
