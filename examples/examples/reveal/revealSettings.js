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
