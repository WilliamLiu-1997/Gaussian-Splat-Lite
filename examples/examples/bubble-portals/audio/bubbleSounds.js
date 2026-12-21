import { bell, noise, poisson, setParam, setPosition, tone } from "./synth.js";

const root = 240;
const openingRatios = [2, 3, 4, 6, 8];
// Glitter: a major pentatonic over the root, two to four octaves up.
const sparkleRatios = [4, 4.5, 5, 6, 6.75, 8, 9, 10, 12, 13.5, 16, 18, 20];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function createPopBuffer(context) {
  const rate = context.sampleRate;
  const attack = 0.024;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.09), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    // A narrow pressure pulse followed by a broader rebound as the film retracts.
    const front = (t - attack) / 0.0045;
    const back = (t - attack - 0.006) / 0.006;
    const pulse =
      0.16 * Math.exp(-front * front) - 0.07 * Math.exp(-back * back);
    const phase = 2 * Math.PI * t;
    const ring = Math.sin(1250 * phase);
    const snap = Math.sin(3800 * phase) + 0.55 * Math.sin(5700 * phase);
    const envelope =
      t < attack
        ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack)
        : Math.exp(-(((t - attack) / 0.015) ** 2));
    data[i] = pulse + envelope * (0.045 * ring + 0.082 * snap);
  }
  return buffer;
}

function createVoice(out, pair, time) {
  const { context } = out;
  const mix = new GainNode(context);
  // One spatial bus per end; an end in the other scan is muted.
  const ends = pair.ends.map((end) => {
    const gate = new GainNode(context, { gain: 0 });
    // Full level within a step of the film; then steeper than in nature, so a bubble
    // across the scan is barely there.
    const panner = new PannerNode(context, {
      panningModel: "HRTF",
      distanceModel: "exponential",
      refDistance: 1.6 * end.size,
      rolloffFactor: 1.8,
      maxDistance: 10000,
    });
    mix.connect(gate).connect(panner).connect(out.placed);
    return { end, gate, panner, heard: -1 };
  });
  const chimes = new GainNode(context);
  chimes.connect(mix);
  const particles = new GainNode(context);
  particles.connect(mix);

  return {
    mix,
    ends,
    chimes,
    particles,
    glitterStart: 0,
    nextParticle: 0,
    nextBloop: 0,
    lastTime: time,
    radius: pair.motion.radius,
    growing: false,
    // A bubble first heard after it opened skips the opening chime.
    bloomed: time - pair.born > 2.2,
    grounded: undefined,
    fallSpeed: 0,
    lastBoing: -1,
    popped: false,
  };
}

/**
 * The bubbles' sounds, read off the portal pairs each frame: a bloop for each pressure step
 * while it inflates, particle sounds that grow with the bubble,
 * a jelly boing when it lands, and a pop with droplets when it bursts.
 * Each end is placed in 3D. `cross()` is the rush through the film.
 */
