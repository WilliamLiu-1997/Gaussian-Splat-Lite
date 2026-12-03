import { SplatModifier } from "gaussian-splat-lite";

function tripShader(wgsl) {
  const vector = wgsl ? "let" : "vec3";
  const scalar = wgsl ? "let" : "float";
  return `
    ${vector} p = center + renderOrigin;
    ${scalar} sway = sin(p.y * 1.35 + p.z * 0.65 - tripTime);
    ${scalar} ripple = sin(p.x * 1.6 + sway * 1.8 + tripTime * 0.7);
    center.x += sway * 0.19 * tripStrength;
    center.y += ripple * 0.13 * tripStrength;

    ${scalar} colorTime = tripTime * 1.5;
    ${scalar} drift = sin(p.x * 0.7 + p.z * 0.4 - colorTime);
    ${scalar} phase = length(p.xz) * 0.95 + p.y * 0.65 + drift * 0.55 - colorTime;
    ${vector} rainbow = cos(vec3(phase) + vec3(0.0, 2.0944, 4.1888)) * 0.39 + vec3(0.64);
    ${scalar} light = clamp(dot(color.rgb, vec3(0.21, 0.72, 0.07)), 0.0, 1.0) * 0.75 + 0.25;
    color = vec4(mix(color.rgb, rainbow * light, min(tripStrength * 0.825, 1.0)), color.a);
  `;
}

export const tripModifier = new SplatModifier({
  uniforms: {
    tripTime: { type: "float", value: 0 },
    tripStrength: { type: "float", value: 1 },
  },
  glsl: tripShader(false),
  wgsl: tripShader(true),
});
