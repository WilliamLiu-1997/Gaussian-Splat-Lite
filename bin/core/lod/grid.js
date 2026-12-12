// Candidate search adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { Progress } from "../progress.js";
import { IndexArray, PagedArray } from "../storage/PagedArray.js";
import { Permutation } from "../storage/Permutation.js";
import { PAGE_BYTES } from "../storage/spill.js";
import { GridRows, mergeRows } from "./grid-compact.js";
import {
  BlockRange,
  SPREAD,
  STRIDE,
  sortLargeGrid,
  store,
} from "./grid-order.js";
import { rank } from "./heap.js";
import {
  BLUE,
  LINK,
  Lookup,
  NODE,
  NONE,
  cellHash,
  wrapSlot,
  writeEntry,
} from "./lookup.js";
import { LATER } from "./records.js";

// Files over which the tables of searches spread: worker threads read their
// pages at once, and the system reads one file little faster from many.
const STRIPES = 8;
// The share of slots that cells may take. Fuller tables mean longer probes
// but fewer pages to read and write back once they no longer fit the cache.
const LOAD = 0.75;
// Sort keys that a sort reads at a time, and keys of a bucket that it
// writes at a time.
const KEYS = 4096;
const RUN = 32;
// What a sort reads and has yet to write, made by the thread that first
// sorts: worker threads search grids and never sort them.
let sorting;

// Entries are sorted by the Morton code of their cell, 4 bits per axis and
// radix pass. Cells beyond 30 bits per axis share codes.
const BITS = 30;

function setRun(words, offset, first, previous) {
  words[offset + BLUE] = (words[offset + BLUE] & 0xffff) | (first << 16);
  words[offset + LINK] = previous;
}

// A round marks cells by their low hash bits. Collisions only add a slot lookup.
export class Cells {
  constructor(bits) {
    this.mask = (1 << bits) - 1;
    this.stamps = new Uint32Array(1 << bits);
    this.stamp = 1;
  }
  clear() {
    this.stamp = (this.stamp + 1) >>> 0;
  }
  add(hash) {
    this.stamps[hash & this.mask] = this.stamp;
  }
  has(hash) {
    return this.stamps[hash & this.mask] === this.stamp;
  }
}

// A grid table that workers can read.
function newTable(workspace) {
  const table = new PagedArray(workspace, Float32Array).share(STRIPES);
  table.wordView = true;
  return table;
}

// The candidates of one LOD level. Each splat's similarity terms are computed
// once and its entry is stored in spatial order, so the cells around a query
// lie on few pages. A hash maps each cell to the newest entry of its list,
// keyed by the cell's hash and checked against that entry's center. Removed
// entries stay in the lists until compact() drops them.
export class Grid extends Lookup {
  constructor(similarities, step, bounds, pool) {
    const workspace = similarities.splats.workspace;
    super(
      newTable(workspace),
      new IndexArray(workspace).share(STRIPES),
      new IndexArray(workspace).share(STRIPES),
      16,
      step,
      // Anchor each axis at the point in its bounds nearest zero. A distant
      // outlier then cannot move local cells beyond the safe integer range.
      bounds.min.map((min, d) =>
        Math.floor(Math.max(min, Math.min(0, bounds.max[d])) / step),
      ),
    );
    this.similarities = similarities;
    this.workspace = workspace;
    this.pool = pool;
    this.length = 0;
    // Bumped when slots move.
    this.layout = 0;
    // Entries below `sorted` are in key order; inserted ones follow.
    this.sorted = 0;
    this.removed = 0;
    this.count = 0;
    // The blocks of the entries last sorted; see sort().
    this.cells = 0;
    // The slot, cell and cell hash of the last linked entry; -1 for none.
    this.last = -1;
    this.lastX = 0;
    this.lastY = 0;
    this.lastZ = 0;
    this.lastHash = 0;
    // Node -> entry, kept up to date by link().
    this.entryOf = new IndexArray(this.workspace);
    this.runNodes = new Uint32Array(32);
    this.tuple = new Float64Array(14);
    // Sort keys address blocks of `scale` cells per axis within the bounds:
    // single cells unless the bounds exceed 2^30 cells.
    this.minCell = bounds.min.map((value, d) => this.cell(value, d));
    const extent = Math.max(
      ...bounds.max.map(
        (value, d) => this.cell(value, d) - this.minCell[d] + 1,
      ),
    );
    const bits = Math.max(1, Math.ceil(Math.log2(extent)));
    this.scale = 2 ** Math.max(0, bits - BITS);
    this.limit = 2 ** Math.min(bits, BITS) - 1;
    this.passes = Math.ceil(Math.min(bits, BITS) / 4);
    this.a = new Int32Array(3);
  }

