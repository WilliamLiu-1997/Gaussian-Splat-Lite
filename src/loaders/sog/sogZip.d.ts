import type { ByteSource } from "../source.js";
import type { ZipEntry } from "../zip.js";

export declare function readZip(source: ByteSource): Promise<{
  meta: ZipEntry;
  read: (entry: ZipEntry) => Promise<Uint8Array<ArrayBufferLike>[]>;
  entry(name: string): ZipEntry | undefined;
}>;
