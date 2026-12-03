import type { Node, TextureNode } from "three/webgpu";
import type { nodeModifier } from "../SplatModifier.js";
import type { ProjectionInput } from "./ProjectionProgram.js";
export declare function readAccumulator(
  textures: {
    splats: TextureNode<"uvec4">;
    splats2: TextureNode<"uvec4">;
    seeds?: TextureNode<"uvec4"> | null;
  },
  texCoord: Node<"ivec3">,
  modify: ReturnType<typeof nodeModifier>,
  useSeed?: boolean,
): ProjectionInput;
