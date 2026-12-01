// One RGBA32UI texel describes 64 visible indices. A block spanning regions
// stores its explicit indices after the headers; a contiguous block needs only its base.
const BLOCK_SIZE = 64;

function headerWordCount(count) {
  return Math.ceil(count / BLOCK_SIZE) * 4;
}

export function regionIndexWordCount(ranges, count) {
  let words = headerWordCount(count);
  let visible = 0;
  let lastMixed = -1;
  for (const length of ranges.values()) {
    const block = Math.floor(visible / BLOCK_SIZE);
    if (visible % BLOCK_SIZE && block !== lastMixed) {
      words += BLOCK_SIZE;
      lastMixed = block;
    }
    visible += length;
  }
  return words;
}

export function writeRegionIndices(indices, ranges, count, compact) {
  let visible = 0;
  if (!compact) {
    for (const [start, length] of ranges)
      for (let i = 0; i < length; i++) indices[visible++] = start + i;
    return;
  }

  let overflow = headerWordCount(count);
  for (const [start, length] of ranges) {
    const end = visible + length;
    let source = start;
    while (visible < end) {
      const lane = visible % BLOCK_SIZE;
      const header = Math.floor(visible / BLOCK_SIZE) * 4;
      const size = Math.min(end - visible, BLOCK_SIZE - lane);
      if (lane === 0) {
        indices[header] = source;
        const mixed = size < BLOCK_SIZE && visible + size < count;
        indices[header + 1] = mixed ? overflow : 0;
        if (mixed) overflow += BLOCK_SIZE;
      }
      const base = indices[header + 1];
      if (base)
        for (let i = 0; i < size; i++) indices[base + lane + i] = source + i;
      visible += size;
      source += size;
    }
  }
}

export function readRegionIndex(indices, index) {
  const header = Math.floor(index / BLOCK_SIZE) * 4;
  const lane = index % BLOCK_SIZE;
  const overflow = indices[header + 1];
  return overflow ? indices[overflow + lane] : indices[header] + lane;
}
