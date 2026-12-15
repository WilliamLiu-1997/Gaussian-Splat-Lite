import { makeGenerateUniforms, resetGenerateTextures } from "../uniforms.js";
import { createProjectionKernel } from "./ProjectionKernel.js";

const SLOTS_PER_PROGRAM = 4;

// An interrupted draw can leave a slot in the pool before its first submission.
function takeUnsubmittedSlots(slots, pipelines) {
  const pending = slots.filter(
    ({ node }) => !pipelines.has(node) || !pipelines.get(node).pipeline,
  );
  for (const slot of pending) slots.splice(slots.indexOf(slot), 1);
  return pending;
}

// Three can resolve compileComputeAsync after a GPU pipeline failed to compile.
export function assertCompiled(renderer, nodes) {
  for (const node of nodes) {
    const { pipeline } = renderer._pipelines.get(node);
    const gpu = pipeline && renderer.backend.get(pipeline);
    if (!gpu?.pipeline || gpu.error)
      throw new Error(`WebGPU pipeline failed to compile: ${node.name}`);
  }
}

/** Each slot can bind one source range per compute submission. */
export class ProjectionSlots {
  constructor(createBindings, releaseNode) {
    this.createBindings = createBindings;
    this.releaseNode = releaseNode;
    this.base = Array.from({ length: SLOTS_PER_PROGRAM }, () => this.create());
    this.modifiers = new Set();
  }

  create(modifierProgram) {
    const bindings = this.createBindings();
    const uniforms = { ...bindings.uniforms, ...makeGenerateUniforms() };
    const node = createProjectionKernel({
      ...bindings,
      uniforms,
      modifierProgram,
    });
    return { uniforms, node };
  }

  modifierSlots(program) {
    return program.resource("projection", () => {
      const slots = [];
      this.modifiers.add(slots);
      return {
        slots,
        dispose: () => {
          this.modifiers.delete(slots);
          for (const { node } of slots) this.releaseNode(node);
        },
      };
    }).slots;
  }

  async prepareModifierProgram(renderer, program) {
    if (program.disposed) return;
    const slots = this.modifierSlots(program);
    // A draw can create a slot on demand while the first one compiles.
    await this.prepareModifierSlots(renderer, program, slots, 1);
    if (!program.disposed)
      await this.prepareModifierSlots(
        renderer,
        program,
        slots,
        SLOTS_PER_PROGRAM,
      );
  }

  async prepareModifierSlots(renderer, program, slots, target) {
    const extra = takeUnsubmittedSlots(slots, renderer._pipelines);
    while (slots.length + extra.length < target)
      extra.push(this.create(program));
    try {
      if (extra.length)
        await renderer.compileComputeAsync(extra.map(({ node }) => node));
      for (const { node } of takeUnsubmittedSlots(slots, renderer._pipelines))
        node.dispose();
      assertCompiled(
        renderer,
        [...slots, ...extra].map(({ node }) => node),
      );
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
    let next = 0;
    let cursors;
    for (const entry of accumulator.mapping) {
      const { node: mesh, base, count, matrixWorld } = entry;
      const drawn = cameras.some((camera) => camera.layers.test(mesh.layers));
      const stack = drawn && mesh.shaderModifierStack;
      const slot = stack
        ? accumulator.modifierPrograms.acquire(stack, (program) => {
            const slots = this.modifierSlots(program);
            if (!slots.length) slots.push(this.create(program));
            if (slots.length === 1) return slots[0];
            cursors ??= new Map();
            const cursor = cursors.get(slots) ?? 0;
            cursors.set(slots, cursor + 1);
            return slots[cursor % slots.length];
          })
        : this.base[next++ % this.base.length];
      // Submit the preceding range before changing its source bindings.
      if (pending.includes(slot.node)) {
        renderer.compute(pending);
        pending.length = 0;
      }
      if (drawn) accumulator.prepareUniforms(mesh, slot.uniforms, matrixWorld);
      else resetGenerateTextures(slot.uniforms);
      slot.uniforms.targetBase.value = base;
      slot.uniforms.targetCount.value = drawn ? count : 0;
      slot.node.count = count;
      pending.push(slot.node);
    }
  }

  compact(refresh, resized, backend) {
    for (const slot of [this.base, ...this.modifiers].flat()) {
      // Prepared-only slots have no live bindings to refresh.
      if (
        backend.has(slot.node) &&
        (resetGenerateTextures(slot.uniforms) || resized)
      )
        refresh.add(slot.node);
    }
  }

  dispose() {
    for (const { node } of this.base) node.dispose();
  }
}
