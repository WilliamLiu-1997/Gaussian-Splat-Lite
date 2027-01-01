export const curtainDuration = 1.25;

// A straight golden curtain and three clustered waterfalls.
export default {
  ground: true,
  stars: 464,
  drag: 1.25,
  gravity: 0,
  life: 2.12,
  trail: 1.18,
  profiles: {
    0: { stars: 732, drag: 0.8, life: 1.83, trail: 1.4 },
  },
  variants: ["金线瀑布", "弧顶流瀑", "分幕珠帘", "连瓣垂瀑"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    if (variant==0) {
      // Preserve the original even spacing and fall. The carrier travels
      // from ground level unlit, including any grains shed on the way up.
      var across: f32 = axis+spiral-0.5;
      var top: f32 = 22.5;
      var nozzleW: f32 = floor(spiral*4.);
      base.x = span*(axis+(nozzleW+0.5)*0.25-0.5);
      // Four fixed sources per bank. Neighbouring strands share a
      // small depth bias, then fan out gently as they turn over.
      base.z += 0.52*(fract((axis*4.+nozzleW)*0.754878+0.41)-0.5);
      var bundleW: f32 = floor(star/12.);
      var tiltW: f32 = fract(0.56984*bundleW+0.0137*noiseKey)-0.5;
      var depthW: f32 = 0.82*tiltW+1.28*(id-0.5)+0.38*(s.y-0.5);
      handoff = vec3f(span*across-base.x,top+0.44*(s.y-0.5),depthW);
      flight = 0.47+0.015*top;
      liftGain = 0.;
      delay = s.x*${curtainDuration};
      // A slight sideways spread at turnover, damped by the existing drag.
      arrival.x = 0.38*(s.y-0.5)+0.22*tiltW;
      arrival.z = 0.56*depthW+0.26*(s.z-0.5);
      speed = 1./(radius*drag);
      dir = arrival;
      tip = 0.57; scatter = 0.61; glitter = 1.73;
      paint = mix(primary,secondary,step(0.78,s.z));
      ash = mix(paint,copper,0.42);
    } else {
      var packets: f32 = 3.+floor(3.*fract(noiseKey*0.61803));
      var packet: f32 = floor(spiral*packets);
      var code: f32 = packet+noiseKey*0.015625;
      var groupW: vec3f = fract(sin(vec3f(14.13,6.31,10.71)*code)*527.43);
      var sourceX: f32 = axis+(packet+0.24+0.52*groupW.x)/packets-0.5;
      var spreadX: f32 = (s.x-0.5)*0.34+(id-0.5)*0.17;
      var across: f32 = sourceX+spreadX;
      var edge: f32 = min(1.,abs(across)/3.);
      var top: f32 = 0.;
      if (variant==1) {
        top = 12.+14.*(1.-edge*edge);
        delay = 0.58*edge+0.19*groupW.z;
      } else if (variant==2) {
        var upper: f32 = smoothstep(-0.22,0.25,cos(6.283185*sourceX));
        top = 15.+10.*upper;
        delay = 0.42*upper+0.22*groupW.z;
      } else {
        top = 21.+4.6*cos(6.283185*sourceX);
        delay = 0.23*(1.+sin(6.283185*sourceX))+0.29*groupW.z;
      }
      top += 5.9*(groupW.y-0.5)+6.8*(s.y-0.5);
      delay += 0.12*fract(noiseKey*0.33)+0.63*s.z;
      base.x = span*sourceX;
      handoff = vec3f(span*spreadX,top,(id-0.5)*4.8+(groupW.x-0.5)*3.3);
      flight = 0.38+0.016*top+0.1*s.x;
      // Carry the spread through the turnover before the downward spray.
      arrival = vec3f(handoff.x*0.79,1.7+4.9*id,handoff.z*0.77);
      speed = 1./(radius*drag);
      dir = vec3f(arrival.x,0.,arrival.z);
      tip = 0.52; scatter = 0.78; glitter = 2.23;
      paint = mix(primary,secondary,step(0.88,s.x));
      ash = mix(paint,copper,0.55);
    }
  `,
  motion: `
    // The descending shower is ejected at turnover. Choose its initial
    // downward speed from its height and travel time. The main integrator
    // already accounts for gravity and the braking of detached sparks.
    var fallW: f32 = 1.92+0.32*s.x+0.17*s.z;
    if (variant==0) {
      fallW = 1.74-0.125*s.x+0.10*(s.z-0.5);
      pos.x += (s.x-0.56)*q*0.69;
    } else {
      fallW += 0.014*(handoff.y-19.);
      pos.x += (s.y-0.48)*q*0.82;
    }
    var slideW: f32 = (1.-exp(-k*fallW))/k;
    var jetW: f32 = (handoff.y-g*(fallW-slideW)/k)/slideW;
    pos.y -= jetW*(fallTime+exp(-k*q)*dustTime);
  `,
  burn: `
    if (variant==0) {
      power *= 0.79*smoothstep(0.35,3.2,pos.y)*(0.14+0.86*smoothstep(0.,0.085,t));
    } else {
      // An ember keeps the brightness it had at release. Old sparks at the
      // apex never light up in unison when their parent brightens below.
      var ignite: f32 = 0.11+0.26*s.x;
      power *= (0.022+0.98*smoothstep(ignite,ignite+0.36,q));
      power *= (0.29+0.57*s.y)*smoothstep(0.3,3.7,pos.y);
      tint = mix(tint,copper,0.47*smoothstep(0.78,1.94,q));
    }
  `,
};
