import * as THREE from "three";
import { lowerBound } from "../../data/splatData.js";
import { isStandaloneCamera } from "../../utils/cameraViews.js";
import { uintBitsToFloat } from "../../utils/numeric.js";
import { usesNativeWebGPU } from "../rendererUtils.js";
import { SPLATS_PER_INSTANCE } from "../SplatGeometry.js";
import {
  makeAccumulatorUniforms,
  makeGenerateUniforms,
  makeViewUniforms,
} from "../uniforms.js";
import { withWebGLTarget } from "../webgl/textureUtils.js";
import { PICK_WORDS, readPickedSplat } from "./PickAttributes.js";
import { createPickMaterial } from "./PickMaterial.js";
import {
  PICK_BATCH_SIZE,
  PICK_BINS,
  PICK_TRIALS,
  SHORT_EDGE,
  preparePoints,
} from "./PickPoints.js";
import { PickReadback } from "./PickReadback.js";
import { preparePickMaterial } from "./PickSource.js";
import { createPickStrip } from "./PickStrip.js";

const forward = new THREE.Vector3(0, 0, -1);
// The projection needs a positive, finite depth range.
const MIN_NEAR = 1e-6;
const MAX_FAR = 1e9;

// The tip must provide the flat ID and depth. Classic WebGL can switch
// the provoking vertex, while native WebGPU explicitly selects the first.
function usesFirstVertex(renderer) {
  if (usesNativeWebGPU(renderer)) return true;
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_provoking_vertex");
  return (
    !!ext &&
    gl.getParameter(ext.PROVOKING_VERTEX_WEBGL) ===
      ext.FIRST_VERTEX_CONVENTION_WEBGL
  );
}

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
      pickRank: { value: 1 },
      pickPointCount: { value: 1 },
      pickAxis: { value: new THREE.Vector4() },
      pickBins: { value: new Int32Array(PICK_BINS + 1) },
      pickPoints: {
        value: Array.from(
          { length: PICK_BATCH_SIZE },
          () => new THREE.Vector2(),
        ),
      },
    };
    this.readback = new PickReadback(renderer, this.uniforms);

    const geometry = createPickStrip(
      SPLATS_PER_INSTANCE,
      usesFirstVertex(renderer),
    );
    this.mesh = new THREE.Mesh(geometry, null);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enableAll();

    const pass = (single) => ({
      key: single ? "pickSingle" : "pick",
      create: (program) =>
        createPickMaterial(renderer, this.uniforms, single, program),
    });
    this.single = pass(true);
    this.batch = pass(false);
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
    uniforms.pickPoints.value[0].set(0, 0);
    camera.position.copy(snapshot.origin);
    camera.quaternion.setFromUnitVectors(forward, snapshot.direction);
    camera.updateMatrixWorld();

    const [hit] = await this.sample(display, camera, options, {
      pixels: [{ index: 0, row: 0 }],
      count: 1,
      pointAt: (_, depth) => snapshot.at(depth, new THREE.Vector3()),
    });
    return hit;
  }

  async pickPoints(display, options) {
    const { camera, points } = options;
    if (!isStandaloneCamera(camera))
      throw new Error("pickPoints requires a single camera without a viewport");
    if (points.length > display.limits.maxTextureDimension2D)
      throw new RangeError("Too many pick points for a single texture");

    camera.updateWorldMatrix(true, false);
    return this.sample(display, camera, options);
  }

  async sample(display, camera, options, ray) {
    const { filter, includeSplat, pickOpacity = 0.3 } = options;
    if (!(pickOpacity > 0 && pickOpacity <= 1))
      throw new RangeError("pickOpacity must be in (0, 1]");

    const points = ray ? undefined : options.points;
    const count = points?.length ?? 1;
    const hits = new Array(count).fill(null);
    if (!count) return hits;

    const { renderer, uniforms, readback } = this;
    const entries = display.mapping.filter(
      ({ node, source }) =>
        node.raycastable &&
        (!points || camera.layers.test(node.layers)) &&
        node.splats === source &&
        source.isInitialized &&
        (!filter || filter(node)),
    );
    if (!entries.length) return hits;

    this.updateView(camera, uniforms);
    uniforms.pickRank.value = Math.ceil(pickOpacity * PICK_TRIALS);
    if (!points) {
      // Each projected half-axis is capped at one view width. Allow the
      // quad's half-diagonal plus half a pixel around the ray in NDC.
      uniforms.clipXY.value = 2 * Math.SQRT2 + 1 / uniforms.renderSize.value.x;
    }

    const origin = includeSplat ? display.viewOrigin.clone() : null;
    // Mapping entries are reused by the next frame while the read is pending.
    const ends = Uint32Array.from(entries, ({ base, count }) => base + count);
    const models = entries.map(({ node, base, source, pickReader }) => ({
      object: node,
      base,
      reader: includeSplat ? (pickReader ?? source.createPickReader()) : null,
    }));

    const attributes = includeSplat
      ? { display, entries, uniforms }
      : undefined;
    const stride = (includeSplat ? PICK_WORDS : 2) * 4;
    const sampleGroup = async (start) => {
      const batch = ray ?? preparePoints(camera, points, start, uniforms);
      if (!batch) return;
      const { count: size, pixels, pointAt } = batch;
      uniforms.pickPointCount.value = size;
      updatePickBounds(camera, uniforms);

      const data = await withWebGLTarget(renderer, () => {
        readback.begin(size);
        this.draw(display, camera, entries);
        return readback.read(size, attributes);
      });

      for (const pixel of pixels) {
        const offset = pixel.row * stride;
        const id = data.getUint32(offset, true);
        if (!id) continue;
        const key = data.getUint32(offset + 4, false);
        const depth = uintBitsToFloat(
          key < 0x80000000 ? key ^ 0x7fffffff : key,
        );
        const { object, base, reader } = models[lowerBound(ends, id)];
        const hit = { object, point: pointAt(pixel, depth) };
        if (reader)
          hit.splat = readPickedSplat(
            data,
            offset,
            origin,
            reader.read(id - 1 - base),
          );
        hits[pixel.index] = hit;
      }
    };

    // Submit all groups against the same display before awaiting readback.
    const pending = [];
    for (let start = 0; start < count; start += PICK_BATCH_SIZE)
      pending.push(sampleGroup(start));
    await Promise.all(pending);
    return hits;
  }

  draw(display, camera, entries) {
    const { renderer, uniforms, mesh } = this;
    const pass = uniforms.pickPointCount.value === 1 ? this.single : this.batch;
    pass.material ??= pass.create();

    if (!this.native) {
      display.bindTextures(uniforms);
      mesh.material = pass.material;
    }
    for (const entry of entries) {
      const { count, base } = entry;
      if (this.native) {
        mesh.material = preparePickMaterial(display, entry, uniforms, pass);
      } else {
        uniforms.splatCount.value = count;
        uniforms.pickBase.value = base;
      }
      mesh.geometry.instanceCount = Math.ceil(count / SPLATS_PER_INSTANCE);
      renderer.render(mesh, camera);
    }
  }

  shrinkResources() {
    this.readback.resize(1);
  }

  dispose() {
    this.single.material?.dispose();
    this.batch.material?.dispose();
    this.mesh.geometry.dispose();
    this.readback.dispose();
  }
}
