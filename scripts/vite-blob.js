import { loadEnv } from "vite";
import { serveBlob } from "../api/blob.js";

export function blobAssets() {
  function configure(server) {
    const key = "GS_TILES_READ_WRITE_TOKEN";
    const token = loadEnv(server.config.mode, server.config.envDir, key)[key];
    server.middlewares.use("/api/blob", (req, res) => {
      let path;
      try {
        path = decodeURIComponent(req.url.split("?")[0].slice(1));
      } catch {
        res.writeHead(400).end("Invalid Blob path");
        return;
      }
      return serveBlob(req, res, path, token);
    });
  }
  return {
    name: "blob-assets",
    configureServer: configure,
    configurePreviewServer: configure,
  };
}
