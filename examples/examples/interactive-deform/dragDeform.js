import { SplatModifier } from "gaussian-splat-lite";
import { Plane, Raycaster, Vector2, Vector3 } from "three";

import { bindEditPress } from "../shared/editPress.js";

const shader = `
  center += pullOffset * pullStrength *
    (1.0 - smoothstep(0.0, pullRadius, distance(center, grabPoint)));
`;

export const deformModifier = new SplatModifier({
  glsl: shader,
  wgsl: shader,
  uniforms: {
    grabPoint: { type: "worldPosition", value: new Vector3() },
    pullOffset: { type: "vec3", value: new Vector3() },
    pullStrength: { type: "float", value: 1 },
    pullRadius: { type: "float", value: 0.5 },
  },
});

export function bindDrag({ renderer, controls }, camera, mesh, settings) {
  const canvas = renderer.domElement;
  const events = new AbortController();
  const { signal } = events;
  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const plane = new Plane();
  const anchor = new Vector3();
  const displacement = new Vector3();
  const offset = new Vector3();
  let activePointer;
  let releasedAt;

  function setRay(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
  }

  bindEditPress(
    canvas,
    (event) => {
      setRay(event);
      const [hit] = raycaster.intersectObject(mesh, false);
      if (!hit) return;

      controls.enabled = false;
      event.stopImmediatePropagation();
      activePointer = event.pointerId;
      canvas.setPointerCapture(activePointer);
      anchor.copy(hit.point);
      plane.setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(plane.normal),
        anchor,
      );
      releasedAt = undefined;
      displacement.set(0, 0, 0);
      mesh.setParameter("grabPoint", anchor);
      mesh.setParameter("pullOffset", displacement);
    },
    signal,
  );

  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== activePointer) return;
      setRay(event);
      if (raycaster.ray.intersectPlane(plane, displacement)) {
        displacement.sub(anchor);
        mesh.setParameter("pullOffset", displacement);
      }
    },
    { signal },
  );

  function release(event) {
    if (event.pointerId !== activePointer) return;
    activePointer = undefined;
    controls.enabled = true;
    if (displacement.lengthSq() > 0) releasedAt = performance.now();
  }

  canvas.addEventListener("pointerup", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });
  canvas.addEventListener("lostpointercapture", release, { signal });

  function updateBounce(time) {
    if (releasedAt === undefined) return;
    const seconds = Math.max(0, time - releasedAt) / 1000;
    const envelope = Math.exp(-12 * seconds * (1 - 0.9 * settings.bounce));
    let weight = 0;
    if (envelope > 0.001) {
      weight = envelope * Math.cos(seconds * (6 + 48 * settings.speed));
    } else {
      releasedAt = undefined;
    }
    mesh.setParameter(
      "pullOffset",
      offset.copy(displacement).multiplyScalar(weight),
    );
  }

  return {
    updateBounce,
    dispose() {
      events.abort();
      if (activePointer !== undefined) {
        canvas.releasePointerCapture(activePointer);
        controls.enabled = true;
      }
    },
  };
}
