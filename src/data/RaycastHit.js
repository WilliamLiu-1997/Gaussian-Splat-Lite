import { Color } from "three";
import { decodeBlindFields } from "./blindFields.js";
import { decodeShRgbToArray } from "./splatCodec.js";
import { SH_KEYS } from "./splatData.js";
import { decodeSplat } from "./unpack.js";

// Keep a compact record so a hit survives slot reuse without pinning its source buffers.
export class RaycastHit {
  #index;
  #fields;
  #words;
  #splat;

  constructor(object, distance, point, drawIndex) {
    this.object = object;
    this.distance = distance;
    this.point = point;

    const source = object.splats;
    const arrays = source.packed?.arrays;
    const slot = arrays ? source.getSourceIndex(drawIndex) : drawIndex;
    this.#index = source.getFileIndex(drawIndex);
    this.#fields = source.blindFields;
    const degree = source.getNumSh();
    const count = degree * (degree + 2);
    const words = new Uint32Array(8 + count + this.#fields.length);
    this.#words = words;
    const [a, b] = arrays ?? source.splatArrays;
    const start = slot * 4;
    for (let i = 0; i < 4; i++) {
      words[i] = a[start + i];
      words[4 + i] = b[start + i];
    }
    const { palette, splatExtra } = source;
    if (palette) {
      const label = (arrays ? arrays[2] : splatExtra.shLabels)[slot];
      for (let i = 0; i < count; i++) words[8 + i] = palette.word(label, i);
    } else {
      for (let i = 0; i < count; i++) {
        const block = i >> 2;
        words[8 + i] = arrays
          ? source.packed.shWord(slot, i)
          : splatExtra[SH_KEYS[block]][start + (i & 3)];
      }
    }
    for (let i = 0; i < this.#fields.length; i++)
      words[8 + count + i] = splatExtra.blind[i].data[slot];
  }

  get splat() {
    if (this.#splat) return this.#splat;
    const words = this.#words;
    const splat = decodeSplat([words, words.subarray(4)], 0);
    splat.index = this.#index;
    const end = words.length - this.#fields.length;
    const rgb = [0, 0, 0];
    splat.sh = Array.from({ length: end - 8 }, (_, i) => {
      decodeShRgbToArray(words[8 + i], rgb);
      return new Color(rgb[0], rgb[1], rgb[2]);
    });
    splat.blind = decodeBlindFields(
      this.#fields.map((fields, i) => ({
        fields,
        data: words.subarray(end + i, end + i + 1),
      })),
      0,
    );
    this.#splat = splat;
    this.#words = undefined;
    return splat;
  }
}
