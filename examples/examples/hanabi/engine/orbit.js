import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { view } from "../show/metres.js";

// Keep the pivot in world space, midway between the low fans and the large shells.
export function createOrbit(camera, canvas, invalidate) {
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.set(0, view.pivot, 0);
  orbit.enablePan = false;
  orbit.minPolarAngle = 0.015;
  orbit.maxPolarAngle = Math.PI - orbit.minPolarAngle;
  orbit.minDistance = view.minDistance;
  // Leave room to pinch out to the full firing line on a narrow screen.
  // Rotating the device never changes the chosen distance.
  orbit.maxDistance = view.maxDistance;
  orbit.rotateSpeed = 0.64;
  orbit.zoomSpeed = 1.12;
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.17;
  orbit.update();
  orbit.saveState();
  orbit.addEventListener("change", invalidate);
  return orbit;
}
