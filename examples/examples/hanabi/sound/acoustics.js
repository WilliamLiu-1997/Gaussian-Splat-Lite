export function distanceTo(sound, listener) {
  const x = sound.x - listener.x,
    y = sound.y - listener.y,
    z = sound.z - listener.z;
  return Math.sqrt(x * x + y * y + z * z);
}

// These layers start with the burst. Path length only shapes the mix.
const banks = [
  { x: -330, y: 30, z: 730, strength: 0.115 },
  { x: 374, y: 47, z: 755, strength: 0.094 },
];

export function withReflections(sounds) {
  const paths = [];
  for (const sound of sounds) {
    paths.push(sound);
    if (sound.y > 0 && (sound.kind === "pop" || sound.kind === "boom")) {
      paths.push({
        ...sound,
        reflected: true,
        y: -sound.y,
        gain: sound.gain * 0.078,
      });
    }
    if (sound.kind === "boom") {
      banks.forEach((bank, i) => {
        const { x, y, z, strength } = bank;
        const via = distanceTo(sound, bank);
        // A different, softened response on each side of the same report.
        paths.push({
          ...sound,
          kind: "shore",
          take: sound.take * 2 + i,
          x,
          y,
          z,
          via,
          gain: sound.gain * strength,
        });
      });
    }
  }
  return paths;
}

// Schedule each cue once on the show clock, independently of camera motion.
export function createSoundTimeline(sounds, period, tail, play) {
  // A secondary effect at 601.05 belongs at 1.05 on every lap but the first.
  const cues = sounds
    .map((sound) => ({
      sound,
      phase: sound.at % period,
      first: Math.floor(sound.at / period),
    }))
    .sort((a, b) => a.phase - b.phase);
  let index,
    lap,
    through = null;

  function reset() {
    through = null;
  }

  function update(time) {
    if (!cues.length) return;
    if (through === null || time > through + tail) {
      // On a seek, resume any tails that are still audible.
      const from = Math.max(0, time - tail);
      lap = Math.floor(from / period);
      index = 0;
      let end = cues.length;
      while (index < end) {
        const mid = (index + end) >>> 1;
        if (cues[mid].phase + lap * period < from) index = mid + 1;
        else end = mid;
      }
      if (index === cues.length) {
        lap++;
        index = 0;
      }
    }
    // Queue ahead of long render frames. Web Audio starts each cue at its own timestamp.
    through = time + 0.17;
    while (cues[index].phase + lap * period <= through) {
      const { sound, phase, first } = cues[index++];
      if (lap >= first) play(sound, phase + lap * period);
      if (index === cues.length) {
        lap++;
        index = 0;
      }
    }
  }
  return { update, reset };
}
