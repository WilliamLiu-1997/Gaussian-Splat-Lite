// Queue the copy while the packed RGBA8 target is bound. Each outstanding
// pick owns its buffer, so the next draw can reuse the target immediately.
export async function readWebGLPick(gl, width, height) {
  const bytes = new Uint8Array(width * height * 4);
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("Could not allocate a pick readback buffer");

  const pack = gl.PIXEL_PACK_BUFFER;
  function withBuffer(run) {
    const previous = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindBuffer(pack, buffer);
    try {
      run();
    } finally {
      gl.bindBuffer(pack, previous);
    }
  }

  let sync;
  try {
    withBuffer(() => {
      gl.bufferData(pack, bytes.byteLength, gl.STREAM_READ);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    });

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

    withBuffer(() => gl.getBufferSubData(pack, 0, bytes));
    return new DataView(bytes.buffer);
  } finally {
    if (sync) gl.deleteSync(sync);
    gl.deleteBuffer(buffer);
  }
}
