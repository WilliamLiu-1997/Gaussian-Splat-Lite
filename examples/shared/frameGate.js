// Keep one GPU frame in flight and only the latest waiting draw.
export function createFrameGate(renderer, onFirstFrameComplete) {
  const gl = renderer.isWebGPURenderer
    ? (renderer.backend.gl ?? null)
    : renderer.getContext();
  let fence = null;
  let pending = false;
  let pendingFrame;
  let notifyFirstFrameComplete = onFirstFrameComplete;

  return {
    isReady(onReady) {
      if (gl) {
        if (gl.isContextLost()) return false;
        if (fence === null) return true;
        // The animation loop retries a busy fence on the next frame.
        if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
        gl.deleteSync(fence);
        fence = null;
        return true;
      }
      if (pending && onReady) pendingFrame = onReady;
      return !pending;
    },

    submitted() {
      if (gl) {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      } else {
        pending = true;
        renderer.backend.device.queue.onSubmittedWorkDone().then(
          () => {
            // Release before replay: the callback may submit the next frame.
            pending = false;
            const draw = pendingFrame;
            pendingFrame = undefined;
            // Give a newly attached WebGPU canvas another draw after its first
            // submission completes, before the viewer settles into idle mode.
            const notify = notifyFirstFrameComplete;
            notifyFirstFrameComplete = undefined;
            notify?.();
            draw?.();
          },
          (error) => {
            pending = false;
            pendingFrame = undefined;
            console.error("GPU frame completion failed", error);
          },
        );
      }
    },

    dispose() {
      pendingFrame = undefined;
      notifyFirstFrameComplete = undefined;
      if (fence !== null) gl.deleteSync(fence);
      fence = null;
    },
  };
}
