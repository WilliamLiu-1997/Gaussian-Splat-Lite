// A streaming input passes the same ordered array to all its current batches.
const resourcesByList = new WeakMap();

export class SplatModifierStack {
  constructor(items, onChange) {
    this.items = items;
    this.useSeed = items.some((item) => item.useSeed);
    let cache = resourcesByList.get(items);
    if (!cache) {
      cache = { resources: new Map(), users: 0 };
      resourcesByList.set(items, cache);
    }
    cache.users++;
    this.cache = cache;
    this.onChange = onChange;
    for (const item of items) item.stacks.add(this);
  }

  /** Returns the same stack when the modifier is already in it. */
  static add(stack, modifier, onChange) {
    if (modifier?.isSplatModifier !== true)
      throw new TypeError("Expected a SplatModifier");
    const items = stack?.items ?? [];
    if (items.includes(modifier)) return stack;
    return new SplatModifierStack([...items, modifier], onChange);
  }

  /** Returns the same stack when the modifier is not in it. */
  static remove(stack, modifier, onChange) {
    if (!stack?.items.includes(modifier)) return stack;
    const items = stack.items.filter((item) => item !== modifier);
    return items.length ? new SplatModifierStack(items, onChange) : null;
  }

  get version() {
    return this.items.reduce((sum, item) => sum + item.version, 0);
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
    for (const item of this.items) item.stacks.delete(this);
    if (--cache.users === 0) {
      resourcesByList.delete(this.items);
      for (const value of cache.resources.values()) value.dispose();
      cache.resources.clear();
    }
  }
}
