// At 3:21 the six sections of the vaulted curtain take a little longer to
// reach the edges. Keep one gold floor under three changes of the sky.
// Times are score seconds, before the first launch offset is added.
export function harbourPassage(score, inks) {
  const row = 200 / 4;
  for (let j = 0; j < 6; j++) {
    const ground = score[12 + j].events;
    const edge = Math.abs(j - 2.5) - 0.5;
    ground[row].at = 199.14 + 0.18 * edge;
    ground[row].exposure = 1.32;
    // The crossing comets pick up the same colour as the curtain burns out.
    ground[row + 1].inks = inks.silk;
  }

  function aerial(bank, slot, at, x, y, z, r, ink) {
    const cue = score[bank].events[slot / (bank < 6 ? 6 : 4)];
    Object.assign(cue, { at, x, y, z, r, inks: ink });
    return cue;
  }

  // Both strobes need about a second to light. Their partners open sooner.
  aerial(2, 198, 198.91, -0.335, 53, -5, 26, inks.silk);
  aerial(4, 198, 199.23, 0.335, 53, -5, 26, inks.silk);
  aerial(5, 198, 200.13, 0.175, 58, -7, 26, inks.scarlet);
  aerial(3, 198, 201.04, -0.175, 58, -7, 26, inks.scarlet);

  // The short rose peonies break against the smoke left by the outer
  // pair. Give only these two their quick cut, never change shared profiles.
  for (const [bank, side] of [
    [8, -1],
    [9, 1],
  ]) {
    const e = aerial(
      bank,
      200,
      200.93 + side * 0.055,
      side * 0.382,
      39,
      4,
      21,
      inks.rouge,
    );
    e.pattern = { ...e.pattern, life: 1.55 };
    e.exposure = 1.15;
  }

  // High gold brocade, two outlying accents, then silver below the crown.
  aerial(1, 198, 202.27, 0, 71, -18, 40, inks.silk);
  aerial(2, 204, 203.55, -0.354, 49, -5, 23, inks.silk);
  aerial(4, 204, 203.86, 0.354, 49, -5, 23, inks.amber);
  aerial(0, 204, 204.27, 0, 43, 6, 32, inks.pearl);
}