  // The coordinates of the block of an entry's cell, into `out`.
  block(table, entry, out) {
    const values = table.page(entry * STRIDE);
    const offset = (entry * STRIDE) & table.mask;
    return this.blockOf(values, offset, out);
  }

  blockOf(values, offset, out) {
    for (let d = 0; d < 3; d++)
      out[d] = this.blockAxis(this.cell(values[offset + d], d), d);
    return out;
  }

  blockAxis(cell, axis) {
    return Math.min(
      this.limit,
      Math.max(0, Math.floor((cell - this.minCell[axis]) / this.scale)),
    );
  }

  // Adds live splats no larger than the search step, in heap order: a batch
  // at a time, whose entries the pool's threads compute from the splats'
  // records. When most pages are on disk, gather the batch for the workers.
  build(active, removed, label) {
    const progress = new Progress(`${label} grid`, active.length);
    const { pool, similarities } = this;
    const { nodes, results, records: values, recordWords: words } = pool;
    const { items } = active;
    // Active keys rank -size, so larger keys mean smaller splats.
    const cellKey = rank(-this.step);
    const source = similarities.splats.records;
    const range = this.largeSort(active.length) ? new BlockRange() : undefined;
    let count = 0;
    const flush = () => {
      if (count < 64) results.fill(LATER, 0, count);
      else {
        const gathered = source.residentPages * 2 < source.pages.length;
        if (gathered)
          this.visitNodePages(source, count, STRIDE, false, (i, geometry) => {
            const from = (nodes[i] * STRIDE) & source.mask;
            for (let d = 0; d < STRIDE; d++)
              values[i * STRIDE + d] = geometry[from + d];
          });
        pool.enter(similarities.splats, count, gathered);
      }
      for (let i = 0; i < count; i++) {
        if (results[i] !== LATER) continue;
        const tuple = similarities.get(nodes[i], this.tuple);
        writeEntry(values, words, i * STRIDE, nodes[i], tuple, tuple[13]);
      }
      if (range) {
        for (let i = 0; i < count; i++)
          range.include(this.blockOf(values, i * STRIDE, this.a));
      }
      store(this.entries, this.length, words, count);
      this.length += count;
      count = 0;
    };
    for (let i = 0; i < active.length; i++) {
      const pair = items.page(i * 2);
      const offset = (i * 2) & items.mask;
      const key = pair[offset];
      const node = pair[offset + 1];
      if (!removed.has(node) && key >= cellKey) {
        nodes[count++] = node;
        if (count === nodes.length) flush();
      }
      if ((i & 4095) === 0) progress.update(i);
    }
    flush();
    progress.finish();
    this.entries = this.sort(this.entries, this.length, label, range);
    this.sorted = this.length;
    // The cells that the sort counted size the table of slots at once.
    this.count = this.cells;
    const indexing = new Progress(`${label} indexing`, this.length);
    this.resetLinks();
    this.linkRange(0, this.length, indexing);
    indexing.finish();
  }

  // Adds a merged splat and returns the hash of its cell.
  insert(node, weight, terms, slot) {
    const entry = this.length++;
    const { values, words } = this.entries.at(entry * STRIDE, true);
    const offset = (entry * STRIDE) & this.entries.mask;
    writeEntry(values, words, offset, node, terms, weight);
    this.link(entry, slot);
    return this.lastHash;
  }

  largeSort(length) {
    return length * STRIDE * 4 > this.workspace.capacity * 3;
  }

