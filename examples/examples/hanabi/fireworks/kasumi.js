import { incandescent, sparkle } from "../engine/shaders/sparkle.js";
// Small flowers split from moving parent stars with their inherited drift.
// All children of a single parent separate at exactly the same instant.
export default {
  variants: ["霞草", "流萤小菊", "金霞垂枝", "银霰花束"],
  stars: 1640,
  drag: 1.18,
  gravity: 1.27,
  life: 3.87,
  trail: 0.46,
  shape: `
    var cluster: f32 = floor(star/41.);
    var levelC: f32 = 0.975-0.05*cluster;
    var azC: f32 = noiseKey+cluster*2.399963;
    var outC: f32 = sqrt(1.-levelC*levelC);
    // All children match the carrier's launch, drag and gravitational drift.
    s.x = fract(0.754878*cluster+0.031*noiseKey);
    s.z = fract(0.56984*cluster+0.057*noiseKey);
    delay = 0.033*s.x;
    life = model.w*(0.82+0.16*s.y);
    dir = vec3f(outC*cos(azC),levelC,outC*sin(azC));
    speed = 0.82+0.11*cos(3.*azC);
    if(variant==1) { speed = 0.53+0.43*abs(cos(azC*2.)); }
    if(variant==2) { dir.y = 0.35+0.57*levelC; gravity *= 1.97; }
    if(variant==3) { dir = vec3f(0.91*dir.x,0.82*dir.y+0.24,0.74*dir.z); speed *= 0.91; }
    speed *= 0.89+0.19*s.x;
    paint = mix(primary,heart,step(0.64,id));
    ash = secondary;
    tip *= 1.07;
    filament *= 0.092;
    if(variant==2) { filament = 0.49; strand *= 2.13; }
  `,
  burn: `
    var burstKey: f32 = floor(star/41.)*2.399963+noiseKey;
    var splitAge: f32 = 0.98+0.31*sin(3.*burstKey)+0.083*cos(burstKey);
    if (variant==1) { splitAge += 0.57*(1.-dir.y); }
    if (variant==2) { splitAge += 0.47; }
    if (variant==3) { splitAge = 0.87+0.73*abs(dir.x)+0.17*s.z; }
    var bloomAge: f32 = max(0.,q-splitAge);
    var grainZ: f32 = 2.*id-1.;
    var flowerDir: vec3f = vec3f(vec2f(cos(angle),sin(angle))*sqrt(max(0.,1.-grainZ*grainZ)),grainZ);
    var jetC: f32 = exp(-2.1*bloomAge);
    if (variant==2) { flowerDir.y -= (1.08+0.51*s.y)*bloomAge; }
    pos += flowerDir*radius*(0.112+0.084*s.x+0.047*s.y)*(1.-jetC+2.1*jetC*coast*smoothstep(0.,0.046,bloomAge));

    ${sparkle("bloomAge*(1.48+1.53*s.y)+id", 0.51)}
    var started: f32 = smoothstep(0.,0.19,bloomAge);
    var leaderC: f32 = 1.-step(0.5,f32(u32(star)%41u));
    var parentLight: f32 = 0.93*leaderC*(1.-smoothstep(0.22,0.91,q));
    power *= mix(parentLight,0.061+1.85*glow,started);
    tint = mix(honey,tint,started);
    ${incandescent("started")}
  `,
};
