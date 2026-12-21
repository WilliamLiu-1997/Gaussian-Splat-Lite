let nextModifierId = 0;
const modifierIds = new WeakMap();

/** Validated execution order. A repeated modifier keeps its first position. */
export function modifierItems(modifiers) {
  if (!Array.isArray(modifiers))
    throw new TypeError("Expected a modifier array");
  const items = [...new Set(modifiers)];
  for (const item of items) {
    if (item?.isSplatModifier !== true)
      throw new TypeError("Expected a SplatModifier");
  }
  return items;
}

/** Identifies an ordered modifier list. */
export function modifierKey(items) {
  return items
    .map((item) => {
      let id = modifierIds.get(item);
      if (id === undefined) {
        id = nextModifierId++;
        modifierIds.set(item, id);
      }
      return id;
    })
    .join(",");
}

/** Shaders one renderer built for an ordered modifier list, one per variant. */
class SplatModifierProgram {
  constructor(items, key, pending) {
    this.items = items;
    this.key = key;
    this.glslTag = `/* GSL modifiers ${key} */`;
    this.resources = new Map();
    this.users = new Set();
    this.cached = true;
    this.prepared = false;
    this.error = null;
    this.used = false;
    this.pending = pending;
    this.compiled = null;
    this.disposed = false;
  }
  fail(error) {
    this.cached = false;
    this.error = error;
    this.dispose();
  }
  resource(name, create) {
    if (this.error) throw this.error;
    let value = this.resources.get(name);
    if (!value) {
      value = create();
      this.resources.set(name, value);
    }
    return value;
  }
  compileOnce(build) {
    this.compiled ??= this.compile(build);
    return this.compiled;
  }
  get compiling() {
    return this.pending.has(this) ? this.compiled : null;
  }
  async compile(build) {
    this.pending.add(this);
    try {
      await Promise.resolve();
      if (!this.disposed) await build();
    } catch (error) {
      this.cached = false;
      this.prepared = false;
      if (this.items.length) this.compiled = null;
      else this.error = error;
      throw error;
    } finally {
      this.pending.delete(this);
      // An active stack can keep a failed material alive across a retry.
      if (this.disposed || !this.compiled) this.clearResources();
    }
  }
  dispose() {
    this.disposed = true;
    if (!this.pending.has(this)) this.clearResources();
  }
  clearResources() {
    for (const value of this.resources.values()) value.dispose();
    this.resources.clear();
  }
}

/**
 * The modifier programs cached by one renderer. A list stays cached from its
 * first prepare or use until it is released, and is freed once unused.
 */
export class SplatModifierPrograms {
  constructor(compile) {
    this.compile = compile;
    this.captures = new Set();
    this.programs = new Map();
    this.pending = new Set();
    this.disposed = false;
    this.base = this.getProgram([], "");
  }

  async attachCapture(capture) {
    this.captures.add(capture);
    const work = [];
    for (const program of this.programs.values()) {
      if (program.prepared)
        work.push(capture.prepareProgram(program.items, program.key));
    }
    await Promise.all(work);
  }

  detachCapture(capture) {
    this.captures.delete(capture);
  }

  /** Explicit preparation waits for GPU compilation; ordinary draws build on demand. */
  async prepare(modifiers) {
    if (this.disposed) throw new Error("Splat renderer is disposed");
    const items = modifierItems(modifiers);
    if (!items.length) return;
    const key = modifierKey(items);
    const ready = this.prepareProgram(items, key);
    if (!this.captures.size) return ready;

    const work = [ready];
    for (const capture of this.captures)
      work.push(capture.prepareProgram(items, key));
    await Promise.all(work);
  }

  async prepareProgram(items, key) {
    if (this.base.error) throw this.base.error;
    const program = this.getProgram(items, key);
    if (program.error) throw program.error;
    program.cached = true;
    program.prepared = true;
    try {
      await program.compileOnce(async () => {
        await this.compile(program);
        await this.base.compiled;
      });
    } catch (error) {
      this.discardUnused(program);
      throw error;
    }
  }

  getProgram(items, key) {
    let program = this.programs.get(key);
    if (!program) {
      program = new SplatModifierProgram(items, key, this.pending);
      this.programs.set(key, program);
    }
    return program;
  }

  discardUnused(program) {
    // An overlapping release and prepare can replace this entry.
    if (
      (!program.used || (!program.cached && !program.users.size)) &&
      !program.compiled &&
      this.programs.get(program.key) === program
    )
      this.free(program);
  }

  getCachedModifiers() {
    const lists = [];
    for (const program of this.programs.values()) {
      if (program.cached && program.items.length)
        lists.push([...program.items]);
    }
    return lists;
  }

  /** Remove a list from the cache. Users keep it until they switch away. */
  release(modifiers) {
    const items = modifierItems(modifiers);
    if (!items.length) return;
    const key = modifierKey(items);
    this.releaseProgram(key);
    for (const capture of this.captures) capture.releaseProgram(key);
  }

  releaseProgram(key) {
    const program = this.programs.get(key);
    if (!program) return;
    program.cached = false;
    program.prepared = false;
    if (!program.users.size) this.free(program);
  }

  /** Bind the stack once its backend resource has been built successfully. */
  acquire(stack, select) {
    const bound = stack.programs.get(this);
    if (bound) return select(bound);
    const program = this.getProgram(stack.items, stack.key);
    let resource;
    try {
      resource = select(program);
    } catch (error) {
      this.discardUnused(program);
      throw error;
    }
    program.cached = true;
    program.used = true;
    program.users.add(stack);
    stack.programs.set(this, program);
    return resource;
  }

  removeUser(program, user) {
    if (!program.users.delete(user)) return;
    if (!program.cached && !program.users.size) this.free(program);
  }

  free(program) {
    this.programs.delete(program.key);
    program.dispose();
  }

  async dispose() {
    this.disposed = true;
    this.captures.clear();
    for (const program of this.programs.values()) {
      for (const user of program.users) user.programs.delete(this);
      program.users.clear();
      program.dispose();
    }
    this.programs.clear();
    // A released modifier can still be compiling after leaving the cache.
    await Promise.allSettled(
      [...this.pending].map((program) => program.compiled),
    );
  }
}
