import type { Camera, Matrix4 } from "three";
export declare const getUnjitteredProjection: (
  camera: Camera,
) => Matrix4 | undefined;
export declare function jitterProjection(
  camera: Camera,
  base: Matrix4,
  offset: readonly number[],
  width: number,
  height: number,
): void;
export declare function restoreProjection(camera: Camera, base: Matrix4): void;
