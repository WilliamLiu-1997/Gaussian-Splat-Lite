import { Vector3 } from "three";
import { setParam, setPosition } from "./synth.js";

const forward = new Vector3();
const up = new Vector3();

// A diffuse room tail: decaying stereo noise that darkens as it fades.
function createImpulse(context, seconds) {
  const length = Math.round(seconds * context.sampleRate);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const blend = 0.15 + 0.8 * t;
      smooth += (Math.random() * 2 - 1 - smooth) * (1 - blend);
      data[i] = smooth * (1 - t) ** 2.5;
    }
  }
  return impulse;
}

function createNoise(context, seconds) {
  const length = Math.round(seconds * context.sampleRate);
  const noise = context.createBuffer(1, length, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/**
 * The page's sound output: a master switch, a limiter, a shared room reverb and a listener
 * that follows the camera. Browsers start audio only after a click or key press, so the
 * context resumes on the first one. Sounds go to `near` (dry, for the body), `placed`
 * (a short send, for sounds panned in 3D, so the room does not blur their direction) or
 * `magic` (with a long tail, for the crossing).
 */
export function createAudioOutput() {
  // Use media volume for effects on iOS, including when the ringer is muted.
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  const context = new AudioContext({ latencyHint: "interactive" });
  const master = context.createGain();
  const limiter = new DynamicsCompressorNode(context, {
    threshold: -8,
    knee: 6,
    ratio: 12,
    attack: 0.003,
    release: 0.2,
  });
  master.connect(limiter).connect(context.destination);
  const reverb = new ConvolverNode(context, {
    buffer: createImpulse(context, 2.6),
  });
  reverb.connect(master);

  function createBus(send, gain = 1) {
    const bus = new GainNode(context, { gain });
    bus.connect(master);
    bus.connect(new GainNode(context, { gain: send })).connect(reverb);
    return bus;
  }

  const events = new AbortController();
  let enabled = true;
  function sync() {
    if (enabled && !document.hidden) context.resume().catch(() => {});
    else context.suspend().catch(() => {});
  }
  for (const type of ["pointerdown", "keydown", "touchend"])
    window.addEventListener(type, sync, {
      capture: true,
      signal: events.signal,
    });
  document.addEventListener("visibilitychange", sync, {
    signal: events.signal,
  });

  return {
    context,
    noise: createNoise(context, 2),
    near: createBus(0.08, 0.15),
    placed: createBus(0.2),
    magic: createBus(0.5),
    /** Scheduling is skipped while suspended, or the sounds would pile up for the resume. */
    get running() {
      return enabled && context.state === "running";
    },
    setEnabled(value) {
      enabled = value;
      const gain = master.gain;
      gain.cancelScheduledValues(0);
      if (value) {
        gain.value = 1;
        sync();
      } else {
        // Fade before suspending, so the cut does not click.
        gain.setTargetAtTime(0, context.currentTime, 0.02);
        setTimeout(sync, 120);
      }
    },
    /** Moves the listener to the camera; call after its world matrix is updated. */
    follow(camera) {
      if (context.state !== "running") return;
      const time = context.currentTime;
      const { listener } = context;
      camera.getWorldDirection(forward);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      setPosition(listener, camera.position, time);
      if (listener.positionX) {
        setParam(listener.forwardX, forward.x, time);
        setParam(listener.forwardY, forward.y, time);
        setParam(listener.forwardZ, forward.z, time);
        setParam(listener.upX, up.x, time);
        setParam(listener.upY, up.y, time);
        setParam(listener.upZ, up.z, time);
      } else {
        listener.setOrientation(
          forward.x,
          forward.y,
          forward.z,
          up.x,
          up.y,
          up.z,
        );
      }
    },
    dispose() {
      events.abort();
      context.close().catch(() => {});
    },
  };
}
