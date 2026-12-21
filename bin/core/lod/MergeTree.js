// LOD storage and merging adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { IndexArray, PagedArray } from "../storage/PagedArray.js";
import { Merger } from "./records.js";

export class MergeTree {
  constructor(workspace) {
    this.workspace = workspace;
    this.length = 0;
    this.records = new PagedArray(workspace, Float32Array);
    this.children = new IndexArray(workspace);
    this.sizes = new PagedArray(workspace, Float32Array);
    this.bounds = undefined;
    // Child weights for SH blending and SOG Blind inheritance.
    this.blend = undefined;
    this.merged = new Float64Array(16);
    this.merger = new Merger();
  }

  read(index, output) {
    return this.records.read(index * 16, output, 16);
  }

  // `ca` and `cb` are the Similarities terms of splats `a` and `b`, each
  // followed by its weight.
  merge(a, b, ca, cb) {
    const merger = this.merger;
    merger.run(ca, cb, ca[13], cb[13], this.merged);
    return this.append(a, b, this.merged, merger.w, merger.v);
  }

  // Adds the merge `out` of splats `a` and `b`, blended with weights w and v.
  append(a, b, out, w, v) {
    const index = this.length++;
    this.records.write(index * 16, out);
    this.sizes.set(index, out[14]);
    this.children.push(a);
    this.children.push(b);
    // SH coefficients do not affect merging; mergeSh() blends them later.
    if (this.blend) {
      this.blend.push(w);
      this.blend.push(v);
    }
    return index;
  }

  dispose() {
    this.records.dispose();
    this.children.dispose();
    this.sizes.dispose();
    this.blend?.dispose();
  }
}
