// Times identify the start of a six-second phrase, before its swing or
// launch lead-in. A reply occupies the second half of the same phrase.
// Keep the cues explicit so each solo can be retimed or recoloured by hand.
const leads = [
  [24, "competition", 2],
  [30, "parasol", 3, "jade"],
  [36, "kirameki", 0, "leaf"],
  [48, "afterglow", 2, "silk"],
  [60, "nautical", 0, "aqua"],
  [66, "wabi", 1, "ember"],
  [72, "farfalle", 1, "jade"],
  [78, "horseTail", 1, "moon"],
  [90, "silverComets", 0, "cobalt"],
  [96, "goGetter", 1, "ocean"],
  [102, "kasumi", 0, "moon"],
  [114, "nautical", 3, "jade"],
  [120, "bunpo", 0, "jade"],
  [126, "harbourColours", 0, "glass"],
  [138, "kirameki", 2, "ocean"],
  [168, "afterglow", 0, "sakura"],
  [174, "henka", 1, "jade"],
  [192, "spangle", 3, "ocean"],
  [198, "horseTail", 3, "festival"],
  [204, "parasol", 0, "pearl"],
  [210, "wabi", 0, "amber"],
  [216, "zanko", 0, "crown"],
  [222, "portLights", 0, "pearl"],
  [234, "kirameki", 1, "jade"],
  [240, "nautical", 1, "ocean"],
  [246, "kasumi", 3, "snow"],
  [258, "harbourColours", 1, "candy"],
  [270, "ryusei", 1, "moon"],
  [276, "banrai", 1, "snow"],
  [294, "afterglow", 1, "jade"],
  [300, "horseTail", 0, "silk"],
  [306, "spangle", 0, "nishiki"],
  [324, "bunpo", 1, "fire"],
  [330, "harbour", 0, "leaf"],
  [336, "ryusei", 0, "nishiki"],
  [348, "ryusei", 2, "festival"],
  [354, "harbour", 2, "pearl"],
  [360, "rubyBrocade", 0, "fire"],
  [372, "kasumi", 2, "silk"],
  [396, "zanko", 1, "festival"],
  [402, "nautical", 2, "moon"],
  [408, "harbourColours", 2, "amethyst"],
  [414, "parasol", 2, "silk"],
  [426, "farfalle", 0, "sakura"],
  [432, "kirameki", 3, "hydrangea"],
  [438, "brocade", 1],
  [450, "spangle", 1, "jade"],
  [456, "tourbillon", 0, "silk"],
  [462, "afterglow", 3, "rouge"],
  [468, "silkShower", 2],
  [474, "zanko", 3, "sakura"],
  [480, "diadem", 0, "nishiki"],
  [486, "banrai", 2, "silk"],
  [492, "horseTail", 2, "nishiki"],
  [498, "parasol", 1, "nishiki"],
  [504, "falling", 3],
  [516, "jadeCanopy", 0, "malachite"],
  [522, "wabi", 3, "nishiki"],
  [528, "diadem", 1, "moon"],
  [534, "kasumi", 1, "jade"],
  [540, "henka", 2, "ocean"],
  [546, "banrai", 3, "pearl"],
  [552, "spangle", 2, "festival"],
  [558, "zanko", 2, "silk"],
  [564, "portLights", 1, "prism"],
  [570, "diadem", 2, "crown"],
  [594, "diadem", 3, "pearl"],
];
const answers = [
  [24, "bunpo", 2, "snow"],
  [42, "henka", 0, "nishiki"],
  [48, "banrai", 0, "pearl"],
  [66, "ukimoyo", 0, "festival"],
  [72, "shidare", 1],
  [84, "palm", 2],
  [90, "harbour", 1, "snow"],
  [120, "nobori", 0, "sakura"],
  [132, "pistils", 1, "moon"],
  [144, "fragments", 2],
  [162, "crossette", 3],
  [168, "ukimoyo", 2, "jade"],
  [174, "bees", 2],
  [180, "palm", 3],
  [186, "farfalle", 3, "silk"],
  [192, "tourbillon", 2, "leaf"],
  [198, "brocade", 3],
  [216, "tsuyu", 2],
  [222, "shidare", 3],
  [228, "peony", 2],
  [234, "bunpo", 3, "opal"],
  [246, "pistils", 2, "festival"],
  [258, "nobori", 1, "fire"],
  [276, "happo", 1],
  [282, "tourbillon", 3, "fire"],
  [294, "goGetter", 3, "opal"],
  [300, "dahlia", 2],
  [306, "henka", 3, "fire"],
  [324, "farfalle", 2, "moon"],
  [330, "pistils", 3, "hydrangea"],
  [360, "falling", 0],
  [372, "ukimoyo", 3, "fire"],
  [378, "goGetter", 0, "jade"],
  [396, "botan", 1],
  [408, "wabi", 2, "silk"],
  [420, "bees", 3],
  [450, "dahlia", 3],
  [456, "tsuyu", 0],
  [462, "pistils", 0, "opal"],
  [468, "nobori", 3, "ocean"],
  [474, "ukimoyo", 1, "nishiki"],
  [492, "goGetter", 2, "fire"],
  [510, "tsuyu", 1, "snow"],
  [528, "tourbillon", 1, "ocean"],
  [534, "dahlia", 1],
  [546, "nobori", 2, "festival"],
  [558, "bees", 0, "ocean"],
  [564, "fragments", 1],
  [594, "ryusei", 3, "pearl"],
];
const batteries = [
  [28, "roman", 0, "nishiki"],
  [44, "karakusa", 0, "sakura"],
  [76, "skipper", 0, "ocean"],
  [100, "pillar", 0, "jade"],
  [116, "goldPlume", 0, "moon"],
  [144, "relay", 0, "sakura"],
  [164, "skipper", 1, "sakura"],
  [188, "pillar", 1, "pearl"],
  [212, "goldPlume", 1, "nishiki"],
  [236, "relay", 1, "jade"],
  [260, "roman", 1, "opal"],
  [280, "karakusa", 1, "leaf"],
  [312, "goldPlume", 2, "festival"],
  [328, "relay", 2, "silk"],
  [356, "roman", 2, "festival"],
  [376, "karakusa", 2, "jade"],
  [400, "skipper", 2, "aqua"],
  [424, "pillar", 2, "hydrangea"],
  [444, "roman", 3, "snow"],
  [468, "karakusa", 3, "silk"],
  [492, "skipper", 3, "ember"],
  [512, "pillar", 3, "festival"],
  [540, "goldPlume", 3, "fire"],
  [568, "relay", 3, "pearl"],
];

