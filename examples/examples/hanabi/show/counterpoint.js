// Each row names a wing and a short passage in nominal score seconds.
// Multiples of six mark the first pair, the halfway marks its response.
// Carry a design from one break to the next on one wing only. The other
// wing keeps the original order, so a colour or motion crosses the sky.
const passages = [
  [4, 24, 27], // broad palms and split tips
  [4, 66, 69], // jade peony and silver ribbon trade places
  [2, 87, 90, 93],
  [4, 102, 105],
  [4, 108, 111],
  [2, 120, 123], // falling pearls and silver spinners
  [4, 138, 141, 144],
  [2, 150, 153, 156],
  [2, 165, 168, 171],
  [4, 174, 177],
  [2, 180, 183],
  [4, 198, 201, 204], // long silver fans against a quick gold break
  [2, 213, 216, 219],
  [4, 222, 225],
  [4, 240, 243, 246],
  [4, 258, 261],
  [2, 267, 270, 273, 276],
  [2, 291, 294, 297],
  // Leave both five-colour runs and the wide crowns intact.
  [4, 360, 363],
  [4, 372, 375],
  [2, 381, 384, 387],
  [2, 405, 408],
  [4, 414, 417],
  [4, 429, 432, 435],
  [2, 438, 441, 444],
  [2, 456, 459, 462],
  [4, 465, 468, 471], // colour turns into a delayed crescent, then spinning silver
  [2, 483, 486],
  [4, 492, 495],
  [2, 498, 501],
  [4, 507, 510, 513],
  [4, 531, 534],
];

function wing(score, bank, t) {
  return score[bank + (t % 6 === 0 ? 0 : 1)].events[Math.floor(t / 6)];
}

export function counterpoint(score) {
  for (const [bank, ...times] of passages) {
    const cues = times.map((t) => wing(score, bank, t));
    // Only the shell and its inks travel. The firing point, seed, stagger,
    // size, and light level belong to the destination, including on phones.
    const designs = cues.map(({ name, variant, pattern, kind, inks }) => ({
      name,
      variant,
      pattern,
      kind,
      inks,
    }));
    for (const [i, cue] of cues.entries())
      Object.assign(cue, designs.at(i - 1));
  }

  // A few alternating high notes over the lower banks. Leave the burst
  // times fixed. Final flight durations follow the resolved heights.
  for (const [bank, t, rise] of [
    [2, 66, 5],
    [4, 69, 9],
    [4, 150, 6],
    [2, 153, 11],
    [4, 156, 7],
    [2, 180, 8],
    [4, 183, 10],
    [4, 267, 6],
    [2, 270, 8],
    [4, 273, 12],
    [2, 276, 5],
    [2, 381, 9],
    [4, 384, 7],
    [2, 387, 5],
    [4, 429, 10],
    [2, 432, 7],
    [4, 435, 5],
    [2, 495, 9],
    [4, 498, 5],
    [2, 501, 11],
  ]) {
    const cue = wing(score, bank, t);
    cue.y += rise;
  }
}
