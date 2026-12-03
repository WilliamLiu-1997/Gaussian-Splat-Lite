import { makeGenerateUniforms } from "../uniforms.js";
import { createProjectionKernel } from "./ProjectionKernel.js";

const SLOTS_PER_VIEW = 2;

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
    this.modifiers = new Set();
    this.views = [1, 2].map((eyes) =>
      Array.from({ length: SLOTS_PER_VIEW }, () => this.create(eyes)),
    );
  }

  create(eyeCount, modifier) {
    const bindings = this.createBindings();
    const uniforms = { ...bindings.uniforms, ...makeGenerateUniforms() };
    const node = createProjectionKernel({
      ...bindings,
      uniforms,
      eyeCount,
      modifier,
    });
    return { uniforms, node };
  }

  modifierSlots(program, eyes) {
    return program.resource(`projection-${eyes}`, () => {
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

  async prepareModifier(renderer, program) {
    // A first draw can supply a slot while the first pair compiles.
    for (let target = 1; target <= SLOTS_PER_VIEW; target++) {
      if (program.disposed) return;
      await this.prepareModifierSlots(renderer, program, target);
    }
  }

  async prepareModifierSlots(renderer, program, target) {
    const views = this.views.map((_, index) => {
      const eyes = index + 1;
      const slots = this.modifierSlots(program, eyes);
      const extra = takeUnsubmittedSlots(slots, renderer._pipelines);
      while (slots.length + extra.length < target)
        extra.push(this.create(eyes, program));
      return { slots, extra };
    });
    const nodes = views.flatMap(({ extra }) => extra.map(({ node }) => node));
    try {
      if (nodes.length) await renderer.compileComputeAsync(nodes);
      // A draw during compilation may also have stopped before submission.
      for (const { slots } of views)
        for (const { node } of takeUnsubmittedSlots(slots, renderer._pipelines))
          node.dispose();
      // Three r187 can resolve after a GPU pipeline failed to compile.
      for (const { node } of views.flatMap(({ slots, extra }) =>
        slots.concat(extra),
      )) {
        const { pipeline } = renderer._pipelines.get(node);
        const gpu = pipeline && renderer.backend.get(pipeline);
        if (!gpu?.pipeline || gpu.error)
          throw new Error(
            "WebGPU modifier projection pipeline failed to compile",
          );
      }
    } catch (error) {
      for (const node of nodes) node.dispose();
      throw error;
    }

    for (const { slots, extra } of views) slots.push(...extra);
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
    for (const slot of [...this.views, ...this.modifiers].flat()) {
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
