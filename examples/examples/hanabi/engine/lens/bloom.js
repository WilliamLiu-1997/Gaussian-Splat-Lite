// Normalized 1-D kernels. Each off-centre tap combines two adjacent
// coefficients through bilinear filtering. The wider kernel is used only
// at 1/16 resolution and below, where the light field illuminates the haze.
const fine = [
  [0, 6 / 16],
  [1.2, 5 / 16],
];
const broad = [
  [0, 84 / 370],
  [1 + 45 / 117, 117 / 370],
  [3 + 6 / 26, 26 / 370],
];
export function bloomKernel(level) {
  const kernel = level < 4 ? fine : broad;
  const axis = kernel.flatMap(([x, w]) =>
    x
      ? [
          [-x, w],
          [x, w],
        ]
      : [[0, w]],
  );
  return axis.flatMap(([x, wx]) => axis.map(([y, wy]) => [x, y, wx * wy]));
}
