import { prefetchOrdered } from "../../src/loaders/source.js";
import { modelFromSceneFiles, sceneFiles } from "./modelSource.js";
import { readStoredZip } from "./zipDirectory.js";

const concurrency = 8;
const pageSize = 4096;

function sliceFile(archive, path, start, size) {
  return new File([archive.slice(start, start + size)], path.split("/").at(-1));
}

// Keep only the range until the loader requests this chunk.
class ArchiveFile {
  constructor(archive, path, start, size) {
    this.archive = archive;
    this.path = path;
    this.start = start;
    this.size = size;
  }

  get file() {
    this.cached ??= sliceFile(this.archive, this.path, this.start, this.size);
    return this.cached;
  }
}

class RadChunk {
  constructor(archive, path, entry) {
    this.archive = archive;
    this.path = path;
    this.entry = entry;
  }

  get file() {
    this.pending ??= openRadFile(this.archive, this.path, this.entry).catch(
      (error) => {
        this.pending = undefined;
        throw error;
      },
    );
    return this.pending;
  }
}

async function openRadFile(archive, path, entry) {
  const start = await archive.storedOffset(entry);
  return sliceFile(archive.file, path, start, entry.size);
}

function indexReader(file, checkActive) {
  // Include the preceding data descriptor (up to 24 bytes in ZIP64).
  const pages = [];
  return async (offset, length) => {
    checkActive();
    const end = offset + length;
    let page = pages.find((p) => p.start <= offset && end <= p.end);
    if (!page) {
      const start = Math.max(0, offset - 24);
      // Read ahead for clustered headers, skip payloads between distant ones.
      const nearby = Math.abs(start - (pages[0]?.start ?? 0)) < pageSize;
      const limit = nearby ? Math.max(end, start + pageSize) : end;
      page = {
        start,
        end: limit,
        bytes: file.slice(start, limit).arrayBuffer(),
      };
      pages.unshift(page);
      if (pages.length > concurrency) pages.pop();
    }
    const bytes = await page.bytes;
    checkActive();
    return new Uint8Array(bytes, offset - page.start, length);
  };
}

export async function modelFromArchive(file, checkActive, onProgress) {
  const source = { size: file.size, read: indexReader(file, checkActive) };
  const { entries, storedOffset } = await readStoredZip(source);
  const scene = sceneFiles(entries);
  const { files, model } = scene;
  const step = Math.ceil(files.length / 100);
  let indexed = 0;
  function advance() {
    checkActive();
    indexed++;
    if (indexed % step === 0 || indexed === files.length)
      onProgress(indexed, files.length);
  }

  // Only RAD can resolve chunks asynchronously. Scene index URLs are synchronous.
  const isRad = ({ name }) => /\.rad$/i.test(name);
  if (model ? isRad(model) : files.some(isRad)) {
    const archive = { file, storedOffset };
    for (const item of files) {
      const { path, source: entry } = item;
      item.source =
        entry.method === 0 && /\.radc$/i.test(path)
          ? new RadChunk(archive, path, entry)
          : { file: await openRadFile(archive, path, entry) };
      advance();
    }

    // Drop the index cache and selection checks before the loader takes over.
    source.read = async (offset, length) =>
      new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
  } else {
    const pending = prefetchOrdered(
      files.length,
      concurrency,
      async (index) => {
        const { path, source: entry } = files[index];
        return new ArchiveFile(
          file,
          path,
          await storedOffset(entry),
          entry.size,
        );
      },
    );
    for await (const source of pending) {
      files[indexed].source = source;
      advance();
    }
  }
  return modelFromSceneFiles(scene);
}
