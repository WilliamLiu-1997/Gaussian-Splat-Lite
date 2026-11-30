/** Each ordered combination owns its compiled resources. Uniform edits keep the same combination. */
export class SplatModifierStack {
  constructor(items, onChange) {
    this.items = items;
    this.useSeed = items.some((item) => item.useSeed);
    this.resources = new Map();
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
    if (!this.resources.has(key)) this.resources.set(key, create());
    return this.resources.get(key);
  }

  dispose() {
    for (const value of this.resources.values()) value.dispose();
    this.resources.clear();
    for (const item of this.items) item.stacks.delete(this);
  }
}
