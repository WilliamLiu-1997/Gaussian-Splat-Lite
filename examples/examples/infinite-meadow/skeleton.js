// The modifier finds a Splat's frame from its X coordinate in the source data.
export const lane = 4;

// Torso Splats blend between the tail, torso and head frames. Wing coverts
// blend along the arm. Each flight feather rides on a frame of its own.
export const tail = 0,
  torso = 1,
  head = 2,
  rectrix = 3;
export const joints = 12;
// Lengths in metres, from the central tail feathers outwards.
export const rectrices = [0.208, 0.209, 0.208, 0.206, 0.202, 0.196];
// From the innermost tertial out to the leading primary.
export const remiges = [
  0.182, 0.197, 0.202, 0.2, 0.196, 0.192, 0.189, 0.186, 0.184, 0.182, 0.18,
  0.178, 0.177, 0.176, 0.175, 0.174, 0.173, 0.172, 0.171, 0.17, 0.173, 0.186,
  0.206, 0.232, 0.264, 0.3, 0.338, 0.376, 0.412, 0.436,
];
export const primaries = 10,
  secondaries = remiges.length - primaries;

const wing = rectrix + 2 * rectrices.length;
const perWing = joints + remiges.length;
export const frames = wing + 2 * perWing;
export const arm = (side) => wing + (side < 0 ? 0 : perWing);
export const remex = (side) => arm(side) + joints;

// Opacity in the source data: 1 for a two-sided flight feather, otherwise the
// share of the next frame.
export const share = { base: 0.25, scale: 0.5 };
