import { readZipDirectory, zipPath } from "../zip.js";

const MiB = 1024 * 1024;
const READ_CHUNK = 16 * MiB;

export async function readZip(source) {
  const { entries, localHeader } = await readZipDirectory(source);
  let metaName = "meta.json";
  const prefixes = [""];
  if (!entries.has(metaName)) {
    const candidates = [...entries.keys()].filter((name) =>
      name.endsWith("/meta.json"),
    );
    if (candidates.length !== 1)
      throw new Error("SOG: ZIP must contain one unambiguous meta.json");
    metaName = candidates[0];
    prefixes.unshift(metaName.slice(0, metaName.lastIndexOf("/") + 1));
  }

  async function read(entry) {
    // Fetch the local header and the first payload chunk together.
    const header = await source.read(
      entry.offset,
      Math.min(READ_CHUNK, 30 + entry.nameLength + entry.compressedSize),
    );
    const { start } = await localHeader(entry, header);
    const first = header.subarray(start - entry.offset);
    const chunks = first.length ? [first] : [];
    for (
      let cursor = first.length;
      cursor < entry.compressedSize;
      cursor += READ_CHUNK
    ) {
      chunks.push(
        await source.read(
          start + cursor,
          Math.min(READ_CHUNK, entry.compressedSize - cursor),
        ),
      );
    }
    return chunks;
  }

  return {
    meta: entries.get(metaName),
    read,
    entry(name) {
      if (name.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(name))
        return undefined;
      for (const prefix of prefixes) {
        try {
          const entry = entries.get(zipPath(prefix + name));
          if (entry) return entry;
        } catch {
          // A reference outside the archive is resolved as an external URL.
        }
      }
      return undefined;
    },
  };
}
