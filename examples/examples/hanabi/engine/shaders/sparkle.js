// Keep the authored beat. The head and halo can finish their last pulses
// as they dim. Shed grains retain the light they had on release (q).
const finishPulse = `
    if (lane<1.5) { glow *= 1.+0.84*(1.-fade); }
`;

export const sparkle = (clock = "q*(1.76+1.34*s.x)+id", width = 0.58) => `
    var cycle: f32 = ${clock};
    var drift: f32 = 0.073*sin(5.61*s.z+cycle*2.03)+0.041*sin(9.4*id+cycle*3.27);
    var beatAge: f32 = fract(cycle+drift);
    var attack: f32 = 0.141+0.064*s.y;
    var glow: f32 = smoothstep(0.,attack,beatAge)*(1.-smoothstep(attack,${width}+0.11*s.z,beatAge));
    glow *= 0.87+0.13*cos(cycle*2.42+8.*s.y);
    ${finishPulse}
`;
// Keep the colour and travel clocks on the original layer deadline.
// Coarser stars cool later. A few retain a faint point after their
// neighbours go out, but no new sparks are shed during that afterglow.
export const ringFinish = (end, seconds) => `
    life = (${end})-delay;
    fadeStart = 1.-${seconds}*(0.69-0.25*s.z)/life;
    coolingTail = ${seconds}*(0.18+0.34*s.z+0.34*pow(s.x,6.));
`;

// Seconds since emission began. A slow-burning star turns a little later.
// s.z belongs to the star, so the halo and any grains emitted at that
// instant agree, even after a seek. The smoke sees the mean timing.
export function colourChange(begin, end, stagger) {
  return {
    shader: (clock) =>
      `smoothstep(${begin},${end},(${clock})-${stagger}*(s.z-0.5))`,
    light: (from, to, age) => ringLight(from, to, age, begin, end),
  };
}

function ringLight(from, to, age, begin, end) {
  if (age <= begin) return { ink: from };
  if (age >= end) return { ink: to };
  const t = (age - begin) / (end - begin);
  const blend = t * t * (3 - 2 * t);
  return { ink: from.map((c, i) => c + (to[i] - c) * blend) };
}

// Each reignition has a different rise, burn length and peak. Sample those
// values once per pulse, only changing them while the star is dark. The
// continuous clock slows with fuel age, preserving the moving wave fronts.
export const scintillate = (clock, width) => `
    var pulseClock: f32 = (${clock})-0.085*(1.+s.y)*q*phase;
    var pulseTime: f32 = pulseClock+0.079*sin(5.61*s.z+2.27*pulseClock);
    var pulseSeed: f32 = floor(pulseTime);
    var pulseHeat: f32 = fract(pulseSeed*0.618034+s.y+0.411*id);
    var pulseFuel: f32 = fract(pulseSeed*0.414214+s.x+0.737*s.z);
    var beatAge: f32 = fract(pulseTime);
    var attack: f32 = 0.103+0.073*pulseHeat;
    var quench: f32 = ${width}+0.19*pulseFuel-0.036;
    var glow: f32 = smoothstep(0.,attack,beatAge)*(1.-smoothstep(attack,quench,beatAge));
    glow *= 0.77+0.28*pulseHeat;
    ${finishPulse}
`;

export const incandescent = (amount) => `
    var peak: f32 = glow*(${amount});
    if(lane<1.5) { size *= 1.+0.13*peak; }
    tint = mix(tint,vec3f(1.,0.94,0.82),0.23*peak*hot);
`;
