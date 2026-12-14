import * as THREE from "three";
import { lowerBound } from "../../data/splatData.js";
import { isStandaloneCamera } from "../../utils/cameraViews.js";
import { usesNativeWebGPU } from "../rendererUtils.js";
import { SplatGeometry } from "../SplatGeometry.js";
import {
  makeAccumulatorUniforms,
  makeGenerateUniforms,
  makeViewUniforms,
} from "../uniforms.js";
import { withWebGLTarget } from "../webgl/textureUtils.js";
import { PICK_WORDS, readPickedSplat } from "./PickAttributes.js";
import { createPickMaterial } from "./PickMaterial.js";
import { SHORT_EDGE, preparePoints } from "./PickPoints.js";
import { PickReadback } from "./PickReadback.js";
import { preparePickMaterial } from "./PickSource.js";

const forward = new THREE.Vector3(0, 0, -1);
// The projection needs a positive, finite depth range.
const MIN_NEAR = 1e-6;
const MAX_FAR = 1e9;

function updatePickBounds(camera, uniforms) {
  const { x: width, y: height } = uniforms.renderSize.value;
  const crop = uniforms.pickCrop.value;
  const p = camera.projectionMatrix.elements;
  const clip = uniforms.clipXY.value;

  // Bound the projection Jacobian times clip.w over the accepted frustum.
  // Its Frobenius norm times the largest scale covers even the quad corners.
  const projection = Math.hypot(
    width * p[0],
    height * p[5],
    p[11] ? width * (clip + Math.abs(p[8])) : 0,
    p[11] ? height * (clip + Math.abs(p[9])) : 0,
  );
  const blur = uniforms.preBlurAmount.value + uniforms.blurAmount.value;
  uniforms.pickBounds.value.set(
    width / (2 * crop.x),
    height / (2 * crop.y),
    0.5 * projection,
    Math.sqrt(2 * Math.max(0, blur)) / uniforms.focalAdjustment.value,
  );
}

