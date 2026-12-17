import { PixelPackBuffer } from "../webgl/PixelPackBuffer.js";

// Queue the copy while the packed RGBA8 target is bound.
export async function readWebGLPick(pool, width, height) {
  const { gl, idle } = pool;
  const bytes = new Uint8Array(width * height * 4);
  const buffer = idle.pop() ?? new PixelPackBuffer(gl);
  let sync;
  let complete = false;
  try {
    buffer.queue(width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes.byteLength);
    sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) throw new Error("Could not fence pick readback");
    gl.flush();

    // Nested timers are clamped to 4 ms on longer GPU reads.
    let status;
    do {
      if (globalThis.scheduler?.postTask)
        await scheduler.postTask(() => {}, { delay: 1 });
      else await new Promise((resolve) => setTimeout(resolve, 1));
      status = gl.clientWaitSync(sync, 0, 0);
    } while (status === gl.TIMEOUT_EXPIRED);
    if (status === gl.WAIT_FAILED) throw new Error("Pick readback failed");

    buffer.read(bytes);
    complete = true;
    return new DataView(bytes.buffer);
  } finally {
    if (sync) gl.deleteSync(sync);
    if (complete && idle === pool.idle) idle.push(buffer);
    else buffer.dispose();
  }
}
