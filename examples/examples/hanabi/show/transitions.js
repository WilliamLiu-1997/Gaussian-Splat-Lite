// Each entry adjusts the fuse of an existing shell on the fixed stage.
// Slots are score seconds before the opening launch, as in panoramas.js.
// A signed x moves the break (and its tube) in fractions of the stage.
export function transitions(score) {
  function cue(bank, slot) {
    return score[bank].events[slot / (bank < 6 ? 6 : 4)];
  }
  function change(bank, slot, delta, x) {
    const e = cue(bank, slot);
    e.at += delta;
    if (x !== undefined) e.x = x;
  }
  function burn(bank, slot, life) {
    const e = cue(bank, slot);
    e.pattern = { ...e.pattern, life };
  }

  // Resolve the last pair into the centre before the multi-pistil solo.
  // The white salvo between them keeps its own delayed ignition.
  change(3, 48, 0.76, -0.116);
  change(5, 48, 0.87, 0.092);
  change(1, 126, 1.52, -0.071);

  // The two short multi-pistil shells need a few more burning stars at
  // the rim until their answer opens. No increase in the trail duration.
  for (const slot of [54, 132]) {
    burn(0, slot, 3.22);
    change(1, slot, -0.54, slot === 54 ? -0.056 : -0.084);
  }

  burn(1, 54, 2.81);

  // Let the two inner forks finish the low volley after the outer pair.
  // The first bouquet following the solo has a long, dark ascent, so the
  // silver vortex breaks first. Leave the following rose line on its beat.
  change(8, 188, 0.92);
  change(9, 188, 1.06);
  change(1, 192, -1.21, -0.061);

  // Finish each phrase independently, keeping the large solo on its mark.
  change(1, 300, 1.62, 0.043);
  change(1, 360, 0.36, -0.104);
  change(9, 444, 0.52);
  change(1, 444, 1.13, 0.058);
  change(1, 546, 1.69, 0.041);
  for (const slot of [306, 450, 552]) change(1, slot, -0.34, -0.077);

  burn(1, 450, 2.87);

  // Stagger the inner responses while the flanks are still alight. These
  // are world-space timings, independent of the camera or viewport.
  for (const shot of [
    [1, 18, 0.56],
    [0, 96, 0.43],
    [1, 108, 0.84],
    [1, 138, 0.47],
    [8, 152, 0.76],
    [0, 162, 0.58],
    [1, 162, 0.86, -0.094],
    [1, 246, 1.02],
    [1, 282, 0.85],
    [8, 296, 0.72],
    [9, 296, 0.72],
    [9, 380, 0.47],
    [1, 510, 0.66],
    [8, 524, 0.52],
    [1, 534, 1.03],
    [9, 544, 0.81],
  ])
    change(...shot);
  // Keep the last lit spokes in view as the next centre opens. The late
  // crackles now linger over the five-colour return, with the water crown
  // starting before the previous spiral has left the centre of the stage.
  change(1, 30, 0.37);
  change(0, 102, 0.34);
  change(0, 222, 0.32);
  change(0, 318, 0.62);
  change(1, 390, 0.42);
  for (let bank = 12; bank < 18; bank++) change(bank, 396, -0.48);
  change(1, 414, 0.44);

  // Allow time for the split and the daughter bursts to ignite.
  change(1, 486, -1.24, 0.063);
  change(0, 492, -0.85, 0.084);
  change(1, 516, -1.06, 0.071);
}
