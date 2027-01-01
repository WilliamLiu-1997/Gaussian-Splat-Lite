// Special passages use the same banks as the base score. Times are relative
// to the opening shell's break, before the shared lift is added to the clock.
export function highlights(place) {
  // The high shots occupy one bank each. Give the longer charcoal crowns
  // more altitude, and let a dark break sparkle lower and closer to us.
  const high = [
    [30, 1, "spider", 0, "pearl"],
    [42, 0, "kamuro", 0, "nishiki"],
    [60, 1, "fish", 0, "moon"],
    [84, 0, "fireflies", 0, "snow"],
    [96, 1, "fish", 1, "ocean"],
    [114, 1, "spider", 1, "jade"],
    [144, 0, "hachi", 0, "sakura"],
    [156, 1, "fireflies", 3, "opal"],
    [180, 0, "kamuro", 1, "festival"],
    [210, 1, "fireflies", 1, "silk"],
    [228, 0, "kamuro", 2, "moon"],
    [252, 1, "fish", 2, "jade"],
    [270, 0, "hachi", 1, "jade"],
    [288, 0, "spider", 2, "festival"],
    [330, 0, "hachi", 3, "festival"],
    [342, 0, "kamuro", 3, "moon"],
    [378, 0, "fireflies", 2, "ocean"],
    [390, 0, "fish", 3, "sakura"],
    [414, 1, "hachi", 2, "ocean"],
    [444, 0, "spider", 3, "sakura"],
    [480, 0, "kamuro", 0, "ember"],
    [504, 1, "hachi", 3, "silk"],
    [528, 0, "kamuro", 1, "silk"],
    [570, 0, "kamuro", 3, "silk"],
  ];
  for (const [t, bank, name, variant, ink] of high) {
    const crown = name === "kamuro";
    const dust = name === "fireflies";
    const offset = bank ? 2.88 + Math.sin(t) * 0.32 : 0;
    const x = bank ? 0.124 * Math.cos(0.6 * t) : 0;
    place(
      t,
      bank,
      offset,
      name,
      variant,
      ink,
      x,
      crown ? 65 : 61,
      crown ? 35 : dust ? 37 : bank ? 29 : 32,
      bank ? -14 : -5,
      dust ? 1.25 : 1,
    );
  }

  // A pair of diagonal plumes bends towards the middle after the break.
  // Offset the two fuses a little and set one farther back for orbit views.
  for (const [t, variant, ink] of [
    [42, 0, "silk"],
    [186, 2, "snow"],
    [210, 1, "crown"],
    [228, 3, "nishiki"],
    [480, 1, "silk"],
    [528, 0, "silk"],
  ]) {
    place(t, 2, 0.23, "horseTail", variant, ink, -0.322, 59, 30, 1);
    place(t, 4, 0.46, "horseTail", variant, ink, 0.327, 61, 31, -9);
  }

  // Ground cues keep a full four seconds for release and descent.
  for (const [t, name, variant, ink] of [
    [40, "salvo", 0, "silk"],
    [64, "bouquet", 0, "snow"],
    [96, "salvo", 1, "moon"],
    [112, "bouquet", 3, "jade"],
    [156, "salvo", 3, "sakura"],
    [196, "bouquet", 1, "pearl"],
    [208, "salvo", 2, "moon"],
    [228, "bouquet", 2, "nishiki"],
    [248, "salvo", 0, "fire"],
    [288, "bouquet", 3, "silk"],
    [336, "salvo", 3, "silk"],
    [344, "bouquet", 1, "silk"],
    [352, "salvo", 2, "sakura"],
    [392, "bouquet", 0, "ocean"],
    [416, "salvo", 1, "pearl"],
    [432, "bouquet", 2, "opal"],
    [480, "salvo", 3, "festival"],
    [504, "bouquet", 0, "ember"],
    [528, "salvo", 2, "pearl"],
    [560, "bouquet", 2, "snow"],
    [572, "salvo", 1, "pearl"],
  ]) {
    for (let j = 0; j < 6; j++)
      place(
        t,
        12 + j,
        -0.24,
        name,
        variant,
        ink,
        (j - 2.5) * 0.163,
        0,
        21.5,
        4,
      );
  }

  // A wide procession in depth. The six secondary shells fire from
  // separate banks in the foreground or behind the high central break.
  for (const [t, name, variant, ink, order] of [
    [40, "peony", 0, "ocean", "out"],
    [112, "fireflies", 0, "snow", "across"],
    [156, "botan", 0, "sakura", "in"],
    [208, "spider", 0, "pearl", "across"],
    [288, "strobe", 0, "scarlet", "out"],
    [336, "peony", 0, "ocean", "across"],
    [340, "senrin", 0, "festival", "in"],
    [344, "willow", 0, "silk", "out"],
    [348, "chrysanthemum", 0, "sakura", "across"],
    [352, "spider", 3, "silk", "in"],
    [480, "peony", 0, "scarlet", "out"],
    [504, "brocade", 0, "silk", "in"],
    [528, "spider", 0, "pearl", "across"],
    [572, "fireflies", 1, "silk", "out"],
    [592, "peony", 0, "pearl", "in"],
  ]) {
    for (let j = 0; j < 6; j++) {
      const ring = Math.abs(j - 2.5) - 0.5;
      const wave =
        order === "across"
          ? 0.245 * j
          : (order === "in" ? 2 - ring : ring) * 0.31;
      const far = (j + Math.floor(t / 4)) % 2;
      const x = (j - 2.5) * 0.164;
      const lower = t === 336 || t === 348;
      const y = lower ? 34 + 3.6 * ring + far * 4 : 38 + 4.9 * ring + far * 11;
      const size = (lower ? 14.8 : 17) + far * 4.2 + 1.25 * Math.cos(j + t);
      place(
        t,
        6 + j,
        0.31 + wave,
        name,
        variant,
        ink,
        x,
        y,
        size,
        far ? -19 : 9,
        0.91,
      );
    }
  }

  // After the return sweep of the five peonies, open a white strobe with silver spinners
  // above them. Leave the original launch times of both sweeps intact.
  place(318, 1, 4.54, "harbour", 3, "pearl", 0, 80, 22, -12, 0.94);

  // Three successive skylines. A burst behind the middle pair stays
  // above the colour chase, even as the foreground row opens underneath.
  place(336, 0, -0.14, "chrysanthemum", 0, "nishiki", 0, 70, 40, -18);
  place(336, 1, 2.97, "hachi", 1, "festival", 0, 64, 31, -4);
  place(342, 1, 3.38, "willow", 1, "silk", 0, 68, 36, -18, 0.9);
  place(348, 0, 0, "brocade", 0, "festival", 0, 69, 41, -17);
  for (const side of [-1, 1]) {
    const wing = side < 0 ? 2 : 4;
    const lag = side < 0 ? 0.08 : 0.31;
    place(336, wing, lag, "brocade", 0, "silk", 0.313 * side, 63, 34, -12);
    place(
      336,
      wing + 1,
      2.75 + lag,
      "botan",
      0,
      "sakura",
      0.289 * side,
      61,
      25,
      1,
    );
    place(342, wing, lag, "kamuro", 2, "moon", 0.313 * side, 61, 31, -17);
    place(348, wing, lag, "chrysanthemum", 0, "silk", 0.32 * side, 65, 33, -14);
  }
  for (let j = 0; j < 6; j++) {
    place(
      348,
      12 + j,
      -0.24,
      "fan",
      1,
      "silk",
      (j - 2.5) * 0.163,
      0,
      22,
      4,
      0.9,
    );
  }
}
