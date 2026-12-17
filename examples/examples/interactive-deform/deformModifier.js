import { SplatModifier } from "gaussian-splat-lite";
import { Vector3 } from "three";
import { deformSplat } from "../shared/deformSplat.js";

function deformShader(wgsl) {
  const scalar = wgsl ? "let" : "float";
  const vector = wgsl ? "let" : "vec3";
  return `
    ${vector} pull = pullOffset * pullStrength;
    ${vector} radial = (center - grabPoint) / pullRadius;
    ${scalar} t = length(radial);
    center += pull * (1.0 - smoothstep(0.0, 1.0, t));

    if (t > 0.0 && t < 1.0 && dot(pull, pull) > 0.0) {
      ${vector} gradient = radial * (-6.0 * (1.0 - t) / pullRadius);
      ${deformSplat(wgsl, ["pull", "gradient"])}
    }
  `;
}

export const deformModifier = new SplatModifier({
  glsl: deformShader(false),
  wgsl: deformShader(true),
  uniforms: {
    grabPoint: { type: "worldPosition", value: new Vector3() },
    pullOffset: { type: "vec3", value: new Vector3() },
    pullStrength: { type: "float", value: 1 },
    pullRadius: { type: "float", value: 0.5 },
  },
});
