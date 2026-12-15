# Gaussian Splat Lite

## Code style

- Do not add defensive code, fallback branches, or extra abstractions only for rare or purely hypothetical cases. Base them on actual requirements and existing caller contracts.
- Balance maintainability, readability, and conciseness. Prefer direct, clear, elegant implementations. Avoid duplicate validation and unnecessary complexity.
- Keep the boundary checks needed for correctness, safety, and data integrity. Do not remove them because they rarely trigger.
- Keep code simple and direct. Keep files short and focused on one purpose. Separate stanzas (groups of related lines) with a blank line. Use few comments, only for constraints the code cannot show.

## Repository layout

- `src/data/` holds splat data structures. `src/scene/` contains Three.js scene objects and edits.
- `src/loaders/` handles file formats and streaming LOD. `src/runtime/` connects workers and WASM.
- `src/addons/` holds optional add-ons such as the neural denoiser. `src/capture/` renders offscreen images and reads pixels back.
- `src/rendering/backend.js` selects native WebGPU (`webgpu/`), WebGL2 via Three.js WebGLRenderer (`webgl/`), or WebGL2 via WebGPURenderer (`webgl-fallback/`). `tsl/` holds the shared TSL code and `picking/` the GPU picking pass.
- `bin/` contains the RAD and SOG command-line tools and shared conversion code. `converter/` exposes the browser API. `rust/` and `c/` contain the WASM sources and build scripts.
- `index.html` and `examples/viewer/` implement the main viewer. `examples/converter/` contains the converter UI. The gallery loads pages from `examples/examples/<id>/`.

## Conventions

- Use JavaScript ES modules with explicit `.js` extensions on relative imports. Follow `biome.json` for formatting and import order.
- Every `.js` file under `src/` needs an adjacent `.d.ts` with the same value exports, which `npm run check` enforces. Update the declarations when APIs change. Keep runtime and type exports aligned in `src/index.js` and `src/index.d.ts`, and in the equivalent pair under `converter/`.
- Keep optional rendering work out of the frame loop when the feature is disabled. For shared rendering changes, trace all three backends and check the affected GLSL and TSL paths.
- Use `#gsl/*` imports for platform services in shared conversion code. Node resolves them through `package.json` and browser builds use `scripts/converter-aliases.js`. Node implementations live in `bin/cli/` and browser ones in `converter/runtime/`. A new service needs both.
- Register each gallery example in `examples/catalog.js`. Vite uses the ID to locate `examples/examples/<id>/index.html`. Keep example-specific code, assets, and instructions together. Put helpers shared with the viewer in `examples/shared/` and gallery page helpers in `examples/examples/shared/`.
- Keep `README.md` focused on setup and capabilities. Document API behavior in `docs/` and user-visible changes under `Unreleased` in `CHANGELOG.md`. Leave published entries unchanged. Write all three for library users, without implementation detail.
- The component map connects pages linked in the opening paragraph. A Markdown link title labels the arrow from this page to the linked component, e.g. `[SplatEdit](SplatEdit.md "edit.add(sdf)")`. Put other references later. Link to `Page.md#section` from a table cell to include that section's tables in the map panel.
- Edit source files and keep generated output out of commits, including `dist/`, `site-dist/`, `bin/decoder/`, `rust/target/`, and `rust/gaussian-splat-rs/pkg/`.

## Development and validation

- For a fresh checkout, follow [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, then run `npm ci`, `npm run build:wasm`, and `npm run dev`.
- Use `npm run check` and `npm run lint` for code and declaration checks. Use `npm run build:site` for site changes and `npm run release:check` before a pull request.
- There is no automated test suite. Do not add test files or test-only exports.
- For CLI-only work, `npm run build:wasm:lod` builds the decoder. Rebuild it after changing its sources, dependencies, or build settings.
- For Rust changes, run `npm run check:rust` and both clippy commands from `.github/workflows/ci.yml`. Warnings fail CI. The minimum Rust version is 1.87.
- Verify rendering changes in the viewer on the affected backends. Compare sorted and stochastic rendering, mesh occlusion, and transparent edges where relevant. Report which paths you actually exercised.
