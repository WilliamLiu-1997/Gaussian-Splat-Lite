// Linear light as bright as a display shows: values above 0.85 roll off
// towards 1 instead of clipping.
export function rollOff(color) {
  const over = color.sub(0.85).max(0);
  return color.min(0.85).add(over.div(over.div(0.15).add(1)));
}

// Linear light to the display.
export function display(color) {
  return rollOff(color).pow(1 / 2.2);
}
