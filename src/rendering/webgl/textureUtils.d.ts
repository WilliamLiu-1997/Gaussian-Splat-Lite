import type { BufferGeometry, OrthographicCamera } from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";

export declare const triangle: BufferGeometry;
export declare const passCamera: OrthographicCamera;

export declare const IDENT_VERTEX_SHADER =
  "\nprecision highp float;\n\nin vec3 position;\n\nvoid main() {\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n";

export declare function withWebGLTarget<T>(
  renderer: GaussianSplatCompatibleRenderer,
  run: () => T,
): T;
