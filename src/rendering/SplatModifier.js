import { Vector3 } from "three";
import {
  checkUniformName,
  fragmentFields,
  splatFields,
} from "./SplatParameters.js";
import {
  glslUniformArgs,
  nodeUniforms,
  shaderSignature,
  wgslTypes,
} from "./modifierShader.js";
import { N, uniformBinding } from "./tsl/shaderUtils.js";

/** Reusable shader code and uniform defaults. */
class ShaderModifier {
  constructor({ uniforms, ...options }, fragment) {
    this.options = options;
    this.uniforms = Object.create(null);
    this.stacks = new Set();
    this.version = 0;
    for (const [name, spec] of Object.entries(uniforms ?? {})) {
      checkUniformName(name, fragment ? fragmentFields : splatFields);
      // A pixel has no world position to compare a uniform with.
      if (
        (fragment || spec.type !== "worldPosition") &&
        !Object.hasOwn(wgslTypes, spec.type)
      )
        throw new Error(`Invalid uniform type for ${name}: ${spec.type}`);
      this.uniforms[name] = {
        type: spec.type,
        value: spec.value.clone?.() ?? spec.value,
      };
    }
    if (!options.glsl && !options.wgsl && !options.tsl)
      throw new Error("A splat modifier needs GLSL, WGSL or TSL");
  }
  // Each draw/compute binding owns its origin. Accumulators can be displayed and
  // regenerated at different origins while sharing the same modifier.
  parameters(values, origin) {
    return Object.fromEntries(
      Object.entries(this.uniforms).map(([name, spec]) => {
        const worldPosition = spec.type === "worldPosition";
        const vector =
          worldPosition || spec.type === "vec3" ? new Vector3() : null;
        return [
          name,
          {
            type: worldPosition ? "vec3" : spec.type,
            get value() {
              const value = values.value?.[name] ?? spec.value;
              if (worldPosition) return vector.subVectors(value, origin);
              return vector && value.isColor
                ? vector.setFromColor(value)
                : value;
            },
          },
        ];
      }),
    );
  }
  invalidate() {
    this.version++;
    for (const stack of this.stacks) stack.invalidate();
  }
}

/** Runs for each Splat of the meshes and streaming sources it is given to. */
export class SplatModifier extends ShaderModifier {
  get isSplatModifier() {
    return true;
  }
  constructor(options) {
    super(options, false);
  }
}

/** Runs for each pixel of every Splat a renderer draws. */
export class SplatFragmentModifier extends ShaderModifier {
  get isSplatFragmentModifier() {
    return true;
  }
  constructor(options) {
    super(options, true);
  }
}

function source(binding, language, params, name) {
  const body = binding.options[language];
  if (typeof body !== "string")
    throw new Error(
      `The splat shader modifier needs ${language.toUpperCase()} for this backend`,
    );
  const glsl = language === "glsl";
  const v3 = glsl ? "vec3" : "vec3f";
  const v4 = glsl ? "vec4" : "vec4f";
  const m4 = glsl ? "mat4" : "mat4x4f";
  const signature = shaderSignature(
    language,
    name,
    "mat4",
    [
      ["gslCenterShape", "vec4"],
      ["gslScale", "vec3"],
      ["gslRotation", "vec4"],
      ["gslColor", "vec4"],
      ["seed", "uint"],
      ["storageIndex", "uint"],
      ["renderOrigin", "vec3"],
    ],
    params,
  );
  const mut = glsl ? v3 : "var";
  return `${signature} {
    ${mut} center = gslCenterShape.xyz;
    ${glsl ? "float" : "var"} shapeAmount = gslCenterShape.w;
    ${mut} scale = gslScale;
    ${glsl ? v4 : "var"} rotation = gslRotation;
    ${glsl ? v4 : "var"} color = gslColor;
    ${body}
    return ${m4}(${v4}(center, shapeAmount), ${v4}(scale, 0.0), rotation, color);
  }`;
}

/** Specialize the classic shader once. Values follow uniforms.modifierParameters. */
export function glslModifiers(shader, program, uniforms) {
  if (!program) return shader;
  const values = uniforms.modifierParameters;
  const declarations = [];
  const calls = [];
  for (const [index, item] of program.items.entries()) {
    const params = item.parameters(values, uniforms.renderOrigin.value);
    const fn = `gslShaderModifier${index}`;
    const args = glslUniformArgs(
      params,
      uniforms,
      `gslParam${index}`,
      declarations,
    );
    declarations.push(source(item, "glsl", params, fn));
    calls.push(
      `splat = ${fn}(splat[0], splat[1].xyz, splat[2], splat[3], ${["seed", "storageIndex", "renderOrigin", ...args].join(", ")});`,
    );
  }
  return shader.replace(
    "#define GSL_MODIFIER_HOOK",
    () => `
    #define GSL_MODIFIER
    uniform vec3 renderOrigin;
    ${declarations.join("\n")}
    mat4 GSL_APPLY(vec4 centerShape, vec3 s, vec4 r, vec4 col, uint seed, uint storageIndex) {
      mat4 splat = mat4(centerShape, vec4(s, 0.0), r, col);
      ${calls.join("\n")}
      return splat;
    }
  `,
  );
}

/** The same field contract is used by TSL and native shader bodies. */
export function nodeModifiers(program, language, uniforms) {
  if (!program) return null;
  const renderOrigin = uniformBinding(uniforms, "renderOrigin", "vec3");
  const values = uniforms.modifierParameters;
  const steps = program.items.map((item, index) => {
    const parameters = item.parameters(values, uniforms.renderOrigin.value);
    const params = nodeUniforms(parameters);
    const tsl = item.options.tsl;
    if (tsl) return (fields) => tsl({ ...fields }, params);

    const fn = N[language === "wgsl" ? "wgslFn" : "glslFn"](
      source(item, language, parameters, `gslShaderModifier${index}`),
    );
    return (fields) => {
      const { center, scale, rotation, color, seed, storageIndex } = fields;
      const result = fn(
        N.vec4(center, fields.shapeAmount),
        scale,
        rotation,
        color,
        seed,
        storageIndex,
        renderOrigin,
        ...Object.values(params),
      ).toVar();
      center.assign(result.element(0).xyz);
      fields.shapeAmount.assign(result.element(0).w);
      scale.assign(result.element(1).xyz);
      rotation.assign(result.element(2));
      color.assign(result.element(3));
    };
  });
  return (record, seed, storageIndex) => {
    const scale = record.lnScales.exp().toVar();
    const fields = {
      center: record.center,
      shapeAmount: record.shapeAmount,
      scale,
      rotation: record.quaternion,
      color: record.rgba,
      renderOrigin,
      seed,
      storageIndex,
    };
    for (const step of steps) step(fields);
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
