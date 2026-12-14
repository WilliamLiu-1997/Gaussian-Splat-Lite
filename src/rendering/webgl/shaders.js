import * as THREE from "three";
import splatSortMetric from "./shaders/sortMetric.glsl";
import splatCoverage from "./shaders/splatCoverage.glsl";
import splatDefines from "./shaders/splatDefines.glsl";
import splatFragment from "./shaders/splatFragment.glsl";
import splatProjection from "./shaders/splatProjection.glsl";
import splatVertex from "./shaders/splatVertex.glsl";
import splatVertexPars from "./shaders/splatVertexPars.glsl";

let shaders = null;
export function getShaders() {
  if (!shaders) {
    Object.assign(THREE.ShaderChunk, {
      splatDefines,
      splatSortMetric,
      splatVertexPars,
      splatProjection,
      splatCoverage,
    });
    shaders = {
      splatVertex,
      splatFragment,
    };
  }
  return shaders;
}
