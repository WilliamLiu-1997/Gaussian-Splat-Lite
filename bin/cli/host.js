import { readFileSync } from "node:fs";
import { parentPort } from "node:worker_threads";

export { Buffer } from "node:buffer";
export { randomBytes } from "node:crypto";
export { availableParallelism, tmpdir } from "node:os";
export { getSystemErrorName } from "node:util";
export { deflateRawSync } from "node:zlib";
export const decoderSource = () =>
  readFileSync(new URL("../decoder/decoder_bg.wasm", import.meta.url));

export function reportProgress(line, done, singleLine, end) {
  parentPort.postMessage({
    method: "progress",
    args: [line, done && end],
    singleLine,
  });
}

export const workerOverhead = 0;
