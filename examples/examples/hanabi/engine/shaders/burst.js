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
const carrierSeed = /* wgsl */ `
    var lump: u32 = u32(floor(star/max(1.,residueInfo.w)))+u32(noiseKey)*179u+523u;
    lump = (lump ^ (lump>>16u))*0x7feb352du;
    lump = (lump ^ (lump>>15u))*0x846ca68bu;
    lump = lump ^ (lump>>16u);
    var pick: vec3f = vec3f(vec3u(lump) & vec3u(1023u,1047552u,1072693248u))/vec3f(1024.,1048576.,1073741824.)-0.5;
`;

const shell = /* wgsl */ `
    // Neighbouring stars see the same pressure pockets. Bend a patch
    // together before adding the smaller offsets between individual stars.
    var disorder: f32 = residueInfo.z;
    var pocket: vec3f = sin(dir.yzx*4.73+dir.zxy*2.14-dir.xyz*1.82+
                          fract(noiseKey*vec3f(0.3761,0.5817,0.2173))*6.283185);
    var scatterSeed: vec3f = vec3f(0.);
    if (residueInfo.w>0.) {
      ${carrierSeed}
      scatterSeed = pick;
    }
    var turnAxis: vec3f = disorder*(0.096*pocket+0.33*scatterSeed);
    var bent: vec3f = cross(turnAxis,dir);
    dir += bent+0.5*cross(turnAxis,bent);
    // Give coarse stars more reach and preserve the recipe's 'speed'
    // field, which some shells also use to identify a colour layer.
    var impulse: f32 = disorder*(0.055*pocket.x-0.038*pocket.z+0.19*scatterSeed.x);
    reachScale += impulse-0.016*disorder;
    drag *= 1.+disorder*(0.19*scatterSeed.y-0.062*pocket.y);
    var density: f32 = 0.18*pocket.y+0.13*pocket.z+scatterSeed.z;
    // Formal shells can have a true circular rim and still have
    // intermittent gaps in the light along it.
    burnGain = mix(1.,0.16+1.50*smoothstep(-0.41,0.49,density),min(1.,1.75*disorder));
    // Early losses leave gaps in the rim. Keep authored colour changes
    // and split times on their own clocks, including the last glowing tips.
    attrition = disorder*smoothstep(0.13,0.64,-density);
`;

const battery = /* wgsl */ `
    if (residueInfo.w>0.) {
      ${carrierSeed}
      // Adjacent ports differ slightly in elevation, depth and burn.
      // Keep the commanded side of the sweep and the programmed fuse.
      dir.x *= 1.+0.048*pick.x;
      dir.z += 0.055*pick.y;
      dir.y *= 0.98+0.049*pick.y;
      burnGain = 0.73+0.54*pick.z;
      attrition = 0.23-0.36*pick.z;
      scatter *= 1.04+0.32*pick.x;
      // Fines shed by a jet spread below its leading comet. A different
      // fraction flakes off from each tube, without moving its socket.
      var finesG: f32 = smoothstep(0.24,0.92,s.x+0.21*pick.y);
      reachScale -= 0.123*finesG;
      dir.x *= 1.+0.082*(s.y-0.5)*finesG;
      burnGain *= 1.-0.75*finesG;
      tip *= 0.93-0.12*finesG;
      life *= 1.-0.14*finesG;
    }
`;

export function breakShape(groundOnly) {
  const body =
    groundOnly === undefined
      ? `if (ground==0) { ${shell} } else { ${battery} }`
      : groundOnly
        ? battery
        : shell;
  return /* wgsl */ `
    var reachScale: f32 = 1.;
    var burnGain: f32 = 1.;
    var attrition: f32 = 0.;
    ${body}
  `;
}
