// Additional lift in metres for combinations with high sprays or long
// descending stars. The key is the original score slot in seconds. The
// cues are laid out once, before calculating flight times and tube depths.
// Measured against the bright star envelope from the audience and in 3D.
// Keep each pair together so mirrored volleys retain the same contour.
// Lead and answer.
const principal = new Map([
  [60, [0, 35]],
  [102, [40, 0]],
  [186, [0, 45]],
  [222, [0, 10]],
  [288, [40, 0]],
  [336, [75, 0]],
  [348, [55, 0]],
  [390, [0, 10]],
  [414, [0, 35]],
  [420, [10, 0]],
  [432, [40, 0]],
  [438, [0, 10]],
  [552, [0, 20]],
]);
// Inner and outer wing pairs (banks 2/4 and 3/5).
const wings = new Map([
  [42, [0, 10]],
  [60, [0, 45]],
  [72, [0, 40]],
  [96, [20, 0]],
  [102, [30, 25]],
  [114, [5, 0]],
  [120, [20, 0]],
  [162, [0, 10]],
  [186, [10, 15]],
  [198, [20, 0]],
  [276, [0, 15]],
  [282, [0, 20]],
  [288, [40, 0]],
  [300, [10, 0]],
  [336, [25, 0]],
  [342, [80, 10]],
  [354, [25, 0]],
  [390, [60, 0]],
  [396, [0, 20]],
  [432, [15, 0]],
  [438, [35, 30]],
  [492, [30, 0]],
  [504, [20, 0]],
  [510, [50, 30]],
  [552, [0, 15]],
  [558, [20, 0]],
  [564, [0, 15]],
  [576, [25, 0]],
  [582, [5, 0]],
]);
// Six-shot volleys, from the outside towards the middle.
const volleys = new Map([
  [40, [0, 0, 15]],
  [76, [30, 0, 0]],
  [96, [20, 0, 0]],
  [100, [20, 25, 20]],
  [104, [15, 0, 0]],
  [112, [20, 15, 25]],
  [120, [0, 0, 10]],
  [156, [0, 0, 10]],
  [164, [15, 0, 0]],
  [168, [10, 0, 0]],
  [188, [40, 0, 0]],
  [196, [30, 40, 40]],
  [208, [15, 20, 20]],
  [248, [0, 10, 15]],
  [288, [35, 50, 60]],
  [336, [0, 10, 15]],
  [352, [20, 30, 35]],
  [388, [35, 0, 0]],
  [392, [10, 0, 25]],
  [424, [40, 0, 0]],
  [432, [25, 15, 10]],
  [440, [15, 0, 0]],
  [480, [0, 0, 15]],
  [492, [10, 0, 0]],
  [504, [55, 50, 25]],
  [512, [15, 0, 20]],
  [528, [0, 10, 20]],
  [560, [35, 0, 0]],
  [592, [0, 0, 10]],
]);

export function extraHeight(bank, slot) {
  if (bank < 2) return principal.get(slot)?.[bank] ?? 0;
  if (bank < 6) return wings.get(slot)?.[bank % 2] ?? 0;
  return volleys.get(slot)?.[Math.min(bank - 6, 11 - bank)] ?? 0;
}
