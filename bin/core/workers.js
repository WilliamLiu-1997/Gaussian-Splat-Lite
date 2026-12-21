import { availableParallelism, workerOverhead } from "#gsl/host";
import { createThread } from "#gsl/threads";

// Thread overhead with a YOUNG_MB young generation. LOD workers also
// cache 3 MiB of parts read from files.
const THREAD_BYTES = Math.max(21 * 1024 ** 2, workerOverhead);
export const WORKER_BYTES = THREAD_BYTES + 3 * 1024 ** 2;
export const MAIN_BYTES = 64 * 1024 ** 2;
// What an SH clustering worker thread takes besides its kernel and jobs,
// with a full young generation, and the cache that clustering keeps: it
// reads rows in order. A clustering thread measured 6 to 8 MiB on Linux
// and macOS.
const CLUSTER_BYTES = Math.max(16 * 1024 ** 2, workerOverhead);
const STREAM_BYTES = 64 * 1024 ** 2;
export const YOUNG_MB = 8;

// Worker threads with `bytes` each: one for every other core, using at most
// `share` of the budget and half the room left besides `extra`, as measured
// now. Between the threads' searches this thread commits the merges, so
// more threads gain ever less: 14 instead of 8 took a quarter off the
// searches of a 12M-splat model, 4% of its conversion.
export function threads(workspace, bytes, extra, share) {
  workspace.settle();
  return Math.max(
    0,
    Math.min(
      availableParallelism() - 1,
      Math.floor((workspace.budget * share) / bytes),
      Math.floor((workspace.room - extra) / 2 / bytes),
    ),
  );
}

// Each encoder takes `active` bytes for its chunk. The rest depends on how
// many chunks can be queued behind the workers.
export function encoders(workspace, chunks, active, extraBytes) {
  const worker = THREAD_BYTES + active;
  let count = Math.min(chunks - 1, threads(workspace, worker, 0, 1 / 4));
  while (count && count * worker * 2 + extraBytes(count) > workspace.room)
    count--;
  workspace.expect((count ? count * worker : active) + extraBytes(count));
  return count;
}

// How many worker threads that only compute fit, at most `jobs`: each takes
// `bytes` besides the thread itself, and this thread `extra` bytes. They may
// use every other core and all the room but a small cache.
export function computers(workspace, bytes, extra, jobs) {
  workspace.settle();
  return Math.max(
    0,
    Math.min(
      availableParallelism() - 1,
      jobs,
      Math.floor(
        (workspace.room - extra - STREAM_BYTES) / (CLUSTER_BYTES + bytes),
      ),
    ),
  );
}

// Reserve for the chosen workers, or for local processing if none fit.
export function clusterers(workspace, bytes, extra, jobs, local) {
  const count = computers(workspace, bytes, extra, jobs);
  workspace.expect(count ? count * (CLUSTER_BYTES + bytes) + extra : local);
  return count;
}

// Answers a worker's requests in their order, and fails its pending and
// later requests once it fails or ends. Kept out of WorkerGroup's
// constructor: the error made when a worker ends keeps the functions that
// made it, and with them all that they can see. Within the constructor that
// was the worker data, so large shared arrays stayed in memory after their
// threads had ended, until the worker itself was collected.
function watch(worker, name) {
  worker.waiting = [];
  worker.on("message", (result) => worker.waiting.shift().resolve(result));
  const fail = (error) => {
    worker.failed ??= error;
    for (const job of worker.waiting.splice(0)) job.reject(worker.failed);
  };
  worker.on("error", fail);
  worker.on("exit", (code) =>
    fail(new Error(`${name} worker exited (${code})`)),
  );
  return worker;
}

// Ordered request/reply workers for clustering and encoding. Their callers
// schedule the jobs and close the workers; without workers, requests use the
// local handler. Keep workers referenced so exit events can reject requests.
export class WorkerGroup {
  constructor(count, workerData, local, name, oldMb = 64) {
    this.local = local;
    this.workers = Array.from({ length: count }, () =>
      watch(
        createThread({
          workerData,
          resourceLimits: {
            maxOldGenerationSizeMb: oldMb,
            maxYoungGenerationSizeMb: YOUNG_MB,
          },
        }),
        name,
      ),
    );
  }

  get threads() {
    return this.workers.length ? this.workers : [undefined];
  }

  request(worker, message, transfer = []) {
    if (!worker) return Promise.resolve(this.local.handle(message));
    if (worker.failed) return Promise.reject(worker.failed);
    return new Promise((resolve, reject) => {
      worker.waiting.push({ resolve, reject });
      worker.postMessage(message, transfer);
    });
  }

  broadcast(message) {
    return Promise.all(
      this.threads.map((worker) => this.request(worker, message)),
    );
  }

  // Resolves once the workers have stopped and their memory is free.
  close() {
    return Promise.all(this.workers.map((worker) => worker.terminate()));
  }
}
