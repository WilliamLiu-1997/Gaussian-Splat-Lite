import { sparkle } from "../engine/shaders/sparkle.js";

// Core structures in the Naniwa Yodogawa festival's fireworks dictionary.
// https://www.yodohanabi.com/dictionary.html
export default {
  variants: ["雌雄芯", "大叶入", "万华镜芯", "星屑芯银波二变"],
  stars: 1120,
  drag: 1.41,
  gravity: 1.04,
  life: 2.83,
  trail: 0.96,
  shape: `
    speed = 0.971+0.055*s.y;
    life = model.w*(0.962+0.035*s.z);
    fadeStart = 0.85;
    ash = mix(primary,copper,0.39);
    if (variant==0) {
      // 雌雄芯. A few substantial, slowly braking stars reach through
      // the much finer points of the pistil, inside its pale outer guard.
      if (id<0.039) {
        drag *= 0.77;
        speed = 0.59+0.105*s.x;
        gravity *= 1.43;
        tip *= 2.63;
        strand *= 1.53;
        filament *= 2.32;
        paint = heart;
        ash = honey;
      } else if (id<0.39) {
        speed = 0.439+0.027*s.x;
        drag *= 1.18;
        tip *= 0.99;
        strand *= 0.49;
        paint = secondary;
        ash = 0.83*paint;
        life *= 0.84;
      } else {
        filament *= 0.42;
        strand *= 0.67;
        tip *= 0.86;
      }
    } else if (variant==1) {
      // 大葉入. Broad, bright comets catch the fine outer shell at
      // full spread, then pull ahead as the finer stars begin to fade.
      if (id<0.049) {
        drag = 1.12;
        speed = 1.014+0.034*s.x;
        gravity *= 1.5;
        tip *= 2.82;
        strand *= 1.82;
        filament *= 2.46;
        glitter *= 1.35;
        paint = heart;
        ash = mix(heart,honey,0.56);
      } else {
        speed *= 0.978+0.025*s.z;
        drag *= 1.08;
        strand *= 0.39;
        filament *= 0.28;
        ash = primary;
        life *= 0.855;
      }
    } else if (variant==2) {
      // 万華鏡芯. Fourteen packets of thirty-five stars travel as units
      // before uncurling into small spheres around their moving centres.
      if (star<490.) {
        var packetP: f32 = floor(star/35.);
        var heightP: f32 = 1.-(packetP+0.5)/7.;
        var rimP: f32 = sqrt(max(0.,1.-heightP*heightP));
        var bearingP: f32 = packetP*2.399963+0.047*noiseKey;
        dir = vec3f(cos(bearingP)*rimP,heightP,sin(bearingP)*rimP);
        s.x=fract(0.75488*packetP); s.z=fract(0.56984*packetP);
        speed = 0.525+0.047*sin(5.1*packetP);
        delay = 0.011*fract(packetP*0.48);
        paint = mix(secondary,heart,step(0.,cos(3.77*packetP)));
        ash = 0.83*paint;
        tip *= 1.23;
        strand *= 0.37;
        filament *= 0.36;
      } else {
        // The moving clusters use the first 490 slots, so redistribute
        // the outer 630 over their own sphere.
        var poleP: f32 = (star-489.5)/315.-1.;
        dir=vec3f(vec2f(cos(angle),sin(angle))*sqrt(1.-poleP*poleP),poleP);
        strand *= 0.88;
        filament *= 0.63;
        ash = mix(honey,primary,0.52);
      }
    } else {
      // キラ芯. Fine stardust at several depths seen through silver
      // streamers which change body colour twice (銀波・二化).
      if (id<0.59) {
        speed = 0.13+0.47*sqrt(s.x);
        drag *= 1.12;
        gravity *= 0.76;
        tip *= 1.18;
        strand *= 0.21;
        filament *= 0.22;
        paint = mix(heart,vec3f(1.,0.87,0.61),s.y);
        ash = honey;
      } else {
        strand *= 1.24;
        filament *= 1.18;
        scatter *= 0.59;
        tip *= 1.13;
      }
    }
  `,
  motion: `
    if (variant==2 && star<490.) {
      var groupP: f32 = floor(star/35.);
      var splitP: f32 = max(0.,q-0.716-0.18*sin(groupP*3.56));
      var localP: f32 = star-35.*groupP;
      var zP: f32 = (localP+0.5)/17.5-1.;
      var xyP: f32 = sqrt(max(0.,1.-zP*zP));
      var subDirP: vec3f = vec3f(vec2f(cos(angle),sin(angle))*xyP,zP);
      var brakeP: f32 = exp(-2.21*splitP);
      pos += radius*(0.10+0.065*id)*subDirP*(1.-brakeP+2.21*brakeP*coast*smoothstep(0.,0.08,splitP));
    }
    if (variant==3 && id>=0.59) {
      var tP: f32 = q+0.117*(s.z-0.5);
      var silverP: vec3f = vec3f(0.83,0.92,1.);
      paint = mix(mix(silverP,primary,smoothstep(0.4,0.87,tP)),secondary,smoothstep(1.13,1.65,tP));
      ash = mix(silverP,paint,0.85);
    }
  `,
  burn: `
    if (variant==0 && id>=0.39) {
      power *= 0.79;
    } else if (variant==1) {
      if (id<0.049) {
        power *= 0.51+0.73*smoothstep(0.18,1.15,q);
      } else {
        power *= 0.18+0.61*smoothstep(0.21,0.53,q);
        tint = mix(tint,secondary,smoothstep(0.75,1.27,q-0.2*(s.z-0.5)));
      }
    } else if (variant==2 && star<490.) {
      var triggerP: f32 = 0.716+0.18*sin(floor(star/35.)*3.56);
      power *= 1.13*smoothstep(triggerP,triggerP+0.127,q);
    } else if (variant==3 && id<0.59) {
      ${sparkle("q*(1.74+1.27*s.z)+id", 0.51)}
      power *= (0.087+1.79*glow)*smoothstep(0.28,0.59,q);
    }
  `,
};
