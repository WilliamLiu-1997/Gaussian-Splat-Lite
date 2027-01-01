// An airborne half-shell. Low silver spray traces its open equator.
export default {
  variants: ["潮冠半球", "浪中双穹", "横渡浪峰", "错时涌金"],
  stars: 634,
  drag: 1.56,
  gravity: 1.12,
  life: 2.62,
  trail: 0.72,
  shape: `
    var elevation: f32 = 0.02+0.98*spiral;
    var rim: f32 = sqrt(1.-elevation*elevation);
    dir = vec3f(rim*cos(angle),0.87*elevation,rim*sin(angle));
    speed = 0.91+0.102*s.y;
    gravity *= 1.08-0.36*elevation;
    if (variant==1 && id<0.36) {
      speed *= 0.59;
      delay += 0.24+0.12*s.x;
      paint = heart;
    }
    if (variant==2) {
      dir.y *= 0.58+0.29*dir.x;
      delay += 0.39*(1.+dir.x);
      dir.z *= 0.88;
      strand *= 1.58;
    }
    if (variant==3) {
      var overtone: f32 = step(0.64,id);
      dir.y = 0.77*elevation+0.061*s.z;
      delay += 0.39*overtone+0.13*s.y;
      speed *= 1.03-0.46*overtone;
      strand *= 1.2-0.83*overtone;
      paint = mix(honey,heart,overtone);
    }
    if (elevation<0.16) {
      speed *= 0.99+0.13*s.x;
      paint = secondary;
      strand *= 1.92;
      life *= 0.61+0.27*s.z;
    }
    ash = mix(paint,vec3f(0.85,0.91,1.),0.28);
    scatter = 0.74;
    filament = 0.63;
  `,
  burn: `
    power *= 0.12+0.76*smoothstep(0.,0.15,q-0.11*s.x);
    if (variant>=2) { power *= 0.78; }
  `,
};
