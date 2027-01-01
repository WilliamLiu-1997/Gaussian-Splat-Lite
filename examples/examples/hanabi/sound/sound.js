import { duration, score } from "../show/score.js";
import {
  createSoundTimeline,
  distanceTo,
  withReflections,
} from "./acoustics.js";
import { longestVoice, soundScore } from "./sound-score.js";
import { sampleRate, takes } from "./takes.js";

// The atlas stores planar stereo only for aerial reports. Read its PCM16
// frames directly to preserve inter-channel timing at 44.1 and 48 kHz and
// avoid decoding a second full copy of the bank at device sample rate.
export async function decodeTakes(context) {
  const response = await fetch(new URL("./hanabi.wav", import.meta.url), {
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error("Could not load firework sounds");
  const bytes = await response.arrayBuffer();
  const data = new DataView(bytes);
  if (
    bytes.byteLength < 44 ||
    data.getUint32(0) !== 0x52494646 ||
    data.getUint32(8) !== 0x57415645 ||
    data.getUint16(20, true) !== 1 ||
    data.getUint16(22, true) !== 1 ||
    data.getUint32(24, true) !== sampleRate ||
    data.getUint16(34, true) !== 16 ||
    data.getUint32(36) !== 0x64617461 ||
    data.getUint32(40, true) + 44 !== bytes.byteLength
  )
    throw new Error("Invalid firework sound bank");
  return Object.fromEntries(
    Object.entries(takes).map(([kind, clips]) => [
      kind,
      clips.map(([first, size, right]) => {
        const clip = context.createBuffer(
          right === undefined ? 1 : 2,
          size,
          sampleRate,
        );
        function fill(channel, start) {
          const dest = clip.getChannelData(channel);
          for (let i = 0; i < size; i++)
            dest[i] = data.getInt16(44 + 2 * (start + i), true) / 32768;
        }
        fill(0, first);
        if (right !== undefined) fill(1, right);
        return clip;
      }),
    ]),
  );
}

export function mixBus(context) {
  // Keep the crack of each break audible above the low roll of a volley.
  const tone = context.createBiquadFilter();
  tone.type = "highshelf";
  tone.frequency.value = 240;
  tone.gain.value = 3.5;

  // Leave the initial transients intact. A soft knee holds down volleys
  // and a final bounded curve catches coincident reports near the listener.
  const bus = context.createDynamicsCompressor();
  bus.threshold.value = -10;
  bus.knee.value = 10;
  bus.ratio.value = 3.5;
  bus.attack.value = 0.009;
  bus.release.value = 0.24;
  // A WaveShaper clamps its input at ±1. Leave headroom for simultaneous breaks.
  const trim = context.createGain();
  trim.gain.value = 0.4;
  const ceiling = context.createWaveShaper();
  ceiling.curve = Float32Array.from(
    { length: 2049 },
    (_, i) => 0.97 * Math.tanh(4.8 * (i / 1024 - 1)),
  );
  tone.connect(bus).connect(trim).connect(ceiling).connect(context.destination);
  return tone;
}

export function playSource(context, bus, bank, sound, camera, when, offset) {
  const buffer = bank[sound.kind][sound.take];
  const age = offset * sound.rate;
  if (age >= buffer.duration) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = sound.rate;
  const air = context.createBiquadFilter();
  air.type = "lowpass";
  air.Q.value = -3;
  const stereo = context.createStereoPanner();
  const volume = context.createGain();
  source.connect(air).connect(stereo).connect(volume).connect(bus);
  // Differentiate a fine shower, a secondary report and the shell itself.
  // Reuse the existing air filter. No extra nodes per grain in a finale.
  const fine =
    sound.kind === "rain" || sound.kind === "spark" || sound.kind === "split";
  const lift = sound.kind === "launch" || sound.kind === "chuff";
  const detail = fine ? 1 : lift ? 0.62 : sound.kind === "snap" ? 0.37 : 0;
  function position(initial = false) {
    const d = distanceTo(sound, camera.position);
    // First column of camera.matrixWorld points right, including after
    // orbiting behind the firing line or looking down on the shells.
    const p = camera.position,
      m = camera.matrixWorld.elements;
    const side =
      (sound.x - p.x) * m[0] + (sound.y - p.y) * m[1] + (sound.z - p.z) * m[2];
    const pan = Math.max(-1, Math.min(1, (1.48 * side) / Math.max(1, d)));
    // The final leg sets direction, but air loss spans the whole path.
    const path = d + (sound.via ?? 0);
    const limit = sound.via
      ? 760
      : sound.reflected
        ? 925
        : context.sampleRate * 0.46;
    // Keep the leading edge in the near field. In the distance the
    // individual pinpricks recede into a soft, continuous rustle.
    const range = Math.max(0, path - 220);
    const cutoff = Math.min(
      limit,
      10800 / (1 + 0.00255 * path + detail * 0.0008 * range),
    );
    // Web Audio pans stereo by adding one channel into the other. Account
    // for the coherent centre hit so the side shells don't jump in level.
    const scale =
      buffer.numberOfChannels === 2
        ? 1 / Math.sqrt(2 + 2 * Math.sin((Math.abs(pan) * Math.PI) / 2))
        : 1;
    const surface = sound.reflected ? Math.max(0, Math.min(1, p.y / 4)) : 1;
    const presence = (fine ? 1.4 : 1) / (1 + 0.00042 * range * detail);
    const gain =
      (0.96 * scale * surface * presence * sound.gain * 1000) /
      Math.max(460, path);
    if (initial) {
      stereo.pan.value = pan;
      air.frequency.value = cutoff;
      // A seek into a sounding tail should not produce a fresh attack.
      if (age > 0.008) {
        volume.gain.setValueAtTime(0, when);
        volume.gain.linearRampToValueAtTime(gain, when + 0.012);
      } else volume.gain.value = gain;
    } else {
      const now = context.currentTime;
      stereo.pan.setTargetAtTime(pan, now, 0.03);
      air.frequency.setTargetAtTime(cutoff, now, 0.04);
      volume.gain.setTargetAtTime(gain, now, 0.04);
    }
  }
  position(true);
  source.start(when, age);
  return {
    source,
    position,
    cancel() {
      const now = context.currentTime;
      if (when > now) source.stop(now);
      else {
        volume.gain.cancelScheduledValues(now);
        volume.gain.setTargetAtTime(0, now, 0.004);
        source.stop(now + 0.024);
      }
    },
  };
}

export function createSound() {
  let context, bus, bank, loading, timeline, camera, clock, ticker;
  let playing = false,
    state = "idle",
    attempt = 0,
    originalRoute;
  let lastX, lastY, lastZ;
  const active = new Set();
  function play(sound, at) {
    const start = at - clock;
    const now = context.currentTime;
    const voice = playSource(
      context,
      bus,
      bank,
      sound,
      camera,
      Math.max(now, start),
      Math.max(0, now - start),
    );
    if (!voice) return;
    active.add(voice);
    voice.source.onended = () => {
      voice.source.disconnect();
      active.delete(voice);
    };
  }
  function silence() {
    playing = false;
    clearInterval(ticker);
    timeline?.reset();
    for (const voice of active) voice.cancel();
    active.clear();
  }
  function schedule() {
    if (!playing || !bank || context.state !== "running") return;
    const p = camera.position;
    if (p.x !== lastX || p.y !== lastY || p.z !== lastZ) {
      for (const voice of active) voice.position();
      lastX = p.x;
      lastY = p.y;
      lastZ = p.z;
    }
    timeline.update(context.currentTime + clock);
  }

  // On iOS the ambient Web Audio route can follow the ringer switch.
  // Release the playback route when muted or waiting for user permission.
  function routeToMedia(active) {
    try {
      const session = navigator.audioSession;
      if (!session) return;
      if (active) {
        originalRoute ??= session.type;
        session.type = "playback";
      } else if (originalRoute != null) {
        if (session.type === "playback") session.type = originalRoute;
        originalRoute = undefined;
      }
    } catch {
      /* AudioSession is optional, including in embedded browsers. */
    }
  }

  function stop(next) {
    ++attempt;
    silence();
    routeToMedia(false);
    state = next;
  }

  async function enable({ automatic = false } = {}) {
    if (
      state === "loading" ||
      (state === "running" && context.state === "running")
    )
      return;
    const ticket = ++attempt;
    state = "loading";
    routeToMedia(true);
    try {
      if (!context || context.state === "closed") {
        context = new AudioContext({ latencyHint: "interactive" });
        bus = mixBus(context);
        context.onstatechange = () => {
          if (state !== "running" || context.state === "running") return;
          stop("interrupted");
        };
      }
      const ctx = context;
      // Wait for a user gesture if the browser blocks autoplay.
      if (automatic && ctx.state !== "running") return stop("blocked");
      // Resume and prime the context in the same gesture on iOS.
      let denied;
      ctx.resume().catch((error) => {
        denied = error;
      });
      const primer = ctx.createBufferSource();
      primer.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      primer.connect(ctx.destination);
      primer.onended = () => primer.disconnect();
      primer.start();
      loading ??= decodeTakes(ctx).catch((error) => {
        loading = null;
        throw error;
      });
      if (!timeline) {
        const sounds = withReflections(soundScore(score));
        timeline = createSoundTimeline(
          sounds,
          duration,
          longestVoice(sounds),
          play,
        );
      }

      // Some webviews leave resume() pending indefinitely or report
      // "running" with a frozen clock. Wait before scheduling sounds.
      const start = ctx.currentTime;
      const ticking = async () => {
        for (let i = 0; i < 50; i++) {
          if (ticket !== attempt) return;
          if (denied) throw denied;
          if (ctx.state === "running" && ctx.currentTime > start) return;
          await new Promise((done) => setTimeout(done, 40));
        }
        if (ticket !== attempt) return;
        // Discard a wedged audio device. The next tap creates a new one.
        ctx.onstatechange = null;
        ctx.close().catch(() => {});
        context = null;
        throw new Error("Audio did not start");
      };
      const [clips] = await Promise.all([loading, ticking()]);
      if (ticket !== attempt) return;
      if (ctx.state !== "running") return stop("interrupted");
      bank = clips;
      state = "running";
    } catch (error) {
      if (ticket !== attempt) return;
      console.warn("Firework audio unavailable", error);
      stop("failed");
    }
  }

  // Like Bubble Portals, unlock Web Audio without changing the Sound toggle.
  const events = new AbortController();
  function unlock() {
    if (!document.hidden && (state === "blocked" || state === "interrupted"))
      void enable();
  }
  for (const type of ["pointerdown", "keydown", "touchend"])
    window.addEventListener(type, unlock, {
      capture: true,
      signal: events.signal,
    });

  return {
    get state() {
      return state;
    },
    enable,
    mute() {
      stop("muted");
    },
    dispose() {
      events.abort();
      stop("muted");
      if (context) {
        context.onstatechange = null;
        void context.close();
      }
    },
    background() {
      if (state === "running" || state === "loading") stop("interrupted");
      else silence();
    },
    silence,
    sync(time, view) {
      if (state !== "running" || context.state !== "running") return;
      camera = view;
      clock = time - context.currentTime;
      if (!playing) {
        playing = true;
        // Keep short attacks sample-timed even between slow GPU frames.
        ticker = setInterval(schedule, 35);
        schedule();
      } else if (
        lastX !== view.position.x ||
        lastY !== view.position.y ||
        lastZ !== view.position.z
      ) {
        schedule();
      }
    },
  };
}