// Repeat the geometry of the two firing positions but change the break.
// The second bank in each pair keeps its own fuse and depth.
const echoes = [
  [96, 1, "nautical", 2, "aqua"],
  [114, 0, "pistils", 1, "moon"],
  [120, 1, "farfalle", 3, "sakura"],
  [144, 1, "nobori", 3, "sakura"],
  [162, 0, "bunpo", 2, "fire"],
  [180, 1, "banrai", 0, "silk"],
  [198, 1, "tourbillon", 1, "ocean"],
  [222, 1, "parasol", 2, "silk"],
  [240, 1, "goGetter", 1, "moon"],
  [252, 0, "henka", 1, "ocean"],
  [276, 0, "farfalle", 1, "jade"],
  [282, 1, "spider", 2, "ocean"],
  [294, 1, "pistils", 0, "opal"],
  [324, 0, "nautical", 1, "moon"],
  [354, 1, "hachi", 3, "silk"],
  [378, 1, "tourbillon", 3, "jade"],
  [384, 1, "harbour", 1, "snow"],
  [396, 0, "hachi", 1, "jade"],
  [414, 0, "harbour", 3, "pearl"],
  [426, 0, "nobori", 0, "sakura"],
  [438, 0, "pistils", 2, "jade"],
  [450, 1, "henka", 2, "moon"],
  [468, 1, "farfalle", 0, "sakura"],
  [486, 0, "parasol", 3, "fire"],
  [498, 1, "banrai", 2, "pearl"],
  [516, 1, "fish", 1, "ocean"],
  [534, 0, "bunpo", 0, "fire"],
  [546, 1, "nautical", 3, "silk"],
  [558, 1, "wabi", 0, "amber"],
  [570, 1, "henka", 0, "fire"],
];

