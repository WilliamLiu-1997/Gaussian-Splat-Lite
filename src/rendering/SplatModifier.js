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

/** Shader text is immutable. Every mesh and renderer holding it shares its uniforms. */
export class SplatModifier {
  get isSplatModifier() {
    return true;
  }
  constructor({ uniforms, useSeed = false, ...options }) {
    this.options = options;
    this.useSeed = useSeed;
    this.uniforms = Object.create(null);
    this.stacks = new Set();
    this.version = 0;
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
        const worldPosition = spec.type === "worldPosition";
        if (!worldPosition && spec.type !== "vec3") return [name, spec];
        const vector = new Vector3();
        return [
          name,
          {
            type: "vec3",
            get value() {
              const value = spec.value;
              if (worldPosition) return vector.subVectors(value, origin);
              return value.isColor ? vector.setFromColor(value) : value;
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
    for (const stack of this.stacks) stack.onChange();
  }
}

function source(binding, stage, language, params, name) {
  const body = binding.options[language];
  if (typeof body !== "string")
    throw new Error(
      `The ${stage} splat modifier needs ${language.toUpperCase()} for this backend`,
    );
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
  const declarations = [];
  const calls = [];
  for (const [index, item] of binding.items.entries()) {
    const params = Object.entries(item.parameters(uniforms.renderOrigin.value));
    const fn = `gsl${stage}Modifier${index}`;
    const args = [];
    for (const [name, spec] of params) {
      const key = `gslParam${index}_${name}`;
      uniforms[key] = spec;
      declarations.push(`uniform ${spec.type} ${key};`);
      args.push(key);
    }
    declarations.push(source(item, stage, "glsl", params, fn));
    const seed = stage === "Mesh" || item.useSeed ? "id" : "0u";
    calls.push(
      `splat = ${fn}(splat[0].xyz, splat[1].xyz, splat[2], splat[3], ${[seed, "renderOrigin", ...args].join(", ")});`,
    );
  }
  return shader.replace(
    "#define GSL_MODIFIER_HOOK",
    () => `
    #define GSL_MODIFIER
    #define GSL_RENDER_SEED ${Number(stage === "Render" && binding.useSeed)}
    uniform vec3 renderOrigin;
    ${declarations.join("\n")}
    mat4 GSL_APPLY(vec3 c, vec3 s, vec4 r, vec4 col, uint id) {
      mat4 splat = mat4(vec4(c, 0.0), vec4(s, 0.0), r, col);
      ${calls.join("\n")}
      return splat;
    }
  `,
  );
}

/** The same field contract is used by TSL and native shader bodies. */
export function nodeModifier(binding, stage, language, uniforms) {
  if (!binding) return null;
  const renderOrigin = uniformBinding(uniforms, "renderOrigin", "vec3");
  const steps = binding.items.map((item, index) => {
    const parameters = item.parameters(uniforms.renderOrigin.value);
    const entries = Object.entries(parameters);
    const params = Object.fromEntries(
      entries.map(([name, spec]) => [
        name,
        uniformBinding(parameters, name, spec.type),
      ]),
    );
    const tsl = item.options.tsl;
    const fn = tsl
      ? null
      : N[language === "wgsl" ? "wgslFn" : "glslFn"](
          source(item, stage, language, entries, `gsl${stage}Modifier${index}`),
        );
    return (fields, seed) => {
      const id = stage === "Mesh" || item.useSeed ? seed : N.uint(0);
      if (tsl) {
        tsl({ ...fields, renderOrigin, seed: id }, params);
      } else {
        const { center, scale, rotation, color } = fields;
        const result = fn(
          center,
          scale,
          rotation,
          color,
          id,
          renderOrigin,
          ...Object.values(params),
        ).toVar();
        center.assign(result.element(0).xyz);
        scale.assign(result.element(1).xyz);
        rotation.assign(result.element(2));
        color.assign(result.element(3));
      }
    };
  });
  return (record, seed) => {
    const scale = record.lnScales.exp().toVar();
    const fields = {
      center: record.center,
      scale,
      rotation: record.quaternion,
      color: record.rgba,
    };
    for (const step of steps) step(fields, seed);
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
