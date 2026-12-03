import { SplatFileType } from "gaussian-splat-lite";
import { frameBounds } from "../../shared/frameBounds.js";

/** Models bundled with the examples. rotationX turns the file's up axis to +Y. */
export const junkShop = {
  name: "JunkShop-SH3.sog",
  title: "The Junk Shop",
  author: "Alex Treviño",
  authorUrl: "https://www.artstation.com/aendom",
  source: "https://www.artstation.com/artwork/NAA5z",
  license: "CC BY",
  licenseUrl:
    "https://download.blender.org/archive/gallery/blender-splash-screens/blender-2-81/",
  size: 16245327,
  url: new URL("./JunkShop-SH3.sog", import.meta.url).href,
  fileType: SplatFileType.SOG,
  rotationX: Math.PI,
};

export const littlestTokyo = {
  name: "LittlestTokyo-SH4.sog",
  title: "Littlest Tokyo",
  author: "Glen Fox",
  authorUrl: "https://www.artstation.com/glenatron",
  source: "https://artstation.com/artwork/1AGwX",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  viewDistance: 23,
  size: 19704926,
  url: new URL("./LittlestTokyo-SH4.sog", import.meta.url).href,
  fileType: SplatFileType.SOG,
  rotationX: Math.PI,
};

/** Place both models at a comparable size and height for the example scenes. */
export function placeExampleModel(mesh, file) {
  mesh.rotation.x = file.rotationX;
  if (file === littlestTokyo) {
    mesh.scale.setScalar(6);
    mesh.position.y = 2.4;
  }
  mesh.updateMatrixWorld(true);
}

export function frameExampleModel(mesh, file, camera, controls) {
  const bounds = mesh.getBoundingBox().applyMatrix4(mesh.matrixWorld);
  frameBounds(bounds, camera, controls, file.viewDistance);
}
