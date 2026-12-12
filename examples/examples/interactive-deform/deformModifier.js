import { SplatModifier } from "gaussian-splat-lite";
import { Vector3 } from "three";

function deformShader(wgsl) {
  const scalar = wgsl ? "let" : "float";
  const vector = wgsl ? "let" : "vec3";
  const toLocal = (v) =>
    `(${v} + 2.0 * cross(rotation.xyz, cross(rotation.xyz, ${v}) - rotation.w * ${v}))`;

  // Fixed indices let the shader keep the three rows in registers.
  const pair = (i, j, axis) => `{
        ${vector} a = rows[${i}];
        ${vector} b = rows[${j}];
        ${scalar} aa = dot(a, a);
        ${scalar} bb = dot(b, b);
        ${scalar} ab = dot(a, b);
        if (ab * ab > 1e-12 * aa * bb) {
          changed = true;
          ${scalar} gap = aa - bb;
          ${scalar} twiceAB = 2.0 * ab;
          ${scalar} tangent = twiceAB / (abs(gap) + length(vec2(gap, twiceAB)));
          ${wgsl ? "var" : "vec2"} cosSin = normalize(vec2(1.0, tangent));
          if (gap < 0.0) { cosSin.y = -cosSin.y; }
          rows[${i}] = cosSin.x * a + cosSin.y * b;
          rows[${j}] = cosSin.x * b - cosSin.y * a;

          ${vector} axis = ${axis};
          ${scalar} w = 1.0 + cosSin.x;
          rotation = vec4(w * rotation.xyz + rotation.w * axis + cross(rotation.xyz, axis),
                          w * rotation.w - dot(rotation.xyz, axis));
        }
      }`;

  return `
    ${vector} pull = pullOffset * pullStrength;
    ${vector} radial = (center - grabPoint) / pullRadius;
    ${scalar} t = length(radial);
    center += pull * (1.0 - smoothstep(0.0, 1.0, t));

    if (t > 0.0 && t < 1.0 && dot(pull, pull) > 0.0) {
      // In the splat's frame each axis v deforms to v + pull * dot(gradient, v).
      rotation = normalize(rotation);
      ${vector} localPull = ${toLocal("pull")};
      ${vector} gradient = ${toLocal("radial")} * (-6.0 * (1.0 - t) / pullRadius);
      ${vector} weightedGradient = gradient * scale;
      ${wgsl ? "var rows = mat3x3f" : "mat3 rows = mat3"}(
        vec3(scale.x, 0.0, 0.0) + localPull.x * weightedGradient,
        vec3(0.0, scale.y, 0.0) + localPull.y * weightedGradient,
        vec3(0.0, 0.0, scale.z) + localPull.z * weightedGradient
      );

      // Stop once all three row pairs are orthogonal within tolerance.
      for (${wgsl ? "var" : "int"} sweep = 0; sweep < 4; sweep++) {
        ${wgsl ? "var" : "bool"} changed = false;
        ${pair(0, 1, "vec3(0.0, 0.0, cosSin.y)")}
        ${pair(1, 2, "vec3(cosSin.y, 0.0, 0.0)")}
        ${pair(2, 0, "vec3(0.0, cosSin.y, 0.0)")}
        if (!changed) { break; }
      }
      rotation = normalize(rotation);
      scale = vec3(length(rows[0]), length(rows[1]), length(rows[2]));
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
