import {
  glslUniformArgs,
  nodeUniforms,
  shaderSignature,
} from "./modifierShader.js";
import { N } from "./tsl/shaderUtils.js";

function fragmentSource(item, language, params, name) {
  const body = item.options[language];
  if (typeof body !== "string")
    throw new Error(
      `The splat fragment shader modifier needs ${language.toUpperCase()} for this backend`,
    );
  const glsl = language === "glsl";
  const signature = shaderSignature(
    language,
    name,
    "vec4",
    [
      ["gslColor", "vec4"],
      ["uv", "vec2"],
      ["peakAlpha", "float"],
    ],
    params,
  );
  return `${signature} {
    ${glsl ? "vec4" : "var"} color = gslColor;
    ${body}
    return color;
  }`;
}

/** Specialize the classic fragment shader for the renderer's ordered modifiers. */
export function glslFragmentModifier(shader, modifiers, values, uniforms) {
  if (!modifiers.length) return shader;
  const declarations = [];
  const calls = [];
  for (const [index, item] of modifiers.entries()) {
    const params = item.parameters(values);
    const fn = `gslFragmentModifier${index}`;
    const args = glslUniformArgs(
      params,
      uniforms,
      `gslFragmentParam${index}`,
      declarations,
    );
    declarations.push(fragmentSource(item, "glsl", params, fn));
    calls.push(
      `color = ${fn}(${["color", "vSplatUv", "peakAlpha", ...args].join(", ")});`,
    );
  }
  return shader.replace(
    "#define GSL_FRAGMENT_MODIFIER_HOOK",
    () => `
    #define GSL_FRAGMENT_MODIFIER
    ${declarations.join("\n")}
    vec4 GSL_FRAGMENT_APPLY(vec4 color, float peakAlpha) {
      ${calls.join("\n")}
      return color;
    }
  `,
  );
}

/** Apply each modifier to the color left by the preceding one. */
export function nodeFragmentModifier(modifiers, values, language) {
  if (!modifiers.length) return null;
  const steps = modifiers.map((item, index) => {
    const parameters = item.parameters(values);
    const params = nodeUniforms(parameters);
    const tsl = item.options.tsl;
    if (tsl)
      return (color, uv, peakAlpha) => tsl({ color, uv, peakAlpha }, params);

    const fn = N[language === "wgsl" ? "wgslFn" : "glslFn"](
      fragmentSource(item, language, parameters, `gslFragmentModifier${index}`),
    );
    return (color, uv, peakAlpha) =>
      color.assign(fn(color, uv, peakAlpha, ...Object.values(params)));
  });
  return (color, uv, peakAlpha) => {
    for (const step of steps) step(color, uv, peakAlpha);
  };
}
