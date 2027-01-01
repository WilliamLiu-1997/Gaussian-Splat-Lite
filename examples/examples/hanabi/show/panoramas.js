// Times here are score slots, before the opening launch is added. Each
// formation moves existing breaks rather than duplicating their particles.
// Each ground battery keeps its site as the aerial rows open in depth.
function place(e, x, y, z, radius) {
  e.x = x;
  e.y = y;
  e.z = z;
  e.r = radius;
}

const across = [0, 1, 2, 3, 4, 5];
const returnSweep = [5, 4, 3, 2, 1, 0];
const inward = [0, 1, 2, 2, 1, 0];
const outward = [2, 1, 0, 0, 1, 2];
const double = [0, 1, 2, 0, 1, 2];

// A fan opens over time, while a mine ignites almost immediately. Lead
// each aerial wave by the actual travel of the effect underneath it.
const fronts = [
  // Slot, order, beat, reach. Never slide a continuous arch or a waterfall.
  [112, across, 0.18, 1.16],
  [116, returnSweep, 0.14, 1.09],
  [148, outward, 0.29, 1.18],
  [208, returnSweep, 0.175, 1.13],
  [248, double, 0.26, 1.19],
  [288, inward, 0.32, 1.19],
  // The step salutes at 336 and 480 already sweep 110 ms per station
  // each way. Keep the added rhythm below that interval even with jitter.
  [336, across, 0.03, 1.26],
  [344, outward, 0.27, 1.15],
  [348, inward, 0.19, 1.28],
  [352, returnSweep, 0.12, 1.16],
  [396, double, 0.36, 1.13],
  // Inward fans, an outward answer, then the built-in split zipper.
  [428, inward, 0.405, 1.3],
  [432, outward, 0.32, 1.24],
  [480, outward, 0.03, 1.21],
  [528, returnSweep, 0.14, 1.17],
  [572, outward, 0.21, 1.14],
  [576, across, 0.18, 1.24],
  [588, outward, 0.18, 1.19],
  [592, inward, 0.25, 1.38],
  [596, outward, 0.09, 1.45],
];

// Full-width passages. Low, close bursts alternate with higher ones
// behind them. The separation is the same from every camera.
const rows = [
  // Slot, order, beat, near height, far height, radius, three paired colours
  [112, across, 0.22, 33, 49, 18, ["snow", "pearl", "snow"]],
  [116, returnSweep, 0.18, 34, 48, 17, ["sakura", "fire", "sakura"]],
  [148, inward, 0.31, 32, 47, 16, ["nishiki", "silk", "moon"]],
  [208, across, 0.18, 35, 53, 19, ["moon", "pearl", "snow"]],
  [248, double, 0.32, 34, 51, 18, ["jade", "glass", "snow"]],
  [276, across, 0.195, 33, 52, 17, ["nishiki", "silk", "festival"]],
  [288, outward, 0.31, 32, 49, 15.8, ["scarlet", "fire", "scarlet"]],
  [336, across, 0.17, 33, 45, 18, ["ocean", "moon", "pearl"]],
  [340, inward, 0.26, 40, 55, 21, ["sakura", "festival", "silk"]],
  [344, outward, 0.25, 45, 57, 22, ["silk", "silk", "silk"]],
  [348, returnSweep, 0.13, 36, 48, 20, ["scarlet", "sakura", "pearl"]],
  [352, inward, 0.14, 37, 50, 20, ["silk", "silk", "pearl"]],
  [396, double, 0.29, 32, 47, 16, ["jade", "leaf", "ocean"]],
  [432, returnSweep, 0.205, 36, 50, 17, ["prism", "sakura", "rouge"]],
  [480, outward, 0.21, 33, 50, 19, ["scarlet", "pearl", "scarlet"]],
  [528, across, 0.16, 35, 49, 20, ["moon", "pearl", "pearl"]],
  [572, outward, 0.28, 39, 54, 19, ["silk", "amber", "festival"]],
  [576, returnSweep, 0.19, 33, 48, 16, ["fire", "scarlet", "sakura"]],
  [584, inward, 0.23, 38, 51, 17, ["silk", "nishiki", "silk"]],
  [588, outward, 0.17, 35, 49, 18, ["fire", "festival", "pearl"]],
  [592, inward, 0.12, 37, 52, 21, ["pearl", "pearl", "pearl"]],
  [596, outward, 0.07, 37, 50, 19, ["festival", "silk", "pearl"]],
];

