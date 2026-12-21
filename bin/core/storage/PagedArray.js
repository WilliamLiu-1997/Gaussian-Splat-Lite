import { PAGE_BYTES } from "./spill.js";

export class PagedArray {
  constructor(workspace, Type, length = 0) {
    this.workspace = workspace;
    this.Type = Type;
    this.length = length;
    this.items = PAGE_BYTES / Type.BYTES_PER_ELEMENT;
    this.mask = this.items - 1;
    // Exact for the power of two, and faster than dividing.
    this.inverse = 1 / this.items;
    this.pages = [];
    this.residentPages = 0;
    this.stripes = 1;
    this.spill = undefined;
    // Also view each page as 32-bit words; see at().
    this.wordView = false;
    this.directory = undefined;
    // Number of arena slots visible to the current search, zero between jobs.
    this.readerSlots = 0;
    // The blocks whose pages stay cached, for workers to write.
    this.pinned = [0, 0];
  }

  // A resident slot is nonnegative, -1 is an unwritten page, and -2 - n
  // addresses disk page n. Stripes are chosen before the first spill.
  share(stripes = 1) {
    if (this.directory) return this;
    this.stripes = this.spill?.files.length ?? stripes;
    const length = Math.max(64, this.pages.length);
    this.directory = new Int32Array(new SharedArrayBuffer(length * 4)).fill(-1);
    if (this.spill)
      for (const [block, disk] of this.spill.blocks)
        this.directory[block] = -2 - disk;
    this.workspace.version++;
    for (const page of this.pages) if (page) this.map(page.index, page.slot);
    return this;
  }

  map(block, slot) {
    if (
      this.readerSlots &&
      (slot >= this.readerSlots || block >= this.directory.length)
    )
      this.workspace.finishSearch();
    if (block >= this.directory.length) {
      const old = this.directory;
      const size = Math.max(block + 1, old.length * 2);
      this.directory = new Int32Array(new SharedArrayBuffer(size * 4)).fill(-1);
      this.directory.set(old);
      this.workspace.version++;
    }
    if (this.readerSlots) Atomics.store(this.directory, block, slot);
    else this.directory[block] = slot;
  }

  page(index, write = false) {
    return this.at(index, write).values;
  }
  // The position of `index` in its page, after page() or at().
  offset(index) {
    return index & this.mask;
  }
  // The page of `index`: `values`, and `words` if wordView is set.
  at(index, write = false, allowEmpty = false) {
    // Poll in-memory loops too, without an atomic read on every access.
    if ((++this.workspace.accesses & 4095) === 0) this.workspace.check();
    const block = Math.floor(index * this.inverse);
    const resident = this.pages[block];
    // Bulk reads can copy zeros from an unwritten page without caching it.
    if (!resident && allowEmpty && !this.spill?.blocks.has(block))
      return empty(this.Type);
    const page = resident ?? this.workspace.allocate(this, block);
    page.used = true;
    if (write) page.dirty = true;
    return page;
  }

  // The values of the page of `index`, for writing all of them.
  whole(index) {
    if ((++this.workspace.accesses & 4095) === 0) this.workspace.check();
    // An uninitialized slot cannot be published to a reader.
    if (this.readerSlots) this.workspace.finishSearch();
    const block = Math.floor(index * this.inverse);
    const page =
      this.pages[block] ?? this.workspace.allocate(this, block, false);
    page.used = true;
    page.dirty = true;
    return page.values;
  }

  get(index) {
    return this.page(index)[index & this.mask];
  }
  set(index, value) {
    this.page(index, true)[index & this.mask] = value;
  }
  push(value) {
    this.set(this.length++, value);
  }

  // Loads the pages of items [from, to), for worker threads to use.
  load(from, to, write = false) {
    for (let index = from; index < to; index += this.items)
      this.at(index, write);
    this.at(to - 1, write);
  }

