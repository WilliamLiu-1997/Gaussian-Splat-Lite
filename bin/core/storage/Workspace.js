import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  writeSync,
} from "#gsl/files";
import { tmpdir } from "#gsl/host";
import { collect, outsideBytes, sharedBuffer } from "#gsl/memory";
import { join } from "#gsl/path";
import { checkRun } from "../../run-state.js";
import { Progress } from "../progress.js";
import { PAGE_BYTES, Spill } from "./spill.js";
import { Writeback } from "./writeback.js";

// Memory the budget keeps for growth between measurements.
const MARGIN = 64 * 1024 ** 2;
// Copied over new pages: fill(0) writes shared memory a byte at a time.
const ZERO = new Uint8Array(PAGE_BYTES);

// All large arrays consist of 64 KiB pages. Neither one ArrayBuffer nor one
// WebAssembly memory has to hold the model, even with a 16+ GiB budget. Pages
// live in arenas of shared WebAssembly memory: worker threads can read the
// pages of shared arrays (see PagedArray.share() and SharedColumn), and an
// arena the cache releases returns its memory to the system once collected,
// which a SharedArrayBuffer does not on every platform. The cache takes what
// the budget leaves after the rest of the process, measured as it runs.
export class Workspace {
  constructor(
    budget,
    sync,
    parent = tmpdir(),
    cancelled = null,
    prefix = "gsl-build-rad-",
  ) {
    this.budget = budget;
    this.parent = parent;
    this.prefix = prefix;
    this.cancelled = cancelled;
    this.accesses = 0;
    this.directory = undefined;
    // Pages per arena, for at most about 256 arenas: each reserves 8 GiB of
    // address space.
    this.arenaPages = Math.max(256, Math.ceil(budget / 256 / PAGE_BYTES));
    this.arenaBytes = this.arenaPages * PAGE_BYTES;
    // The most memory the rest of the process has taken, and what it takes
    // with the threads about to start; see measure() and expect().
    this.outside = 0;
    this.floor = 0;
    this.allocations = 0;
    // Makes worker threads drop and collect their views of released arenas;
    // see Pool.collect().
    this.collector = undefined;
    this.finishSearch = undefined;
    this.used = 0;
    this.clock = 0;
    this.slots = [];
    this.free = [];
    this.rest([]);
    this.arenas = [];
    // Each slot's page object and views, kept so that loading a page
    // allocates nothing: their garbage would read as memory of the process
    // and take room from the cache.
    this.reuse = [];
    // `version` is bumped when the arenas or a shared array's directory
    // change, `generation` when the arenas change.
    this.version = 0;
    this.generation = 0;
    this.files = new Map();
    this.tempBytes = 0;
    this.peakTempBytes = 0;
    this.nextFile = 0;
    this.diskVersion = 0;
    this.readBytes = 0;
    this.writeBytes = 0;
    // File writes can remain in the system's cache after writeSync returns.
    // Reserve room for pending writeback inside the budget on every platform.
    this.writeback = new Writeback(64 * 1024 ** 2, sync, () => this.check());
    // An earlier conversion's arenas return once collected.
    this.settle();
  }

  check() {
    checkRun(this.cancelled);
  }

  // Bytes all cached pages may take, at least one arena.
  get capacity() {
    return Math.max(
      this.arenaBytes,
      this.budget -
        MARGIN -
        this.writeback.limit -
        Math.max(this.outside, this.floor),
    );
  }

  // Bytes the rest of the process may still grow by.
  get room() {
    return (
      this.budget -
      MARGIN -
      this.writeback.limit -
      this.arenaBytes -
      this.outside
    );
  }

  // Rebalance the cache every 64 allocations and between streaming passes.
  adjust() {
    this.measure();
    this.shrink();
  }

  // Measures the memory of the rest of the process: all of it but the
  // arenas' pages that the cache has used.
  measure() {
    this.outside = Math.max(
      this.outside,
      outsideBytes(this.slots.length * PAGE_BYTES),
    );
  }

  // Measures the rest of the process anew once its garbage is collected, as
  // a phase starts.
  settle() {
    collect();
    this.outside = outsideBytes(this.slots.length * PAGE_BYTES);
  }

