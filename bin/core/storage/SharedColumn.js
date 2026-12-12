import { empty } from "./PagedArray.js";
import { PAGE_BYTES } from "./spill.js";

// A thread's views of the arenas by type, made once for each generation of
// arenas: columns are made anew whenever shared arrays change.
export class ArenaViews {
  constructor() {
    this.generation = -1;
    this.job = 0;
    this.arenas = [];
    this.types = new Map();
  }
  use(arenas, generation) {
    if (generation === this.generation) return;
    this.generation = generation;
    this.arenas = arenas;
    this.types.clear();
  }
  get(Type) {
    let views = this.types.get(Type);
    if (!views) {
      // Explicit lengths avoid length-tracking views on growable shared buffers.
      views = this.arenas.map((arena) => ({
        values: new Type(arena, 0, arena.byteLength / Type.BYTES_PER_ELEMENT),
        words: new Uint32Array(arena, 0, arena.byteLength / 4),
      }));
      this.types.set(Type, views);
    }
    return views;
  }
}

// Worker's view of a shared PagedArray. A resident slot stays valid for the
// job. Searches can also read spilled parts and see zeros for unwritten pages.
// Other jobs report misses for the main thread.
export const DISK_PAGE = Symbol("page owned by the I/O worker");
export class SharedColumn {
  constructor(views, directory, Type, fds, parts, column = 0) {
    this.directory = directory;
    this.views = views;
    this.arenas = views.get(Type);
    this.arenaPages = this.arenas.length
      ? this.arenas[0].values.byteLength / PAGE_BYTES
      : 1;
    this.items = PAGE_BYTES / Type.BYTES_PER_ELEMENT;
    this.mask = this.items - 1;
    // Exact for the power of two, and faster than dividing.
    this.inverse = 1 / this.items;
    this.empty = empty(Type);
    this.base = 0;
    this.missed = false;
    this.lastBlock = -1;
    this.fds = fds;
    this.parts = parts;
    this.column = column;
  }
  at(index) {
    const block = Math.floor(index * this.inverse);
    if (block === this.lastBlock && this.job === this.views.job)
      return this.lastArena;
    const slot =
      block >= this.directory.length
        ? -1
        : this.parts
          ? Atomics.load(this.directory, block)
          : this.directory[block];
    if (slot < 0) {
      this.lastBlock = -1;
      if (this.parts) {
        if (slot < -1) return this.part(index, -2 - slot);
      } else this.missed = true;
      this.base = 0;
      return this.empty;
    }
    this.base = (slot % this.arenaPages) * this.items;
    this.lastBlock = block;
    this.job = this.views.job;
    this.lastArena = this.arenas[Math.floor(slot / this.arenaPages)];
    return this.lastArena;
  }
  part(index, disk) {
    if (this.fds === null) throw DISK_PAGE;
    const parts = this.parts;
    const items = this.items / parts.perPage;
    const part = Math.floor((index & this.mask) / items);
    const position = parts.get(this.column, this.fds, disk, part);
    this.base = (position - part) * items;
    return parts.views[this.column];
  }
  offset(index) {
    return this.base + (index & this.mask);
  }
  page(index) {
    return this.at(index).values;
  }
  get(index) {
    return this.page(index)[this.offset(index)];
  }
}
