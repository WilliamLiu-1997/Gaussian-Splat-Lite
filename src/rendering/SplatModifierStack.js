import { modifierItems, modifierKey } from "./SplatModifierPrograms.js";

/** One owner's ordered modifiers and parameters. Renderers hold the programs. */
export class SplatModifierStack {
  constructor(items, parameters, onChange) {
    this.items = items;
    this.key = modifierKey(items);
    this.parameters = parameters;
    this.source = parameters.source;
    this.version = 0;
    this.parameterNames = new Set(
      items.flatMap((item) => Object.keys(item.uniforms)),
    );
    // Programs in use, by renderer.
    this.programs = new Map();
    this.disposed = false;
    parameters.stacks.add(this);
    this.source?.stacks.add(this);
    this.onChange = onChange;
    for (const item of items) item.stacks.add(this);
  }

  static replace(stack, modifiers, parameters, onChange) {
    const items = modifierItems(modifiers);
    if (!items.length) return null;
    if (stack?.key === modifierKey(items)) return stack;
    return new SplatModifierStack(items, parameters, onChange);
  }

  invalidate() {
    this.version++;
    this.onChange();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.parameters.stacks.delete(this);
    this.source?.stacks.delete(this);
    for (const item of this.items) item.stacks.delete(this);
    for (const [programs, program] of this.programs)
      programs.removeUser(program, this);
    this.programs.clear();
  }
}
