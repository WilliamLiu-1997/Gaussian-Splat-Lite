import { LoadingManager } from "three";
import { SplatFileType } from "../../src/data/defines.js";

const droppedPaths = new WeakMap();

// DataTransfer entries must be captured while the drop event is still active.
export async function filesFromDrop(dataTransfer) {
  const items = Array.from(dataTransfer?.items ?? []);
  const entries = items
    .filter((item) => item.kind === "file")
    .map((item) => ({
      entry: item.webkitGetAsEntry?.(),
      file: item.getAsFile(),
    }));
  const fallback = Array.from(dataTransfer?.files ?? []);
  async function readEntry(entry, parent = "") {
    const path = parent + entry.name;
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) =>
        entry.file(resolve, reject),
      );
      droppedPaths.set(file, path);
      return [file];
    }
    if (!entry.isDirectory) return [];
    const reader = entry.createReader();
    const children = [];
    for (;;) {
      const batch = await new Promise((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (!batch.length) break;
      children.push(...batch);
    }
    return (
      await Promise.all(children.map((child) => readEntry(child, `${path}/`)))
    ).flat();
  }
  if (!entries.length) return fallback;
  return (
    await Promise.all(
      entries.map(({ entry, file }) =>
        entry ? readEntry(entry) : file ? [file] : [],
      ),
    )
  ).flat();
}

export function fileTypeFor(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".ply")) return SplatFileType.PLY;
  if (name.endsWith(".spz")) return SplatFileType.SPZ;
  if (name.endsWith(".sog") || name === "meta.json") return SplatFileType.SOG;
  if (name.endsWith(".rad")) return SplatFileType.RAD;
  return undefined;
}

function isSceneIndex(name) {
  return /\.lcc2$|^lod-meta\.json$/i.test(name);
}

async function hasRadHeader(file) {
  return (await file.slice(0, 4).text()) === "RAD0";
}

export async function detectFileType(file, url) {
  const fileType = fileTypeFor(file);
  if (fileType || url) return fileType;
  return (await hasRadHeader(file)) ? SplatFileType.RAD : undefined;
}

export function modelFromUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;

  const encodedName = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
  let name = encodedName;
  try {
    name = decodeURIComponent(encodedName);
  } catch {
    // Keep the encoded path segment when it contains malformed escape sequences.
  }

  return { name: name || "model", size: 0, url };
}

export async function modelFromLocalFiles(files) {
  const entries = files.map((file) => [
    droppedPaths.get(file) || file.webkitRelativePath || file.name,
    { file },
  ]);
  return modelFromSceneFiles(sceneFiles(entries));
}

export async function modelFromEntries(sources) {
  const entries = [];
  for await (const source of sources) entries.push([source.path, source]);
  return modelFromSceneFiles(sceneFiles(entries));
}

function singleModel(models) {
  if (models.length > 1) {
    throw new Error(
      "Choose one model or metadata file together with its companion files.",
    );
  }
  return models[0];
}

export function sceneFiles(sources) {
  const entries = [];
  for (const [path, source] of sources) {
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (name.startsWith(".") && !/\.radc?$/i.test(name)) continue;
    if (path.split("/").includes("__MACOSX")) continue;
    entries.push({ name, path, source });
  }

  // A selected scene folder can itself be hidden. Keep its path for chunk URLs.
  const root = entries[0]?.path.match(/^\.[^/]*\//)?.[0];
  const start =
    root && entries.every((entry) => entry.path.startsWith(root))
      ? root.length
      : 0;
  // Exclude hidden subdirectories for every format, including hidden RAD headers.
  const scene = entries.filter(
    (entry) => !/(^|\/)\.[^/]*\//.test(entry.path.slice(start)),
  );
  const files = scene.filter((entry) => !entry.name.startsWith("."));
  const model =
    singleModel(files.filter(({ name }) => isSceneIndex(name))) ??
    singleModel(files.filter(fileTypeFor));
  return { files: model ? files : scene, model };
}

async function fallbackModel(files) {
  // A converted .capture.ply and a macOS resource fork can both have hidden names.
  const headers = [];
  for (const entry of files) {
    if (!entry.name.startsWith(".") || !fileTypeFor(entry)) continue;
    if (await hasRadHeader(entry.source.file)) headers.push(entry);
  }
  return (
    singleModel(headers) ??
    files.find(
      ({ name }) => !name.startsWith(".") && !/\.(radc|webp)$/i.test(name),
    )
  );
}

export async function modelFromSceneFiles({ files, model: selected }) {
  const model = selected ?? (await fallbackModel(files));
  if (!model) {
    throw new Error(
      "Include .lcc2 or lod-meta.json with their chunks, meta.json with SOG images, or the .rad header with RAD chunks.",
    );
  }
  const normalize = (path) => {
    const parts = [];
    for (const part of path.replaceAll("\\", "/").split("/")) {
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    return parts.join("/");
  };
  const paths = new Map();
  const names = new Map();
  const ambiguous = Symbol();
  function add(map, key, source) {
    map.set(key, map.has(key) ? ambiguous : source);
  }
  for (const { path, name, source } of files) {
    add(paths, normalize(path), source);
    add(names, name, source);
  }

  const file = model.source.file;
  const rootPath = normalize(model.path);
  const directory = rootPath.slice(0, rootPath.lastIndexOf("/") + 1);
  const findFile = (filename, base = directory) => {
    const relative = normalize(base + filename);
    const exact = paths.get(relative) ?? paths.get(normalize(filename));
    const match = exact ?? names.get(normalize(filename).split("/").at(-1));
    if (match === ambiguous)
      throw new Error(`Ambiguous companion filename: ${filename}`);
    if (!match) throw new Error(`Select the companion file: ${filename}`);
    return match.file;
  };
  const resolveFile = (filename, signal) => {
    signal.throwIfAborted();
    return findFile(filename);
  };
  if (isSceneIndex(model.name)) {
    // Keep hierarchical URLs for relative chunk/image references. The manager
    // maps them to local blobs only at fetch time, including inside workers.
    const origin = "https://local-sog.invalid";
    const url = new URL(
      rootPath.split("/").map(encodeURIComponent).join("/"),
      origin,
    ).href;
    const blobs = new Map();
    let disposed = false;
    const manager = new LoadingManager();
    manager.setURLModifier((value) => {
      if (disposed) throw new Error("Local streamed source has been disposed");
      const asset = new URL(value, url);
      if (asset.origin !== origin)
        throw new Error(`Select the companion file: ${value}`);
      const companion = findFile(decodeURIComponent(asset.pathname), "");
      let blob = blobs.get(companion);
      if (!blob) {
        blob = URL.createObjectURL(companion);
        blobs.set(companion, blob);
      }
      return blob;
    });
    return {
      file,
      url,
      manager,
      dispose() {
        if (disposed) return;
        disposed = true;
        for (const blob of blobs.values()) URL.revokeObjectURL(blob);
        blobs.clear();
      },
    };
  }
  return { file, resolveFile };
}