  // Returns the first `length` entries of `table` stably sorted by block,
  // disposing `table` if they moved, and counts their blocks in `cells`.
  // Sorts each entry's block and position, four words, and then moves the
  // entries once. Keys are read a block at a time, and those of a bucket
  // written a run at a time: one by one, every key would look up its page.
  sort(table, length, label, range) {
    const sortLabel = label && `${label} spatial sort`;
    // Index the initial grid next. Write its cell runs before sorted pages spill.
    const prepareRuns =
      table === this.entries &&
      this.scale === 1 &&
      length * STRIDE * 4 > this.workspace.capacity
        ? this.runWriter()
        : undefined;
    // Beyond a few output windows the permutation rereads most source pages.
    if (this.largeSort(length))
      return sortLargeGrid(this, table, length, sortLabel, range, prepareRuns);
    const passes = this.passes;
    const progress =
      sortLabel && new Progress(sortLabel, length * (passes + 2));
    const digit = (words, o, pass) =>
      SPREAD[(words[o] >>> (pass * 4)) & 15] |
      (SPREAD[(words[o + 1] >>> (pass * 4)) & 15] << 1) |
      (SPREAD[(words[o + 2] >>> (pass * 4)) & 15] << 2);
    const counts = Array.from({ length: passes }, () => new Float64Array(4096));
    const block = this.a;
    sorting ??= {
      chunk: new Uint32Array(KEYS * 4),
      runs: new Uint32Array(4096 * RUN * 4),
      filled: new Uint16Array(4096),
      list: new Uint32Array(KEYS),
    };
    const { chunk, runs, filled, list } = sorting;
    this.cells = 0;
    let keys = new IndexArray(this.workspace);
    for (let base = 0; base < length; base += KEYS) {
      const size = Math.min(KEYS, length - base);
      for (let i = 0; i < size; i++) {
        this.block(table, base + i, block);
        const o = i * 4;
        chunk[o] = block[0];
        chunk[o + 1] = block[1];
        chunk[o + 2] = block[2];
        chunk[o + 3] = base + i;
        for (let pass = 0; pass < passes; pass++)
          counts[pass][digit(chunk, o, pass)]++;
      }
      keys.write(base * 4, chunk, size * 4);
      progress?.update(base + size);
    }
    let moved = false;
    for (let pass = 0; pass < passes; pass++) {
      const cursor = counts[pass];
      if (cursor.includes(length)) continue;
      for (let b = 0, sum = 0; b < 4096; b++) {
        const count = cursor[b];
        cursor[b] = sum;
        sum += count;
      }
      const sorted = new IndexArray(this.workspace);
      const flush = (b) => {
        sorted.write(cursor[b] * 4, runs.subarray(b * RUN * 4), filled[b] * 4);
        cursor[b] += filled[b];
        filled[b] = 0;
      };
      // A sort that failed may have left keys behind.
      filled.fill(0);
      for (let base = 0; base < length; base += KEYS) {
        const size = Math.min(KEYS, length - base);
        keys.consume(base * 4, chunk, size * 4);
        for (let i = 0; i < size; i++) {
          const o = i * 4;
          const b = digit(chunk, o, pass);
          const at = (b * RUN + filled[b]) * 4;
          runs[at] = chunk[o];
          runs[at + 1] = chunk[o + 1];
          runs[at + 2] = chunk[o + 2];
          runs[at + 3] = chunk[o + 3];
          if (++filled[b] === RUN) flush(b);
        }
        progress?.update(length * (pass + 1) + base + size);
      }
      for (let b = 0; b < 4096; b++) if (filled[b]) flush(b);
      keys.dispose();
      keys = sorted;
      moved = true;
    }
    if (!moved) {
      keys.dispose();
      progress?.finish();
      return table;
    }
    const indices = new IndexArray(this.workspace);
    // The block of the key before, to count where blocks change.
    let x = -1;
    let y = -1;
    let z = -1;
    for (let base = 0; base < length; base += KEYS) {
      const size = Math.min(KEYS, length - base);
      keys.consume(base * 4, chunk, size * 4);
      for (let i = 0; i < size; i++) {
        const o = i * 4;
        if (chunk[o] !== x || chunk[o + 1] !== y || chunk[o + 2] !== z) {
          x = chunk[o];
          y = chunk[o + 1];
          z = chunk[o + 2];
          this.cells++;
        }
        list[i] = chunk[o + 3];
      }
      indices.write(base, list, size);
      progress?.update(length * (passes + 1) + base + size);
    }
    keys.dispose();
    progress?.finish();
    const permutation = new Permutation(
      this.workspace,
      indices.consumingRange(),
      length,
      label && `${label} spatial order`,
    );
    indices.dispose();
    function visit(out, start, end) {
      for (let entry = start; entry < end; ) {
        const at = entry * STRIDE;
        const { values, words } = out.at(at, true);
        const offset = at & out.mask;
        const stop = Math.min(end, entry + (out.items - offset) / STRIDE);
        prepareRuns(values, words, offset, entry, stop);
        entry = stop;
      }
    }
    const sorted = permutation.apply(table, STRIDE, this.pool, {
      words: true,
      visit: prepareRuns && visit,
      label: label && `${label} spatial reorder`,
    });
    permutation.dispose();
    return sorted;
  }

