// One physical splat budget per bank. The second mesh continues the previous
// shell at its original age. Reconstructing it from the score also works
// after a seek, a budget change, or the 600 -> 0 seam.
export function allocateBanks(score, step) {
  const result = [];
  for (const lane of score) {
    const total = lane.weight * step * 1000;
    const ground = lane.events[0].pattern.ground;
    // Each retained prefix must contain every star, halo and at least
    // one complete row of grains even on the smallest low-altitude bank.
    const keep = ground
      ? 0
      : Math.floor(total * (lane.weight === 3 ? 0.22 : 0.16));
    const primary = total - keep;
    result.push({ lane, count: primary, primary, keep, residual: false });
    if (keep) result.push({ lane, count: keep, primary, keep, residual: true });
  }
  return result;
}
