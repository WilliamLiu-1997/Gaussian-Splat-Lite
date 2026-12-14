import type * as THREE from "three";
import type { SplatPickReader } from "../data/Splats.js";
import type { SplatMesh } from "../scene/SplatMesh.js";
import type { GaussianSplatCompatibleRenderer } from "./rendererUtils.js";
import type { SplatModifierPrograms } from "./SplatModifierPrograms.js";
import type { TextureLimits } from "./splatLayout.js";
import type { Uniforms } from "./uniforms.js";
export type SplatFrame = {
  renderer: GaussianSplatCompatibleRenderer;
  scene: THREE.Scene;
  timer: THREE.Timer;
  layerCamera: THREE.Camera;
  frameCallbacks: boolean;
  shrinkResources: boolean;
  excludedObjects?: ReadonlySet<THREE.Object3D>;
};

export type SplatMapping = {
  node: SplatMesh;
  matrixWorld?: THREE.Matrix4;
  pickReader?: SplatPickReader;
  source: NonNullable<SplatMesh["splats"]>;
  version: number;
  renderedVersion: number;
  fadeVersion: number;
  hasModifier: boolean;
  sortVersion: number;
  centerVersion: number;
  mappingVersion: number;
  base: number;
  count: number;
};
export declare class SplatAccumulator {
  time: number;
  deltaTime: number;
  viewOrigin: THREE.Vector3;
  private readonly previousOrigin;
  viewDirection: THREE.Vector3;
  readonly maxSplats: number;
  numSplats: number;
  target: THREE.WebGLArrayRenderTarget | null;
  readonly sortDepth: THREE.Texture | null;
  private sortRadial;
  mapping: SplatMapping[];
  version: number;
  private transformScale;
  private transformQuaternion;
  private fallbackGenerator;
  private readonly sceneNodes;
  private readonly frameContext;
  /** The renderer's shader modifier programs. */
  readonly modifierPrograms: SplatModifierPrograms;
  readonly limits: TextureLimits;
  constructor(modifierPrograms: SplatModifierPrograms, limits: TextureLimits);
  dispose(): void;
  private disposeStorage;
  swapStorage(other: SplatAccumulator): void;
  bindTextures(uniforms: Uniforms): void;
  /** Whether this accumulator was generated for stochastic rendering. */
  readonly hasStochasticSeeds: boolean;
  generateAll(
    frame: SplatFrame,
    stochasticSeeds: boolean,
    sortRadial: boolean,
    capacity: number,
    reused: SplatAccumulator | null,
  ): void;
  prepareUniforms(
    mesh: SplatMesh,
    uniforms: Uniforms,
    matrixWorld?: THREE.Matrix4,
  ): void;
  private generate;
  matchesView(camera: THREE.Camera, radial?: boolean): boolean;
  matchesSort(camera: THREE.Camera, shownMeshes: readonly SplatMesh[]): boolean;
  refreshMeshChanges(
    renderer: GaussianSplatCompatibleRenderer,
    shownMeshes?: readonly SplatMesh[],
  ): boolean;
  updateMeshes(frame: SplatFrame): SplatMesh[];
  prepareGenerate(
    frame: SplatFrame & { camera: THREE.Camera; previous: SplatAccumulator },
  ): {
    sortUpdated: boolean;
    canReuseOrder: boolean;
  };
}
export {};
