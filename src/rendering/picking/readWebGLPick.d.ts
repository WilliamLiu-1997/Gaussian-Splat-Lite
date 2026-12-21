import type { PixelPackBuffer } from "../webgl/PixelPackBuffer.js";

export declare function readWebGLPick(
  pool: { gl: WebGL2RenderingContext; idle: PixelPackBuffer[] },
  width: number,
  height: number,
): Promise<DataView>;
