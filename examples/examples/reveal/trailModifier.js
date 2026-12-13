import { SplatModifier } from "gaussian-splat-lite";
import { Vector3 } from "three";

export const segments = 400;
export const flareWidths = [0.07379, 1 / Math.sqrt(26), 1 / Math.sqrt(9.6)];
export const tailWidths = [0.01613, 0.06065, 0.23063];

// The fixed records carry track/layer in red, segment or birth in green,
// and lifetime in blue (0 for the ribbon, -1 for the head).
function trailShader(wgsl) {
  const scalar = wgsl ? "var" : "float";
  const vector = wgsl ? "let" : "vec3";
  const integer = wgsl ? "let" : "int";
  const int = wgsl ? "i32" : "int";
  return `
    ${scalar} track = floor(color.r / 3.0);
    ${integer} layer = ${int}(color.r - track * 3.0);
    ${scalar} life = color.b;
    ${scalar} peak = 0.0;
    ${vector} axis = vec3(1.0, 0.0, 0.0);
    ${vector} turn = 2.0 * cross(rotation.xyz, axis);
    ${vector} tangent = axis + rotation.w * turn + cross(rotation.xyz, turn);
    if (life == 0.0) {
      ${scalar} phase = flight * ${segments}.0 - color.g;
      ${scalar} lo = clamp(phase - ${segments * 0.12}.0, 0.0, 1.0);
      ${scalar} hi = clamp(phase, 0.0, 1.0);
      ${scalar} mid = 0.5 * (lo + hi);
      ${scalar} t = (color.g + mid) / ${segments}.0;
      center += tangent * ((mid - 0.5) * scale.x);
      ${scalar} energy = power * smoothstep(0.0, 0.025, t)
        * pow(max(0.0, 1.0 - (flight - t) / 0.12), 1.4) * (hi - lo) * scale.x;
      scale = vec3(max(0.78 * scale.x, 1.5 * scale.y), scale.y, scale.y);
      peak = min(1.0, energy * vec3(0.62883, 0.61609, 0.31194)[layer]
        / (${Math.sqrt(2 * Math.PI)} * scale.x));
      color = vec4(vec3(0.98, 0.98, 0.85)[layer], vec3(0.99, 0.96, 0.9)[layer],
        vec3(0.95, 0.97, 1.0)[layer], peak);
    } else {
      if (life < 0.0) {
        if (track == 0.0) { center = lightA; }
        else if (track == 1.0) { center = lightB; }
        else { center = lightC; }
        peak = power;
        scale = vec3(scale.y * (1.0 + 0.07 * sin(pulse + track)));
      } else {
        ${scalar} age = clamp((flight - color.g) / life, 0.0, 1.0);
        center += tangent * (scale.x * age * (0.8 + 0.2 * age));
        peak = min(1.0, power * scale.z * inverseScale
          * smoothstep(0.0, 0.09, age) * pow(1.0 - age, 1.15));
        scale = vec3(scale.y);
      }
      ${scalar} inner = 0.18 * peak;
      ${scalar} outer = 0.045 * peak;
      ${scalar} core = 1.0 - (1.0 - peak) / ((1.0 - inner) * (1.0 - outer));
      color = vec4(1.0, vec3(1.0, 0.965, 0.9)[layer],
        vec3(1.0, 0.914, 0.8)[layer], vec3(core, inner, outer)[layer]);
    }
  `;
}

export const trailModifier = new SplatModifier({
  glsl: trailShader(false),
  wgsl: trailShader(true),
  uniforms: {
    lightA: { type: "worldPosition", value: new Vector3() },
    lightB: { type: "worldPosition", value: new Vector3() },
    lightC: { type: "worldPosition", value: new Vector3() },
    flight: { type: "float", value: 0 },
    power: { type: "float", value: 0 },
    pulse: { type: "float", value: 0 },
    inverseScale: { type: "float", value: 1 },
  },
});
