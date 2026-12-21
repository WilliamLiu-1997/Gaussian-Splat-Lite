import type * as THREE from "three";

type SplatFields = {
  center: THREE.Vector3;
  scales: THREE.Vector3;
  quaternion: THREE.Quaternion;
  opacity: number;
  color: THREE.Color;
};

export type ForEachSplatOptions = {
  step?: number;
} & { [K in keyof SplatFields]?: boolean };

type Skippable<O> = {
  [K in keyof O]-?: false extends O[K] ? K : never;
}[keyof O] &
  keyof SplatFields;

export type SplatSample<O extends ForEachSplatOptions | undefined = undefined> =
  O extends unknown
    ? Readonly<
        {
          index: number;
          storageIndex: number;
        } & Omit<SplatFields, Skippable<O>> & {
            [K in Skippable<O>]?: O[K] extends false ? never : SplatFields[K];
          }
      >
    : never;

export declare function decodeSplat(
  splatArrays: readonly Uint32Array[],
  index: number,
): SplatFields;

export declare function createSplatSample<const O extends ForEachSplatOptions>(
  options: O,
): SplatSample<O>;

export declare function createSplatReader<
  S extends SplatSample<ForEachSplatOptions>,
>(
  sample: S,
  centers: Float32Array | undefined,
  arrays: readonly Uint32Array[],
): (index: number, storageIndex: number) => S;

export declare function decodeQuatSmallestThree32(
  encoded: number,
  out: THREE.Quaternion,
): THREE.Quaternion;

export {};
