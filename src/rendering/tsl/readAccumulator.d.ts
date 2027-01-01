import type { Node, TextureNode } from "three/webgpu";
import type { ProjectionInput } from "./ProjectionProgram.js";
export declare function readAccumulator(
  textures: {
    splats: TextureNode<"uvec4">;
    splats2: TextureNode<"uvec4">;
  },
  texCoord: Node<"ivec3">,
): ProjectionInput & { flags: Node<"uint"> };