  // A run may span several output chunks. Indexing reconnects cells that
  // appear in separate runs within the same clamped block.
  runWriter() {
    let lastX;
    let lastY;
    let lastZ;
    let first;
    let previous;
    return (values, words, from, start, end) => {
      let offset = from;
      for (let entry = start; entry < end; entry++, offset += STRIDE) {
        const x = this.cell(values[offset], 0);
        const y = this.cell(values[offset + 1], 1);
        const z = this.cell(values[offset + 2], 2);
        if (x !== lastX || y !== lastY || z !== lastZ) {
          lastX = x;
          lastY = y;
          lastZ = z;
          first = entry & 31;
          previous = NONE;
        } else if (!(entry & 31)) {
          first = 0;
          previous = entry - 1;
        }
        setRun(words, offset, first, previous);
      }
    };
  }

  // Drops removed entries and merges the inserted ones, sorted, into the
  // rest. Entries with equal keys keep their order.
  compact() {
    const old = this.entries;
    let inserted = newTable(this.workspace);
    let added = 0;
    const range = this.largeSort(this.length - this.sorted)
      ? new BlockRange()
      : undefined;
    const appended = new GridRows(old, this.sorted, this.length, this.gone);
    while (appended.load()) {
      if (range)
        for (let i = 0; i < appended.size; i++)
          range.include(this.blockOf(appended.values, i * STRIDE, this.a));
      store(inserted, added, appended.words, appended.size);
      added += appended.size;
    }
    inserted = this.sort(inserted, added, undefined, range);
    this.entries = newTable(this.workspace);
    this.resetLinks();
    const length = mergeRows(
      this,
      new GridRows(old, 0, this.sorted, this.gone),
      new GridRows(inserted, 0, added),
    );
    old.dispose();
    inserted.dispose();
    this.gone.dispose();
    this.gone = new IndexArray(this.workspace).share(STRIPES);
    this.length = this.sorted = length;
    this.removed = 0;
  }

  resetLinks() {
    this.slots.dispose();
    this.slots = new IndexArray(this.workspace).share(STRIPES);
    // Compaction keeps at most the cells there were.
    this.capacity = 16;
    while (this.capacity * LOAD <= this.count) this.capacity *= 2;
    this.count = 0;
    this.last = -1;
    this.layout++;
  }

  // Build the index in Morton order, including across successive batches.
  linkRange(first, end, progress) {
    // Switch when this layer's index has spilled or occupies half the cache.
    const pageLimit = this.workspace.capacity / (2 * PAGE_BYTES);
    for (let entry = first; entry < end; ) {
      if ((entry & 4095) === 0) progress?.update(entry);
      if (
        (!this.entryOf.spill && this.entryOf.residentPages < pageLimit) ||
        end - entry < 64
      ) {
        entry = this.link(entry, NONE, end);
        continue;
      }
      const base = entry;
      const nodes = this.pool.nodes;
      const limit = Math.min(base + nodes.length - (base % nodes.length), end);
      while (entry < limit) entry = this.link(entry, NONE, limit, nodes, base);
      this.mapNodes(limit - base, base);
    }
  }

