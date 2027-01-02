import { uint, uvec3, vec3 } from "three/tsl";

// The same unsigned permutation works on a single carrier or a vector of
// particle IDs. Keep all 32 bits until the last step.
export function scramble(key, bits) {
  const v = key.toVar();
  v.assign(v.bitXor(v.shiftRight(bits(16))).mul(uint(0x7feb352d)));
  v.assign(v.bitXor(v.shiftRight(bits(15))).mul(uint(0x846ca68b)));
  return v.bitXor(v.shiftRight(bits(16)));
}

export function unpack(key) {
  return vec3(uvec3(key).bitAnd(uvec3(1023, 1047552, 1072693248))).div(
    vec3(1024, 1048576, 1073741824),
  );
}
