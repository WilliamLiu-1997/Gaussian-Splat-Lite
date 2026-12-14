import { NodeSplatBackend } from "../tsl/SplatBackend.js";

/** TSL drawing with sorted indices stored in an integer texture. */
export class WebGLFallbackSplatBackend extends NodeSplatBackend {
  kind = "webgl-fallback";
}
