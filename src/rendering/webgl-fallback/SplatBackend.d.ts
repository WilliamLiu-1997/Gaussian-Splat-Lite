import { NodeSplatBackend } from "../tsl/SplatBackend.js";

/** TSL drawing with sorted indices stored in an integer texture. */
export declare class WebGLFallbackSplatBackend extends NodeSplatBackend {
  readonly kind = "webgl-fallback";
}
