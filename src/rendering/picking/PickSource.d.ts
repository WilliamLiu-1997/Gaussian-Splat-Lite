import type * as THREE from "three";
import type { Node } from "three/webgpu";
import type { SplatAccumulator, SplatMapping } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { ProjectionInput } from "../tsl/ProjectionProgram.js";
import type { Uniforms } from "../uniforms.js";

export declare function packBytes(word: Node<"uint">): Node<"vec4">;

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

export declare function preparePickMaterial(
  display: SplatAccumulator,
  entry: SplatMapping,
  uniforms: Uniforms,
  key: string,
  material: THREE.Material,
  create: (program: SplatModifierProgram) => THREE.Material,
): THREE.Material;
