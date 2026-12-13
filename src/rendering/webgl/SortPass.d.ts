import type { RenderTarget, Texture } from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";

export declare class SortPass {
  readonly bindings: { value: Texture | number }[];
  constructor(
    renderer: GaussianSplatCompatibleRenderer,
    source: string,
    inputs: Record<string, Texture | number>,
    masks?: boolean,
  );
  draw(
    target: RenderTarget,
    values: (Texture | number)[],
    layer?: number,
  ): void;
  dispose(): void;
}
