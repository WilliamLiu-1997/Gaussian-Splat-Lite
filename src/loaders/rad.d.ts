import type { SplatSourceArgs } from "./loadTypes.js";
import type { PostDecodeSplatData } from "./postDecode/protocol.js";

export { isRadPrefix } from "./rad/radFormat.js";
/** Complete-file RAD decode with validated chunk coverage and LOD trees. */
export declare function loadRad(
  args: SplatSourceArgs,
): Promise<PostDecodeSplatData>;