  // Link a run in Morton order up to sortedEnd, or just one appended entry.
  link(
    entry,
    hint = NONE,
    sortedEnd = undefined,
    nodes = this.runNodes,
    base = entry,
  ) {
    const page = this.entries.at(entry * STRIDE);
    const offset = (entry * STRIDE) & this.entries.mask;
    const x = this.cell(page.values[offset], 0);
    const y = this.cell(page.values[offset + 1], 1);
    const z = this.cell(page.values[offset + 2], 2);
    // Entries in spatial order often share the last entry's cell.
    let slot = this.last;
    let head = entry; // One-based head when the previous cell matches.
    if (hint !== NONE) {
      slot = hint;
      const words = this.slots.page(slot * 2);
      const at = this.slots.offset(slot * 2);
      this.lastHash = words[at];
      head = words[at + 1];
    } else if (
      slot < 0 ||
      x !== this.lastX ||
      y !== this.lastY ||
      z !== this.lastZ
    ) {
      if (
        !Number.isSafeInteger(x) ||
        !Number.isSafeInteger(y) ||
        !Number.isSafeInteger(z)
      )
        throw new Error(
          "Splat coordinates exceed the LOD grid's integer range",
        );
      this.lastHash = cellHash(x, y, z);
      // The first cell of a new sorted block cannot already be in the table.
      // A matching hash alone would otherwise fetch an older entry's page.
      if (
        sortedEnd !== undefined &&
        slot >= 0 &&
        (this.blockAxis(x, 0) !== this.blockAxis(this.lastX, 0) ||
          this.blockAxis(y, 1) !== this.blockAxis(this.lastY, 1) ||
          this.blockAxis(z, 2) !== this.blockAxis(this.lastZ, 2))
      ) {
        slot = this.emptySlot(this.lastHash);
        head = 0;
      } else {
        slot = this.slot(this.lastHash, x, y, z);
        head = this.slotHead;
      }
    }
    const at = this.slots.offset(slot * 2);
    const row = this.entries.at(entry * STRIDE);
    const { values, words: entryWords } = row;
    let first = entry & 31;
    let previous = head ? head - 1 : NONE;
    if (first && previous === entry - 1) {
      first = entryWords[offset - STRIDE + BLUE] >>> 16;
      previous = entryWords[offset - STRIDE + LINK];
    }
    const limit = Math.min((sortedEnd ?? entry + 1) - entry, 32 - (entry & 31));
    let count = 0;
    let o = offset;
    const start = entry - base;
    do {
      nodes[start + count++] = entryWords[o + NODE];
      // Matching links on a clean page need no writeback.
      if (
        row.dirty ||
        entryWords[o + BLUE] >>> 16 !== first ||
        entryWords[o + LINK] !== previous
      ) {
        row.dirty = true;
        setRun(entryWords, o, first, previous);
      }
      o += STRIDE;
    } while (
      count < limit &&
      this.cell(values[o], 0) === x &&
      this.cell(values[o + 1], 1) === y &&
      this.cell(values[o + 2], 2) === z
    );
    // Updating the node map may evict the entry page.
    if (nodes === this.runNodes)
      for (let i = 0; i < count; i++)
        this.entryOf.set(nodes[start + i], entry + i);
    const words = this.slots.page(slot * 2, true);
    if (!head) words[at] = this.lastHash;
    if (this.workspace.finishSearch)
      Atomics.store(words, at + 1, entry + count);
    else words[at + 1] = entry + count;
    this.last = slot;
    this.lastX = x;
    this.lastY = y;
    this.lastZ = z;
    if (!head && ++this.count >= this.capacity * LOAD) this.grow();
    return entry + count;
  }

