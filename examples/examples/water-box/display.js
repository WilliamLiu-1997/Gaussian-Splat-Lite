// Linear light to the display: values above 0.85 roll off towards 1 instead
// of clipping.
export function display(color) {
  const over = color.sub(0.85).max(0);
  return color
    .min(0.85)
    .add(over.div(over.div(0.15).add(1)))
    .pow(1 / 2.2);
}
