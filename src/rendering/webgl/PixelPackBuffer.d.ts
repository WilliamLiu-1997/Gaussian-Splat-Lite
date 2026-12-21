export declare class PixelPackBuffer {
  constructor(gl: WebGL2RenderingContext);
  private withBinding;
  queue(
    width: number,
    height: number,
    format: number,
    type: number,
    byteLength: number,
  ): void;
  read(destination: Uint8Array | Uint32Array): void;
  dispose(): void;
}
