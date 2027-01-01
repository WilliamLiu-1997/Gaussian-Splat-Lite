// The slot identifies a volley even when adjacent tubes fire at different
// times. Match the physical size, leaving the choreography and seeds alone.
import { setBloomRadius } from "./metres.js";

function matchGroup(group) {
  const first = group[0];
  if (group.every((e) => e.r === first.r)) return;
  // A continuous curtain uses the span of the whole stage. Its six
  // sections already have equal widths and their own grain settings.
  if (first.name === "waterfall") return;
  const mean = group.reduce((sum, e) => sum + e.r, 0) / group.length;
  if (first.pattern.ground) {
    for (const e of group) e.r = mean;
    return;
  }

  // Use one radius in metres within every shell's expansion range.
  const carriers = group.map((e) => e.liftRadius);
  const lower = Math.max(...carriers);
  const upper = Math.min(...carriers) + 36;
  const radius = Math.max(lower, Math.min(mean, upper));
  for (const e of group) setBloomRadius(e, radius);
}

export function matchBloomSizes(score) {
  for (const banks of [
    [2, 4],
    [3, 5],
    [6, 7, 8, 9, 10, 11],
    [12, 13, 14, 15, 16, 17],
  ]) {
    for (let i = 0; i < score[banks[0]].events.length; i++) {
      const groups = new Map();
      for (const bank of banks) {
        const e = score[bank].events[i];
        if (e.exposure <= 0) continue;
        const design = `${e.name}/${e.variant}`;
        if (!groups.has(design)) groups.set(design, []);
        groups.get(design).push(e);
      }
      for (const group of groups.values()) matchGroup(group);
    }
  }
}
