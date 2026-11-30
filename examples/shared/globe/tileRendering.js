import { HemisphereLight } from "three";

export const cameraNear = 0.25;
export const cameraFar = 20_000_000;

export function setMaterialSide(scene, side) {
  scene.traverse(({ material }) => {
    if (!material) return;
    for (const item of Array.isArray(material) ? material : [material]) {
      if (item.side === side) continue;
      item.side = side;
      item.needsUpdate = true;
    }
  });
}

export function createTileUpdate(scene, camera, layers, globe) {
  const light = new HemisphereLight(0xcccccc, 0x333333, Math.PI * 1.25);
  scene.add(light, ...layers.map((layer) => layer.group));

  return () => {
    const height = globe.ellipsoid.getPositionElevation(camera.position);
    const near = Math.max(cameraNear, height * 0.001);
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    for (const layer of layers) layer.update();
    light.position.copy(camera.position).normalize();
  };
}
