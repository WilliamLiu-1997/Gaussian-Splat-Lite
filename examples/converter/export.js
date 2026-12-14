import { Zip, ZipPassThrough } from "fflate";
import { removeTemporary } from "../../converter/cleanup.js";
import { reserveOutput } from "../../converter/write-output.js";
import { joinBytes } from "../../src/loaders/source.js";
import { filesIn } from "./results.js";

const chunkSize = 1024 ** 2;

async function archive(handle, source) {
  const writer = (await handle.createWritable()).getWriter();
  const pending = [];
  let pendingSize = 0;
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    pending.push(bytes);
    pendingSize += bytes.length;
  });

  function flush() {
    const block = joinBytes(pending, pendingSize);
    pending.length = 0;
    pendingSize = 0;
    return writer.write(block);
  }

  try {
    for await (const { path, file } of filesIn(source)) {
      const entry = new ZipPassThrough(path);
      zip.add(entry);
      let at = 0;
      do {
        const end = Math.min(at + chunkSize, file.size);
        const bytes = await file.slice(at, end).arrayBuffer();
        entry.push(new Uint8Array(bytes), end === file.size);
        if (pendingSize >= chunkSize) await flush();
        at = end;
      } while (at < file.size);
    }
    // Write the central directory separately so it never needs a second copy.
    if (pendingSize) await flush();
    zip.end();
    await flush();
    await writer.close();
  } catch (error) {
    zip.terminate();
    try {
      await writer.abort();
    } catch {
      // An already-failed stream can reject abort as well.
    }
    throw error;
  }
}

export async function saveZip(scene) {
  const handle = await reserveOutput(scene.workingFolder, scene.result.name, {
    extension: ".zip",
  });
  try {
    await archive(handle, scene.result);
  } catch (error) {
    try {
      await removeTemporary(scene.workingFolder, handle.name);
    } catch (cleanup) {
      throw new Error(`${error.message}\n${cleanup.message}`, { cause: error });
    }
    throw error;
  }
  return `Saved ${scene.workingFolder.name}/${handle.name}`;
}
