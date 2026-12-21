import { readZipDirectory } from "../../src/loaders/zip.js";

function uint64(view, at) {
  const value = Number(view.getBigUint64(at, true));
  if (!Number.isSafeInteger(value))
    throw new Error("ZIP64 value exceeds safe integer range");
  return value;
}

// Only single-disk archives with a fixed-size ZIP64 end record are supported.
function zip64Directory(view, end, tailOffset) {
  const locator = end - 20;
  const record = locator - 56;
  if (
    record < 0 ||
    uint64(view, locator + 8) !== tailOffset + record ||
    view.getUint32(record, true) !== 0x06064b50 ||
    uint64(view, record + 4) !== 44
  )
    throw new Error("invalid ZIP64 end-of-directory record");
  const count = uint64(view, record + 32);
  if (
    view.getUint32(locator + 4, true) ||
    view.getUint32(locator + 16, true) !== 1 ||
    view.getUint32(record + 16, true) ||
    view.getUint32(record + 20, true) ||
    uint64(view, record + 24) !== count
  )
    throw new Error("multi-disk ZIP archives are unsupported");
  return {
    count,
    size: uint64(view, record + 40),
    offset: uint64(view, record + 48),
    end: tailOffset + record,
  };
}

function zip64Entry(view, at, end, entry) {
  // ZIP64 stores only the fields marked 0xffffffff, in this order.
  for (const key of ["size", "compressedSize", "offset"]) {
    if (entry[key] !== 0xffffffff) continue;
    if (at + 8 > end) throw new Error("truncated ZIP64 entry");
    entry[key] = uint64(view, at);
    at += 8;
  }
}

async function checkDescriptor(source, entry, end, local) {
  const available = entry.limit - end;
  const requires64 =
    entry.size > 0xffffffff || local.getUint32(18, true) === 0xffffffff;
  if (available < (requires64 ? 20 : 12))
    throw new Error(`truncated data descriptor for ${entry.name}`);

  // Streamed local headers can leave both sizes zero for either width.
  const bytes = await source.read(end, Math.min(available, 24));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function matches(at) {
    const length = view.byteLength - at;
    if (length < 12 || view.getUint32(at, true) !== entry.crc) return false;
    // Empty ZIP64 sizes also match the shorter all-zero prefix.
    if (
      !requires64 &&
      (length < 20 || entry.size !== 0) &&
      view.getUint32(at + 4, true) === entry.compressedSize &&
      view.getUint32(at + 8, true) === entry.size
    )
      return true;
    return (
      length >= 20 &&
      view.getBigUint64(at + 4, true) === BigInt(entry.compressedSize) &&
      view.getBigUint64(at + 12, true) === BigInt(entry.size)
    );
  }

  // An unsigned descriptor's CRC can itself equal the optional signature.
  if (view.getUint32(0, true) === 0x08074b50 && matches(4)) return;
  if (!matches(0))
    throw new Error(
      `data descriptor disagrees with directory for ${entry.name}`,
    );
}

export async function readStoredZip(source) {
  const { entries, localHeader } = await readZipDirectory(source, {
    directory: zip64Directory,
    entry: zip64Entry,
  });

  async function storedOffset(entry) {
    if (entry.method !== 0)
      throw new Error(`Cannot slice compressed ZIP entry: ${entry.name}`);
    const header = await source.read(entry.offset, 30 + entry.nameLength);
    const { start, flags, local } = await localHeader(entry, header);
    if (flags & 8)
      await checkDescriptor(source, entry, start + entry.size, local);
    return start;
  }
  return { entries, storedOffset };
}
