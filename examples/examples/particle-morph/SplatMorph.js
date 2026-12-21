import { MathUtils, Matrix3, Vector3 } from "three";
import { buildPairs, modelCenter } from "./morphPairs.js";
import { createMorphModifier } from "./morphParticles.js";

/** A reversible particle transition between two loaded, stationary SplatMesh objects. */
export class SplatMorph {
  #targets;
  #texture;
  #modifier;
  #duration;
  #lastProgress;

  constructor({ from, to, center, duration = 4 }) {
    if (
      !from?.isInitialized ||
      !to?.isInitialized ||
      !from.numSplats ||
      !to.numSplats ||
      from === to
    )
      throw new TypeError(
        "SplatMorph needs two distinct, loaded, nonempty meshes",
      );
    if (!Number.isFinite(duration) || duration <= 0)
      throw new RangeError("duration must be positive and finite");
    this.#duration = duration;
    this.progress = 0;

    const meshes = [from, to];
    for (const mesh of meshes) mesh.updateWorldMatrix(true, false);
    const means = meshes.map(modelCenter);
    const pivot = center ?? means[0].clone().applyMatrix4(from.matrixWorld);
    const pairs = buildPairs(from, to, means);
    this.#texture = pairs.texture;
    this.#modifier = createMorphModifier(pairs, pivot);

    this.#targets = meshes.map((mesh, i) => {
      const target = {
        mesh,
        position: mesh.position.clone(),
        matrixPosition: new Vector3().setFromMatrixPosition(mesh.matrix),
        visible: mesh.visible,
        parameters: ["morphCenter", "morphTravel"].map((name) => {
          const value = mesh.getParameter(name);
          return [name, value?.clone?.() ?? value];
        }),
      };
      const origin = pivot.clone();
      mesh.parent?.worldToLocal(origin);
      const basis = new Matrix3().setFromMatrix4(mesh.matrix);
      mesh.position.copy(origin.sub(means[i].applyMatrix3(basis)));
      mesh.matrix.setPosition(mesh.position);
      mesh.updateWorldMatrix(false, false);
      mesh.setParameter("morphCenter", pivot);
      mesh.setShaderModifiers([...mesh.shaderModifiers, this.#modifier]);
      return target;
    });
    this.update(0);
  }

  get duration() {
    return this.#duration;
  }

  update(deltaSeconds) {
    if (!this.#targets) return false;
    this.progress = MathUtils.clamp(
      this.progress + deltaSeconds / this.duration,
      0,
      1,
    );
    if (this.progress === this.#lastProgress) return false;
    this.#lastProgress = this.progress;
    const [{ mesh: from }, { mesh: to }] = this.#targets;
    from.visible = this.progress < 0.5;
    to.visible = !from.visible;
    (from.visible ? from : to).setParameter(
      "morphTravel",
      from.visible ? this.progress : this.progress - 1,
    );
    return true;
  }

  dispose(splatRenderer) {
    if (!this.#targets) return;
    for (const target of this.#targets) {
      const { mesh } = target;
      mesh.setShaderModifiers(
        mesh.shaderModifiers.filter((item) => item !== this.#modifier),
      );
      for (const [name, value] of target.parameters) {
        if (value === undefined) mesh.deleteParameter(name);
        else mesh.setParameter(name, value);
      }
      mesh.position.copy(target.position);
      mesh.matrix.setPosition(target.matrixPosition);
      mesh.updateWorldMatrix(true, false);
      mesh.visible = target.visible;
    }
    for (const modifiers of splatRenderer?.getCachedShaderModifiers() ?? []) {
      if (modifiers.includes(this.#modifier))
        splatRenderer.releaseShaderModifiers(modifiers);
    }
    this.#targets = undefined;
    this.#modifier = undefined;
    this.#texture.dispose();
    this.#texture = undefined;
  }
}
