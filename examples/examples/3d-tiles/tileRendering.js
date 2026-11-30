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

export function createTilePass(renderer, scene, camera, tiles, globe) {
  const light = new HemisphereLight(0xcccccc, 0x333333, Math.PI * 1.25);
  scene.add(light, globe.group, tiles.group);
  renderer.localClippingEnabled = true;

  return {
    render() {
      const height = globe.ellipsoid.getPositionElevation(camera.position);
      const near = Math.max(cameraNear, height * 0.001);
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
      globe.update();
      tiles.update();
      light.position.copy(camera.position).normalize();
      renderer.render(scene, camera);
    },
  };
}
