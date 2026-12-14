const utf8 = new TextDecoder("utf-8", { fatal: true });
// ZIP's original filename encoding, used when the UTF-8 flag is absent.
const CP437 =
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";

function dataView(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function filename(bytes, flags) {
  if (flags & 0x800) return utf8.decode(bytes);
  return Array.from(bytes, (byte) =>
    byte < 128 ? String.fromCharCode(byte) : CP437[byte - 128],
  ).join("");
}

export function zipPath(name) {
  if (
    !name ||
    /[\0\\]/.test(name) ||
    name.startsWith("/") ||
    /^[a-z]+:/i.test(name)
  ) {
    throw new Error(`invalid archive path ${name}`);
  }
  const parts = [];
  for (const part of name.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length)
        throw new Error(`archive path escapes its root: ${name}`);
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

async function directoryInfo(source, zip64) {
  if (source.size < 22) throw new Error("truncated ZIP archive");
  const tailOffset = Math.max(0, source.size - 65557 - (zip64 ? 76 : 0));
  const tail = await source.read(tailOffset, source.size - tailOffset, true);
  const view = dataView(tail);
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (
      view.getUint32(i, true) === 0x06054b50 &&
      i + 22 + view.getUint16(i + 20, true) === tail.byteLength
    ) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("ZIP end-of-directory record is missing");
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  const hasLocator = end >= 20 && view.getUint32(end - 20, true) === 0x07064b50;
  const disk = view.getUint16(end + 4, true);
  const directoryDisk = view.getUint16(end + 6, true);
  // ZIP64 writers may replace even the disk numbers with placeholders.
  if (
    (disk !== 0 && !(hasLocator && disk === 0xffff)) ||
    (directoryDisk !== 0 && !(hasLocator && directoryDisk === 0xffff)) ||
    view.getUint16(end + 8, true) !== count
  )
    throw new Error("multi-disk ZIP archives are unsupported");
  if (hasLocator) {
    if (!zip64) throw new Error("ZIP64 archives are unsupported");
    const directory = zip64.directory(view, end, tailOffset);
    if (
      (count !== 0xffff && count !== directory.count) ||
      (size !== 0xffffffff && size !== directory.size) ||
      (offset !== 0xffffffff && offset !== directory.offset)
    )
      throw new Error("ZIP64 directory disagrees with ZIP end record");
    return directory;
  }
  if (
    !zip64 &&
    (count === 0xffff || size === 0xffffffff || offset === 0xffffffff)
  )
    throw new Error("ZIP64 archives are unsupported");
  return { count, size, offset, end: tailOffset + end };
}

function readExtraFields(view, start, end, entry, zip64) {
  let hasZip64 = false;
  for (let at = start; at < end; ) {
    if (at + 4 > end) throw new Error("truncated ZIP extra field");
    const tag = view.getUint16(at, true);
    const length = view.getUint16(at + 2, true);
    at += 4;
    const next = at + length;
    if (next > end) throw new Error("truncated ZIP extra field");
    if (tag === 1) {
      if (!zip64) throw new Error("ZIP64 entries are unsupported");
      if (hasZip64) throw new Error("duplicate ZIP64 extra field");
      hasZip64 = true;
      zip64.entry(view, at, next, entry);
    }
    at = next;
  }
  return hasZip64;
}

export async function readZipDirectory(source, zip64) {
  const { count, size, offset, end } = await directoryInfo(source, zip64);
  if (
    size !== end - offset ||
    count > size / 46 ||
    size > count * (46 + 3 * 0xffff)
  )
    throw new Error("invalid ZIP directory");
  const bytes = await source.read(offset, size, true);
  const directory = dataView(bytes);
  const entries = new Map();
  const records = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > size || directory.getUint32(cursor, true) !== 0x02014b50)
      throw new Error("invalid ZIP directory entry");
    const flags = directory.getUint16(cursor + 8, true);
    const method = directory.getUint16(cursor + 10, true);
    const nameLength = directory.getUint16(cursor + 28, true);
    const extraLength = directory.getUint16(cursor + 30, true);
    const commentLength = directory.getUint16(cursor + 32, true);
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > size) throw new Error("truncated ZIP directory entry");
    if (flags & 0x41) throw new Error("encrypted ZIP entries are unsupported");
    if (method !== 0 && method !== 8)
      throw new Error(`unsupported ZIP compression method ${method}`);
    if (directory.getUint16(cursor + 34, true))
      throw new Error("multi-disk ZIP entries are unsupported");
    const name = filename(
      bytes.subarray(cursor + 46, cursor + 46 + nameLength),
      flags,
    );
    const entry = {
      name,
      nameLength,
      flags,
      method,
      crc: directory.getUint32(cursor + 16, true),
      compressedSize: directory.getUint32(cursor + 20, true),
      size: directory.getUint32(cursor + 24, true),
      offset: directory.getUint32(cursor + 42, true),
      limit: offset,
    };
    if (
      !zip64 &&
      [entry.compressedSize, entry.size, entry.offset].includes(0xffffffff)
    )
      throw new Error("ZIP64 entries are unsupported");
    const extraEnd = next - commentLength;
    readExtraFields(directory, extraEnd - extraLength, extraEnd, entry, zip64);
    const key = zipPath(name);
    if (entries.has(key)) throw new Error(`duplicate ZIP path ${key}`);
    records.push(entry);
    if (!name.endsWith("/")) entries.set(key, entry);
    cursor = next;
  }
  if (cursor !== size) throw new Error("ZIP directory size mismatch");

  // Directory order need not match the order of local records on disk.
  records.sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < records.length; i++)
    records[i - 1].limit = Math.min(records[i].offset, offset);

  for (const entry of entries.values()) {
    const start = entry.offset + 30 + entry.nameLength;
    if (start > entry.limit)
      throw new Error(`invalid local header for ${entry.name}`);
    if (start + entry.compressedSize > entry.limit)
      throw new Error(`truncated payload for ${entry.name}`);
    if (entry.method === 0 && entry.size !== entry.compressedSize)
      throw new Error(`stored size mismatch for ${entry.name}`);
  }

  async function localHeader(entry, header) {
    const local = dataView(header);
    const flags = local.getUint16(6, true);
    // fflate marks the data descriptor only in the streamed local header.
    const streamed = zip64 && flags === (entry.flags | 8);
    if (
      local.getUint32(0, true) !== 0x04034b50 ||
      (flags !== entry.flags && !streamed) ||
      local.getUint16(8, true) !== entry.method
    ) {
      throw new Error(
        `local header disagrees with directory for ${entry.name}`,
      );
    }
    const nameLength = local.getUint16(26, true);
    const extraLength = local.getUint16(28, true);
    if (nameLength !== entry.nameLength)
      throw new Error("ZIP local filename length mismatch");
    const start = entry.offset + 30 + nameLength + extraLength;
    if (start + entry.compressedSize > entry.limit)
      throw new Error(`truncated payload for ${entry.name}`);
    const localName = header.subarray(30, 30 + nameLength);
    if (filename(localName, entry.flags) !== entry.name)
      throw new Error("ZIP local filename mismatch");
    if (!(flags & 8)) {
      const sizes = {
        compressedSize: local.getUint32(18, true),
        size: local.getUint32(22, true),
      };
      if (sizes.size === 0xffffffff || sizes.compressedSize === 0xffffffff) {
        if (!zip64) throw new Error("ZIP64 entries are unsupported");
        const extra = await source.read(start - extraLength, extraLength);
        if (!readExtraFields(dataView(extra), 0, extraLength, sizes, zip64))
          throw new Error(`missing ZIP64 sizes for ${entry.name}`);
      }
      if (
        local.getUint32(14, true) !== entry.crc ||
        sizes.compressedSize !== entry.compressedSize ||
        sizes.size !== entry.size
      )
        throw new Error(`local payload size or CRC mismatch for ${entry.name}`);
    }
    return { start, flags, local };
  }
  return { entries, localHeader };
}
