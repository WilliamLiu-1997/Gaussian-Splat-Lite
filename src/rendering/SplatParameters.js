// Names a modifier's shader code already uses, per stage.
export const splatFields = [
  "center",
  "renderOrigin",
  "scale",
  "rotation",
  "color",
  "shapeAmount",
  "seed",
  "storageIndex",
];
export const fragmentFields = ["color", "uv", "peakAlpha"];

export function checkUniformName(name, fields) {
  if (
    typeof name !== "string" ||
    !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) ||
    fields.includes(name) ||
    /^(gl_|gsl)/i.test(name)
  )
    throw new TypeError(`Invalid splat modifier uniform name: ${String(name)}`);
}

// A mesh, streaming source or renderer owns the values it passes to shaders.
export class SplatParameters {
  constructor(fields = splatFields) {
    this.fields = fields;
    this.values = Object.create(null);
    this.stacks = new Set();
    this.source = null;
  }

  inherit(source) {
    if (this.source === source) return;
    this.source = source;
    Object.setPrototypeOf(this.values, source.values);
  }

  get(name) {
    return Object.hasOwn(this.values, name) ? this.values[name] : undefined;
  }

  set(name, value) {
    checkUniformName(name, this.fields);
    if (
      typeof value !== "number" &&
      typeof value !== "boolean" &&
      !(
        value?.isVector2 ||
        value?.isVector3 ||
        value?.isVector4 ||
        value?.isColor ||
        value?.isMatrix3 ||
        value?.isMatrix4
      )
    )
      throw new TypeError(
        "Expected a number, boolean, Three.js vector, color or matrix",
      );

    const previous = this.values[name];
    if (typeof value === "object") {
      // Only reuse an owned object. An inherited vector belongs to the source.
      const own = this.get(name);
      if (own?.constructor === value.constructor) own.copy(value);
      else this.values[name] = value.clone();
    } else {
      this.values[name] = value;
      if (previous === value) return false;
    }

    return this.invalidate(name, previous, value);
  }

  delete(name) {
    if (!Object.hasOwn(this.values, name)) return false;
    const previous = this.values[name];
    delete this.values[name];
    const next = this.values[name];
    return previous !== next && this.invalidate(name, previous, next);
  }

  invalidate(name, previous, next) {
    let changed = false;
    for (const stack of this.stacks) {
      if (!stack.parameterNames.has(name)) continue;
      if (stack.parameters !== this && stack.parameters.get(name) !== undefined)
        continue;
      // Modifiers on one stack can declare different defaults for the same name.
      if (
        (previous === undefined || next === undefined) &&
        stack.items.every(
          (item) =>
            !item.uniforms[name] ||
            item.uniforms[name].value === (previous ?? next),
        )
      )
        continue;
      stack.invalidate();
      changed = true;
    }
    return changed;
  }
}
