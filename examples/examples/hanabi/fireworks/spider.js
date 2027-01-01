// Fast, fine-spoked breaks. The sparks within one ray have a small spread
// of launch velocities, giving each streak its own taper as it brakes.
export default {
  variants: ["银线蛛菊", "错落长针", "双层剑菊", "金丝散尾"],
  stars: 512,
  drag: 1.74,
  gravity: 1.29,
  life: 2.7,
  trail: 1.43,
  shape: `
    var ray: f32 = floor(star/8.);
    var a: f32 = ray*2.399963+noiseKey;
    var depthS: f32 = (ray+0.5)/32.-1.;
    var reach: f32 = 0.84+0.205*fract(5.723*ray+noiseKey*0.0421);
    var ring: f32 = f32(u32(ray)%2u);
    dir = normalize(vec3f(sqrt(1.-depthS*depthS)*vec2f(cos(a),sin(a)),depthS)+(s-0.5)*0.019);
    speed = reach*(0.97+0.057*s.z);
    delay = 0.017*s.y;
    ash = mix(primary,vec3f(1.,0.74,0.42),0.34);
    tip *= 0.71; scatter *= 0.34; filament *= 1.11;
    if(variant==1){
      speed *= 0.62+0.55*ring;
      paint = mix(secondary,primary,ring); ash = paint*0.62;
      life *= 0.81+0.23*ring;
    } else if(variant==2){
      speed *= 0.51+0.54*ring;
      delay += (1.-ring)*0.46;
      paint = mix(heart,primary,ring); ash = paint*0.76;
      dir.y += 0.07*(1.-ring);
    } else if(variant==3){
      paint = honey; ash = copper; glitter *= 2.;
      strand *= 1.24;
    }
  `,
  motion: `
    if(variant==3){
      var splinter: f32 = max(q-0.71-0.18*id,0.);
      pos += (s-0.5)*radius*0.18*(1.-exp(-2.1*(splinter+coast*smoothstep(0.,0.06,splinter))));
    }
  `,
  burn: `
    tint = mix(tint,secondary,smoothstep(0.47,0.74,phase)*hot);
    power *= 1.-0.33*smoothstep(0.28,0.64,phase);
  `,
};
