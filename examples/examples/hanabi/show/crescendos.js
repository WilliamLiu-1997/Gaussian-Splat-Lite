// Score seconds, before the opening ascent offset. Keep every tube in place.
// Each group of digits is one beat, from the leftmost (0) to rightmost (5)
// station. The local fuses within each station still govern the actual jets.
// Continuous curtains, arches, waves, zippers and the return sweeps retain
// their own six-station timing.
const rail = [
  // The opening fountains occupy the centre. Leave the Roman candles and
  // the 38-second mine at full width with their original firing delays.
  [24, "23"],
  [44, "14"],
  [48, "23 05", 0.36],
  [64, "05 14", 0.29],
  [68, "23"],
  [76, "05 14", 0.22],
  [84, "23 05", 0.19],
  [96, "23 14", 0.25],
  [100, "05 23", 0.24],
  // Expand from the centre, trade flanks and let the vaulted gold section
  // breathe before the answering pair of peonies.
  [124, "23"],
  [128, "12 34", 0.25],
  [140, "1234"],
  [160, "1234"],
  [164, "0235"],
  [172, "0235"],
  [184, "14"],
  [188, "05 23", 0.3],
  [196, "0 2 3 5", 0.1],
  [204, "1234"],
  [212, "23"],
  [220, "45 01", 0.37],
  [228, "05"],
  [232, "23 14", 0.24],
  [244, "14 23", 0.17],
  [260, "23"],
  [276, "01 23 45", 0.32],
  [280, "05 14", 0.32],
  [292, "23 14", 0.24],
  // Short, isolated lead-ins to the five-colour passage and the big
  // sequence of overhead crowns. The original full-width fans follow.
  [312, "23"],
  [324, "14"],
  [332, "05 23", 0.32],
  [356, "0145"],
  [376, "23"],
  [380, "23 14", 0.19],
  [392, "0235"],
  [400, "23 14", 0.32],
  [412, "12 34", 0.38],
  [416, "23"],
  [424, "23 05", 0.29],
  [444, "0145"],
  [456, "1234"],
  [460, "14 23", 0.18],
  [468, "0 2 3 5", 0.07],
  // Leave the 8:16 travelling front uninterrupted. Resume with a pair
  // of small volleys and grow back to full width for the blue crown.
  [484, "1234"],
  [496, "23"],
  [508, "23"],
  [512, "05 14", 0.25],
  [524, "024 135", 0.44],
  [532, "05"],
  [536, "1234"],
  [544, "23"],
  [560, "05 14", 0.21],
  [564, "23"],
];

const outward = [2, 1, 0, 0, 1, 2];
const inward = [0, 1, 2, 2, 1, 0];
const across = [0, 1, 2, 3, 4, 5];
const reverse = [5, 4, 3, 2, 1, 0];

// Redistribute complete low volleys. Keep their original bank, physical
// dimensions, seed and launch depth. A volley can answer an existing one
// on the other three sites without reserving any extra splats.
// [source slot, new break, station order, beat, optional colour]
const exchanges = [
  [24, 245.26, across, 0.12, "silk"],
  [172, 329.46, reverse, 0.1, "moon"],
  [408, 429.1, reverse, 0.1, "sakura"],
  [36, 485.08, inward, 0.13, "festival"],
  // Two short four-shell responses flank the last solo. Keep the two
  // middle sites free around the long silver ascent at 9:25.
  [540, 540.38, reverse, 0.075],
  [256, 543.04, inward, 0.105, "moon"],
  [544, 545.39, outward, 0.125],
  [68, 565.7, outward, 0.14, "silk"],
  // Nine lines under the last eight high calls. Shrink the distance in
  // time between rows and narrow the sweeps until the final silver break.
  [576, 576.2, reverse, 0.12],
  [580, 579.37, outward, 0.13],
  [88, 582.1, across, 0.08, "festival"],
  [224, 584.65, inward, 0.15, "scarlet"],
  [584, 587.22, inward, 0.12],
  [588, 589.48, outward, 0.085],
  [460, 591.89, reverse, 0.035, "pearl"],
  [592, 594.28, inward, 0.055],
  [596, 596.53, outward, 0.07],
];

export function crescendos(score, inks) {
  for (const [slot, beats, step = 0] of rail) {
    const groups = beats.split(" ");
    for (let j = 0; j < 6; j++) {
      const e = score[j + 12].events[slot / 4];
      const beat = groups.findIndex((group) => group.includes(j));
      if (beat < 0) e.exposure = 0;
      else if (step) e.at = slot - 0.24 + beat * step;
    }
  }
  for (const [slot, at, order, step, ink] of exchanges) {
    for (let j = 0; j < 6; j++) {
      const e = score[j + 6].events[slot / 4];
      if (!e.exposure) continue;
      e.at = at + order[j] * step;
      if (ink) e.inks = inks[ink];
      if (at > 576) e.exposure = Math.max(1.06, e.exposure);
    }
  }
}
