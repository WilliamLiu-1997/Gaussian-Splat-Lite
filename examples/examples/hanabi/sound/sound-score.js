import { flightPoint } from "../engine/ascent.js";
import { mounts, socketAt } from "../engine/launch-sites.js";
import { sweep } from "../fireworks/salvo.js";
import { gravity, stageWidth, unit } from "../show/metres.js";
import { sampleRate, takes } from "./takes.js";

const fract = (n) => n - Math.floor(n);
const span = stageWidth / 6;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
function scramble(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

// Scrubbing, waking the audio device and crossing the loop can all
// resume partway through a distant roll. Include pitch in the lookback.
export function longestVoice(sounds) {
  let seconds = 0;
  for (const { kind, take, rate } of sounds) {
    seconds = Math.max(seconds, takes[kind][take][1] / sampleRate / rate);
  }
  return seconds;
}

export function soundScore(score) {
  const sounds = [];
  for (const lane of score)
    for (const e of lane.events) {
      let ordinal = 0;
      // A cue owns a disjoint range of seeds. Adding a secondary report to
      // one shell cannot change the sound of any other shell.
      const voice = fract(0.618034 * e.kind + 0.414214 * e.variant);
      const level = Math.sqrt(e.exposure);
      function emit(kind, time, gain, rate, x = e.x, y = e.y, z = e.z) {
        if (kind === "launch" && !e.pattern.ground) {
          ({ x, y, z } = mounts.get(e));
        } else if (kind === "chuff" || (e.pattern.ground && y === 0)) {
          ({ x, y, z } = socketAt(x));
        }
        const seed = scramble(e.key * 128 + ordinal++);
        const pitch = 0.88 + 0.13 * voice + (0.11 * (seed & 65535)) / 65535;
        // A few grains stand out from each shower. Keep their level and
        // pitch independent of the fuse, including in a synchronous volley.
        const detail =
          kind === "rain" ||
          kind === "spark" ||
          kind === "split" ||
          kind === "snap" ||
          kind === "chuff";
        const variation = seed >>> 16;
        const weight = detail
          ? 0.57 + (0.62 * variation) / 65535
          : 0.87 + (0.26 * variation) / 65535;
        const detune = detail ? 0.88 + (0.21 * scramble(seed)) / 4294967296 : 1;
        sounds.push({
          at: e.at + time,
          x,
          y,
          z,
          kind,
          seed,
          cue: e,
          gain: gain * level * weight,
          rate: clamp(rate * pitch * detune, 0.75, 1.38),
        });
      }
      if (e.pattern.ground) battery(e, emit);
      else shell(e, emit);
    }
  sounds.sort((a, b) => a.at - b.at || a.seed - b.seed);
  // Pick each take once per shuffled deck. Keep recently fired takes at
  // the back across deck boundaries, including in a tight simultaneous row.
  const decks = {};
  for (const sound of sounds) {
    const { at } = sound;
    const n = takes[sound.kind].length;
    decks[sound.kind] ??= { choices: [], last: [], rank: 0 };
    const deck = decks[sound.kind];
    if (!deck.choices.length) {
      deck.choices = Array.from({ length: n }, (_, i) => i);
    }
    // A dense volley can consume an entire deck in a second. Favour
    // a different pitch if every suitable take has just been heard.
    let best = -Infinity,
      index = 0;
    for (let i = 0; i < deck.choices.length; i++) {
      const take = deck.choices[i],
        last = deck.last[take];
      let weight = scramble(sound.seed + i) / 4294967296;
      if (last && deck.rank - last.rank <= Math.floor(n / 2)) weight -= 8;
      if (last && at - last.at < 1) {
        weight -= 1.5;
        if (Math.abs(last.rate - sound.rate) < 0.08) weight -= 2;
      }
      if (weight > best) {
        best = weight;
        index = i;
      }
    }
    [sound.take] = deck.choices.splice(index, 1);
    // Six simultaneous senrin or a rapid battery can exhaust a deck.
    // Separate near-unison repeats even if no unused take is left.
    const prev = deck.last[sound.take];
    if (
      prev &&
      at - prev.at < 0.65 &&
      Math.abs(prev.rate - sound.rate) < 0.07
    ) {
      const step = 0.075 + (0.035 * scramble(sound.seed)) / 4294967296;
      const up =
        prev.rate - step < 0.75 ||
        (prev.rate + step <= 1.38 && sound.rate > prev.rate);
      sound.rate = prev.rate + (up ? step : -step);
    }
    deck.last[sound.take] = { rank: deck.rank++, rate: sound.rate, at };
  }
  return sounds;
}

// Position the ornaments on the same rising arc as the carrier in stars.js.
function ascent(e, emit, phase, kind, gain, rate) {
  const { x, y, z } = flightPoint(e, phase);
  emit(kind, (phase - 1) * e.launch, gain, rate, x, y, z);
}

function shell(e, emit) {
  const { name, variant: v, r, key, pattern } = e;
  const size = clamp((r - 40) / 175, 0, 1);
  // Few large stars give a rounder report than a fine spray of the same size.
  const density = clamp(Math.log2(pattern.stars / 450), -2, 2);
  const liftPitch = 1.17 - 0.36 * size;
  const pitch = liftPitch + 0.034 * density;
  const level = 0.49 + 0.63 * size;
  const soft =
    name === "banrai" ||
    name === "senrin" ||
    name === "kasumi" ||
    name === "ukimoyo" ||
    (name === "strobe" && v === 3);
  emit("launch", -e.launch, 0.144 + 0.163 * size, liftPitch);
  if (name === "nobori") {
    for (let i = 0; i < 3; i++) {
      ascent(
        e,
        emit,
        0.19 + 0.214 * i + 0.012 * i * i,
        ["snap", "sweep", "spark", "pop"][v],
        0.22,
        1.18 - 0.08 * i,
      );
    }
  } else if (pattern.silverTrace || e.opening || r >= 175) {
    ascent(e, emit, 0.12, "sweep", 0.17, 0.91);
    if (pattern.silverTrace) ascent(e, emit, 0.44, "spark", 0.14, 1.11);
  }
  // Ease the recorded level difference between medium and large shells.
  const large = r >= 113;
  const trim = (large ? -1.65 : 1.65) * clamp(1 - Math.abs(r - 113) / 32, 0, 1);
  emit(
    large ? "boom" : "pop",
    0,
    level * 10 ** (trim / 20) * (soft ? 0.49 : 1),
    pitch,
  );

  // Place individual sounds on the spreading shell.
  const scatter = (kind, n, start, end, strength, rate = 1) => {
    // Avoid identical offsets and pan for a split and its trailing sparks.
    const base =
      key * 257 + (kind === "rain" ? 163 : kind === "spark" ? 97 : 0);
    for (let i = 0; i < n; i++) {
      const random = scramble(base + i) / 4294967296;
      const age = start + ((end - start) * (i + random)) / n;
      const d = e.r * (1 - Math.exp(-e.drag * age)) * (0.64 + 0.31 * random);
      const yaw = key + i * 2.399963 + random;
      const depth = 1.8 * fract(0.754878 * i + 0.0137 * key) - 0.9;
      const face = d * Math.sqrt(1 - depth * depth);
      emit(
        kind,
        age,
        strength,
        rate,
        e.x + face * Math.cos(yaw),
        Math.max(0, e.y + face * Math.sin(yaw) - 3.3 * age * age),
        e.z + d * depth,
      );
    }
  };
  switch (name) {
    case "senrin":
    case "banrai":
      daughters(e, emit);
      break;
    case "peony":
    case "botan":
    case "dahlia":
    case "frostPearls":
      // Dry pearl breaks have very little residual hiss.
      if (name === "peony" && v === 2) emit("split", 0.105, 0.19, 1.23);
      if (name === "dahlia" && v === 1) emit("pop", 0.32, 0.17, 1.18);
      if (v === 3) scatter("sweep", 2, 0.13, 0.88, 0.095);
      break;
    case "willow":
    case "kamuro":
    case "shidare":
    case "horseTail":
    case "diadem":
    case "brocade":
    case "silkShower":
    case "wabi":
      emit("hiss", 0.15, 0.23, 0.85);
      if (name === "brocade" || v === 3) {
        scatter(
          "rain",
          e.pendant ? 2 : 1,
          0.76,
          Math.max(1.2, pattern.life - 1.84),
          0.14,
          0.94,
        );
      } else
        scatter(
          "hiss",
          e.pendant ? 4 : 2,
          0.75,
          pattern.life - 0.83,
          0.13,
          0.87 + 0.07 * v,
        );
      break;
    case "strobe":
    case "kirameki":
    case "fireflies":
    case "spangle":
      // Optical flares have a much quieter trail than crackling stars.
      scatter(
        "spark",
        2,
        v === 3 ? 0.94 : 0.45,
        pattern.life - 0.92,
        0.085,
        1.02 + 0.035 * v,
      );
      break;
    case "crossette":
      scatter("split", [4, 7, 5, 3][v], 0.74, v === 3 ? 1.64 : 1.06, 0.13, 1.1);
      break;
    case "crackle":
      // Match the carrier fuse window in crackle.js. Finer grains thin
      // out after the peaks, at separate positions across the shell.
      scatter("split", [6, 8, 5, 7][v], 0.65, 1.69, 0.17, 1.06);
      scatter("rain", v === 2 ? 3 : 2, 0.71, 1.19, 0.26, 0.96 + 0.04 * v);
      break;
    case "fragments": {
      // Fork first, then shed grains 0.26–0.73 s later (fragments.js).
      const fork = [0.53, 0.62, 0.48, 0.28][v];
      scatter("split", 5, fork, fork + 0.52, 0.17, 1.06);
      scatter("spark", 2, fork + 0.32, fork + 0.85, 0.16, 1.02);
      if (v === 1 || v === 2)
        scatter("rain", 1, fork + 0.42, fork + 0.72, 0.19, 1.14);
      break;
    }
    case "hachi":
    case "kasumi":
    case "ukimoyo":
    case "pistils":
      if (name === "pistils" && v !== 2) {
        emit("sweep", 0.12, 0.11, 1.06);
      } else {
        const split =
          name === "ukimoyo" ? 1.43 : name === "kasumi" ? 0.87 : 0.58;
        scatter("split", 7, split, split + (v === 3 ? 1.12 : 0.54), 0.17, 1.19);
      }
      break;
    case "jikansa":
    case "ghost":
      if (name === "ghost") scatter("sweep", 2, 0.68, 1.77, 0.12);
      else if (v === 3) emit("pop", 1.06, 0.23, 1.22);
      else if (v === 0) {
        emit("snap", 0.42, 0.18, 1.08);
        emit("snap", 0.84, 0.15, 1.21);
      } else scatter("split", 4, 0.12, 1.43, 0.09, 1.21);
      break;
    case "bees":
    case "fish":
    case "bunpo":
    case "goGetter":
    case "farfalle":
    case "tourbillon":
    case "portLights":
      if (name === "portLights" && v === 1) {
        scatter("spark", 2, 0.52, 1.31, 0.12);
        break;
      }
      // Keep the whistles sparse, especially when the low banks fire together.
      if (
        name === "portLights" ||
        name === "goGetter" ||
        (v === 2 && key % 3 === 1)
      )
        scatter(
          name === "bees" || v === 3 ? "fallWhistle" : "whistle",
          1,
          0.37,
          0.71,
          name === "portLights" ? 0.24 : 0.13,
          0.91 + 0.1 * v,
        );
      scatter("sweep", 2, 0.34, 0.93, 0.14, 1.16);
      break;
    case "silverBouquets":
    case "silverComets":
    case "ryusei":
    case "harbourColours":
    case "harbour":
    case "afterglow":
      scatter("spark", 2, 0.56, 1.19, 0.17, 0.98 + 0.06 * v);
      if (name === "silverComets" || v === 1)
        scatter("split", 4, 0.64, 1.25, 0.14);
      break;
    case "competition":
    case "yaeshin":
    case "chrysanthemum":
    case "nobori":
    case "henka":
      emit("sweep", 0.09, 0.19, pitch);
      if (name === "competition" && v === 2)
        scatter("split", 9, 1.1, 2.39, 0.16);
      else if (name === "chrysanthemum" && v === 2) {
        for (let i = 1; i <= 3; i++)
          emit("snap", i * 0.27, 0.12 + i * 0.025, 1.21 - i * 0.09);
      } else scatter("spark", 1, 0.64, 1.53, 0.13, 1.12);
      break;
    case "palm":
    case "happo":
    case "spider":
    case "nautical":
    case "parasol":
    case "jadeCanopy":
      emit("sweep", 0.055, 0.14 + size * 0.11, 1.15 - 0.08 * v);
      if (name === "parasol" && v === 0) scatter("split", 6, 0.8, 1.88, 0.15);
      else if (v === 3 || name === "jadeCanopy")
        scatter("hiss", 1, 0.59, 1.24, 0.13);
      break;
    case "falling":
    case "zanko":
    case "tsuyu":
    case "rubyBrocade":
      scatter(
        v === 3 || name === "rubyBrocade" ? "spark" : "hiss",
        1,
        0.52,
        1.35,
        0.11,
        0.93,
      );
      break;
  }
}

// Match the carrier index, fuse and direction in senrin.js and banrai.js.
// These reports are emitted at the split point, well away from the centre.
function daughters(e, emit) {
  const { key, variant: v } = e;
  const thunder = e.name === "banrai";
  const count = thunder ? 22 : 21;
  const f32 = Math.fround;
  for (let i = 0; i < count; i++) {
    const angle = f32(f32(i * f32(thunder ? 2.399963 : 2.39996)) + key);
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    const depth = (2 * i + 1) / count - 1;
    const radius = Math.sqrt(1 - depth * depth);
    let x = radius * cos,
      y = radius * sin,
      z = depth,
      delay = 0;
    let speed, age;
    if (thunder) {
      age = 0.655 + 0.065 * fract(0.56984 * i + 0.081 * key);
      speed = 0.76 + 0.12 * fract(0.754878 * i + 0.013 * key);
      if (v === 1) {
        const axis = (i % 3) * 2.094395 + 0.43;
        x = 0.39 * x + 0.68 * Math.cos(axis);
        y = 0.39 * y + 0.68 * Math.sin(axis);
        z = 0.39 * z + 0.68 * 0.57 * Math.cos(axis);
      } else if (v === 2) {
        x = 1.16 * depth;
        y = 0.55 * depth + 0.33 * sin;
        z = 0.52 * depth + 0.39 * cos;
        delay = 0.17 * (1 + depth);
      } else if (v === 3) speed = i < 5 ? 0.063 : 0.95;
    } else {
      age = 0.67 + 0.32 * fract(f32(f32(143.17) * f32(sin)));
      speed = 0.71 + 0.14 * fract(0.754878 * i + 0.0137 * key);
      if (v === 1) {
        x = cos;
        y = 0.91 * sin;
        z = 0.41 * sin + depth * 0.21;
        speed = 0.88;
        delay = 0.37 * fract(angle * 0.159155);
      } else if (v === 2) {
        const wing = (i % 2) * 2 - 1;
        x = 0.52 * wing + 0.47 * x;
        y = 0.22 * wing + 0.47 * y;
        z *= 0.47;
        delay = 0.23 * (wing + 1);
      } else if (v === 3) delay = 0.59 * (1 - y);
    }
    const distance = e.r * speed * (1 - Math.exp(-age * e.drag));
    const drag = 1.08 / (0.24 + e.pattern.gravity ** 2);
    const drop = (gravity * (age - (1 - Math.exp(-drag * age)) / drag)) / drag;
    emit(
      "snap",
      delay + age,
      thunder ? 0.22 : 0.14,
      thunder ? 0.9 : 1.1,
      e.x + x * distance,
      e.y + y * distance - drop,
      e.z + z * distance,
    );
  }
}

// A sweep represents a compact cluster of neighbouring comets. Preserve
// the fuse differences across the firing line, even within one ground cue.
function battery(e, emit) {
  const { variant: v, key } = e;
  const station = Math.round(e.x / (span * 0.978) + 2.5);
  const axis = station - 2.5;
  const edge = Math.abs(axis);
  const wing = Math.sign(axis);
  const ground = (age, gain = 0.22, rate = 1, x = e.x) =>
    emit("launch", age, gain, rate, x, 0, e.launchZ);
  switch (e.name) {
    case "fan":
    case "crossfire":
    case "lattice":
    case "arch":
    case "karakusa":
    case "goldPlume": {
      const delay = {
        fan: [0, 0, 0, 0],
        crossfire: [0, 0, 0.01, 0],
        lattice: [0, 0, 0, 0],
        arch: [0.18 * edge, 0, 0, 1.31 * (1 - edge / 3)],
        karakusa: [0.22 * (edge - 0.5), 0.07 * edge, 0, 0.127 * station],
        goldPlume: [0.096 * station, 0.13 * edge, 0, 0.26 * (2.5 - edge)],
      }[e.name][v];
      const spanTime = {
        fan: [0.91, 1.075, 0.95, 0.45],
        crossfire: [1.16, 0.31, 1.4, 1.28],
        lattice: [1.2, 0.8, 1.025, 0.57],
        arch: [0.14, 0.31, 0.83, 0.37],
        karakusa: [0.72, 0.9, 0.9, 0.55],
        goldPlume: [0.54, 0.68, 0.86, 0.47],
      }[e.name][v];
      const side = v === 3 ? -wing : 1 - 2 * (station % 2);
      const x =
        e.name === "goldPlume"
          ? e.x - side * span * (v === 3 ? 0.28 : 0.49)
          : e.x;
      ground(delay, 0.18, 1.22, x);
      emit("sweep", delay + 0.05, 0.22, 0.94 + 0.08 * v, x);
      emit(
        e.name === "karakusa" ? "spark" : "sweep",
        delay + spanTime,
        0.17,
        1.13,
        e.name === "goldPlume" && (v === 1 || v === 2) ? 2 * e.x - x : x,
      );
      break;
    }
    case "mine": {
      const pulses = [[0, 0.74, 1.48], [0, 0.89], [0], [0, 0.85]][v];
      for (const age of pulses) ground(age, 0.25, 1.08);
      emit(v === 3 ? "spark" : "hiss", 0.13, 0.25, v === 2 ? 0.82 : 1.06);
      break;
    }
    case "fountain":
    case "wheel":
    case "waterfall": {
      const curtain = e.name === "waterfall";
      const wheel = e.name === "wheel" && v !== 3;
      const top = curtain
        ? [22.5, 26 - 14 * (edge / 3) ** 2, 20, 21][v]
        : wheel
          ? 4.2 + Math.min(0.49 * span, 0.62 * e.r) / unit
          : 0;
      const flight = curtain
        ? v === 0
          ? 0.8075
          : 0.43 + 0.016 * top
        : wheel
          ? 0.38 + 0.014 * (top - 4.2)
          : 0;
      const delay = curtain ? [0, (0.58 * edge) / 3, 0.21, 0.23][v] : 0;
      ground(delay, 0.12, 1.18);
      emit("hiss", delay + flight, 0.22, 0.84 + 0.035 * v, e.x, unit * top);
      emit(
        "spark",
        delay + flight + 0.48 + 0.58 * fract(0.6197 * key),
        0.14,
        0.89 + 0.08 * v,
        e.x,
        unit * top * 0.73,
      );
      break;
    }
    case "zipper":
    case "wave":
    case "relay": {
      for (let i = 0; i < 2; i++) {
        const offset = 0.5 * i - 0.25;
        const along = axis + offset,
          travel = (along + 3) / 6;
        let age;
        if (e.name === "wave") {
          age = [
            0.305 * (3 + along),
            0.65 * (3 - Math.abs(along)),
            0.81 * (offset + 0.5) + 0.33 * edge,
            0.56 + 0.53 * Math.cos(along * 4.18879) * (2 * i - 1) + 0.73 * i,
          ][v];
        } else if (e.name === "zipper") {
          age = [
            1.95 * travel,
            3.48 * Math.min(travel, 1 - travel),
            3.56 * Math.abs(travel - 0.5),
            1.87 * (i ? 1 - travel : travel),
          ][v];
        } else {
          age = [
            0.49 * (3 - Math.abs(along)),
            0.26 * (3 + along),
            0.255 * (3 + along * (1 - 2 * i)),
            0.42 * Math.abs(along) + 0.125,
          ][v];
          emit("split", age + 0.63, 0.15, 1.19, span * along, 76);
        }
        emit("sweep", age, 0.23, 1.05 + 0.12 * i, span * along);
      }
      break;
    }
    case "salvo": {
      for (let i = 0; i < 2; i++) {
        const odd = station % 2;
        const age = [
          0.39 * odd + i * (0.96 - 0.38 * odd),
          0.16 * (edge - 0.5) + 0.72 * i,
          0.22 * (2.5 - edge) + 0.68 * i,
          sweep.step * (i ? 5 - station : station) + sweep.turn * i,
        ][v];
        const rankStep = [0.15, 0.138, 0.13, sweep.rank][v];
        for (let j = 0; j < 4; j++) {
          const delay =
            age +
            j * rankStep +
            0.044 * fract(0.75488 * (4 * i + j) + 0.029 * key);
          emit("chuff", delay, 0.13, 1.08 - 0.041 * j, e.x, 0, e.launchZ);
        }
        emit("sweep", age + 0.04, 0.17, 1.18);
      }
      break;
    }
    case "roman": {
      const delay = [
        0.061 * station,
        0.135 * edge,
        0.11 * (2.5 - edge),
        0.16 * (wing + 1),
      ][v];
      for (let i = 0; i < 6; i++) {
        const age = delay + i * [0.32, 0.29, 0.31, 0.3][v];
        emit(
          "chuff",
          age + 0.043 * fract(0.067 * key + 0.754878 * 3 * i),
          0.18,
          1.03,
          e.x,
          0,
          e.launchZ,
        );
      }
      break;
    }
    case "bouquet": {
      for (let i = 0; i < 3; i++) {
        const seed = fract(key * 0.0137 + 0.75488 * i);
        const centre = i === 1 ? 1 : 0;
        const delay =
          [
            0.18 * (edge - 0.5) + 0.31 * centre,
            0.14 * station + 0.175 * i,
            (2.5 - edge) * 0.23 + 0.38 * (1 - centre),
            0.37 * i + 0.18 * (edge - 0.5),
          ][v] +
          0.09 * seed;
        const top =
          [
            16 + 6 * centre,
            27 + 2.5 * (i - 1),
            19 + 4.6 * centre,
            13.5 + 6.1 * i,
          ][v] +
          2.6 * (seed - 0.5);
        const lean =
          [7.7, 6.3, 7.9, 5.2 * wing][v] * (i - 1) + 1.4 * (seed - 0.5);
        ground(delay, 0.14, 1.17);
        emit(
          v === 3 ? "spark" : "pop",
          delay + 0.46 + 0.016 * top,
          0.16,
          1.22,
          e.x + lean * unit,
          top * unit,
          e.z + unit * (3.6 * (seed - 0.5) - 3.7 * centre),
        );
      }
      break;
    }
    case "skipper": {
      for (let i = 0; i < 4; i++) {
        const delay =
          [
            0.164 * i + 0.19 * (2.5 - edge),
            0.22 * i + 0.047 * station,
            0.34 * Math.floor(i / 2) + 0.2 * (edge - 0.5),
            0.08 * i,
          ][v] +
          0.049 * fract(0.053 * key + 0.754878 * i);
        const top = [
          8 + 1.4 * i,
          13 - 6 * (i % 2),
          6 + 10.6 * (i % 2),
          14 - 2.7 * i,
        ][v];
        const side = v === 3 ? 1 : v === 1 && i % 2 ? wing : -wing;
        emit(
          "sweep",
          delay + 0.31 + 0.013 * top,
          0.13,
          1.02 + 0.06 * i,
          e.x + side * 29 * 0.078 * unit,
          top * unit,
          e.z + unit * (1.4 * i - 2),
        );
        if (i === 0) ground(delay, 0.16, 1.19);
      }
      break;
    }
    case "pillar": {
      for (const i of [0, 3, 6, 9, 11]) {
        const level = i / 11,
          step = Math.floor(i / 3);
        const fuse = fract(0.071 * key + 0.56984 * i);
        const delay =
          [
            0.65 * level + 0.074 * station,
            0.24 * (3 - step) + 0.05 * i,
            0.18 * edge + 0.41 * level,
            0.18 * (2.5 - edge) + 0.059 * i,
          ][v] +
          0.053 * fuse;
        const top =
          [
            5 + 22 * level,
            7 + 6.4 * step,
            5 + 22 * level,
            i < 4 ? 5 + i * 4.2 : 22 + 2.7 * level,
          ][v] +
          1.9 * (fuse - 0.5);
        const lean = v === 2 ? (1 - 2 * (i % 2)) * (1.8 + 4.4 * level) : 0;
        if (i === 0) ground(delay, 0.17, 1.15);
        emit(
          "split",
          delay + 0.32 + 0.022 * top,
          0.15,
          1.22 - level * 0.2,
          e.x + unit * lean,
          unit * top,
          e.z + unit * 1.4 * Math.sin(i),
        );
      }
      break;
    }
  }
}
