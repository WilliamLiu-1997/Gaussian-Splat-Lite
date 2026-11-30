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

  // Three r187 checks backend data on first bind. Supply an unmapped buffer
  // then, so unused sort passes allocate nothing and Three owns disposal.
  let buffer;
  backend.set(attribute, {
    get buffer() {
      buffer ??= backend.device.createBuffer({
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
