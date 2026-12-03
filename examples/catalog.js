// Each id names a directory under ./examples with its own index.html.
export const examples = [
  {
    id: "basic-viewer",
    title: "Basic Viewer",
    thumbnail: new URL(
      "./examples/basic-viewer/thumbnail.webp",
      import.meta.url,
    ).href,
  },
  {
    id: "reveal",
    title: "Reveal",
    thumbnail: new URL("./examples/reveal/thumbnail.webp", import.meta.url)
      .href,
  },
  {
    id: "neural-denoising",
    title: "Neural Denoising for Stochastic Rendering",
    thumbnail: new URL(
      "./examples/neural-denoising/thumbnail.webp",
      import.meta.url,
    ).href,
  },
  {
    id: "blind-data",
    title: "Blind Data",
    thumbnail: new URL("./examples/blind-data/thumbnail.webp", import.meta.url)
      .href,
  },
  {
    id: "3d-tiles",
    title: "3D Tiles",
    thumbnail: new URL("./examples/3d-tiles/thumbnail.webp", import.meta.url)
      .href,
  },
  {
    id: "streaming-sog",
    title: "Streaming SOG",
    thumbnail: new URL(
      "./examples/streaming-sog/thumbnail.webp",
      import.meta.url,
    ).href,
  },
  {
    id: "lcc2",
    title: "LCC2",
    thumbnail: new URL("./examples/lcc2/thumbnail.webp", import.meta.url).href,
  },
  {
    id: "rad",
    title: "RAD",
    thumbnail: new URL("./examples/rad/thumbnail.webp", import.meta.url).href,
  },
  {
    id: "chromatic-trip",
    title: "Chromatic Trip",
    thumbnail: new URL(
      "./examples/chromatic-trip/thumbnail.webp",
      import.meta.url,
    ).href,
  },
];
