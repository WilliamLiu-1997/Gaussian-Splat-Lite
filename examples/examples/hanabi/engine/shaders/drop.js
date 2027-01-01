// A pearl starts with no extra downward speed. Squaring the eased
// distance keeps the full drop and gives released grains its derivative.
export const drop = (age, drag, speed, coast) => /* wgsl */ `
    var decayD: f32 = exp(-1.6*${drag}*${age});
    var slipD: f32 = 1.-decayD;
    var fallD: f32 = (${speed})*slipD;
    var velocityD: f32 = 3.2*fallD*decayD;
    pos.y -= fallD*slipD/${drag}+velocityD*${coast};
    extraVelocity.y -= velocityD;
`;
