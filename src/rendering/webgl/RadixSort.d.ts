import type { Texture, WebGLRenderTarget } from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";

export declare class RadixSort {
  readonly capacity: number;
  readonly ordering: WebGLRenderTarget;
  constructor(renderer: GaussianSplatCompatibleRenderer, maxCapacity: number);
  reserve(count: number): void;
  private activeRows;
  private setViewports;
  private numSplats;
  private shift;
  sort(
    depths: Texture,
    count: number,
    stochastic: boolean,
    fastSort: boolean,
  ): Texture | null;
  advance(depths?: Texture, stochastic?: boolean): Texture | null;
  private sortDigit;
  dispose(): void;
}
