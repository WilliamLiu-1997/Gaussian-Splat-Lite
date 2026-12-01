// Eight 64K pages give a storage index 19 bits. Store a sorted pair as its
// first index and a 13-bit gap. A gap >= 8192 crosses its first index's 8K
// bucket, so at most one such pair per bucket needs the header.
const INDEX_MASK = 0x7ffff;
const HEADER_WORDS = 64;

export function radIndexWordCount(count) {
  return count ? HEADER_WORDS + Math.ceil(count / 2) : 0;
}

export function packRadIndices(indices) {
  const words = new Uint32Array(radIndexWordCount(indices.length));
  for (let i = 0; i < indices.length; i += 2) {
    const first = indices[i];
    const second = indices[i + 1] ?? first;
    const gap = second - first;
    if (gap >= 8192) words[first >>> 13] = second;
    words[HEADER_WORDS + (i >>> 1)] = first | ((gap < 8192 ? gap : 0) << 19);
  }
  return words;
}

export function readRadIndex(words, index) {
  const pair = words[HEADER_WORDS + (index >>> 1)];
  const first = pair & INDEX_MASK;
  if ((index & 1) === 0) return first;
  const gap = pair >>> 19;
  return gap ? first + gap : words[first >>> 13];
}

export function lowerBoundRadIndex(words, count, value) {
  let low = 0;
  let high = count;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (readRadIndex(words, mid) < value) low = mid + 1;
    else high = mid;
  }
  return low;
}
