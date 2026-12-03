import { SplatCapture } from "gaussian-splat-lite";
import {
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const width = 3.4;
const height = 4.2;

export function createPlanarMirror(active, scene) {
  const capture = new SplatCapture({
    splatRenderer: active.splats,
    target: { width: 680, height: 840 },
  });
  const map = capture.target.texture;
  map.repeat.x = -1;
  map.offset.x = 1;
  // The node renderer samples a capture with the opposite vertical UV origin.
  if (active.renderer.isWebGPURenderer) {
    map.repeat.y = -1;
    map.offset.y = 1;
  }
  const face = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map }),
  );
  const back = new Mesh(
    new RoundedBoxGeometry(width + 0.16, height + 0.16, 0.2, 3, 0.05),
    new MeshStandardMaterial({
      color: 0xaebac3,
      roughness: 0.33,
      metalness: 0.35,
    }),
  );
  back.position.z = -0.101;
  const group = new Group();
  group.position.set(1.8, height / 2 + 0.28, 4.9);
  group.rotation.set(MathUtils.degToRad(-12), 0, 0, "YXZ");
  group.add(back, face);
  scene.add(group);
  const camera = new PerspectiveCamera();
  // Capture the model without sampling the mirror's own render target.
  camera.layers.set(1);
  const eye = new Vector3();
  const lastEye = new Vector3();
  let lastAngle;
  let pending = false;
  let disposed = false;

  async function update(viewer) {
    if (pending) return;
    group.worldToLocal(eye.copy(viewer.position));
    if (eye.z <= 0 || (eye.equals(lastEye) && lastAngle === group.rotation.y))
      return;
    lastEye.copy(eye);
    lastAngle = group.rotation.y;

    // The mirror rectangle is the near plane of the reflected eye's off-axis frustum.
    camera.position.copy(eye);
    camera.position.z *= -1;
    group.localToWorld(camera.position);
    camera.quaternion.copy(group.quaternion);
    camera.rotateY(Math.PI);
    camera.near = eye.z;
    camera.far = eye.z + viewer.far;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(height / (2 * eye.z)));
    camera.setViewOffset(width, height, eye.x, eye.y, width, height);
    pending = true;
    try {
      await capture.renderTarget({ scene, camera });
      if (!disposed) active.requestFrame();
    } catch (error) {
      if (!disposed) throw error;
    } finally {
      pending = false;
    }
  }

  return {
    group,
    update,
    dispose() {
      disposed = true;
      group.removeFromParent();
      face.geometry.dispose();
      face.material.dispose();
      back.geometry.dispose();
      back.material.dispose();
      capture.dispose();
    },
  };
}