export class SplatPicker {
  constructor(renderer, updateView) {
    this.updateView = updateView;
    this.renderer = renderer;
    this.native = usesNativeWebGPU(renderer);
    this.camera = new THREE.PerspectiveCamera(45, 1, MIN_NEAR, MAX_FAR);
    this.uniforms = {
      ...makeViewUniforms(),
      ...(this.native ? makeGenerateUniforms() : makeAccumulatorUniforms()),
      pickBase: { value: 0 },
      pickCrop: { value: new THREE.Vector4() },
      pickBounds: { value: new THREE.Vector4() },
      pickAlpha: { value: 0 },
    };
    this.material = createPickMaterial(renderer, this.uniforms);
    this.mesh = new THREE.Mesh(new SplatGeometry(true), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enableAll();
  }

  async pick(display, options) {
    const snapshot = options.ray.clone();
    const length = snapshot.direction.length();
    if (!Number.isFinite(length) || length === 0)
      throw new Error("Splat picking requires a finite, nonzero ray direction");
    snapshot.direction.divideScalar(length);
    const near = Math.max(options.near ?? 0, MIN_NEAR);
    const far = Math.min(options.far ?? Infinity, MAX_FAR);
    // An empty range hits nothing, as with Raycaster.
    if (!(near < far)) return null;

    const { camera, uniforms } = this;
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
    uniforms.renderSize.value.set(SHORT_EDGE, SHORT_EDGE);
    uniforms.pickCrop.value.set(SHORT_EDGE, SHORT_EDGE, 0, 0);
    camera.position.copy(snapshot.origin);
    camera.quaternion.setFromUnitVectors(forward, snapshot.direction);
    camera.updateMatrixWorld();
    this.single ??= new PickReadback(this.renderer);
    const pointAt = (_, depth) => snapshot.at(depth, new THREE.Vector3());
    const [hit] = await this.sample(
      display,
      camera,
      options,
      this.single,
      pointAt,
    );
    return hit;
  }

  async pickPoints(display, options) {
    const { camera, points } = options;
    if (!isStandaloneCamera(camera))
      throw new Error("pickPoints requires a single camera without a viewport");
    if (!points.length) return [];
    const maxSize = display.limits.maxTextureDimension2D;
    if (points.length > maxSize)
      throw new RangeError("Too many pick points for a single texture");

    camera.updateWorldMatrix(true, false);
    this.batch ??= new PickReadback(this.renderer, maxSize);
    const pointAt = preparePoints(options, this.uniforms, this.batch);
    return this.sample(display, camera, options, this.batch, pointAt, points);
  }

  async sample(display, camera, options, readback, pointAt, points) {
    const { filter, includeSplat } = options;
    const count = points?.length ?? 1;
    const hits = new Array(count).fill(null);
    if (!pointAt) return hits;

    const { renderer, uniforms } = this;
    const entries = display.mapping.filter(
      ({ node, source }) =>
        node.raycastable &&
        (!points || camera.layers.test(node.layers)) &&
        node.splats === source &&
        source.isInitialized &&
        Number.isFinite(node.minRaycastOpacity) &&
        node.minRaycastOpacity < 1 &&
        (!filter || filter(node)),
    );
    if (!entries.length) return hits;

    this.updateView(camera, uniforms);
    if (!points) {
      // Each projected half-axis is capped at one view width. Allow the
      // quad's half-diagonal plus half a pixel around the ray in NDC.
      uniforms.clipXY.value = 2 * Math.SQRT2 + 1 / uniforms.renderSize.value.x;
    }
    updatePickBounds(camera, uniforms);

    const origin = includeSplat ? display.viewOrigin.clone() : null;
    // Mapping entries are reused by the next frame while the read is pending.
    const ends = Uint32Array.from(entries, ({ base, count }) => base + count);
    const models = entries.map(({ node, base, source, pickReader }) => ({
      object: node,
      base,
      reader: includeSplat ? (pickReader ?? source.createPickReader()) : null,
    }));

    const data = await withWebGLTarget(renderer, () => {
      readback.begin();
      this.draw(display, camera, entries);
      return readback.read(
        count,
        includeSplat ? { display, entries, uniforms } : undefined,
      );
    });

    const stride = (includeSplat ? PICK_WORDS : 2) * 4;
    for (let i = 0; i < count; i++) {
      const offset = i * stride;
      const id = data.getUint32(offset, true);
      if (!id) continue;
      const point = pointAt(i, data.getFloat32(offset + 4, true));
      if (!point) continue;
      const { object, base, reader } = models[lowerBound(ends, id)];
      const hit = { object, point };
      if (reader)
        hit.splat = readPickedSplat(
          data,
          offset,
          origin,
          reader.read(id - 1 - base),
        );
      hits[i] = hit;
    }
    return hits;
  }

  draw(display, camera, entries) {
    const { renderer, mesh, uniforms } = this;
    if (!this.native) display.bindTextures(uniforms);
    for (const entry of entries) {
      const { node, count, base } = entry;
      if (this.native) {
        mesh.material = preparePickMaterial(
          display,
          entry,
          uniforms,
          "pick",
          this.material,
          (program) => createPickMaterial(renderer, uniforms, program),
        );
      } else {
        uniforms.splatCount.value = count;
        uniforms.pickBase.value = base;
      }
      uniforms.pickAlpha.value = Math.max(
        uniforms.minAlpha.value,
        node.minRaycastOpacity,
      );
      mesh.geometry.setSplatCount(count);
      renderer.render(mesh, camera);
    }
  }

  shrinkResources() {
    this.batch?.resize(1, 1, 1, true);
  }

  dispose() {
    this.material.dispose();
    this.mesh.geometry.dispose();
    this.single?.dispose();
    this.batch?.dispose();
  }
}
