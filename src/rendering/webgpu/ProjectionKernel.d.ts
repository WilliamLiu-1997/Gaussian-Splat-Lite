import type { ComputeNode, StorageBufferNode } from "three/webgpu";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
import type { ProjectionCache } from "./ProjectionCache.js";

/** Builds a projection graph from bindings owned by ProjectedSplats. */
export declare function createProjectionKernel({
  uniforms,
  modifierProgram,
  keys,
  sortValues,
  counter,
  cache,
}: {
  uniforms: Uniforms;
  modifierProgram?: SplatModifierProgram;
  keys: StorageBufferNode<"uint">;
  sortValues: StorageBufferNode<"uint">;
  counter: StorageBufferNode<"uint">;
  cache: ProjectionCache;
}): ComputeNode;
