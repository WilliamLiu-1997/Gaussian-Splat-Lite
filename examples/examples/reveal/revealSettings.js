import * as THREE from "three";

export const revealDuration = 6;
export const effectSeconds = 10.8;
export const dualPhaseTime = effectSeconds / 3;
export const meetingTime = effectSeconds * 0.5;
export const lightFalloff = 1.5;
// The authoring frame: paths, feather widths and the distance field are written
// around this point in these units. SplatReveal maps it onto a scene's center
// and range.
export const meetingPoint = new THREE.Vector3(-0.4, 2.3, 0.3);
export const referenceRadius = 10.18;

export const defaultLayout = {
  // Axis weights of the distance the wave measures.
  metric: new THREE.Vector3(0.96, 0.82, 0.84),
  // Paths bend around this point.
  orbitCenter: new THREE.Vector3(-0.4, 2.3, -1.4),
  // Each path bends through a random point of this box.
  guide: new THREE.Box3(
    new THREE.Vector3(-1.5, 1.15, 0.8),
    new THREE.Vector3(1.2, 3.4, 2.3),
  ),
  minPathHeight: 0.4,
};
