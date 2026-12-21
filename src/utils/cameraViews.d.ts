import type * as THREE from "three";

export declare function isStandaloneCamera(camera: THREE.Camera): boolean;

/**
 * The eyes of a WebXR camera, or the camera itself. An ArrayCamera without
 * eyes draws as a single view.
 */
export declare function getViews(camera: THREE.Camera): THREE.Camera[];
/** Views ready to contribute to the shared pose. Draw slots still follow Three's eye order. */
export declare function getPoseViews(camera: THREE.Camera): THREE.Camera[];
/**
 * Stores the views' mean position and forward direction: the camera's pose,
 * or for WebXR eyes the shared head. Reads world matrices as Three composed
 * them with any camera rig.
 */
export declare function getMeanViewPose(
  views: readonly THREE.Camera[],
  position: THREE.Vector3,
  direction: THREE.Vector3,
): void;
/**
 * Stores the world matrix of the views' mean pose and returns it: a single
 * view's own matrix, or for WebXR eyes the shared head.
 */
export declare function getMeanViewMatrix(
  views: readonly THREE.Camera[],
  matrix: THREE.Matrix4,
): THREE.Matrix4;
