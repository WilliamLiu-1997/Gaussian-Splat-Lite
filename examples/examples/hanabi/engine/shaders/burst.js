import { If, float, mix, smoothstep, uint, vec3 } from "three/tsl";
import { scramble, unpack } from "./seed.js";

// One sample per physical carrier, shared by its head, grains and any
// daughters. Zero means a directional field only, for multi-stage recipes
// that use more than one grouping within the same shell.
const carriers = {
  fragments: 12,
  diadem: 3,
  palm: 12,
  kamuro: 6,
  spider: 8,
  horseTail: 12,
  happo: 48,
};
const single = new Set([
  "willow",
  "shidare",
  "peony",
  "botan",
  "chrysanthemum",
  "competition",
  "yaeshin",
  "henka",
  "dahlia",
  "strobe",
  "bees",
  "ghost",
  "falling",
  "jikansa",
  "silkShower",
  "brocade",
  "fireflies",
  "goGetter",
]);
const formal = new Set(["chrysanthemum", "competition", "yaeshin", "henka"]);
// Control the envelope separately from the contrast of the stars.
// The lower values are deliberate for concentric Japanese warimono.
const spread = {
  peony: 0.36,
  botan: 0.34,
  dahlia: 0.45,
  pistils: 0.3,
  nobori: 0.34,
  ghost: 0.34,
  strobe: 0.43,
  jikansa: 0.43,
  brocade: 0.48,
  kamuro: 0.51,
  willow: 0.61,
  shidare: 0.59,
  palm: 0.67,
  spider: 0.7,
  crossette: 0.48,
  fragments: 0.71,
  goGetter: 0.76,
  bees: 0.77,
  falling: 0.74,
};
const tubes = {
  fan: 10,
  arch: 11,
  crossfire: 15,
  lattice: 14,
  wave: 10,
  zipper: 8,
  salvo: 12,
};

export function burstProfile({ name, variant, pattern, key }) {
  if (pattern.ground) return [0, tubes[name] ?? 0];
  // These split positions are also used as spatial audio sources.
  // Only their daughters vary, after the flash.
  if (name === "senrin" || name === "banrai") return [0, 0];
  let group = carriers[name] ?? (single.has(name) ? 1 : 0);
  if (name === "crossette") group = variant === 1 ? 8 : 4;
  if (name === "brocade" && variant === 2) group = 20;
  if (name === "bees" && variant === 1) group = 14;
  if (name === "silkShower" && variant === 2) group = 12;
  if (name === "portLights") group = variant === 1 ? 1 : 8;
  // Competition shells keep distinct concentric bands. Only vary the
  // character of the packing, never the bank's nominal diameter.
  const concentric =
    formal.has(name) || (name === "portLights" && variant === 1);
  const base = concentric
    ? 0.19
    : (spread[name] ?? (group === 0 ? 0.41 : 0.58));
  const variation = (Math.imul(key, 0x85ebca6b) >>> 0) / 4294967296;
  return [base * (0.88 + 0.24 * variation), group];
}

// The integer seed is local to this shell, independent of bank allocation,
// camera and time. The three components control impulse, dispersion and heat.
function carrierSeed({ star, residueInfo, noiseKey }) {
  const lump = uint(star.div(residueInfo.w.max(1)).floor())
    .add(uint(noiseKey).mul(uint(179)))
    .add(uint(523));
  return unpack(scramble(lump, uint)).sub(0.5);
}

function shell(p) {
  const { residueInfo, dir, noiseKey, reachScale, drag, burnGain, attrition } =
    p;
  // Neighbouring stars see the same pressure pockets. Bend a patch
  // together before adding the smaller offsets between individual stars.
  const disorder = residueInfo.z;
  const phase = noiseKey
    .mul(vec3(0.3761, 0.5817, 0.2173))
    .fract()
    .mul(6.283185);
  const pocket = dir.yzx
    .mul(4.73)
    .add(dir.zxy.mul(2.14))
    .sub(dir.mul(1.82))
    .add(phase)
    .sin()
    .toVar();
  const scatterSeed = vec3(0).toVar();
  If(residueInfo.w.greaterThan(0), () => {
    scatterSeed.assign(carrierSeed(p));
  });
  const turnAxis = pocket
    .mul(0.096)
    .add(scatterSeed.mul(0.33))
    .mul(disorder)
    .toVar();
  const bent = turnAxis.cross(dir).toVar();
  dir.addAssign(bent.add(turnAxis.cross(bent).mul(0.5)));

  // Give coarse stars more reach and preserve the recipe's 'speed'
  // field, which some shells also use to identify a colour layer.
  const impulse = disorder.mul(
    pocket.x.mul(0.055).sub(pocket.z.mul(0.038)).add(scatterSeed.x.mul(0.19)),
  );
  reachScale.addAssign(impulse.sub(disorder.mul(0.016)));
  drag.mulAssign(
    disorder.mul(scatterSeed.y.mul(0.19).sub(pocket.y.mul(0.062))).add(1),
  );
  const density = pocket.y.mul(0.18).add(pocket.z.mul(0.13)).add(scatterSeed.z);
  // Formal shells can have a true circular rim and still have
  // intermittent gaps in the light along it.
  const gain = smoothstep(-0.41, 0.49, density).mul(1.5).add(0.16);
  burnGain.assign(mix(1, gain, disorder.mul(1.75).min(1)));
  // Early losses leave gaps in the rim. Keep authored colour changes
  // and split times on their own clocks, including the last glowing tips.
  attrition.assign(disorder.mul(smoothstep(0.13, 0.64, density.negate())));
}

function battery(p) {
  const {
    residueInfo,
    dir,
    s,
    burnGain,
    attrition,
    scatter,
    reachScale,
    tip,
    life,
  } = p;
  If(residueInfo.w.greaterThan(0), () => {
    const pick = carrierSeed(p).toVar();
    // Adjacent ports differ slightly in elevation, depth and burn.
    // Keep the commanded side of the sweep and the programmed fuse.
    dir.x.mulAssign(pick.x.mul(0.048).add(1));
    dir.z.addAssign(pick.y.mul(0.055));
    dir.y.mulAssign(pick.y.mul(0.049).add(0.98));
    burnGain.assign(pick.z.mul(0.54).add(0.73));
    attrition.assign(float(0.23).sub(pick.z.mul(0.36)));
    scatter.mulAssign(pick.x.mul(0.32).add(1.04));
    // Fines shed by a jet spread below its leading comet. A different
    // fraction flakes off from each tube, without moving its socket.
    const finesG = smoothstep(0.24, 0.92, s.x.add(pick.y.mul(0.21))).toVar();
    reachScale.subAssign(finesG.mul(0.123));
    dir.x.mulAssign(s.y.sub(0.5).mul(0.082).mul(finesG).add(1));
    burnGain.mulAssign(finesG.mul(0.75).oneMinus());
    tip.mulAssign(float(0.93).sub(finesG.mul(0.12)));
    life.mulAssign(finesG.mul(0.14).oneMinus());
  });
}

export function breakShape(p, groundOnly) {
  Object.assign(p, {
    reachScale: float(1).toVar(),
    burnGain: float(1).toVar(),
    attrition: float(0).toVar(),
  });
  if (groundOnly) battery(p);
  else shell(p);
}