  // Makes room for `bytes` that the process is about to take besides the
  // cache. `floor` includes earlier reservations that measured growth uses
  // up, rather than adding them to that growth again.
  expect(bytes, floor = 0) {
    this.measure();
    this.floor = Math.max(this.outside, floor) + bytes;
    if (
      this.budget - MARGIN - this.writeback.limit - this.floor <
      this.arenaBytes
    )
      throw new Error("Memory budget too small; increase --memory-budget");
    this.shrink();
  }

  // Once the arenas' used pages take more than the capacity, releases the
  // arenas past it, evicting their pages, and collects them so that their
  // memory returns. Searches must release their views before arenas move.
  shrink() {
    if (this.slots.length * PAGE_BYTES <= this.capacity) return;
    this.finishSearch?.();
    const slots = Math.floor(this.capacity / this.arenaBytes) * this.arenaPages;
    // Without a copy of the slots: a copy kept the released pages alive
    // through the collection below, and their memory returned only later.
    const free = this.free.filter((slot) => slot < slots);
    for (let slot = slots; slot < this.slots.length; slot++) {
      const page = this.slots[slot];
      if (!page) continue;
      // Keep dirty pages in vacant slots of the surviving arenas before spilling.
      if (page.dirty && free.length) {
        this.drop(page, false);
        const kept = this.attach(page.array, page.index, free.pop(), false);
        kept.bytes.set(page.bytes);
        kept.dirty = true;
        kept.used = page.used;
      } else this.drop(page);
    }
    this.slots.length = slots;
    this.reuse.length = slots;
    this.free = free;
    this.arenas.length = slots / this.arenaPages;
    this.version++;
    this.generation++;
    this.collector?.();
    collect();
  }

  file() {
    if (!this.directory) {
      mkdirSync(this.parent, { recursive: true });
      this.directory = mkdtempSync(join(this.parent, this.prefix));
      console.log(`Temporary files: ${this.directory}`);
    }
    const file = join(this.directory, `${this.nextFile++}.tmp`);
    const fd = openSync(file, "wx+");
    this.files.set(fd, { path: file, size: 0 });
    return fd;
  }

  // Frees a file's disk space early. Anything left is removed with the
  // directory in dispose(), which reports a failure.
  close(fd) {
    const file = this.files.get(fd);
    this.files.delete(fd);
    try {
      this.writeback.synced(fd);
    } finally {
      try {
        closeSync(fd);
        rmSync(file.path);
        this.tempBytes -= file.size;
      } catch {}
    }
  }

  // Reserve writeback room before each write, including large output chunks.
  // Counting whole 64 KiB pages also covers partial pages on systems whose
  // native pages are larger than 4 KiB.
  write(fd, bytes, position) {
    const file = this.files.get(fd);
    for (let offset = 0; offset < bytes.byteLength; ) {
      const end = Math.min(offset + 1024 * 1024, bytes.byteLength);
      const at = position + offset;
      const size =
        Math.ceil(((at % PAGE_BYTES) + (end - offset)) / PAGE_BYTES) *
        PAGE_BYTES;
      this.writeback.prepare(size);
      while (offset < end) {
        const count = writeSync(
          fd,
          bytes,
          offset,
          end - offset,
          position + offset,
        );
        if (!count) throw new Error("Unable to write output or temporary file");
        offset += count;
        const length = position + offset;
        if (file && length > file.size) {
          this.tempBytes += length - file.size;
          file.size = length;
          this.peakTempBytes = Math.max(this.peakTempBytes, this.tempBytes);
        }
      }
      this.writeback.wrote(fd, size);
    }
  }

  // Takes a list of idle arrays in next-use order. Eviction consumes it
  // from the end before scanning active pages.
  rest(arrays) {
    this.idle = arrays;
    this.idlePage = 0;
  }

  evict() {
    while (this.idle.length) {
      const { pages } = this.idle.at(-1);
      while (this.idlePage < pages.length) {
        const page = pages[this.idlePage++];
        if (page) {
          this.drop(page);
          return;
        }
      }
      this.idle.pop();
      this.idlePage = 0;
    }
    for (let step = 0; ; step++) {
      const slot = this.clock;
      this.clock = (this.clock + 1) % this.slots.length;
      const page = this.slots[slot];
      if (!page) continue;
      // Pinned pages go last, when the cache shrank below them: workers
      // leave pages that are not cached to the main thread.
      const pinned = page.array.pinned;
      if (
        step < this.slots.length * 2 &&
        (page.used || (page.index >= pinned[0] && page.index < pinned[1]))
      ) {
        page.used = false;
        continue;
      }
      this.drop(page);
      return;
    }
  }

