import { bubbleModifiers } from "../bubble/bubbleAssets.js";
import { exitClip } from "./exitClip.js";

// Compile every modifier a portal draws with before the first bubble opens.
export function preparePortalModifiers(splats) {
  return Promise.all(
    [exitClip, ...bubbleModifiers].map((modifier) =>
      splats.prepareShaderModifiers([modifier]),
    ),
  );
}
