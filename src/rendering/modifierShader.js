import { uniformBinding } from "./tsl/shaderUtils.js";

export const wgslTypes = {
  float: "f32",
  int: "i32",
  uint: "u32",
  bool: "bool",
  vec2: "vec2f",
  vec3: "vec3f",
  vec4: "vec4f",
  mat3: "mat3x3f",
  mat4: "mat4x4f",
};

export function shaderSignature(language, name, result, fields, parameters) {
  const inputs = [
    ...fields,
    ...Object.entries(parameters).map(([name, spec]) => [name, spec.type]),
  ];
  if (language === "glsl") {
    const args = inputs.map(([name, type]) => `${type} ${name}`).join(", ");
    return `${result} ${name}(${args})`;
  }
  const args = inputs
    .map(([name, type]) => `${name}: ${wgslTypes[type]}`)
    .join(", ");
  return `fn ${name}(${args}) -> ${wgslTypes[result]}`;
}

export function glslUniformArgs(parameters, uniforms, prefix, declarations) {
  return Object.entries(parameters).map(([name, spec]) => {
    const key = `${prefix}_${name}`;
    uniforms[key] = spec;
    declarations.push(`uniform ${spec.type} ${key};`);
    return key;
  });
}

export function nodeUniforms(parameters) {
  return Object.fromEntries(
    Object.entries(parameters).map(([name, spec]) => [
      name,
      uniformBinding(parameters, name, spec.type),
    ]),
  );
}
