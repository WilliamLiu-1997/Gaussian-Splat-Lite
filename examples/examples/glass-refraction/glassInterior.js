import { SplatModifier } from "gaussian-splat-lite";
import { Vector3 } from "three";

export const bevelRadius = 0.065;
export const sphereRadius = 1.35;

function cropShader(wgsl) {
  const vector = wgsl ? "let" : "vec3";
  const scalar = wgsl ? "let" : "float";
  return `
    ${vector} p = abs(center - glassCenter);
    ${vector} q = p - vec3(1.0 - ${bevelRadius});
    ${scalar} boxDistance = length(max(q, vec3(0.0))) + min(max(max(q.x, q.y), q.z), 0.0) - ${bevelRadius};
    ${scalar} distanceToWall = -mix(boxDistance, length(p) - ${sphereRadius}, glassSphere);
    if (distanceToWall <= 0.0) {
      color.a = 0.0;
    } else {
      ${scalar} radius = max(scale.x, max(scale.y, scale.z)) * glassStdDev;
      scale *= min(1.0, distanceToWall / max(radius, 1e-8));
    }
  `;
}

export function cropToGlass(maxStdDev) {
  return new SplatModifier({
    uniforms: {
      glassCenter: { type: "worldPosition", value: new Vector3() },
      glassSphere: { type: "float", value: 0 },
      glassStdDev: { type: "float", value: maxStdDev },
    },
    glsl: cropShader(false),
    wgsl: cropShader(true),
  });
}
