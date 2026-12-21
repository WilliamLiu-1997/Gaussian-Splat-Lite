import type { ByteSource } from "./source.js";

export type ZipEntry = {
  name: string;
  nameLength: number;
  method: number;
  flags: number;
  crc: number;
  compressedSize: number;
  size: number;
  offset: number;
  limit: number;
};

type Zip64 = {
  directory(
    view: DataView,
    end: number,
    tailOffset: number,
  ): {
    count: number;
    size: number;
    offset: number;
    end: number;
  };
  entry(
    view: DataView,
    start: number,
    end: number,
    fields: { compressedSize: number; size: number; offset?: number },
  ): void;
};

export declare function zipPath(name: string): string;
export declare function readZipDirectory(
  source: ByteSource,
  zip64?: Zip64,
): Promise<{
  entries: Map<string, ZipEntry>;
  localHeader(
    entry: ZipEntry,
    header: Uint8Array,
  ): Promise<{ start: number; flags: number; local: DataView }>;
}>;
export {};
