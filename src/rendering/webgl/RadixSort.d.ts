import type { Texture, WebGLRenderTarget } from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { RenderPass } from "../renderPasses.js";
import type { TextureLimits } from "../splatLayout.js";

export declare class RadixSort {
  readonly capacity: number;
  readonly ordering: WebGLRenderTarget;
  constructor(renderer: GaussianSplatCompatibleRenderer, maxCapacity: number);
  warmupPasses(): RenderPass[];
  reserve(count: number, limits: TextureLimits): void;
  private drawPairs;
  private setViewport;
  private activeRows;
  private setViewports;
  private numSplats;
  private pairRows;
  private shift;
  private batchSize;
  sort(
    depths: Texture,
    count: number,
    stochastic: boolean,
    fastSort: boolean,
  ): null;
  advance(): Texture | null;
  private sortDigit;
  dispose(): void;
}
