// Work-buffer programs depend on the ordered shaders and output format.
const programs = new WeakMap();

export class SplatModifierStack {
  constructor(items, parameters, onChange) {
    this.parameters = parameters;
    this.source = parameters.source;
    this.version = 0;
    this.useSeed = items.some((item) => item.useSeed);
    let variants = programs.get(items[0]);
    if (!variants) {
      variants = new Set();
      programs.set(items[0], variants);
    }
    let cache;
    for (const variant of variants) {
      if (
        items.length === variant.items.length &&
        items.every((item, i) => item === variant.items[i])
      ) {
        cache = variant;
        break;
      }
    }
    if (!cache) {
      const parameterNames = new Set(
        items.flatMap((item) => Object.keys(item.uniforms)),
      );
      cache = { items, parameterNames, resources: new Map(), users: 0 };
      variants.add(cache);
    }
    cache.users++;
    this.cache = cache;
    this.items = cache.items;
    this.parameterNames = cache.parameterNames;
    parameters.stacks.add(this);
    this.source?.stacks.add(this);
    this.onChange = onChange;
    for (const item of items) item.stacks.add(this);
  }

  static replace(stack, modifiers, parameters, onChange) {
    if (!Array.isArray(modifiers))
      throw new TypeError("Expected a modifier array");
    if (!modifiers.length) return null;

    const items = [...new Set(modifiers)];
    if (
      stack?.items.length === items.length &&
      items.every((item, i) => item === stack.items[i])
    )
      return stack;

    for (const item of items) {
      if (item?.isSplatModifier !== true)
        throw new TypeError("Expected a SplatModifier");
    }
    return new SplatModifierStack(items, parameters, onChange);
  }

  invalidate() {
    this.version++;
    this.onChange();
  }

  resource(key, create) {
    const { resources } = this.cache;
    if (!resources.has(key)) resources.set(key, create());
    return resources.get(key);
  }

  dispose() {
    const cache = this.cache;
    if (!cache) return;
    this.cache = null;
    this.parameters.stacks.delete(this);
    this.source?.stacks.delete(this);
    for (const item of this.items) item.stacks.delete(this);
    if (--cache.users === 0) {
      programs.get(this.items[0]).delete(cache);
      for (const value of cache.resources.values()) value.dispose();
      cache.resources.clear();
    }
  }
}