// Final aerial exchanges, in pairs of six-second slots. The two sides
// trade the lead and converge to a simultaneous three-shell silver finale.
// Slot, lane, centre time, right-left interval, centre height & radius,
// flank height & radius, colour. The final canopy continues across t=0.
const finale = [
  [576, 0, 0.02, 0.63, 68, 37, 55, 27, "scarlet"],
  [576, 1, 3.45, -0.54, 63, 36, 61, 28, "sakura"],
  [582, 0, 0.52, 0.43, 68, 39, 56, 31, "festival"],
  [582, 1, 3.61, -0.32, 62, 37, 63, 31, "scarlet"],
  [588, 0, 0.46, 0.23, 70, 42, 61, 33, "silk"],
  [588, 1, 3.11, -0.16, 66, 38, 56, 31, "silk"],
  [594, 0, 0.32, 0.09, 70, 44, 65, 36, "festival"],
  [594, 1, 2.68, 0.0, 71, 44, 61, 33, "pearl"],
];

export function panoramas(score, inks) {
  for (const [t, order, beat, reach] of fronts) {
    for (let j = 0; j < 6; j++) {
      const e = score[j + 12].events[t / 4];
      e.at = t - 0.24 + order[j] * beat;
      e.r *= reach;
    }
  }
  for (const [t, order, beat, near, far, size, colours] of rows) {
    for (let j = 0; j < 6; j++) {
      const e = score[j + 6].events[t / 4];
      const column = Math.min(j, 5 - j);
      const back = (j + Math.floor(t / 4)) % 2;
      const arc = t === 432 ? column * 4 : 4 - 2 * column;
      const r = size + (back ? 2.6 : -1.5) - (column === 0 ? 1.6 : 0);
      e.at = t + (t === 596 ? 0.53 : 0.36) + beat * order[j];
      place(e, (j - 2.5) * 0.165, (back ? far : near) + arc, back ? -21 : 8, r);
      e.inks = inks[colours[column]];
    }
  }

  // Wide starmine. Two descending rows of warm light frame just one
  // blue/silver turn. The drifting snow sits well behind the six crowns.
  const slot = 504;
  const snow = score[0].events[slot / 6];
  place(snow, -0.028, 78, -32, 36);
  snow.inks = inks.silk;
  for (const lane of [2, 4]) {
    const e = score[lane].events[slot / 6];
    place(e, lane === 2 ? -0.338 : 0.338, 67, -27, 22);
    e.inks = inks.silk;
  }
  for (let j = 0; j < 6; j++) {
    const step = inward[j];
    const e = score[j + 6].events[slot / 4];
    const front = score[j + 12].events[slot / 4];
    // Low breaks are themselves delayed by 180 ms per horizontal step
    // from the centre. Offset the firing clock so the two waves meet.
    front.at = slot - 0.53 + 0.42 * step;
    front.r *= 1.24;
    front.inks = inks.silk;
    e.at = slot + 0.31 + 0.296 * step;
    // Keep the full depth staircase and clear the high sprays beneath it.
    place(e, (j - 2.5) * 0.17, 43 + 7 * step, -10 + 8 * step, 20.5);
    e.inks = j === 3 ? inks.cobalt : inks.silk;
    e.exposure = 1.02;
  }

  // Four successive large crowns behind the staggered low batteries.
  for (const [slot, height, radius] of [
    [336, 68, 44],
    [342, 69, 42],
    [348, 67, 44],
    [480, 69, 40],
  ]) {
    const event = score[0].events[slot / 6];
    place(event, 0, height, -19, radius);
  }
  for (const [
    t,
    lane,
    offset,
    lag,
    height,
    r,
    wingY,
    wingR,
    colour,
  ] of finale) {
    const hero = score[lane].events[t / 6];
    place(hero, 0, height, -17, r);
    hero.at = t + offset;
    for (const side of [-1, 1]) {
      const e = score[3 + side + lane].events[t / 6];
      place(e, side * 0.337, wingY, -12, wingR);
      e.at = hero.at + Math.abs(lag) * 0.57 + side * lag * 0.5;
      e.inks = inks[colour];
    }
  }
}
