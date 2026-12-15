import { storage } from "three/tsl";
import { StorageBufferAttribute } from "three/webgpu";

export function makeUintBuffer(name, count = 1) {
  const attribute = new StorageBufferAttribute(count, 1, Uint32Array);
  attribute.name = name;
  return attribute;
}

// Stable binding names let projection slots share the same WGSL program.
export function bindBuffer(attribute, name = attribute.name) {
  return storage(attribute, "uint").setName(name);
}

/** Resize scalar uint storage whose live elements are written by compute. */
export function resizeGpuUintBuffer(backend, attribute, count) {
  if (attribute.count === count) return false;
  const array = new Uint32Array(count);
  const size = array.byteLength;

  // Idle compute and draw nodes share this attribute. Dispose its old GPU
  // storage and invalidate Three's bindings before changing the CPU array.
  attribute.dispose();
  attribute.array = array;
  attribute.count = count;

  // Three checks backend data on first bind. Supply an unmapped buffer
  // then, so unused sort passes allocate nothing and Three owns disposal.
  let buffer;
  backend.set(attribute, {
    get buffer() {
      buffer ??= backend.device.createBuffer({
        label: attribute.name,
        size,
        usage:
          GPUBufferUsage.STORAGE |
          GPUBufferUsage.VERTEX |
          GPUBufferUsage.COPY_SRC |
          GPUBufferUsage.COPY_DST,
      });
      return buffer;
    },
  });
  return true;
}
