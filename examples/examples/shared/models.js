import { SplatFileType } from "gaussian-splat-lite";

/** Models bundled with the examples. rotationX turns the file's up axis to +Y. */
export const junkShop = {
  name: "JunkShop-SH3.sog",
  size: 16245327,
  url: new URL("./JunkShop-SH3.sog", import.meta.url).href,
  fileType: SplatFileType.SOG,
  rotationX: Math.PI,
};

export const littlestTokyo = {
  name: "LittlestTokyo-SH4.sog",
  size: 19383906,
  url: new URL("./LittlestTokyo-SH4.sog", import.meta.url).href,
  fileType: SplatFileType.SOG,
  rotationX: Math.PI,
};
