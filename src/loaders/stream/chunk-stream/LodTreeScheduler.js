import { ChunkStreamScheduler } from "./ChunkStreamScheduler.js";

const LOAD_PREFETCH = 0;
const LOAD_SWITCH = 1;
const LOAD_VISIBLE = 2;

const HAS_RESIDENT = 1;
const COVERED = 2;

/** Applies hierarchical LOD selections while retaining complete coverage. */
export class LodTreeScheduler extends ChunkStreamScheduler {
  constructor(options, format) {
    super(options, format);
    this.drawn = new Set();
    this.cuts = new Map();
    this.priority = new Map();
  }
  isRangeVisible(range) {
    return this.drawn.has(range.node);
  }
  dispose() {
    super.dispose();
    this.drawn.clear();
  }
  setSelection(selection) {
    if (selection === this.selection) return;
    this.selection = selection;
    this.cuts.clear();
    this.priority.clear();
    for (let i = 0; i < selection.length; i += 2) {
      const source = selection[i];
      const id = selection[i + 1];
      let cut = this.cuts.get(source);
      if (!cut) {
        const { metadata, coverage } = this.sources.get(source);
        cut = {
          metadata,
          coverage,
          refined: new Set(),
          drawn: [],
          fading: false,
        };
        this.cuts.set(source, cut);
      }
      this.priority.set(id, i);
      // Selection is distance-ordered; each ancestor inherits its nearest target.
      const { parents, nodeBase } = cut.metadata;
      for (
        let p = parents[id - nodeBase];
        p >= 0 && !cut.refined.has(p);
        p = parents[p]
      ) {
        cut.refined.add(p);
        this.priority.set(nodeBase + p, i);
      }
    }
  }
  selectRegions() {
    this.wanted.clear();
    let hasTargets = false;
    const requests = new Map();
    const drawn = new Set();
    const cuts = this.cuts;
    for (const state of cuts.values()) {
      state.coverage.fill(0);
      state.drawn.length = 0;
      state.fading = false;
    }
    for (const [id, region] of this.regions) {
      region.target = undefined;
      if (!region.current || id < 0) continue;
      const state = cuts.get(region.current.range.source);
      if (!state) continue;
      const { parents, nodeBase } = state.metadata;
      for (
        let n = id - nodeBase;
        n >= 0 && !(state.coverage[n] & HAS_RESIDENT);
        n = parents[n]
      )
        state.coverage[n] |= HAS_RESIDENT;
      if (this.fades.has(region.current)) state.fading = true;
    }
    for (const id of this.drawn) {
      const range = this.regions.get(id)?.current?.range;
      const state = range && cuts.get(range.source);
      if (state && id >= 0) state.drawn.push(id);
    }

    const need = (range, tier = LOAD_PREFETCH) => {
      if (!range.count) return;
      const region = this.regionState(range.node);
      hasTargets = true;
      region.target = range;
      // Resident targets still pin their regions but need no load priority.
      if (region.current?.range === range) return;
      requests.set(range.node, {
        region,
        tier,
        level: range.level,
        priority: this.priority.get(range.node) ?? this.selection.length,
      });
    };

    for (const [source, state] of cuts) {
      const { metadata, refined, coverage, fading } = state;
      const { childOffsets, children, nodeBase, emptyCoverage } = metadata;
      const rangeOf = (n) => this.nodeRange(source, nodeBase + n);
      const ready = (range) =>
        !range.count || this.regions.get(range.node)?.current?.range === range;
      // Each walk appends its coverage and returns whether it is complete.
      const next = [];
      const own = (range) => {
        if (range.count) next.push(range.node);
        return true;
      };
      const below = (n, visit) => {
        let complete = childOffsets[n] < childOffsets[n + 1];
        for (let i = childOffsets[n]; i < childOffsets[n + 1]; i++)
          complete = visit(children[i]) && complete;
        return complete;
      };
      // Zooming out can keep a complete finer cut while the new node loads.
      const fallback = (n) => {
        if (!(coverage[n] & HAS_RESIDENT)) return !!emptyCoverage[n];
        const range = rangeOf(n);
        return ready(range) ? own(range) : below(n, fallback);
      };
      const visit = (n) => {
        const range = rangeOf(n);
        let complete;
        if (!refined.has(n)) {
          need(range);
          complete = ready(range) ? own(range) : fallback(n);
        } else {
          const start = next.length;
          complete = below(n, visit);
          if (!complete) {
            need(range);
            if (ready(range)) {
              next.length = start;
              complete = own(range);
            }
          }
        }
        if (complete) coverage[n] |= COVERED;
        return complete;
      };
      for (const n of metadata.roots) visit(n);

      // Promote the next coverage/switch step; deeper requests remain prefetches.
      const promote = (n, tier) => {
        const entry = requests.get(nodeBase + n);
        if (entry) entry.tier = tier;
      };
      const prioritize = (n) => {
        if (!refined.has(n)) {
          promote(n, coverage[n] & COVERED ? LOAD_SWITCH : LOAD_VISIBLE);
        } else if (below(n, (child) => coverage[child] & COVERED)) {
          for (let i = childOffsets[n]; i < childOffsets[n + 1]; i++)
            prioritize(children[i]);
        } else if (coverage[n] & COVERED) {
          for (let i = childOffsets[n]; i < childOffsets[n + 1]; i++)
            promote(children[i], LOAD_SWITCH);
        } else promote(n, LOAD_VISIBLE);
      };
      for (const n of metadata.roots) prioritize(n);

      // Finish one coverage transition before beginning the next one.
      const visible = fading ? state.drawn : next;
      for (const id of visible) {
        drawn.add(id);
        need(rangeOf(id - nodeBase));
      }
    }
    if (this.shown)
      for (const chunk of this.environments) {
        const range = chunk.environmentRange;
        if (range) {
          need(range, LOAD_VISIBLE);
          drawn.add(range.node);
        }
      }
    this.drawn = drawn;
    for (const region of this.regions.values())
      if (region.pending?.data && region.target !== region.pending.range)
        region.pending = undefined;

    // Within each purpose, coarse levels load first, then nearer regions.
    const ordered = [...requests.values()]
      .sort(
        (a, b) =>
          b.tier - a.tier || b.level - a.level || a.priority - b.priority,
      )
      .map((entry) => entry.region);
    // Environments without decoded ranges still fill missing coverage.
    if (this.shown)
      for (const chunk of this.environments)
        if (!chunk.environmentRange && chunk.count !== 0)
          this.wanted.add(chunk);
    for (const region of ordered)
      this.wanted.add(this.chunks.get(region.target.file));
    if (this.shown && cuts.size && !hasTargets && !this.wanted.size)
      this.resolveFirst(this);
    return ordered;
  }
}
