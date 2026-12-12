// A search to run on the committing thread.
export const MISS = 0xfffffffe;
// In a blend round, later is 0 for worker rows, 1 for dependencies, or SKIP_BLEND.
export const SKIP_BLEND = 2;
// The most searches in one round.
export const ROUND = 32768;
// Control words.
export const GEN = 0;
export const NEXT = 1;
export const COUNT = 2;
export const DONE = 3;
export const VERSION = 4;
export const JOB = 5;
export const SIZE = 6;
export const DIMS = 7;
// The length + 1 of a failed worker's error message in `failure`.
export const FAILED = 8;
// Row stride and unsigned row ranges carried in the signed control buffer.
export const STRIDE = 10;
export const BASE = 11;
export const START = 12;
export const END = 13;
// The workers that have collected the views of released arenas.
export const COLLECTED = 14;
// Jobs.
export const SEARCH_AHEAD = 0;
export const BLEND = 1;
export const COPY = 2;
export const CHECK = 3;
export const COLLECT = 4;
export const ENTER = 5;
export const SEARCH_SORTED = 6;
export const ENTER_GATHERED = 7;