  // Reads `count` items from `base` into `output` from `at`. set() copies
  // long runs out of shared memory many times faster than a loop.
  read(base, output, count = output.length, at = 0) {
    let offset = 0;
    while (offset < count) {
      const index = base + offset;
      const page = this.at(index, false, true).values;
      const within = index & this.mask;
      const size = Math.min(count - offset, this.items - within);
      if (size > 64)
        output.set(page.subarray(within, within + size), at + offset);
      else
        for (let i = 0; i < size; i++)
          output[at + offset + i] = page[within + i];
      offset += size;
    }
    return output;
  }

  // Read into the same array type, bypassing the cache on misses so a scan
  // cannot evict cached pages.
  stream(base, output, count = output.length, at = 0) {
    const bytes = this.Type.BYTES_PER_ELEMENT;
    let offset = 0;
    while (offset < count) {
      // Each iteration can read a full page from disk.
      if ((++this.workspace.accesses & 63) === 0) this.workspace.check();
      const index = base + offset;
      const block = Math.floor(index * this.inverse);
      const within = index & this.mask;
      const size = Math.min(count - offset, this.items - within);
      const page = this.pages[block];
      if (page)
        output.set(page.values.subarray(within, within + size), at + offset);
      else {
        const part = new Uint8Array(
          output.buffer,
          output.byteOffset + (at + offset) * bytes,
          size * bytes,
        );
        if (this.spill?.read(block, part, within * bytes))
          this.workspace.readBytes += part.byteLength;
        else part.fill(0);
      }
      offset += size;
    }
    return output;
  }

  // Cache the prefix before `kept`; stream the rest to preserve it for reuse.
  scan(base, output, count, kept) {
    const cached = Math.max(0, Math.min(count, kept - base));
    this.read(base, output, cached);
    return this.stream(base + cached, output, count - cached, cached);
  }

  // Consume consecutive batches starting at zero. Once the last item of a
  // page is read, even across batches, it needs no further writeback.
  consume(base, output, count) {
    this.stream(base, output, count);
    this.discard(base - (base & this.mask), base + count);
  }

  // A single-pass permutation input. Consecutive ranges share boundary pages.
  consumingRange(first = 0, length = this.length - first) {
    return {
      length,
      read: (base, output, count) => this.consume(first + base, output, count),
    };
  }

  // Forget fully consumed pages without writing them back. A page shared
  // with rows outside [from, to) must remain readable.
  discard(from, to) {
    const end = Math.floor(to / this.items);
    for (let block = Math.ceil(from / this.items); block < end; block++) {
      const page = this.pages[block];
      if (page) this.workspace.drop(page, false);
    }
  }

  write(base, values, count = values.length) {
    let offset = 0;
    while (offset < count) {
      const index = base + offset;
      const within = index & this.mask;
      const size = Math.min(count - offset, this.items - within);
      // A page that the values cover is not read first.
      const page =
        size === this.items ? this.whole(index) : this.page(index, true);
      if (size > 64) page.set(values.subarray(offset, offset + size), within);
      else for (let i = 0; i < size; i++) page[within + i] = values[offset + i];
      offset += size;
    }
    this.length = Math.max(this.length, base + count);
  }

  dispose() {
    if (this.readerSlots) this.workspace.finishSearch();
    this.workspace.release(this);
    this.spill?.close();
    this.spill = undefined;
    this.directory?.fill(-1);
    this.length = 0;
  }
}

// One zero page per type and thread, reused across column views.
const EMPTY = new Map();
export function empty(Type) {
  let page = EMPTY.get(Type);
  if (!page) {
    const buffer = new ArrayBuffer(PAGE_BYTES);
    page = {
      values: new Type(buffer),
      words: new Uint32Array(buffer),
    };
    EMPTY.set(Type, page);
  }
  return page;
}

// Keep hot integer lookups separate from the mixed attribute types so V8 can
// specialize their TypedArray access during heap and spatial-grid traversal.
export class IndexArray extends PagedArray {
  constructor(workspace) {
    super(workspace, Uint32Array);
  }
  get(index) {
    return this.page(index)[index & this.mask];
  }
  set(index, value) {
    this.page(index, true)[index & this.mask] = value;
  }
}
