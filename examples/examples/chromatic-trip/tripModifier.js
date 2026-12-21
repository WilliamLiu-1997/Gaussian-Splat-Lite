import { SplatModifier } from "gaussian-splat-lite";
import { deformSplat } from "../shared/deformSplat.js";

function tripShader(wgsl) {
  const vector = wgsl ? "let" : "vec3";
  const scalar = wgsl ? "let" : "float";
  return `
    if (tripStrength > 0.0) {
      ${vector} p = center + renderOrigin;
      ${vector} swayWave = vec3(0.0, 1.35, 0.65);
      ${vector} rippleWave = vec3(1.6, 0.0, 0.0);
      ${scalar} swayPhase = dot(p, swayWave) - tripTime;
      ${scalar} sway = sin(swayPhase);
      ${scalar} ripplePhase = dot(p, rippleWave) + sway * 1.8 + tripTime * 0.7;
      ${vector} swayOffset = vec3(0.19 * tripStrength, 0.0, 0.0);
      ${vector} rippleOffset = vec3(0.0, 0.13 * tripStrength, 0.0);
      center += swayOffset * sway + rippleOffset * sin(ripplePhase);

      ${vector} swayGradient = swayWave * cos(swayPhase);
      ${vector} rippleGradient = (rippleWave + swayGradient * 1.8) * cos(ripplePhase);
      ${deformSplat(wgsl, ["swayOffset", "swayGradient"], ["rippleOffset", "rippleGradient"])}

      ${scalar} colorTime = tripTime * 1.5;
      ${scalar} drift = sin(p.x * 0.7 + p.z * 0.4 - colorTime);
      ${scalar} phase = length(p.xz) * 0.95 + p.y * 0.65 + drift * 0.55 - colorTime;
      ${vector} rainbow = cos(vec3(phase) + vec3(0.0, 2.0944, 4.1888)) * 0.39 + vec3(0.64);
      ${scalar} light = clamp(dot(color.rgb, vec3(0.21, 0.72, 0.07)), 0.0, 1.0) * 0.75 + 0.25;
      color = vec4(mix(color.rgb, rainbow * light, min(tripStrength * 0.825, 1.0)), color.a);
    }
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