// Off-centre shells keep their established launch paths and spacing.
const centrepieces = new Set([
  "portLights",
  "afterglow",
  "harbourColours",
  "silverComets",
  "rubyBrocade",
  "jadeCanopy",
]);
export function weave(score, makeCue) {
  const focus = [];
  for (const [bank, phrases] of [leads, answers].entries()) {
    for (const [t, name, variant, palette] of phrases) {
      const i = t / 6;
      const old = score[bank].events[i];
      const featured = centrepieces.has(name);
      const open = featured || name === "kirameki" || name === "kasumi";
      const height = featured
        ? 63
        : name === "nautical"
          ? 46
          : name === "ryusei" || name === "diadem"
            ? old.y
            : Math.min(old.y, 62);
      const e = makeCue(
        bank,
        i,
        old.at,
        name,
        variant,
        palette,
        open ? 0 : old.x,
        height,
        featured ? 34 : open ? 36 : old.r,
        old.z,
        old.exposure,
      );
      if (!palette) e.inks = old.inks;
      score[bank].events[i] = e;
      if (open) focus.push(e);
    }
  }
  for (const [t, name, variant, palette] of batteries) {
    // Leave the right quarter of the rail clear for the full one-way
    // throw. Time the launches here so smoke follows each actual tube.
    const chase = name === "skipper" && variant === 3;
    for (let j = 0; j < 6; j++) {
      const bank = 12 + j,
        i = t / 4;
      score[bank].events[i] = makeCue(
        bank,
        i,
        t - 0.24 + (chase ? 0.121 * j : 0),
        name,
        variant,
        palette,
        chase ? -0.49 + j * 0.145 : (j - 2.5) * 0.163,
        0,
        21.5,
        4,
        0.98,
      );
    }
  }
  for (const [t, phase, name, variant, palette] of echoes) {
    for (const bank of [2 + phase, 4 + phase]) {
      const i = t / 6,
        old = score[bank].events[i];
      score[bank].events[i] = makeCue(
        bank,
        i,
        old.at,
        name,
        variant,
        palette,
        old.x,
        old.y,
        old.r,
        old.z,
        old.exposure,
      );
    }
  }
  // The first pair in the second minute has its own fuses, unchanged
  // from the score. Use independent designs on these two wings.
  for (const [bank, name, palette] of [
    [2, "silverBouquets", "festival"],
    [4, "frostPearls", "iceRose"],
  ]) {
    const i = 60 / 6;
    const old = score[bank].events[i];
    score[bank].events[i] = makeCue(
      bank,
      i,
      old.at,
      name,
      0,
      palette,
      old.x,
      old.y,
      old.r,
      old.z,
      0.91,
    );
  }
  // Frame the principal shell with smaller wings. Resolve levels as caps
  // so overlapping spotlights never multiply a break down to a faint ghost.
  // Zero-exposure rests are left for the score to prune.
  for (const main of focus) {
    const featured = centrepieces.has(main.name);
    const omagari = main.name === "portLights" && main.variant === 1;
    for (const [bank, { events }] of score.entries()) {
      if (bank === 0 || (bank >= 12 && !omagari)) continue;
      for (const e of events) {
        const dt = e.at - main.at;
        if (dt < -2.25 || dt > 1.97 || !e.exposure) continue;
        if (bank >= 12) {
          // Keep the low battery visible beneath the blue core of the rainbow shell.
          e.exposure = Math.min(e.exposure, 0.8);
        } else if (bank === 1) {
          e.exposure = Math.min(e.exposure, 0.88);
        } else if (bank < 6) {
          e.x = Math.sign(e.x) * 0.362;
          e.r *= 0.81;
          e.exposure = Math.min(e.exposure, featured ? 0.82 : 0.9);
        } else {
          const inner = Math.abs(e.x) < 0.235;
          e.exposure = Math.min(e.exposure, inner && featured ? 0.86 : 0.94);
        }
      }
    }
  }
}
