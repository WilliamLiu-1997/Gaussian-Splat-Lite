// Small Web Audio building blocks. Times are context seconds, levels linear gain.

export function setParam(param, value, time, smoothing = 0.015) {
  param.setTargetAtTime(value, time, smoothing);
}

export function setPosition(target, { x, y, z }, time) {
  if (target.positionX) {
    setParam(target.positionX, x, time);
    setParam(target.positionY, y, time);
    setParam(target.positionZ, z, time);
  } else target.setPosition(x, y, z);
}

// Route the sound through its envelope and return the source's stop time.
function envelope(output, destination, time, peak, attack, decay) {
  const gain = new GainNode(output.context, { gain: 0 });
  const param = gain.gain;
  const end = time + attack + decay;
  param.setValueAtTime(0.0001, time);
  param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), time + attack);
  param.exponentialRampToValueAtTime(0.0001, end);
  output.connect(gain).connect(destination);
  return end + 0.05;
}

/** One enveloped oscillator, optionally gliding from `frequency` to `to`. */
export function tone(
  out,
  destination,
  time,
  { frequency, to, glide = 0.1, peak, attack = 0.005, decay },
) {
  const { context } = out;
  const oscillator = new OscillatorNode(context, { frequency });
  if (to) {
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(to, time + glide);
  }
  const stopTime = envelope(oscillator, destination, time, peak, attack, decay);
  oscillator.start(time);
  oscillator.stop(stopTime);
  return oscillator;
}

/** A small bell: a sine and two quieter inharmonic partials that die away sooner. */
export function bell(out, destination, time, { frequency, peak, decay }) {
  tone(out, destination, time, { frequency, peak, attack: 0.003, decay });
  tone(out, destination, time, {
    frequency: frequency * 2.76,
    peak: peak * 0.3,
    attack: 0.002,
    decay: decay * 0.45,
  });
  tone(out, destination, time, {
    frequency: frequency * 5.4,
    peak: peak * 0.12,
    attack: 0.002,
    decay: decay * 0.2,
  });
}

/** An enveloped burst of filtered noise, optionally sweeping the filter to `to`. */
export function noise(
  out,
  destination,
  time,
  {
    filter = "bandpass",
    frequency,
    to,
    glide = 0.1,
    Q = 1,
    peak,
    attack = 0.002,
    decay,
  },
) {
  const { context } = out;
  const source = new AudioBufferSourceNode(context, {
    buffer: out.noise,
    loop: true,
  });
  const shape = new BiquadFilterNode(context, { type: filter, frequency, Q });
  if (to) {
    shape.frequency.setValueAtTime(frequency, time);
    shape.frequency.exponentialRampToValueAtTime(to, time + glide);
  }
  source.connect(shape);
  const stopTime = envelope(shape, destination, time, peak, attack, decay);
  source.start(time, Math.random() * out.noise.duration);
  source.stop(stopTime);
}

/** How many events of a Poisson process with this mean fall in one frame. */
export function poisson(mean) {
  const limit = Math.exp(-mean);
  let count = 0;
  for (let p = Math.random(); p > limit; p *= Math.random()) count++;
  return count;
}
