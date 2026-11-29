import { Vector3 } from "three";
import { N, uniformBinding } from "./tsl/shaderUtils.js";

const wgslTypes = {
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
const fields = ["center", "renderOrigin", "scale", "rotation", "color", "seed"];

/** A binding belongs to one mesh or renderer. Shader text is immutable. */
export class SplatModifier {
  constructor({ uniforms, useSeed = false, ...options }, onChange) {
    this.options = options;
    this.useSeed = useSeed;
    this.uniforms = Object.create(null);
    this.resources = new Map();
    this.version = 0;
    this.onChange = onChange;
    for (const [name, spec] of Object.entries(uniforms ?? {})) {
      if (
        !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) ||
        fields.includes(name) ||
        /^(gl_|gsl)/i.test(name) ||
        (spec.type !== "worldPosition" && !Object.hasOwn(wgslTypes, spec.type))
      ) {
        throw new Error(`Invalid splat modifier uniform: ${name}`);
      }
      this.uniforms[name] = {
        type: spec.type,
        value: spec.type === "worldPosition" ? spec.value.clone() : spec.value,
      };
    }
    if (!options.glsl && !options.wgsl && !options.tsl)
      throw new Error("A splat modifier needs GLSL, WGSL or TSL");
  }
  // Each draw/compute binding owns its origin. Accumulators can be displayed and
  // regenerated at different origins while sharing the same modifier.
  parameters(origin) {
    return Object.fromEntries(
      Object.entries(this.uniforms).map(([name, spec]) => {
        if (spec.type !== "worldPosition") return [name, spec];
        const relative = new Vector3();
        return [
          name,
          {
            type: "vec3",
            get value() {
              return relative.subVectors(spec.value, origin);
            },
          },
        ];
      }),
    );
  }
  setUniform(name, value) {
    if (!Object.hasOwn(this.uniforms, name))
      throw new Error(`Unknown splat modifier uniform: ${name}`);
    const uniform = this.uniforms[name];
    if (uniform.type === "worldPosition") uniform.value.copy(value);
    else {
      if (typeof value !== "object" && uniform.value === value) return;
      uniform.value = value;
    }
    this.invalidate();
  }
  invalidate() {
    this.version++;
    this.onChange?.();
  }
  resource(key, create) {
    if (!this.resources.has(key)) this.resources.set(key, create());
    return this.resources.get(key);
  }
  dispose() {
    this.onChange = null;
    for (const value of this.resources.values()) value.dispose();
    this.resources.clear();
  }
}

function source(binding, stage, language, params) {
  const body = binding.options[language];
  if (typeof body !== "string")
    throw new Error(
      `The ${stage} splat modifier needs ${language.toUpperCase()} for this backend`,
    );
  const name = `gsl${stage}Modifier`;
  const glsl = language === "glsl";
  const v3 = glsl ? "vec3" : "vec3f";
  const v4 = glsl ? "vec4" : "vec4f";
  const m4 = glsl ? "mat4" : "mat4x4f";
  const inputs = [
    ["gslRelative", "vec3"],
    ["gslScale", "vec3"],
    ["gslRotation", "vec4"],
    ["gslColor", "vec4"],
    ["seed", "uint"],
    ["renderOrigin", "vec3"],
    ...params.map(([n, s]) => [n, s.type]),
  ];
  const args = inputs
    .map(([n, t]) => (glsl ? `${t} ${n}` : `${n}: ${wgslTypes[t]}`))
    .join(", ");
  const mut = glsl ? v3 : "var";
  return `${glsl ? `mat4 ${name}(${args})` : `fn ${name}(${args}) -> ${m4}`} {
    ${mut} center = gslRelative;
    ${mut} scale = gslScale;
    ${glsl ? v4 : "var"} rotation = gslRotation;
    ${glsl ? v4 : "var"} color = gslColor;
    ${body}
    return ${m4}(${v4}(center, 0.0), ${v4}(scale, 0.0), rotation, color);
  }`;
}

/** Specialize the classic shader once. Values retain their per-binding uniform objects. */
export function glslModifier(shader, binding, stage, uniforms) {
  if (!binding)
    return shader.replace(
      "#define GSL_MODIFIER_HOOK",
      "#define GSL_RENDER_SEED 0",
    );
  const params = Object.entries(
    binding.parameters(uniforms.renderOrigin.value),
  );
  for (const [name, spec] of params) uniforms[`gslParam_${name}`] = spec;
  return shader.replace(
    "#define GSL_MODIFIER_HOOK",
    () => `
    #define GSL_MODIFIER
    #define GSL_RENDER_SEED ${Number(stage === "Render" && binding.useSeed)}
    uniform vec3 renderOrigin;
    ${params.map(([n, s]) => `uniform ${s.type} gslParam_${n};`).join("\n")}
    ${source(binding, stage, "glsl", params)}
    #define GSL_APPLY(c,s,r,col,id) gsl${stage}Modifier(c,s,r,col,id,renderOrigin${params.map(([n]) => `,gslParam_${n}`).join("")})
  `,
  );
}

/** The same field contract is used by TSL and native shader bodies. */
export function nodeModifier(binding, stage, language, uniforms) {
  if (!binding) return null;
  const parameters = binding.parameters(uniforms.renderOrigin.value);
  const entries = Object.entries(parameters);
  const params = Object.fromEntries(
    entries.map(([name, spec]) => [
      name,
      uniformBinding(parameters, name, spec.type),
    ]),
  );
  const renderOrigin = uniformBinding(uniforms, "renderOrigin", "vec3");
  const tsl = binding.options.tsl;
  const fn = tsl
    ? null
    : N[language === "wgsl" ? "wgslFn" : "glslFn"](
        source(binding, stage, language, entries),
      );
  return (record, seed) => {
    const scale = record.lnScales.exp().toVar();
    const rotation = record.quaternion;
    const color = record.rgba;
    if (tsl) {
      tsl(
        { center: record.center, renderOrigin, scale, rotation, color, seed },
        params,
      );
    } else {
      const result = fn(
        record.center,
        scale,
        rotation,
        color,
        seed,
        renderOrigin,
        ...Object.values(params),
      ).toVar();
      record.center.assign(result.element(0).xyz);
      scale.assign(result.element(1).xyz);
      rotation.assign(result.element(2));
      color.assign(result.element(3));
    }
    const positive = scale.greaterThan(0);
    const lnScales = N.select(positive, scale, 1).log();
    // Select the bits first because a constant bitcast to -Infinity is invalid WGSL.
    const bits = N.select(
      positive,
      N.floatBitsToUint(lnScales),
      N.uint(0xff800000),
    );
    record.lnScales.assign(N.uintBitsToFloat(bits));
  };
}