  emptySlot(hash) {
    const mask = this.capacity - 1;
    let slot = wrapSlot(hash, mask);
    let stride = 0;
    while (this.slots.get(slot * 2 + 1)) slot = wrapSlot(slot + ++stride, mask);
    return slot;
  }

  grow() {
    this.workspace.finishSearch?.();
    this.last = -1;
    this.layout++;
    const old = this.slots;
    const capacity = this.capacity;
    this.capacity *= 2;
    this.slots = new IndexArray(this.workspace).share(STRIPES);
    for (let i = 0; i < capacity; i++) {
      const head = old.get(i * 2 + 1);
      if (!head) continue;
      const hash = old.get(i * 2);
      const slot = this.emptySlot(hash);
      this.slots.set(slot * 2, hash);
      this.slots.set(slot * 2 + 1, head);
    }
    old.dispose();
  }

  remove(entry) {
    const word = entry >>> 5;
    this.gone.set(word, this.gone.get(word) | (1 << (entry & 31)));
    this.removed++;
  }

  // Chain the nodes of a page in batch order. Visit resident pages first and
  // sort only distinct misses, so each page lookup serves all its nodes.
  visitNodePages(column, count, stride, write, visit) {
    const { nodes, partners: pages, searchOrder: links } = this.pool;
    const rows = column.items / stride;
    this.pageHeads ??= new Uint16Array(column.pages.length);
    let heads = this.pageHeads;
    let used = 0;
    for (let i = count - 1; i >= 0; i--) {
      const page = Math.floor(nodes[i] / rows);
      if (page >= heads.length) {
        const grown = new Uint16Array(
          Math.max(page + 1, column.pages.length, heads.length * 2),
        );
        grown.set(heads);
        this.pageHeads = heads = grown;
      }
      links[i] = heads[page];
      if (!links[i]) pages[used++] = page;
      heads[page] = i + 1;
    }

    function visitPage(page) {
      const values = column.page(page * column.items, write);
      for (let at = heads[page]; at; at = links[at - 1]) visit(at - 1, values);
      heads[page] = 0;
    }

    let cold = 0;
    for (let i = 0; i < used; i++) {
      const page = pages[i];
      if (column.pages[page]) visitPage(page);
      else pages[cold++] = page;
    }
    if (cold > 1) pages.subarray(0, cold).sort();
    for (let i = 0; i < cold; i++) visitPage(pages[i]);
  }

  // Without a base, gather the round's entries in queue order. Relinking
  // supplies a base and scatters the new entry numbers to the same node map.
  mapNodes(count, base) {
    const { nodes, entries } = this.pool;
    const map = this.entryOf;
    const write = base !== undefined;
    this.visitNodePages(map, count, 1, write, (i, values) => {
      const offset = nodes[i] & map.mask;
      if (write) values[offset] = base + i;
      else entries[i] = values[offset];
    });
  }

  gatherEntries(count) {
    const map = this.entryOf;
    if (count >= 64 && map.spill && map.residentPages < map.pages.length)
      this.mapNodes(count);
    else
      for (let i = 0; i < count; i++)
        this.pool.entries[i] = map.get(this.pool.nodes[i]);
  }

  // The entry of `node`, which must be in the grid.
  entry(node) {
    return this.entryOf.get(node);
  }

  // Regroup scattered parents if enough searches remain to repay the rebuild.
  prepareRound(queue, stepKey, mergesLeft) {
    const appended = this.length - this.sorted;
    if (
      this.removed * 2 > this.length ||
      (this.entries.spill &&
        this.entries.residentPages < this.entries.pages.length &&
        appended * 12 > this.length &&
        appended * STRIDE * 4 > this.workspace.capacity / 3 &&
        appended <= mergesLeft &&
        // The first candidate of this round has already been popped.
        queue.hasCandidates(appended - 1, stepKey))
    )
      this.compact();
    return Math.min(
      this.pool.nodes.length,
      Math.max(256, Math.floor(this.count / 100)),
    );
  }

  dispose() {
    this.entries.dispose();
    this.slots.dispose();
    this.gone.dispose();
    this.entryOf.dispose();
  }
}
