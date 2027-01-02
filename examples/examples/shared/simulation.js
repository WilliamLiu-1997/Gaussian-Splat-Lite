// A generator owns its buffers until the one transfer back to the scene.
// Keep new Worker(new URL(...)) at each call site so Vite can bundle it.
export async function generate(worker, input) {
  let cancel;
  try {
    return await new Promise((resolve, reject) => {
      cancel = (event) => {
        if (!event.persisted)
          reject(new DOMException("Page closed", "AbortError"));
      };
      window.addEventListener("pagehide", cancel);
      worker.onmessage = ({ data }) =>
        data instanceof Error ? reject(data) : resolve(data);
      worker.onerror = (event) => reject(new Error(event.message));
      worker.onmessageerror = () =>
        reject(new Error("Could not read generated splats"));
      worker.postMessage(input);
    });
  } finally {
    window.removeEventListener("pagehide", cancel);
    worker.terminate();
  }
}

// The renderer owns the gate. A delayed callback and the animation loop
// share a clock, and only an admitted frame advances the simulation.
export function startFrames(
  active,
  { update, stats, continuous = () => true, maxDelta = 0.05 },
) {
  let previous = performance.now();
  let stopped = false;

  function frame() {
    if (stopped || document.hidden) return;
    const now = performance.now();
    active.controls?.update(now);
    const ready = active.canDraw(frame, continuous());
    if (ready) {
      const dt = Math.min(maxDelta, (now - previous) / 1000);
      previous = now;
      update(dt, now);
    }
    stats?.update(now, ready);
  }

  active.renderer.setAnimationLoop(frame);
  return () => {
    stopped = true;
    active.renderer.setAnimationLoop(null);
  };
}