export function createBubbleSounds(out) {
  const voices = new Map();
  const popBuffer = createPopBuffer(out.context);

  function bloop(voice, time, frequency, peak) {
    tone(out, voice.mix, time, {
      frequency,
      to: frequency * 2.3,
      glide: 0.045,
      peak,
      attack: 0.004,
      decay: 0.17,
    });
  }

  function scatterBells(destination, time, spacing = 1) {
    let delay = 0.025 + 0.035 * Math.random();
    while (delay < 1) {
      const side = new StereoPannerNode(out.context, {
        pan: (Math.random() - 0.5) * 1.2,
      });
      side.connect(destination);
      bell(out, side, time + delay, {
        frequency: root * pick([4, 6, 8, 12, 16]),
        peak: (0.02 + 0.014 * Math.random()) * Math.exp(-2 * delay),
        decay: 0.55 + 0.4 * Math.random(),
      });
      delay += spacing * (0.12 + 0.22 * Math.random() + 0.15 * delay);
    }
  }

  function boing(voice, time, impact) {
    const strength = Math.min(1, impact);
    const frequency = 150 + 40 * Math.random();
    const body = tone(out, voice.mix, time, {
      frequency,
      to: frequency * 0.82,
      glide: 0.3,
      peak: 0.05 + 0.13 * strength,
      attack: 0.006,
      decay: 0.38,
    });
    // The film wobbles like jelly: a vibrato that dies down.
    const { context } = out;
    const wobble = new OscillatorNode(context, { frequency: 9 });
    const depth = new GainNode(context, { gain: frequency * 0.12 * strength });
    depth.gain.setTargetAtTime(0, time, 0.12);
    wobble.connect(depth).connect(body.frequency);
    wobble.start(time);
    wobble.stop(time + 0.5);
    tone(out, voice.mix, time, {
      frequency: 85,
      to: 50,
      glide: 0.08,
      peak: 0.08 * strength,
      attack: 0.004,
      decay: 0.12,
    });
  }

  function pop(destination, time) {
    const burst = new AudioBufferSourceNode(out.context, { buffer: popBuffer });
    burst.connect(destination);
    burst.start(time);

    // Droplets scatter, most of them early.
    const drops = 10 + Math.floor(7 * Math.random());
    for (let i = 0; i < drops; i++) {
      const frequency = 2200 + 4500 * Math.random();
      tone(out, destination, time + 0.03 + 0.9 * Math.random() ** 1.8, {
        frequency,
        to: frequency * 0.85,
        glide: 0.04,
        peak: 0.02 + 0.05 * Math.random(),
        attack: 0.0015,
        decay: 0.03 + 0.07 * Math.random(),
      });
    }
    for (const [i, ratio] of [8, 6, 4, 3].entries())
      bell(out, destination, time + 0.08 + 0.07 * i, {
        frequency: root * ratio,
        peak: 0.03,
        decay: 0.9,
      });
  }

  function glitter(destination, time, age, dt, initialRate = 45) {
    const rate = initialRate * Math.exp(-age / 0.3);
    for (let i = poisson(rate * dt); i > 0; i--) {
      const frequency = root * pick(sparkleRatios);
      tone(out, destination, time + Math.random() * dt, {
        frequency,
        peak: (0.011 + 0.019 * Math.random()) / (1 + frequency / 4800),
        attack: 0.008 + 0.01 * Math.random(),
        decay: 0.06 + 0.065 * Math.random(),
      });
    }
  }

  function play(voice, pair, time, map) {
    const { motion } = pair;
    // Frame time, capped so a stalled frame does not fire a burst of glitter.
    const dt = Math.min(0.1, Math.max(0, time - voice.lastTime));
    voice.lastTime = time;

    // Read the motion's events first, so a muted stretch does not fire them late.
    const radius = motion.radius;
    const growth = dt === 0 ? 0 : (radius - voice.radius) / (dt * radius);
    voice.radius = radius;
    const step = !voice.growing && growth > 1.2;
    if (growth > 1.2) voice.growing = true;
    else if (growth < 0.3) voice.growing = false;
    const opening = !voice.bloomed && radius >= 0.9;
    if (opening) voice.bloomed = true;
    // Resting on the floor, the motion holds the bottom exactly at the floor point.
    const grounded = motion.offset.y === motion.radius;
    const landed = voice.grounded === false && grounded;
    voice.grounded = grounded;
    const impact = voice.fallSpeed;
    voice.fallSpeed = Math.max(0, -motion.velocity.y);
    const popped = time >= pair.popAt;
    const burst = popped && !voice.popped;
    voice.popped = popped;
    if (!out.running) return;

    const now = out.context.currentTime;
    for (const bus of voice.ends) {
      const heard = bus.end.map === map ? 1 : 0;
      if (heard !== bus.heard) setParam(bus.gate.gain, heard, now, 0.05);
      bus.heard = heard;
      setPosition(bus.panner, bus.end.center, now);
    }
    if (step) bloop(voice, now, 190 / Math.sqrt(radius), 0.24);
    if (opening && !popped) {
      for (const [i, ratio] of openingRatios.entries())
        bell(out, voice.chimes, now + 0.05 * i, {
          frequency: root * ratio,
          peak: 0.07,
          decay: 1.6,
        });
    }
    if (landed && impact > 0.08 && time - voice.lastBoing > 0.2) {
      voice.lastBoing = time;
      boing(voice, now, impact);
    }
    if (burst) {
      setParam(voice.chimes.gain, 0, now, 0.12);
      setParam(voice.particles.gain, 0, now, 0.06);
      pop(voice.mix, now);
    }

    if (popped) {
      glitter(voice.mix, now, time - pair.popAt, dt);
    } else {
      if (voice.bloomed && now >= voice.nextBloop) {
        // The first interval starts when the bubble opens.
        if (voice.nextBloop > 0) bloop(voice, now, 440, 0.09);
        voice.nextBloop = now + 1.4 + 1.2 * Math.random();
      }
      if (now >= voice.nextParticle) {
        voice.glitterStart = now;
        voice.nextParticle = now + 1.15 + 0.6 * Math.random();
        const level = 0.85 * Math.sqrt(Math.min(radius, 1));
        voice.particles.gain.setValueAtTime(level, now);
        scatterBells(voice.particles, now, 1.18);
      }
      glitter(voice.particles, now, now - voice.glitterStart, dt, 36);
    }
  }

  function release(voice) {
    const { context } = out;
    // Let the burst's droplets and bells ring out; a cleared bubble just fades.
    const fade = context.currentTime + (voice.popped ? 0.3 : 0);
    voice.mix.gain.setTargetAtTime(0, fade, 0.08);
  }

  return {
    /** Call once a frame after the portals update, with the scan the walker is in. */
    update(time, pairs, map) {
      for (const pair of pairs) {
        let voice = voices.get(pair);
        if (!voice) {
          voice = createVoice(out, pair, time);
          voices.set(pair, voice);
        }
        play(voice, pair, time, map);
      }
      for (const [pair, voice] of voices) {
        if (pairs.has(pair)) continue;
        release(voice);
        voices.delete(pair);
      }
    },
    cross() {
      if (!out.running) return;
      const { context } = out;
      const time = context.currentTime;
      tone(out, out.magic, time, {
        frequency: root * 0.75,
        to: root,
        glide: 0.16,
        peak: 0.045,
        attack: 0.04,
        decay: 0.38,
      });
      noise(out, out.magic, time, {
        frequency: 1050,
        to: 2100,
        glide: 0.22,
        Q: 0.8,
        peak: 0.055,
        attack: 0.035,
        decay: 0.34,
      });

      scatterBells(out.magic, time);
    },
    dispose() {
      voices.clear();
    },
  };
}