  // Only a slot visible to an active search needs a barrier before reuse.
  drop(page, save = true) {
    const array = page.array;
    if (array.readerSlots) this.finishSearch();
    if (save && page.dirty) {
      array.spill ??= new Spill(this, array.stripes);
      array.spill.save(page.index, page.bytes);
      this.writeBytes += PAGE_BYTES;
    }
    array.pages[page.index] = undefined;
    array.residentPages--;
    if (array.directory) {
      const disk = save ? array.spill?.blocks.get(page.index) : undefined;
      array.directory[page.index] = disk === undefined ? -1 : -2 - disk;
    }
    this.slots[page.slot] = undefined;
    this.free.push(page.slot);
    this.used -= PAGE_BYTES;
  }

  // Without `restore`, the caller writes all of the page: it is neither read
  // from its file nor cleared.
  allocate(array, index, restore = true) {
    if (++this.allocations % 64 === 0) this.adjust();
    if (this.used + PAGE_BYTES > this.capacity) this.evict();
    let slot = this.free.pop();
    if (slot === undefined) {
      slot = this.slots.length;
      if (slot === this.arenas.length * this.arenaPages) {
        this.arenas.push(sharedBuffer(this.arenaBytes));
        this.version++;
        this.generation++;
      }
    }
    return this.attach(array, index, slot, restore);
  }

  attach(array, index, slot, restore) {
    const arena = this.arenas[Math.floor(slot / this.arenaPages)];
    let reuse = this.reuse[slot];
    if (reuse?.arena !== arena) {
      const offset = (slot % this.arenaPages) * PAGE_BYTES;
      const bytes = new Uint8Array(arena, offset, PAGE_BYTES);
      reuse = {
        arena,
        offset,
        views: {},
        page: {
          array,
          index,
          bytes,
          values: bytes,
          words: undefined,
          dirty: false,
          used: true,
          slot,
        },
      };
      this.reuse[slot] = reuse;
    }
    const page = reuse.page;
    const bytes = page.bytes;
    if (restore) {
      if (array.spill?.read(index, bytes)) this.readBytes += PAGE_BYTES;
      else bytes.set(ZERO);
    }
    const { views, offset } = reuse;
    const name = array.Type.name;
    views[name] ??= new array.Type(arena, offset, array.items);
    if (array.wordView)
      views.Uint32Array ??= new Uint32Array(arena, offset, PAGE_BYTES / 4);
    page.array = array;
    page.index = index;
    page.values = views[name];
    page.words = array.wordView && views.Uint32Array;
    page.dirty = false;
    page.used = true;
    this.slots[slot] = page;
    this.used += PAGE_BYTES;
    // A store far past the end would turn `pages` into a slow dictionary.
    while (array.pages.length < index) array.pages.push(undefined);
    array.pages[index] = page;
    array.residentPages++;
    if (array.directory) array.map(index, slot);
    return page;
  }

  release(array) {
    for (const page of array.pages) if (page) this.drop(page, false);
    array.pages.length = 0;
  }

  dispose() {
    try {
      this.writeback.wait(false);
    } finally {
      const progress = this.directory
        ? new Progress("Cleaning temporary files", this.files.size + 1)
        : undefined;
      let closed = 0;
      for (const fd of this.files.keys()) {
        this.close(fd);
        progress?.update(++closed);
      }
      if (this.directory) removePath(this.directory, { recursive: true });
      this.directory = undefined;
      this.slots.length = 0;
      this.reuse.length = 0;
      this.free.length = 0;
      this.arenas.length = 0;
      progress?.finish();
      if (this.readBytes || this.writeBytes) {
        console.log(
          `Temporary array I/O: ${(this.readBytes / 1048576).toFixed(1)} MiB read, ${(this.writeBytes / 1048576).toFixed(1)} MiB written, ${(this.peakTempBytes / 1048576).toFixed(1)} MiB peak on disk`,
        );
      }
    }
  }
}

// Cleanup never throws, so it cannot replace a conversion error. A failure is
// reported with the path, so the leftover can be removed by hand.
export function removePath(file, options) {
  try {
    rmSync(file, options);
  } catch (error) {
    if (error.code !== "ENOENT")
      console.warn(`Could not remove ${file} (${error.code ?? error.message})`);
  }
}
