import { RedIntegerFormat, Vector3 } from "three";
import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { makeGenerateUniforms } from "../uniforms.js";
import { SplatStorage, makeStorageTexture, store } from "./SplatStorage.js";

const emptyTextures = Object.entries(makeGenerateUniforms()).filter(
  ([, uniform]) => uniform.value?.isTexture,
);

function unbindSources(uniforms) {
  let changed = false;
  for (const [name, { value }] of emptyTextures) {
    if (uniforms[name].value !== value) {
      uniforms[name].value = value;
      changed = true;
    }
  }
  return changed;
}

/** Camera-relative 24-byte records shared by all eyes. */
export class SplatWorkBuffer extends SplatStorage {
  constructor(releaseNode) {
    super();
    this.releaseNode = releaseNode;
    this.seeds = makeStorageTexture(RedIntegerFormat);
    this.writeSeeds = N.uniform(false, "bool");
    this.slots = Array.from({ length: 8 }, () => this.createSlot());
    this.slotsToRefresh = new Set(this.slots);
    this.entries = [];
    this.origin = new Vector3();
  }

  createSlot(modifier) {
    const uniforms = makeGenerateUniforms();
    const generate = createGenerateProgram({
      uniforms,
      modifier,
      language: "wgsl",
    });
    const base = uniformBinding(uniforms, "targetBase", "uint");
    const node = N.Fn(() => {
      const index = N.uint(N.instanceIndex);
      const coord = this.coord(base.add(index));
      const record = generate(index);
      store(this.textures[0], coord, record.accumulatorA);
      store(this.textures[1], coord, record.accumulatorB);
      N.If(this.writeSeeds, () => {
        store(this.seeds, coord, N.uvec4(record.stochasticSeed, 0, 0, 0));
      });
    })()
      .compute(1, [256])
      .setName("Splat generate work buffer");
    return { uniforms, node };
  }

  /** The slot of a shader modifier program. */
  modifierSlot(modifier) {
    return modifier.resource("work", () => {
      const slot = this.createSlot(modifier);
      slot.dispose = () => {
        this.slotsToRefresh.delete(slot);
        this.releaseNode(slot.node);
      };
      return slot;
    });
  }

  setSize(size, needsSeeds) {
    const { width, height, depth } = size;
    const resized =
      width !== this.size.x || height !== this.size.y || depth !== this.size.z;
    if (resized) super.resize(size);
    if (resized || needsSeeds !== this.writeSeeds.value) {
      this.seeds.setSize(
        needsSeeds ? width : 1,
        needsSeeds ? height : 1,
        needsSeeds ? depth : 1,
      );
      this.writeSeeds.value = needsSeeds;
      if (resized || needsSeeds) this.entries.length = 0;
    }
  }

  update(renderer, accumulator, views, compiledSlots) {
    if (!this.origin.equals(accumulator.viewOrigin)) {
      this.origin.copy(accumulator.viewOrigin);
      this.entries.length = 0;
    }
    const pending = new Set();
    const nodes = [];
    const submit = () => {
      for (const slot of pending) {
        // A failed batch can already have created bindings for some nodes.
        this.slotsToRefresh.add(slot);
        nodes.push(slot.node);
      }
      renderer.compute(nodes);
      nodes.length = 0;
      pending.clear();
    };
    let nextSlot = 0;
    try {
      for (const [i, entry] of accumulator.mapping.entries()) {
        const { node: mesh, base, count, matrixWorld, version } = entry;
        const drawn = views.some((view) => view.layers.test(mesh.layers));
        const stack = drawn ? mesh.shaderModifierStack : null;
        const last = this.entries[i];
        if (
          last &&
          last.mesh === mesh &&
          last.base === base &&
          last.count === count &&
          last.version === version &&
          last.drawn === drawn &&
          last.stack === stack &&
          last.modifierVersion === stack?.version
        )
          continue;

        const slot = stack
          ? accumulator.modifierPrograms.acquire(stack, (program) =>
              this.modifierSlot(program),
            )
          : this.slots[nextSlot++ % compiledSlots];
        // Submit before rebinding a slot shared by multiple source ranges.
        if (pending.has(slot)) submit();
        if (drawn)
          accumulator.prepareUniforms(mesh, slot.uniforms, matrixWorld);
        else unbindSources(slot.uniforms);
        slot.uniforms.targetBase.value = base;
        slot.uniforms.targetCount.value = drawn ? count : 0;
        slot.node.count = count;
        pending.add(slot);
        this.entries[i] = {
          mesh,
          base,
          count,
          version,
          drawn,
          stack,
          modifierVersion: stack?.version,
        };
      }
      if (pending.size) submit();
    } catch (error) {
      // A partially written batch must be regenerated on retry.
      this.entries.length = 0;
      throw error;
    }
    this.entries.length = accumulator.mapping.length;
  }

  compact(mapping, refresh, resized) {
    this.entries.length = Math.min(this.entries.length, mapping.length);
    for (let i = 0; i < this.entries.length; i++) {
      if (this.entries[i]?.mesh !== mapping[i].node)
        this.entries[i] = undefined;
    }
    for (const slot of this.slotsToRefresh) {
      if (unbindSources(slot.uniforms) || resized) refresh.add(slot.node);
    }
  }

  dispose() {
    for (const slot of this.slots) slot.node.dispose();
    this.entries.length = 0;
    this.seeds.dispose();
    super.dispose();
  }
}
