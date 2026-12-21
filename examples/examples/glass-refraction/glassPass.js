import {
  ColorManagement,
  HalfFloatType,
  Mesh,
  MeshPhysicalMaterial,
  RenderTarget,
  Scene,
  SphereGeometry,
  Vector2,
  WebGLRenderTarget,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { screenUV, texture } from "three/tsl";

import { bevelRadius, sphereRadius } from "./glassInterior.js";
import { createFloorShadow, createStudioEnvironment } from "./glassStudio.js";

export function createGlassPass(renderer, interior, camera, panorama) {
  const nodes = renderer.isWebGPURenderer;
  const Target = nodes ? RenderTarget : WebGLRenderTarget;
  const capture = new Target(1, 1, {
    type: HalfFloatType,
    colorSpace: ColorManagement.workingColorSpace,
  });
  const size = new Vector2();
  const studio = createStudioEnvironment(panorama);
  const shadow = createFloorShadow();
  interior.background = studio;
  interior.backgroundRotation.y = Math.PI / 2;
  interior.add(shadow);
  const scene = new Scene();
  scene.environment = studio;
  scene.environmentRotation.copy(interior.backgroundRotation);
  // Three's transmission pass samples the opaque background of this scene.
  if (nodes) scene.backgroundNode = texture(capture.texture, screenUV);
  else scene.background = capture.texture;

  const shapes = {
    cube: new RoundedBoxGeometry(2, 2, 2, 4, bevelRadius),
    sphere: new SphereGeometry(sphereRadius, 96, 64),
  };
  const material = new MeshPhysicalMaterial({
    transmission: 1,
    attenuationColor: 0xbde9ed,
    attenuationDistance: 4,
    roughness: 0.045,
  });
  const glass = new Mesh(shapes.cube, material);
  scene.add(glass);

  return {
    material,
    setShape(shape) {
      glass.geometry = shapes[shape];
      const halfHeight = shape === "sphere" ? sphereRadius : 1;
      shadow.position.set(0.22, -halfHeight - 0.05, -0.16);
    },
    render() {
      renderer.getDrawingBufferSize(size);
      capture.setSize(size.x, size.y);
      renderer.setRenderTarget(capture);
      renderer.render(interior, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    dispose() {
      interior.background = null;
      capture.dispose();
      shadow.removeFromParent();
      shadow.material.map.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
      studio.dispose();
      material.dispose();
      for (const geometry of Object.values(shapes)) geometry.dispose();
    },
  };
}
