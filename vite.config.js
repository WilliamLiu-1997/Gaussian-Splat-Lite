import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import arraybuffer from "vite-plugin-arraybuffer";
import glsl from "vite-plugin-glsl";

const wasmPackage = "rust/gaussian-splat-rs/pkg";
if (!fs.existsSync(wasmPackage)) {
  console.error(
    "Gaussian Splat Lite WebAssembly package is missing. Run `npm run build:wasm` first.",
  );
  process.exit(1);
}

export default defineConfig(({ mode }) => {
  const isMinify = mode.startsWith("production");
  const isCommonJS = mode.endsWith("-cjs");
  const isFirstPass = mode === "production-es";

  return {
    appType: "mpa",

    plugins: [
      arraybuffer(),
      glsl({
        include: ["**/*.glsl"],
      }),
    ],

    build: {
      minify: isMinify,
      lib: {
        entry: path.resolve(import.meta.dirname, "src/index.js"),
        name: "GaussianSplatLite",
        formats: [isCommonJS ? "cjs" : "es"],
        fileName: (format) => {
          if (format === "es") {
            const base = "gaussian-splat-lite.module";
            return isMinify ? `${base}.min.js` : `${base}.js`;
          }
          return isMinify
            ? "gaussian-splat-lite.min.cjs"
            : "gaussian-splat-lite.cjs";
        },
      },
      sourcemap: true,
      rolldownOptions: {
        // Share Three's core and TSL state with the application in both formats.
        external: ["three", /^three\//],
        output: {
          globals: {
            three: "THREE",
          },
        },
      },
      emptyOutDir: isFirstPass,
    },

    worker: {
      rolldownOptions: {
        treeshake: {
          moduleSideEffects: false,
          propertyReadSideEffects: false,
          unknownGlobalSideEffects: false,
        },
      },
      plugins: () => [
        arraybuffer(),
        {
          name: "omit-worker-sourcemaps",
          generateBundle(_options, bundle) {
            for (const [name, entry] of Object.entries(bundle)) {
              if (entry.type === "asset" && name.endsWith(".map"))
                delete bundle[name];
              else if (entry.type === "chunk") {
                entry.map = null;
                entry.code = entry.code.replace(
                  /\n?\/\/# sourceMappingURL=.*$/gm,
                  "",
                );
              }
            }
          },
        },
        glsl({
          include: ["**/*.glsl"],
        }),
      ],
    },
  };
});
