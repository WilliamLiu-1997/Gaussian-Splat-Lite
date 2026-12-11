import { SplatCapture } from "gaussian-splat-lite";
import {
  HalfFloatType,
  LinearMipmapLinearFilter,
  RenderTarget,
  RepeatWrapping,
  Vector3,
} from "three";
import {
  cubeTexture,
  equirectDirection,
  equirectUV,
  luminance,
  screenUV,
  select,
  mix,
  texture,
  vec2,
  vec3,
} from "three/tsl";
import { NodeMaterial, QuadMesh } from "three/webgpu";

// The texture is square. Its top half holds the surroundings as a panorama,
// size pixels around. Its bottom half holds the mirror image of the moving
// objects, which the water's capture copies there each frame: so all
// reflections read one sampled texture. A few rows between the two keep them
// apart.
const size = 2048;
const gap = 16;
// The coarsest level that still keeps the panorama apart from the bottom half.
const coarsest = Math.log2(size) - 2;

// bounds is the room's world-space Box3. The capture looks out from its center.
export function createEnvironment(splatRenderer, bounds) {
  const renderer = splatRenderer.renderer;
  const center = bounds.getCenter(new Vector3());
  const target = new RenderTarget(size, size, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    depthBuffer: false,
  });
  target.texture.wrapS = RepeatWrapping;
  const colors = texture(target.texture);
  const sample = (direction, level) => {
    const at = equirectUV(direction.normalize());
    return colors.sample(vec2(at.x, at.y.mul(0.5))).level(level).rgb;
  };

  return {
    target,
    // Where the mirror image may go: the bottom half, less the rows that keep
    // it apart from the panorama.
    mirror: { target, width: size, height: size / 2 - gap },
    // Await this after the surroundings load or change. Exclude water, glass,
    // floating objects and their moving shadows from the static reflections.
    async update(scene, hideObjects = []) {
      const capture = new SplatCapture({ splatRenderer });
      const material = new NodeMaterial();
      try {
        const cube = await capture.renderCubeMap({
          scene,
          worldCenter: center,
          size: size / 2,
          near: 0.01,
          far: bounds.min.distanceTo(bounds.max),
          hideObjects,
          filter: true,
        });
        // The bottom half shows the panorama's last row, so that its
        // smaller copies blend into nothing else.
        material.fragmentNode = cubeTexture(
          cube,
          equirectDirection(vec2(screenUV.x, screenUV.y.mul(2).min(1))),
          0,
        );
        const previous = renderer.getRenderTarget();
        const face = renderer.getActiveCubeFace();
        const mip = renderer.getActiveMipmapLevel();
        try {
          renderer.setRenderTarget(target);
          target.texture.mipmapsAutoUpdate = true;
          new QuadMesh(material).render(renderer);
        } finally {
          target.texture.mipmapsAutoUpdate = false;
          renderer.setRenderTarget(previous, face, mip);
        }
      } finally {
        material.dispose();
        capture.dispose();
      }
    },
    backdrop(direction, position, width) {
      // Project onto the enclosing box to keep the walls in place as the tank moves.
      const walls = select(
        direction.greaterThanEqual(0),
        vec3(bounds.max),
        vec3(bounds.min),
      );
      const span = walls.sub(position).abs().div(direction.abs().max(1e-6));
      const distance = span.x.min(span.y).min(span.z);
      const ray = position.sub(vec3(center)).add(direction.mul(distance));
      // As many pixels of the panorama as width covers there.
      const lod = width
        .mul(size / (2 * Math.PI))
        .div(ray.length().max(0.001))
        .max(1)
        .log2()
        .min(coarsest);
      return sample(ray, lod);
    },
    light(_position, normal) {
      // Foam stays white in shade. It is brighter on the side that faces
      // the brighter part of the surroundings, and takes on a little of
      // their color.
      const around = sample(normal, coarsest - 1);
      return mix(vec3(luminance(around)), around, 0.3)
        .mul(0.28)
        .add(0.88);
    },
    dispose() {
      target.dispose();
    },
  };
}
