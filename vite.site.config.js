import path from "node:path";
import { defineConfig } from "vite";
import arraybuffer from "vite-plugin-arraybuffer";
import glsl from "vite-plugin-glsl";

import { examples } from "./examples/catalog.js";
import { converterPages } from "./examples/converter/vite.js";
import { docsPages } from "./examples/docs/vite.js";
import { converterAliases } from "./scripts/converter-aliases.js";
import { blobAssets } from "./scripts/vite-blob.js";
import { siteTheme } from "./scripts/vite-site-theme.js";

export default defineConfig({
  appType: "mpa",
  plugins: [
    converterPages(),
    docsPages(),
    siteTheme(),
    blobAssets(),
    arraybuffer(),
    glsl({
      include: ["**/*.glsl"],
    }),
  ],

  resolve: {
    alias: {
      ...converterAliases,
      "gaussian-splat-lite": path.resolve(import.meta.dirname, "src/index.js"),
    },
  },

  build: {
    target: "es2022",
    rolldownOptions: {
      input: [
        "index.html",
        "viewer/index.html",
        "converter/index.html",
        "examples/index.html",
        ...examples.map(({ id }) => `examples/examples/${id}/index.html`),
      ],
    },
    outDir: "site-dist",
    sourcemap: true,
  },

  server: {
    watch: {
      // Keep polling for external drives without scanning Rust build artifacts.
      usePolling: true,
      interval: 1000,
      ignored: ["**/rust/target/**", "**/dist/**", "**/._*"],
    },
    port: 8080,
  },

  optimizeDeps: {
    include: [
      "fflate",
      "@jspm/core/nodelibs/path",
      "@jspm/core/nodelibs/buffer",
    ],
    exclude: [
      "3d-tiles-rendererjs-3dgs-plugin",
      "three",
      "three/webgpu",
      "three/tsl",
    ],
  },

  worker: {
    format: "es",
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: false,
        propertyReadSideEffects: false,
        unknownGlobalSideEffects: false,
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.facadeModuleId?.includes("/converter/")
            ? "converter/assets/[name]-[hash].js"
            : "assets/[name]-[hash].js",
      },
    },
    plugins: () => [
      arraybuffer(),
      glsl({
        include: ["**/*.glsl"],
      }),
    ],
  },
});
