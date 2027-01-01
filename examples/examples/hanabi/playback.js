import { duration } from "./show/score.js";
import { createSound } from "./sound/sound.js";

export function createPlayback(params, invalidate) {
  const play = document.querySelector("#play");
  const icon = play.querySelector("path");
  const pauseIcon = icon.getAttribute("d");
  const timeline = document.querySelector("#timeline");
  const clock = document.querySelector("#clock");
  const sound = document.querySelector("#sound");
  const status = document.querySelector('output[for="sound"]');
  const audio = createSound();

  function applySound() {
    status.value = sound.checked ? "On" : "Off";
    if (sound.checked) void audio.enable();
    else audio.mute();
  }

  const start = Number(params.get("t"));
  let elapsed = Number.isFinite(start) && start > 0 ? start % duration : 0;
  let paused = params.get("paused") === "1";
  let scrubbing = false;
  let previous;
  let shown = -1;

  function progress() {
    const time = elapsed % duration;
    timeline.valueAsNumber = time;
    const second = Math.floor(time);
    if (second === shown) return;
    shown = second;
    const stamp = `${Math.floor(second / 60)}:${String(second % 60).padStart(2, "0")}`;
    clock.textContent = `${stamp} / 10:00`;
    timeline.setAttribute("aria-valuetext", stamp);
  }

  function suspend() {
    previous = undefined;
    audio.silence();
  }

  function setPaused(value) {
    paused = value;
    suspend();
    play.title = paused ? "Play" : "Pause";
    play.setAttribute("aria-label", play.title);
    icon.setAttribute("d", paused ? "M6 4v16l14-8z" : pauseIcon);
    invalidate();
  }

  function release() {
    if (!scrubbing) return;
    scrubbing = false;
    previous = undefined;
    invalidate();
  }

  timeline.addEventListener("pointerdown", () => {
    scrubbing = true;
    suspend();
  });
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  timeline.addEventListener("input", () => {
    suspend();
    const time = timeline.valueAsNumber;
    elapsed = time === 0 ? 0 : elapsed - (elapsed % duration) + time;
    progress();
    invalidate();
  });
  play.addEventListener("click", () => setPaused(!paused));
  sound.addEventListener("change", applySound);

  function resume() {
    previous = undefined;
    if (
      sound.checked &&
      (audio.state === "idle" || audio.state === "interrupted")
    )
      void audio.enable({ automatic: true });
    invalidate();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) audio.background();
    else resume();
  });
  window.addEventListener("pageshow", resume);
  window.addEventListener("pagehide", audio.background);
  setPaused(paused);
  progress();
  if (!document.hidden) resume();

  return {
    get playing() {
      return !paused && !scrubbing;
    },
    get time() {
      return elapsed % duration;
    },
    get firstLap() {
      return elapsed < duration;
    },
    tick(now, camera) {
      if (!this.playing) return;
      if (previous !== undefined) elapsed += Math.max(0, now - previous) / 1000;
      previous = now;
      progress();
      audio.sync(elapsed, camera);
    },
    suspend,
    reset() {
      elapsed = 0;
      sound.checked = sound.defaultChecked;
      applySound();
      setPaused(false);
      progress();
    },
    dispose: audio.dispose,
  };
}
