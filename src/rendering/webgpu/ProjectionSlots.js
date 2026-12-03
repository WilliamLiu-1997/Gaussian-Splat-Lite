import { makeGenerateUniforms } from "../uniforms.js";
import { createProjectionKernel } from "./ProjectionKernel.js";

const SLOTS_PER_VIEW = 4;

const emptyTextures = Object.entries(makeGenerateUniforms()).filter(
  ([, uniform]) => uniform.value?.isTexture,
);

// An interrupted draw can leave a slot in the pool before its first submission.
function takeUnsubmittedSlots(slots, pipelines) {
  const pending = slots.filter(
    ({ node }) => !pipelines.has(node) || !pipelines.get(node).pipeline,
  );
  for (const slot of pending) slots.splice(slots.indexOf(slot), 1);
  return pending;
}

function assertCompiled(renderer, slots) {
  // Three r187 can resolve after a GPU pipeline failed to compile.
  for (const { node } of slots) {
    const { pipeline } = renderer._pipelines.get(node);
    const gpu = pipeline && renderer.backend.get(pipeline);
    if (!gpu?.pipeline || gpu.error)
      throw new Error("WebGPU splat projection pipeline failed to compile");
  }
}

function unbind(uniforms) {
  let changed = false;
  for (const [name, { value }] of emptyTextures) {
    if (uniforms[name].value !== value) {
      uniforms[name].value = value;
      changed = true;
    }
  }
  return changed;
}

/** Each slot can bind one source range per compute submission. */
export class ProjectionSlots {
  constructor(createBindings, releaseNode) {
    this.createBindings = createBindings;
    this.releaseNode = releaseNode;
    this.programs = new Map();
    this.views = [this.createPlain(1), []];
  }

  createPlain(eyes) {
    return Array.from({ length: SLOTS_PER_VIEW }, () => this.create(eyes));
  }

  async prepareStereo(renderer) {
    const slots = this.createPlain(2);
    try {
      await renderer.compileComputeAsync(slots.map(({ node }) => node));
      assertCompiled(renderer, slots);
    } catch (error) {
      for (const { node } of slots) node.dispose();
      throw error;
    }
    this.views[1] = slots;
  }

  create(eyeCount, modifierProgram) {
    const bindings = this.createBindings();
    const uniforms = { ...bindings.uniforms, ...makeGenerateUniforms() };
    const node = createProjectionKernel({
      ...bindings,
      uniforms,
      eyeCount,
      modifierProgram,
    });
    return { uniforms, node };
  }

  modifierSlots(program, eyes) {
    return program.resource("projection", () => {
      const views = [[], []];
      this.programs.set(program, views);
      return {
        views,
        dispose: () => {
          this.programs.delete(program);
          for (const slots of views)
            for (const { node } of slots) this.releaseNode(node);
        },
      };
    }).views[eyes - 1];
  }

  async prepareModifierProgram(renderer, program, eyes) {
    if (program.disposed) return;
    const slots = this.modifierSlots(program, eyes);
    // Mono can draw on demand while its first slot compiles.
    if (eyes === 1)
      await this.prepareModifierSlots(renderer, program, eyes, slots, 1);
    if (!program.disposed)
      await this.prepareModifierSlots(
        renderer,
        program,
        eyes,
        slots,
        SLOTS_PER_VIEW,
      );
  }

  async prepareModifierSlots(renderer, program, eyes, slots, target) {
    const extra = takeUnsubmittedSlots(slots, renderer._pipelines);
    while (slots.length + extra.length < target)
      extra.push(this.create(eyes, program));
    try {
      if (extra.length)
        await renderer.compileComputeAsync(extra.map(({ node }) => node));
      for (const { node } of takeUnsubmittedSlots(slots, renderer._pipelines))
        node.dispose();
      assertCompiled(renderer, [...slots, ...extra]);
    } catch (error) {
      for (const { node } of extra) node.dispose();
      throw error;
    }
    if (program.disposed) {
      for (const { node } of extra) node.dispose();
    } else {
      slots.push(...extra);
    }
  }

  dispatch(renderer, accumulator, cameras, pending) {
    const eyes = cameras.length;
    const slots = this.views[eyes - 1];
    if (!slots)
      throw new RangeError("WebGPU Splat projection supports one or two views");
    let next = 0;
    let cursors;
    for (const entry of accumulator.mapping) {
      const { node: mesh, base, count, matrixWorld } = entry;
      const drawn = cameras.some((camera) => camera.layers.test(mesh.layers));
      const stack = drawn && mesh.shaderModifierStack;
      const slot = stack
        ? accumulator.modifierPrograms.acquire(stack, (program) => {
            const slots = this.modifierSlots(program, eyes);
            if (!slots.length) slots.push(this.create(eyes, program));
            if (slots.length === 1) return slots[0];
            cursors ??= new Map();
            const cursor = cursors.get(slots) ?? 0;
            cursors.set(slots, cursor + 1);
            return slots[cursor % slots.length];
          })
        : slots[next++ % slots.length];
      // Submit the preceding range before changing its source bindings.
      if (pending.includes(slot.node)) {
        renderer.compute(pending);
        pending.length = 0;
      }
      if (drawn) accumulator.prepareUniforms(mesh, slot.uniforms, matrixWorld);
      else unbind(slot.uniforms);
      slot.uniforms.targetBase.value = base;
      slot.uniforms.targetCount.value = drawn ? count : 0;
      slot.node.count = count;
      pending.push(slot.node);
    }
  }

  compact(refresh, resized, backend) {
    for (const slot of [this.views, ...this.programs.values()].flat(2)) {
      // Prepared-only slots have no live bindings to refresh.
      if (backend.has(slot.node) && (unbind(slot.uniforms) || resized))
        refresh.add(slot.node);
    }
  }

  dispose() {
    for (const slots of this.views)
      for (const { node } of slots) node.dispose();
  }
}
