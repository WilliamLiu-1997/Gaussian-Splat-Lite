// Adjacent depth slices share one texture fetch. The second channel stores
// the next slice, translated by the same (37,17) lattice step as the shader.
function bakeNoise() {
  let state = 3138;
  const data = new Uint8Array(256 * 256 * 2);
  for (let i = 0; i < data.length; i += 2) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    data[i] = state >>> 24;
  }
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const next = ((y + 17) & 255) * 256 + ((x + 37) & 255);
      data[(256 * y + x) * 2 + 1] = data[next * 2];
    }
  }
  return data;
}

self.onmessage = ({ data: { sizes, initial } }) => {
  try {
    // Positions are assigned by the TSL modifier. Banks of equal size
    // share the same neutral input, including after a budget change.
    const centers = sizes.map((n) => new Float32Array(3 * n));
    const transfer = centers.map((array) => array.buffer);
    const noise = initial ? bakeNoise() : null;
    if (noise) transfer.push(noise.buffer);
    self.postMessage({ centers, noise }, transfer);
  } catch (error) {
    self.postMessage(error);
  }
};
