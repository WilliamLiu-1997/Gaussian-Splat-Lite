import type * as THREE from "three";
import type { Node } from "three/webgpu";
import type { SplatAccumulator, SplatMapping } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { ProjectionInput } from "../tsl/ProjectionProgram.js";
import type { Uniforms } from "../uniforms.js";

export declare function createPickSource(
  uniforms: Uniforms,
  native: boolean,
  modifierProgram?: SplatModifierProgram,
): (
  index: Node<"uint">,
  emit: (
    source: ProjectionInput & { finishColor?: () => Node<"vec3"> },
  ) => void,
) => void;

type PickPass = (program?: SplatModifierProgram) => {
  mesh: THREE.Mesh;
  dispose(): void;
};

export declare function createPickPass(
  key: string,
  geometry: THREE.BufferGeometry,
  createMaterial: (program?: SplatModifierProgram) => THREE.Material,
): PickPass;

export declare function preparePickMesh(
  display: SplatAccumulator,
  entry: SplatMapping,
  uniforms: Uniforms,
  pass: PickPass,
): THREE.Mesh;
export {};
