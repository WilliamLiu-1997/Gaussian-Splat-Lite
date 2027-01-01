# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.0.1] - 2027-01-01

### Breaking changes

- Removed the `minSortIntervalMs` option and the `lastSortTime` property from [GaussianSplatRenderer](docs/GaussianSplatRenderer.md#sorting-and-blending-options). Both WebGL2 backends now sort as needed without a minimum interval.

### Added

- Enable [`SplatMesh.additiveBlending`](docs/SplatMesh.md#additive-blending) for glowing particles that let the background show through. Splats in front still obscure the glow. This applies only to sorted rendering.

### Changed

- The browser converter and command-line tools use less memory when building [RAD](docs/BuildRad.md) and [SOG](docs/BuildSog.md) levels of detail.

### Fixed

- Changing `depthTest` or `depthWrite` no longer resets `material.blending`. Switching back from stochastic rendering restores the blend mode you set for sorted rendering.
- With `transparent: false`, switching blend modes on `WebGPURenderer` now updates Splat opacity correctly on both WebGPU and WebGL2.
- [SplatCapture](docs/SplatCapture.md) now uses the blend mode set for sorted rendering even when the display uses stochastic rendering.
- With `WebGLRenderer`, captures now preserve blended colors on transparent backgrounds, including additive glow where alpha is zero.

## [2.0.0] - 2026-12-21

### Breaking changes

- Raised the minimum Three.js version to r188 (`three >=0.188.0`).
- `addSource()` returns an ID immediately. Await `streaming.getSource(id).initialized` for metadata. For the first visible data from any input, keep rendering while you await `streaming.firstRenderable`.
- Replace `getSourceSettings()` and `setSourceSettings()` with [methods on `streaming.getSource(id)`](docs/StreamSource.md). Read SOG metadata with `source.getSceneExtra()`. For scene bounds, [combine each input's `getBoundingBox()` result](docs/StreamSource.md#bounds).
- Create a new streaming scheduler when switching Three.js renderers.
- Remove `lodDistanceShrink` from SOG and LCC2 settings. Both now behave as if it were set to `0`.
- `forEachSplat()` passes one object. Change callbacks such as `(index, center) => …` to `({ index, center }) => …`.
- Reading and picking Splats now use [file indices](docs/Splats.md#indices). RAD indices can have gaps. `getSplat(index)` returns `undefined` for invalid indices and Splats no longer displayed.
- For [Three.js raycasting](docs/SplatMesh.md#raycasting), replace `hit.index` with `hit.splat.index`. The hit retains the original Splat attributes even after streaming detail changes.
- Remove `stochasticSort` from renderer options. Stochastic rendering always sorts front to back by Z-depth, regardless of `sortRadial`.
- Disposing a mesh cancels initialization. Pending and future requests for `mesh.initialized` reject with `AbortError`.
- `GaussianSplatRenderer.dispose()` and `SplatCapture.dispose()` now return promises. Await both before disposing the Three.js renderer.
- Replace `SplatMesh.sdfEdits`, `SplatEdits` and `SplatEditGroup` with [SplatEdit](docs/SplatEdit.md) or [SplatEditBlind](docs/SplatEditBlind.md).
- Use `forEachSplat()` and `forEachCenter()` to read model data. `Splats.copySplatRecords()` is now protected in TypeScript, and `Splats.copySortCenters()` was removed.
- Removed `GaussianSplatRenderer.sortWorker`, `GaussianSplatRenderer.accumulators` and `utils.uploadU32DataTextureRows()`.

### Added

- Hover over or tap the FPS counter in the viewer and examples to see GPU time per draw on supported WebGPU and WebGL fallback devices.
- Stack [shader modifiers](docs/SplatModifiers.md) to move, rotate, resize or recolor Splats without changing model data. Set parameters per mesh or streaming input and [prepare effects in advance](docs/SplatModifiers.md#preparing-and-caching) for rendering, picking and captures.
- Build models from your own arrays or generate them in a worker with [ProceduralSplats](docs/ProceduralSplats.md).
- [GPU picking](docs/GaussianSplatRenderer.md#gpu-picking) accounts for edits and modifiers. Use `pick()` for a world-space ray or `pickPoints()` for multiple points in one view. Set the accumulated opacity threshold with `pickOpacity`.
- Add [depth of field](docs/GaussianSplatRenderer.md#depth-of-field) to perspective views and captures with `focusDistance` and `apertureRadius`.
- [Move, edit and inspect streaming inputs](docs/StreamSource.md) without reloading. Set `lodBehindPenalty` per input to control detail behind the camera.
- [Sample every nth Splat](docs/Splats.md#sampling-splats) and skip unwanted attributes with `forEachSplat()`. Estimate texture memory with `getTextureByteLength()`.
- Compare the same frame before and after denoising with [`NeuralDenoiseNode.getSourceTextureNode()`](docs/NeuralDenoiseNode.md).
- The browser converter and viewer support ZIP64 scene archives larger than 4 GiB or containing more than 65,535 files.
- Search the [documentation](https://gaussian-splat-lite.vercel.app/docs/) and explore the [interactive component map](https://gaussian-splat-lite.vercel.app/docs/ComponentMap.html). The site supports light and dark themes.
- Search the [examples gallery](https://gaussian-splat-lite.vercel.app/examples/) and try 18 new examples, including Bubble Portals, Water Simulation, Paint, Interactive Deform and 3D Tiles.

### Changed

- Quality mode in [neural denoising](docs/NeuralDenoiseNode.md) and the Wind Maple example use fewer texture samples.
- [SplatCapture](docs/SplatCapture.md) instances using the same `WebGPURenderer` now share its environment map generator. You still own each returned environment map.
- On WebGL2, [2D captures](docs/SplatCapture.md#render-to-a-target) now draw the current view with the last completed Splat order by default. Pass `waitForSort: true` to sort and draw a screenshot in one frame.
- SPZ v4 files decode faster and can include multiple Zstandard frames per attribute stream. Unknown extension frames are skipped. Building the WebAssembly decoder from source now requires Rust 1.89 or newer.
- Both WebGL2 backends now sort Splats on the GPU using their positions after modifiers. Even small camera movements and rotations trigger a new sort in both rendering modes. For [manual updates](docs/GaussianSplatRenderer.md#methods), pass `waitForSort: false` to spread subsequent sorts across frames.
- Stochastic rendering uses less GPU memory on WebGPU and both WebGL2 backends.
- In large scenes, WebGPU draws Splats faster and can sort them faster on devices with subgroup support. Both WebGL2 backends pick individual points faster.
- The renderer prepares shaders at startup to reduce pauses on the first GPU pick, when switching rendering modes on WebGL2 and when entering WebXR on WebGPU.
- The default `splatBudget` dropped from 3 million to 1.5 million on mobile and 2.5 million on desktop. Unused detail can now be released immediately (`cooldownMs` defaults to `0`, down from `2000`).
- On mobile, [RAD](docs/RadStreamScheduler.md) now defaults to 512 MiB of CPU cache and 256 MiB of GPU cache. SOG and LCC2 now use a minimum `lodMultiplier` of `1.2`.
- Exceptions in streaming callbacks `onChange` and `onError` are reported as uncaught errors. Streaming continues.
- Neural denoising reduces flicker when the camera is still. `SplatCapture` and `NeuralDenoiseXR` now respect `WebGPURenderer.dithering`.
- The [RAD](docs/BuildRad.md) and [SOG](docs/BuildSog.md) command-line converters cap `--memory-budget` at 90% of the process memory limit when Node.js reports one.
- The viewer and examples now offer fly controls and save the selected renderer in the URL. Dragging and zooming target Splats at their displayed positions.

### Deprecated

- For `addSource()` in TypeScript, replace `RadStreamSourceSettings`, `SogStreamSourceSettings` and `Lcc2StreamSourceSettings` with the corresponding `*StreamSourceOptions` type.

### Fixed

- Fixed [neural denoising](docs/NeuralDenoiseNode.md) spreading invalid pixels across subsequent frames after a non-finite color sample or an intense HDR highlight.
- Splat projection now matches the renderer's viewport size at fractional pixel ratios.
- When `WebGPURenderer` uses WebGL2, resizing or disposing Splat buffers now releases their framebuffers.
- In the viewer and examples, the camera keeps moving while the controls pick a new pivot during inertia.
- Fixed misplaced Splats in [WebXR](docs/RadStreamScheduler.md#webxr) when only one eye is ready. Call `streaming.update()` after Three.js updates the eye cameras, for example in `scene.onBeforeRender`.
- RAD scenes retain their colors if finer detail fails to load. Removing the last input during loading releases unused memory.
- On WebGL2, awaiting `update()` or `shrinkResources()` from `onFrame` now waits for the requested work to finish.
- `forEachCenter()` now reports the correct position for zero-size Splats.
- Cancelling a queued load releases its data immediately.
- Reduced texture use on WebGPU so effects such as Water Simulation fit the limit of 16 sampled textures per shader stage.

## [1.11.1] - 2026-11-28

### Added

- Import `convertFile` from `gaussian-splat-lite/converter` to convert local PLY and SPZ files to RAD or streamed SOG in a browser. Use `onProgress` for progress and logs, and `ConversionController` to pause, resume or cancel.
- Added a 12 GiB memory preset to the browser converter.

### Fixed

- Fixed large shared-buffer allocations that could fail during browser conversion. Failed files now count as processed without increasing the batch completion percentage.
- Cancelling a browser conversion removes unfinished output and preserves a scene once its entry file has been published.
- The viewer now opens converter output from dot-prefixed folders and RAD files, including exported ZIPs with macOS metadata. Selecting another file while a scene is opening keeps the latest selection.
- Fixed example controls scrolling back to the top on mobile.

## [1.11.0] - 2026-11-27

### Added

- The browser converter at `/converter/` can batch-convert local PLY and SPZ files into streamed SOG or RAD scenes. It estimates detail levels, free disk space, memory and output size as you adjust the settings. You can pause and resume conversion, preview each result in the converter or open its exported ZIP directly in the viewer.
- Added an examples gallery at `/examples/` with Basic Viewer and Blind Data demos. The Blind Data demo lets you inspect object and part IDs and color objects by ID.
- Added a **Splat data** toggle in the viewer to inspect Blind fields and model metadata on hover or click.

### Changed

- The viewer’s automatic orientation now uses Y-up for SPZ files and Y-down for streamed SOG scenes.

## [1.10.3] - 2026-11-25

### Added

- Added `--lod-density <0..1>` to `gsl-build-sog` (default `0.4`). Lower values favor merging smaller splats first. Higher values help densely sampled areas retain more detail. Rebuilding a scene with the new default can change its coarser LODs while keeping the same target splat counts.

### Changed

- When building coarser LODs, `gsl-build-sog` accepts up to 2,147,483,648 usable input splats. In 1.10.2, the limit depended on the number of splats in the coarsest level.

## [1.10.2] - 2026-11-24

### Changed

- `gsl-build-rad` and `gsl-build-sog` reduce temporary disk reads and writes when building LODs for large scenes. Rebuilt LODs can differ when multiple splats are equally good merge candidates.
- `gsl-build-sog` also avoids temporary copies when splitting a scene into regions if the split fits in memory.
- Both converters now show the number of merges at the current LOD level and the percentage of all planned merges completed.

## [1.10.1] - 2026-11-23

### Fixed

- `gsl-build-sog` now cleans up temporary output files if the chunk encoder fails to shut down.

## [1.10.0] - 2026-11-23

### Changed

- `gsl-build-sog` now builds coarser LODs using the same approach as `gsl-build-rad`. Rebuilt scenes can look different at those levels and retain different object IDs or other Blind values.
- Optimized LOD generation in `gsl-build-rad` and reduced temporary disk access when converting large scenes.
- Both converters now adapt chunk encoding to the memory budget and report peak temporary disk usage when conversion finishes.

### Fixed

- The iOS file picker now lets you select PLY and other supported splat files in the viewer.
- Fixed a `gsl-build-sog` conversion failure when the total across all LODs exceeded 4,294,967,295 splats.
- Fixed some splats shifting toward the scene origin at coarser LODs in RAD output.

## [1.9.0] - 2026-11-17

### Added

- `gsl-build-sog` can write PLY fields as Blind data with `--sog-blind`, preserving representative values across LODs. PLY producer comments and recognized anti-aliasing model tags are preserved in the scene metadata.
- Added `gsl-build-sog` to convert PLY or SPZ into streamed SOG v3 without a GPU, with automatic LOD generation and support for up to SH4. Supports configurable LODs, chunk sizes, SH codebooks, a memory target, and sphere cropping with `--within-dist`. See [Building SOG files](docs/BuildSog.md).

### Changed

- **Breaking:** Renamed the RAD converter from `gsl-build-lod` to `gsl-build-rad`, and the repository command from `npm run build-lod` to `npm run build-rad`.
- **Breaking:** Replaced `gsl-build-rad --no-cluster-sh` with `--sh-codebook 0`. Use `--sh-codebook <K>` to choose a size in 1–256 K entries (1 K = 1024); the default is now one entry per 8 splats in the completed LOD tree, rounded up, up to 256K. See [SH codebook](docs/BuildRad.md#sh-codebook).
- **Breaking:** Updated SOG v3 rotations to `quats.webp`; re-export files using the earlier alpha-channel layout. SOG v1/v2 rotation decoding is unchanged. The bundled JunkShop example has been updated.
- **Breaking:** SOG loading now uses libwebp and accepts only lossless WebP property images. PNG property images are no longer supported.
- `gsl-build-sog` compresses output more tightly, at the cost of slower chunk encoding. Chunks whose SH coefficients are all zero use a single SH entry.
- Optimized `gsl-build-rad` SH codebook generation and LOD building, including models with many identical SH coefficients. Generated SH codebooks may differ from earlier versions.

## [1.8.1] - 2026-11-12

### Changed

- Streamed SOG models with many regions, such as large SOG v3 scenes, render at a higher frame rate while streaming and while the camera moves.
- Streamed SOG now shows coarse detail for the whole scene first and refines it level by level; reaching full detail after a cold start loads more data than before. SOG and LCC2 streaming load regions without coverage first, then detail changes, then prefetched detail. Within each priority, coarser levels load first and nearer regions come first at the same level; inputs share this order.
- `SogStreamScheduler`'s `lodDistanceShrink` now defaults to `0` (previously `0.75`), matching `Lcc2StreamScheduler`. Set it to `0.75` to keep the earlier detail reduction for oversized regions.

## [1.8.0] - 2026-11-11

### Added

- Added SOG v3 loading for bundled and split models, including opacity above 1 and SH4. SOG and LCC2 streaming also accept v3 chunks and keep SH4 by default; their `maxSh` option now accepts `0`–`4` and defaults to `4`. See [supported formats](docs/SplatFileType.md).
- Added support for the PLY `opacity_linear` property, including values above 1. It takes precedence over `opacity` when both are present.
- Added [SplatEditBlind](docs/SplatEditBlind.md) groups with `SplatEditBlindField` selections to recolor, fade, or hide Gaussians by SOG v3 field values or ranges, including SOG/LCC2 streaming. Blind and SDF edits use separate groups with shared ordering and blend modes. `splats.blindFields` lists available fields; invalid field metadata is skipped with a warning.
- Added the `blindData` option to `SplatMesh`, `Splats`, `SplatLoader`, `SogStreamScheduler`, and `Lcc2StreamScheduler`. Set it to `false` to skip downloading, decoding, and storing SOG v3 Blind data.
- Added decoded SOG v3 field values as `blind` on `getSplat()` results, including streamed models. Pass `false` as `getSplat()`'s third argument (`includeBlind`) to skip Blind decoding and omit the field. After raycasting, read fields on demand with `hit.object.splats.getSplat(hit.index, false, true).blind`.

### Changed

- Overlapping SDF and Blind selections now blend their color and opacity when `sdfSmooth` is `0`.
- SDF color and opacity edits render faster on WebGL and WebGPU, including with `sdfSmooth`.
- WebGPU renders faster when part of a model is outside the view, especially with edits.

## [1.7.0] - 2026-11-06

### Changed

- RAD and SOG models with SH codebooks keep one shared codebook instead of per-Splat SH coefficients, including when streaming. CPU and GPU memory used by Splat attributes is reduced by up to 25% / 43.75% / 62.5% for SH1 / SH2 / SH3, respectively; actual savings depend on codebook size and exclude other rendering and loading overhead. Streamed RAD inputs with codebooks fit more detail in the same memory budgets.
- Improved stored Splat rotation precision with 32-bit smallest-three quaternions. Existing model files remain compatible; reload live viewers when upgrading.

### Added

- Added `utils.encodeQuatSmallestThree32()` and `utils.decodeQuatSmallestThree32()`.

### Removed

- Removed `alpha`, `color`, and `sh` from `postDecode` inputs and outputs. Load-time transforms now expose only `position`, `scale`, `quaternion`, and `opacity`, preserving shared SH codebooks. Use `opacity` for transparency and kernel changes, and mesh properties or SDF edits for display color changes.
- Removed `utils.encodeQuatOctXy1010R12()` and `utils.decodeQuatOctXy1010R12()`; use the smallest-three utilities for the new internal rotation encoding.

## [1.6.2] - 2026-11-03

### Changed

- Radial sorting now uses camera distance instead of squared distance on WebGL and WebGPU. This changes how closely spaced Splats share sort keys, especially with `fastSort`.

## [1.6.1] - 2026-11-02

### Added

- Added `Lcc2StreamScheduler` for LCC2 scenes with SOG, SPZ, or PLY chunks, camera-driven LOD, shared budgets across inputs, environment loading, and visibility fades. See [LCC2 streaming](docs/Lcc2StreamScheduler.md).
- The viewer opens LCC2 scenes from an index URL or a local folder containing the index and companion files.

## [1.6.0] - 2026-11-01

### Added

- RAD and SOG streaming inputs accept a `transform` (`THREE.Matrix4`) that places each model in the scheduler's group, including several instances of the same URL. `setSourceSettings()` moves an input without reloading its data.
- Streamed SOG inputs accept their own `lodBaseDistance` and `lodMultiplier`. `setSourceSettings()` also changes an input's LOD settings and `environment` at runtime.
- RAD and Streamed SOG support `addSource()` and `removeSource()` with stable source IDs, preserving other inputs' loaded data. `sourceIds` lists the current IDs, which also identify inputs for `setSourceSettings()` and `getSourceSettings()`.

### Changed

- `gsl-build-lod` uses a uniform SH codebook limit of 262144 entries for SH1, SH2 and SH3.
- **Breaking:** Raised the minimum Three.js version to r187 and removed the r186 runtime compatibility patch.
- Neural denoising uses a depth-only render target when exposing depth on the WebGL2 fallback, reducing GPU texture memory.
- **Breaking:** RAD and Streamed SOG schedulers always start empty and no longer accept constructor `sources` or expose `initialized`. Add each input with `await streaming.addSource(options)` to wait for its metadata. `firstRenderable` waits for data added after construction.
- RAD streaming retains each input's SH degree and consolidates storage only when new detail needs space, while keeping existing detail visible and continuing to load.
- RAD streaming reduces main-thread work when adding or removing inputs and allocating new storage.
- RAD streaming moves SH codebook copies off the main thread.
- Streamed SOG reduces oversized regions toward each input's own median region size when measuring LOD distance.
- RAD and Streamed SOG streaming use less CPU memory for loaded detail.
- Sorted Splats draw faster on the `WebGPURenderer` WebGL2 fallback, now matching `WebGLRenderer` on Apple GPUs; native WebGPU also draws them slightly faster. Rendered output is unchanged.
- Node Splat materials now ignore `GaussianSplatRenderer.material.opacity`, matching the classic WebGL path. Use `SplatMesh.opacity` to control model opacity.
- Drawing Splats on native WebGPU does slightly less work per vertex. Rendered output is unchanged.

### Fixed

- Removing a RAD input during initial loading no longer leaves stale page requests or resolves `firstRenderable` before remaining data is visible.
- Repeatedly replacing RAD inputs of different sizes no longer accumulates retired directories or exhausts shared directory addresses.
- RAD index textures shrink with their selected detail so retained capacity stays within the page memory budget.
- Preserved named Worker errors so the viewer can fall back to ordinary loading for RAD files without LOD.
- The viewer Inspector reports rendered FPS correctly when animation ticks are skipped with Three.js r187 and resets its timing when reopened.
- Cube capture keeps its mip chain allocated while rendering the six faces and generates mipmaps only after the last face.
- Neural denoising restores render-target viewport and scissor settings independently of the canvas pixel ratio.

## [1.5.4] - 2026-10-29

### Changed

- `gsl-build-lod` updates SH codebook clustering to balance conversion speed and view-dependent color accuracy.

## [1.5.3] - 2026-10-29

### Changed

- `gsl-build-lod` uses up to 174,763 SH codebook entries for SH2 and 327,680 for SH3; SH1 keeps its 65,536-entry limit. Conversion can take longer and output files may be larger.

## [1.5.2] - 2026-10-29

### Changed

- `gsl-build-lod` reduces temporary-file reads for models larger than `--memory-budget`.

### Fixed

- Neural denoising no longer lets a still view turn grainy again when it keeps rendering for many seconds.
- `gsl-build-lod` limits pending disk writes within `--memory-budget` to prevent excessive memory use on slow disks.

## [1.5.1] - 2026-10-27

### Changed

- `gsl-build-lod` SH codebooks now match the original view-dependent color of large models more closely. Conversion takes slightly longer.

## [1.5.0] - 2026-10-27

### Added

- Added `sources` to `RadStreamScheduler` and `SogStreamScheduler` to stream several inputs with one detail selection. The inputs share the splat budget and loading concurrency; RAD inputs also share both memory budgets; inputs with different SH degrees all use the memory of the highest one, up to `maxSh`. See [RAD streaming](docs/RadStreamScheduler.md#multiple-inputs) and [SOG streaming](docs/SogStreamScheduler.md#multiple-inputs).
- Added an `environment` option to `SogStreamScheduler` and each of its `sources`. Set it to `false` to skip that input's environment.
- Added `maxSh` to `RadStreamScheduler` and `SogStreamScheduler` to limit SH decoding, storage, and rendering. Set it at creation to `0`–`3` (default `3`) to reduce memory use; `0` keeps only the base color, and streamed SOG then also skips downloading SH data.
- Added a loading-time `maxSh` option to `SplatMesh` and `Splats`, and a `SplatLoader.maxSh` setting (`0`–`4`, default `4`). Lower values reduce memory use.
- Added SH codebook compression to `gsl-build-lod`, on by default: splats share up to 65,536 SH entries. This can make large files much smaller at the cost of some view-dependent detail; small models may grow. Use `--cluster-sh=<n>` to change the default 10 refinement iterations or `--no-cluster-sh` to store SH without a codebook. Clustering stays within `--memory-budget`. See [SH codebook](docs/BuildRad.md#sh-codebook).

### Changed

- Raised the minimum Node.js version to 22.12 for the package and `gsl-build-lod`.
- `SplatMesh.maxSh` is now read-only and set through its constructor options, matching the streaming schedulers. Assigning `mesh.maxSh` now throws a `TypeError` in strict-mode code, including ES modules. Create a new mesh to change the limit. The viewer's Max SH control has been removed.
- RAD streaming no longer accepts files with chunks of more than 65,536 splats. Files from `gsl-build-lod` are unaffected.
- RAD and SOG schedulers now create their own `THREE.Group`; the `group` constructor option has been removed. Add and transform `streaming.group` instead.
- RAD and SOG streamed data now reaches the GPU only when you render. Keep rendering, not just calling `update()`, while waiting for `firstRenderable`.
- With `--no-cluster-sh`, `gsl-build-lod` now keeps the view-dependent color of SPZ inputs almost exactly.

### Fixed

- Fixed `gsl-build-lod` briefly using more memory than `--memory-budget` when starting worker threads.

## [1.4.3] - 2026-10-25

### Added

- Added `--within-dist <x,y,z,radius>` to `gsl-build-lod` to keep splat centers inside or on a sphere in input coordinates before building LOD. See [Building RAD files](docs/BuildRad.md).

### Changed

- Streamed SOG keeps surrounding regions in its detail budget, with less detail behind the camera and corrected distances for oversized regions. Added runtime-adjustable `lodBehindPenalty` (default `4`) and `lodDistanceShrink` (default `0.75`).

### Removed

- Removed raycast hit `sourceIndex`, `Splats.getSourceIndex()`, and `RadStreamScheduler.getGlobalIndex()`. Use `hit.object.splats.getSplat(hit.index)` to read the current hit; streamed indices can change when the visible detail changes.

### Fixed

- Streamed SOG waits for initial detail selection before rejecting `firstRenderable`, including when an empty environment finishes last.
- Streamed SOG rejects `firstRenderable` when all required loads fail permanently, even while the camera keeps moving.
- Streamed SOG retains displayed coverage when detail selection fails, stopping further loading while existing fades finish.

## [1.4.2] - 2026-10-24

### Changed

- Stochastic rendering now uses one triangle per Splat instead of a quad, reducing vertex and triangle counts on WebGL, WebGPU, and the WebGL2 fallback.
- Neural denoising's `"quality"` mode no longer develops a worm-like pattern on fine detail during slow camera movement; detail there is slightly softer.

## [1.4.1] - 2026-10-24

### Added

- Added experimental `NeuralDenoiseXR` for per-eye neural denoising in WebXR with `WebGLRenderer` and `WebGPURenderer`, including its WebGL2 fallback. See [Neural denoising](docs/NeuralDenoiseNode.md#webxr).

### Changed

- Neural denoising reduces noise and flicker on moving objects, including moving Splats. Both modes also use less GPU time while the camera moves. During camera movement, `"quality"` adds smoothing with slightly softer detail, while `"performance"` preserves more fine detail at slow speeds.

### Removed

- Removed `TAANode`, `TAAPass`, and the viewer's TAA option. Use `NeuralDenoiseNode` with `WebGPURenderer`, `NeuralDenoisePass` with `WebGLRenderer`, or `NeuralDenoiseXR` for WebXR. See [Neural denoising](docs/NeuralDenoiseNode.md).

### Fixed

- On `WebGPURenderer`'s WebGL2 backend, the neural denoiser's `depthTexture` stopped updating after a resize.

## [1.4.0] - 2026-10-21

### Added

- Added `gsl-build-lod` to convert PLY and SPZ models into streamable RAD files with LOD, without compilation. Supports batch conversion, split files, up to SH3, and configurable memory and temporary storage. See [Building RAD files](docs/BuildRad.md).

### Changed

- RAD files and gzip-compressed SPZ files (v1–v3) decode about 10% faster.

### Fixed

- Fixed incorrect orientation and unstable widths of thin Splats on WebGL, WebGPU, and the WebGL2 fallback.

## [1.3.2] - 2026-10-18

### Added

- Added SH4 decoding for PLY and SPZ and rendering on WebGL, WebGPU, and the WebGL2 fallback. `Splats.getSplat()` and `postDecode` now expose all 24 view-dependent RGB coefficients.
- Added a Max SH control to the viewer, from SH0 to SH4. Changes apply immediately to regular and streamed models; the default uses all available coefficients.

### Changed

- Renamed the `SplatExtra` fields `sh1`, `sh2`, `sh3a`, `sh3b`, `sh4a`, and `sh4b` to `shBlock0`–`shBlock5`, respectively. Update direct field access to use the new names.
- `SplatMesh.maxSh` now defaults to `4`, so SH4 models render their full view-dependent color. Set it to `3` to limit rendering to the previous maximum degree.
- SH4 SPZ models now use more memory because their full view-dependent color data is retained. `SplatMesh.maxSh` only limits rendering detail and does not reduce memory use.

## [1.3.1] - 2026-10-17

### Added

- Added runtime-adjustable `splatBudgetTolerance` to `RadStreamScheduler`. The default `0.1` allows each selection to exceed `splatBudget` by up to 10%; use `0` for a strict selection limit. Fades can temporarily show both old and new detail; also set `fadeDurationMs: 0` to keep transitions within the budget. See [RAD streaming](docs/RadStreamScheduler.md).
- Added `maxResidentCpuBytes` (default 2 GiB) and `maxResidentGpuBytes` (default 1 GiB) to `RadStreamScheduler`. Detail respects both cache budgets, releasing unused detail early when needed. These are streaming cache limits, not total application memory limits.
- Added `splatBudgetMode` to `SogStreamScheduler`: `"target"` (the default) adjusts detail to fill the budget, while `"limit"` uses the configured distance bands and only reduces detail when they exceed the budget.
- Added runtime-adjustable `lodBaseDistance` (default `100`, for `"limit"` mode) and `lodMultiplier` (default `2`, for both modes). Changes take effect without reloading. See [SOG streaming](docs/SogStreamScheduler.md).
- Added `residentCpuBytes`, `residentGpuBytes`, and `loadProgress` to RAD and SOG streaming stats. Memory figures estimate retained streaming data; `residentBytes` remains their sum. Loading progress tracks the current view and can change as the camera moves.
- Added SOG budget mode and LOD distance controls to the viewer, along with current-view loading progress and separate CPU/GPU cache estimates for streamed models.

### Changed

- Reduced repeating noise patterns in stochastic rendering across WebGL and WebGPU.
- Reworked RAD detail selection to reduce selection overhead, including with `splatBudgetTolerance: 0`. The selected detail may differ from previous versions within the configured budget and tolerance.
- RAD detail now uses the same threshold when refining and coarsening.
- RAD streaming can select the next view while preparing a display update, and upload decoded data while its detail information is still being prepared. Loading concurrency follows `maxConcurrentLoads` regardless of page size.
- Reduced memory use and upload volume for RAD detail fades, and reduced work when preparing selections and copying indexed Splat centers.
- Streamed SOG now selects detail directly from distance bands. All populated LOD levels remain available, including levels with equal Splat counts; missing intermediate levels resolve to the next finer available level.

### Fixed

- The viewer now waits for streamed SOG content to become renderable before dismissing the loading screen, and shows RAD and SOG streaming errors as notifications.

### Removed

- Removed the pending-data byte limits from RAD and SOG streaming. Downloads and decoding remain limited by `maxConcurrentLoads`, but large detail updates may use more temporary memory.

## [1.3.0] - 2026-10-14

### Added

- Added experimental `NeuralDenoiseNode` for `WebGPURenderer` and `NeuralDenoisePass` for `WebGLRenderer`. They smooth stochastic rendering and help reduce trails behind moving objects. See [Neural denoising](docs/NeuralDenoiseNode.md) for setup and requirements.
- Added `"performance"` and `"quality"` neural denoising modes. Quality is the library default; Performance uses less GPU time and memory.
- Added optional 4× MSAA to TAA and neural denoising for less noise during motion, at higher GPU and memory cost. MSAA is disabled by default.
- Added denoiser, neural mode, and MSAA controls to the viewer. When stochastic rendering is enabled, the viewer defaults to neural denoising in Performance mode.

### Changed

- Lowered the default `SplatMesh.minRaycastOpacity` from `0.15` to `0.1`, allowing picking in more transparent areas. Set it to `0.15` to retain the previous threshold.
- Improved memory reclamation with `shrinkResources()`, including SDF edits.
- Migrated the library, tests, and Vite configuration from TypeScript to JavaScript, with adjacent TypeScript declarations preserving the public API types.
- Reworked declaration builds for ESM and CommonJS and added JavaScript syntax checks. Builds no longer depend on `ts-node` or `vite-plugin-dts`.
- Applied Three.js r186 compatibility fixes automatically when using `GaussianSplatRenderer`, `TAANode`, or `NeuralDenoiseNode`, with no changes needed to the installed Three.js source.

### Fixed

- Fixed partly transparent Splats appearing too bright with four-sample neural denoising on `WebGLRenderer`.
- Restored private declaration boundaries after the JavaScript migration and added checks comparing module value exports with their declarations.
- Preserved custom material settings when switching between sorted and stochastic rendering.
- Fixed depth-stencil texture sampling in `TAANode` on native WebGPU with Three.js r186.
- Fixed float depth and depth-stencil attachments on the r186 WebGL2 fallback, including multisampled capture targets, and kept default render-target depth in float format when using reversed depth.
- Fixed dynamic TSL texture bindings that temporarily share an empty texture, so Splat data, indices, and spherical harmonics keep separate bindings as models load or shaders rebuild.
- Fixed single-layer array render-target attachments on the r186 WebGL2 fallback, removing the need to allocate an extra accumulator layer. Also fixed draw-buffer state handling for offscreen and XR framebuffers.
- Released GPU buffers when their buffer attributes are disposed on Three.js r186, including buffers replaced during resizing.
- Updated native WebGPU capture readback to consume tightly packed rows. The r186 compatibility fix removes GPU row padding before returning pixels and releases the temporary readback buffer even when reading fails.

## [1.2.2] - 2026-10-07

### Added

- Added a Blend buffer option to the viewer, set to Half float by default. It removes the overlapping rings that 8-bit blending leaves in faint gradients. Very bright Splats behind others can look slightly brighter than before; choose 8-bit to return to the previous image.
- Added stencil masking to `TAAPass` and `TAANode`. Create the Three.js renderer with `stencil: true` and the scene's stencil masks apply as they do without TAA, including the stencil settings on your Splat renderer's `material`; before, they were ignored. `WebGPURenderer` on WebGPU needs Three.js r187 or later for this; on r186, leave `stencil` off there when using `TAANode`.

### Changed

- `TAANode` avoids redundant screen-texture transforms and repeated depth sampling while retaining its single-pass temporal filter.
- The default `minAlpha` is now `0.5 / 255` instead of `1 / 255`, so faint Splats and the outer edge of others reach a little further. Set `minAlpha: 1 / 255` to keep the previous look.
- A Splat that `maxStdDev` trims while it is still more opaque than `minAlpha` now fades to `minAlpha` at its edge instead of ending in a visible step. This includes the wide Splats of LOD data. Splats are not drawn any larger, so lower `maxStdDev` values keep their speed and look smoother. Edges are slightly more transparent than before, most visibly at low `maxStdDev`; Splats that are not trimmed look the same.
- `minPixelRadius` now measures the wide Splats of LOD data by their visible size, as it already did for other Splats, so the smallest ones are skipped slightly earlier.

### Fixed

- Fixed `TAANode` with `logarithmicDepthBuffer`, where the image blurred and ghosted whenever the camera moved. `TAAPass` was not affected.

## [1.2.1] - 2026-10-06

### Added

- Added `encodeLinear` to `GaussianSplatRenderer` to choose how model colors are converted before blending: `true` converts them to linear, `false` keeps their sRGB values. Left unset, the conversion is automatic as before.
- Added `SplatCapture` for rendering Splat scenes offscreen: render targets with optional supersampling and double buffering, RGBA pixel readback, cube maps, and environment maps for reflections. It works on WebGLRenderer and on WebGPURenderer with WebGPU or its WebGL2 fallback. Your render loop can keep running while a capture is in progress, and captures use your Splat renderer's quality settings. This brings back the capture methods `GaussianSplatRenderer` had in 1.1.8, under the same names. See [SplatCapture](docs/SplatCapture.md).

### Changed

- The default `minAlpha` is now `1 / 255` instead of `0.5 / 255`. Set `minAlpha: 0.5 / 255` to keep the previous look.
- `TAAPass` is now used through `EffectComposer` with a final Three.js `OutputPass`; calling `taa.render(renderer)` on its own is no longer supported. Bloom and other effects go between the two passes without extra settings. Splat colors still match direct canvas rendering. `OutputPass` applies the renderer's tone mapping to the whole image, Splats included.

### Removed

- Removed `maxPixelRadius`. A Splat's radius on screen is now limited automatically to the short side of the viewport.
- Removed `TAAPass.accumulateInOutputSpace`. Delete it from your code; effects after `TAAPass` no longer need it.
- Removed the `SplatAccumulator` class and the `SplatMapping` type from the package exports. `GaussianSplatRenderer` manages the combined scene data itself. To read a model's Splats, use [Splats](docs/Splats.md).

### Fixed

- Fixed incorrect Splat colors that could appear on WebGPURenderer as models loaded into a previously empty scene.

## [1.2.0] - 2026-10-03

### Added

- Exported `TAAPass(scene, camera)`, temporal anti-aliasing for WebGLRenderer that renders the scene itself and needs no velocity texture. Its result matches direct canvas colors and needs no `OutputPass`. Scene depth is exposed for depth effects. Exported `TAANode(scene, camera)` provides the same camera/depth reprojection in TSL for native WebGPU and WebGL2 fallback, accumulating in the working color space for `RenderPipeline`, without a velocity attachment.
- Added `stochasticSample` and `autoAdvanceStochasticSample` to control the stochastic noise pattern, for example in a custom temporal anti-aliasing integration.
- Added `SplatLoader.abort()`, which cancels every load the loader has in progress.
- PLY loading now accepts headers with Windows line endings, `int8`–`float64` type names, extra elements before the vertex data, and Gaussian files that store their base color as `red`/`green`/`blue`.
- RAD and SOG streaming retry temporary download failures and lost decoder workers automatically, waiting up to 30 seconds between attempts. Retryable HTTP errors are 408, 425, 429, and 5xx. Each retry calls `onChange` to wake on-demand render loops. Invalid data, out-of-memory errors, and other HTTP errors are reported to `onError` and not retried.

### Changed

- SPZ v4 decoding now accepts ZSTD windows up to 128 MiB instead of 100 MiB. Building the Rust/WASM decoder now requires Rust 1.87 or newer.
- Stochastic coverage now uses a 32-frame spatiotemporal blue-noise sequence optimized for exponential history accumulation, with stable per-Splat offsets on WebGL, WebGPU, and WebGL fallback. This reduces temporal sampling error without changing the TAA integration or its frame budget.
- Stochastic rendering is now manual: set `stochastic` to switch modes, and smooth its noise with the library's `TAANode` on WebGPURenderer or the library's `TAAPass` on WebGLRenderer. See [Stochastic rendering](docs/StochasticRendering.md).
- The stochastic noise pattern now changes on every render so temporal anti-aliasing keeps converging while the view is still. Previously it stayed fixed unless `StochasticTAAPass` supplied a temporal sample. Set `autoAdvanceStochasticSample = false` to keep it fixed.
- Changing `stochastic` takes effect at the next update boundary on all backends. WebGL and WebGL fallback also wait for the matching accumulator and sort; `stochasticActive` reports which mode is drawing.
- While stochastic rendering is active, Splats draw in the opaque list with depth testing and writing; otherwise `transparent`, `depthTest`, and `depthWrite` apply as set. Stochastic rendering no longer keeps sorted frames in the opaque list or sets `renderOrder` to `Number.MAX_SAFE_INTEGER`.
- Sorted rendering no longer stores stochastic seeds: WebGL accumulators omit the seed layer, and native WebGPU allocates its seed buffer only for stochastic draws. Sorted and stochastic draws compile separate shaders without mode branches on all backends.
- With unsorted stochastic rendering, `shrinkResources()` releases the sort worker and ordering instead of sorting. Enabling sorting again rebuilds them.
- WebGL and WebGL fallback show a moved `SplatMesh` in the frame it moves instead of after the next sort, with `autoUpdate` and `preUpdate` enabled outside WebXR.
- Native WebGPU reuses projection and sorting results while only TAA's sub-pixel jitter changes.
- Native WebGPU sorts 8 bits per GPU radix pass instead of 4: three passes for `fastSort` (the default), four without it, and two for stochastic front-to-back ordering. Sorting takes about a third less GPU time and produces the same order.
- WebXR eyes now share generation, culling, and one sort order from the head's mean pose, each with its exact projection. Native WebGPU projects both eyes in one compute pass instead of projecting and sorting each eye, so `stochasticSort` now also applies in WebXR; its two-eye kernels compile when a session starts, and Splats stay hidden until they are ready. Splats on either eye's layers are visible in both eyes.
- `RadStreamScheduler` and `SogStreamScheduler` select detail for cameras registered with `setCamera()`, and `update()` takes no arguments; it throws if no camera is registered. Set RAD resolution with `setResolution()` or `setResolutionFromRenderer()` in CSS pixels, without the device pixel ratio, so high-DPI displays no longer load extra detail. RAD no longer defaults to 1024 × 1024 and throws for a non-XR camera without a resolution. Several cameras share one selection at the greatest detail any of them needs.
- RAD and SOG streaming select WebXR detail for each eye of a registered `renderer.xr.getCamera()`. Until the headset reports its first eye poses, the current detail and downloads are kept.
- If SOG detail selection fails, `SogStreamScheduler` reports the error and disposes itself; create a new one to try again.
- SDF edit shapes now follow their own `scale`. `SPHERE` and other shapes scale as a whole; `BOX`, `ELLIPSOID`, and `CAPSULE` keep using `scale` for their size without scaling `radius`. A shape scaled to zero on any axis now has no effect instead of affecting the whole model.
- Models with more than about 4 million Splats allocate much less unused texture memory.
- Memory used for native WebGPU two-eye rendering is released when a WebXR session ends.
- Turning the camera without moving it no longer regenerates Splat data.
- The CommonJS build now uses `three/webgpu` and `three/tsl` from your installed `three` instead of bundling its own copy. Node.js 20.19+ or 22.12+ is now required.
- The published worker no longer includes source maps, reducing package size.
- The viewer's Stochastic control is now On/Off and smooths noise with `TAAPass` on WebGLRenderer or `TAANode` on WebGPURenderer. The TAA/Resolve and Force Splat depth controls were removed.

### Fixed

- Errors from automatic `GaussianSplatRenderer` updates are logged once instead of becoming unhandled promise rejections, and a draw whose preparation fails is skipped instead of interrupting rendering.
- Mirrored models (negative scale) now show the correct Splat orientation and view-dependent color.
- Splats drawn into a viewport smaller than the canvas or render target, for example with `setViewport()`, now have the correct size.
- On WebGLRenderer, orthographic cameras no longer drop Splats behind the camera's position.
- `TAAPass` now keeps custom projection matrices and `setViewOffset()` views, reprojects correctly with scaled camera rigs, and renders its first frame correctly with a reversed depth buffer.
- `Splats.getSplat()` returns new objects on each call; previously, successive calls overwrote the same objects.
- `SplatMesh.initialized`, `isInitialized`, and `onLoad` now follow reinitialized `Splats`, and disposing a mesh resets `numSplats`.
- `postDecode` attributes now match RAD Splats in their original file order, and attribute data is read when the load starts. Comparisons, `dot`, and `cross` reject mismatched types, and `define()` reports invalid expressions immediately.
- Splats with an invalid (NaN) opacity now load as fully transparent.
- In browsers without native float16 support, half-precision values are now rounded to the nearest value instead of truncated.
- Picking no longer misses very thin Splats.
- Split RAD datasets now load when their `.rad` header is served with HTTP compression.
- PLY files are rejected early when they are shorter than their header declares or contain duplicate elements or properties. Gaussian PLY files that also have `red`/`green`/`blue` are no longer loaded as point clouds.
- SPZ files with legacy extensions load without keeping the extensions in memory, and their integrity is still checked.
- Decode workers that crash or run out of memory are discarded so later loads can use fresh workers, and worker errors now name the file that failed.
- Importing the library no longer reports an unhandled promise rejection when WebAssembly fails to initialize.
- If RAD LOD selection or preparation fails, or its LOD worker is lost during page loading, `RadStreamScheduler` reports the error and keeps its current detail but stops refining.
- A failed SOG refinement keeps already visible regions. Permanent failures before any region is ready reject `firstRenderable`.
- Updated TSL texture bindings before sampling state so both Three.js r186 and r187 preserve render-target Y orientation without calling removed texture update methods.
- Preserved WebXR camera rig transforms when reading eye poses for rendering and RAD/SOG detail selection.
- SOG detail selection now includes a scaled camera rig's scale, like rendering and RAD. It previously measured view distances and culled without it.
- Draws during a WebXR session that do not use the WebXR camera now use their own camera and viewport instead of the headset's. Examples are render targets drawn with `renderer.xr.enabled` off, such as `Reflector`, and WebGPURenderer render targets other than its output.
- On native WebGPU, Splats with equal sort keys now keep their source order instead of an order set by GPU scheduling. Projecting the same view again draws an identical frame, and tied Splats no longer swap places from frame to frame while the camera moves. This applies to sorted rendering and stochastic front-to-back ordering.

### Removed

- Non-XR `ArrayCamera` rendering is no longer supported: `update()` and `shrinkResources()` throw, and other draws skip Splats and log an error. Use separate cameras for other views.
- Removed `autoStochastic`, `renderDepth`, `depthMesh`, and the exported `StochasticResolvePass` and `StochasticTAAPass`. Use `stochastic` to switch modes, `TAAPass` for WebGLRenderer, and `TAANode` for WebGPURenderer. Without the depth companion draw, sorted Splats write depth only with `depthWrite`.
- Removed offscreen captures and environment maps: the `target` option, the `target`, `backTarget`, `superXY`, `superPixels`, and `targetPixels` properties, and `renderTarget()`, `readTarget()`, `renderReadTarget()`, `renderCubeMap()`, `readCubeTargets()`, `renderEnvMap()`, and `recurseSetEnvMap()`. Render into Three.js render targets directly instead.
- Removed `render()` and `GaussianSplatRenderer.gaussianSplatOverride`. Render with the Three.js renderer, and use `layers` or `visible` to choose which Splat renderer draws.

## [1.1.8] - 2026-09-29

### Fixed

- Fixed TAA output color conversion and tone mapping on WebGPU and WebGL fallback when required by the renderer settings.

### Changed

- TAA now reconstructs positions in view space on all backends, reducing small-near-plane numerical error and preserving logarithmic depth precision. History acceptance and accumulation rules are unchanged.
- TAA selects the nearest sample directly from logarithmic depth, and its node backends match Three.js's minimum near plane when decoding it.
- Packed per-Splat color and kernel varyings from 24 to 16 bytes across WebGL, WebGPU, and WebGL fallback. RGB and kernel power use half precision; source alpha and squared support radius retain float32 precision. RGB is capped at 65504, and kernel-power rounding can slightly change wide-kernel coverage.
- Moved fragment support-radius rejection before unpacking kernel data and deferred color assembly until after alpha and coverage rejection on all backends.

### Security

- Updated the development dependency `fast-uri` to 3.1.7 to resolve high-severity security advisories.

## [1.1.7] - 2026-09-27

### Fixed

- Removed the constant directional drift of stochastic noise under TAA by reordering temporal blue-noise offsets across all rendering backends.

## [1.1.6] - 2026-09-27

### Changed

- Native WebGPU stochastic and Auto motion frames now use 16-bit front-to-back sorting with four GPU radix passes in single-view rendering, helping reduce overdraw. Controlled by `stochasticSort` (default `true`).
- WebGL and WebGL fallback stochastic and Auto motion frames now use asynchronous 16-bit front-to-back Worker/WASM sorting. Rendering keeps the previous matching data and indices until the new ordering is ready; Auto restores normal back-to-front sorting after motion stops. Controlled by `stochasticSort` (default `true`).
- Optimized native WebGPU radix sorting by unrolling prefix scans and reducing shared-mask and prefix-buffer accesses. Sort order and GPU buffer sizes are unchanged.

## [1.1.5] - 2026-09-23

### Changed

- WebGL and WebGL2 fallback now draw 128 Splats per instance, matching native WebGPU's quad batching.

### Removed

- Removed the `vertexShader`, `fragmentShader`, and `extraUniforms` options from `GaussianSplatRenderer`. All backends use the built-in Splat shaders.

## [1.1.4] - 2026-09-23

### Changed

- Removed the 100-unit behind-camera margin from Worker/WASM axial sorting. Sorting is now fast enough that this margin is no longer needed, and removing the depth offset improves precision for nearby Splats, especially with `fastSort`.
- Skip radix bucket updates for invalid sort keys, including centers behind the camera in axial sorting.

## [1.1.3] - 2026-09-23

### Changed

- Optimized manual sorted rendering across WebGL, WebGPU, and WebGL fallback by removing unused stochastic and depth branches from the color fragment shader. Auto and stochastic modes retain uniform-based switching; custom GLSL shaders are unchanged.
- Native WebGPU reuses projection, visibility compaction, and sort results when source data, views, and projection settings are unchanged.

## [1.1.2] - 2026-09-21

### Added

- Added `StochasticTAAPass` for selective temporal anti-aliasing on WebGL, WebGPU, and WebGPURenderer's WebGL2 fallback. It jitters stochastic Splats and filters their pixels and immediate edges, accumulating up to 8 effective samples, including while stationary in manual stochastic mode. Camera view offsets and `renderDepth` remain unchanged.
- Added `StochasticTAAPass.compose()`, `resetHistory()`, `requestRender()`, and `needsRender` for scene composition and on-demand accumulation. The pass supports canvas and render-target output, with independent histories for ArrayCamera views and manual stochastic WebXR rendering.

### Changed

- `StochasticResolvePass` now captures sorted frames in Auto mode to seed history for subsequent camera movement. This adds offscreen capture work while temporal filtering is enabled; set `temporalEnabled = false` for spatial filtering only. Stationary stochastic frames still do not accumulate.
- Replaced the 64×64 stochastic blue-noise tile with a locally generated 32×32 tile. Coverage remains stable per Splat unless `StochasticTAAPass` supplies a temporal sample.

### Fixed

- Reset `StochasticResolvePass` history when the composed scene changes, preventing reuse of another scene's history.

### Removed

- Removed `maxUploadBytesPerUpdate` from `RadStreamScheduler` and `SogStreamScheduler`, including the default 8 MiB per-update allowance for ready data. Loading concurrency and pending-copy memory limits remain in place.

## [1.1.1] - 2026-09-20

### Changed

- The viewer now defaults Stochastic to Off instead of Auto, including when resetting render options.
- Stochastic color and depth sampling now use a fixed 64×64 spatial blue-noise texture, shifted by stable Splat identity without per-frame noise changes.

- `StochasticResolvePass` now binds to one `GaussianSplatRenderer` at a time. Pass it to the constructor or assign `pass.splatRenderer` to switch renderers.
- `StochasticResolvePass.compose()` now supports the currently bound 2D render target, matching its dimensions and writing back color and depth when the target has a depth buffer.
- `StochasticResolvePass.compose()` now reprojects history during stochastic camera movement, with depth/color rejection and up to 8 valid samples. The first stochastic frame initializes history without an extra scene render. Spatial filtering uses the fixed `SPATIAL_FILTER_SIZE` source constant, defaulting to 4×4. Stationary frames are not accumulated. Set `temporalEnabled = false` for spatial filtering only.

### Fixed

- Restored color writes after Splat depth-only rendering on the WebGL fallback, allowing the next frame's color clear to take effect.

### Removed

- Removed the public `StochasticResolvePass.resolve()` method and the EffectComposer pass interface (`render()`, `setSize()`, `isPass`, `needsSwap`, `clear`, `renderToScreen`, and the constructor's camera argument/property). Use `compose()` for scene composition; for post-processing, compose into `composer.readBuffer` before calling `composer.render()`.
- Removed iterable constructor input and `StochasticResolvePass.addSplatRenderer()` / `removeSplatRenderer()`.

## [1.1.0] - 2026-09-17

### Highlights

- **Faster rendering:** Fast sorting and Morton spatial reordering improve WebGPU and WebGL rendering performance by **5–20%**, with more noticeable gains on large models. Results vary by model and rendering mode.
- **Faster bounds queries:** Splat bounds are precomputed during loading and reused, avoiding a full model scan whenever its bounding box is requested.
- **Faster picking:** Raycasting is approximately **10–15× faster** with cached spatial bounds. Gains vary by model and ray.

### Added

- Added `GaussianSplatRenderer.fastSort` (default `true`) for faster sorting with a small loss of blending accuracy on WebGPU and WebGL. It can be changed at runtime and has no effect on stochastic rendering.
- Added `Splats.getSourceIndex()`, raycast hit `sourceIndex`, and the exported `SplatIntersection` type to identify original Splats after reordering. RAD IDs are file-global node indices; streamed SOG IDs are local to the source chunk.
- Added an optional `Box3` target to `SplatMesh.getBoundingBox(centersOnly, target)` to reuse an existing box.
- Added a viewer control to adjust the RAD/SOG streaming Splat budget from 1 to 5 million without reloading.

### Changed

- Made `maxPixelRadius` independent of `focalAdjustment` and changed its default from `512` to `256`, preserving the previous default screen-radius limit. Divide previous explicit values by `focalAdjustment` to preserve their limits.
- Spatially reordered loaded Splats using Morton order after `postDecode`, including streamed RAD pages and SOG regions. Loaded indices may differ from file order; use `getSourceIndex()` or a raycast hit's `sourceIndex` for original IDs.
- Accelerated raycasting for ordinary and streamed models with cached spatial block bounds. These bounds use a fixed source-alpha cutoff of `0.01`; lowering `minRaycastOpacity` below this value does not make transparent areas outside the cached bounds pickable.
- Cached model bounds during loading and updated streamed bounds with selection changes, avoiding repeated per-Splat scans in `getBoundingBox()`. `getBoundingBox(false)` now includes scale, rotation, opacity and kernel shape at a fixed source-alpha cutoff of `0.01`. These bounds do not track display settings or SDF edits, and streamed RAD bounds may include unselected Splats.
- Reused lookup tables for quaternion and spherical-harmonic decoding while preserving decode precision.

### Removed

- Removed `setSplats()`, `pushSplats()`, and `removeSplats()` from `Splats` and `SplatMesh`, along with `Splats.extractRange()` and the exported `SplatInput` type. Use `postDecode` for load-time transforms, or mesh properties and region edits for display changes.
- Removed the `maxSplats` construction option from `Splats` and `SplatMesh`, along with `SplatsOptions.construct` and `SplatMeshOptions.constructSplats`.

## [1.0.4] - 2026-09-14

### Fixed

- Preserved expired RAD/SOG caches until pending LOD decisions update demand, allowing reuse after update pauses while retaining cleanup during continuous camera movement.
- Requested the adapter's available storage-buffer and buffer-size limits before initializing the native WebGPU viewer, allowing larger scenes on capable devices.
- Isolated cube targets and PMREM generators per renderer, included filtering in cube target reuse, and released cached resources on disposal.
- Disposing a texture returned by `renderEnvMap()` also releases its PMREM output render target.
- Released the WASM sort-cache borrow before throwing validation errors so subsequent sorts can recover.

### Changed

- Replaced RAD/SOG `cooldownTicks` with `cooldownMs` (default `2000`), making unused-data retirement depend on elapsed time instead of update count.
- Propagated `onFrame` callback errors through the renderer's update/render call instead of logging them and continuing generation.
- Removed the viewer's private WebGL2 fallback hook override.
- Replaced dynamic TSL node chains with typed nodes, updated Three.js development typings to r186, and isolated upstream typing gaps in a compatibility module.
- Centralized RAD page ownership, slot occupancy, and page pins while preserving streaming budgets, fades, and retirement behavior.
- Simplified redundant checks in decoders, post-decode, streaming data, workers, and rendering; widened sort-cache generations and removed their 32-bit rollover handling.
- Reused cached sort centers when switching between axial and radial sorting.

## [1.0.3] - 2026-09-13

### Fixed

- Corrected sRGB decoding in WebGL stochastic resolve and Splat materials across all three backends, preserving shadow colors during resolve and linear/offscreen rendering.
- Precomputed source texture masks on the CPU to avoid incorrect nonzero-layer coordinates in RAD and streamed SOG generation on Windows WebGL/ANGLE D3D11.

### Changed

- Prepared RAD render indices, opacity tables and post-fade cuts in the existing LOD worker, reducing main-thread selection work without adding workers.
- Initialized additional RAD streaming decoders from shared SH codebooks without decoding root geometry again.
- Accelerated RAD decoding with lookup tables and direct packing.
- Directly packed RAD `f32` SH and reused `f16` RGB and `ln_f16` scale bit patterns, preserving scale validation and LOD radii while reducing intermediate buffers and conversions.
- Accelerated SPZ and SOG decoding with lookup tables, reducing intermediate buffers.
- Accelerated byte-encoded SH packing in standard and SuperSplat compressed PLY.
- Cached packed RAD SH codebooks across chunks to avoid per-splat float expansion and encoding, including the caches in streaming memory estimates.
- Accepted SPZ degree-4 SH input while retaining only SH0–SH3 for rendering.
- Decoded ordinary RAD chunks into preallocated output, extracting LOD leaves as they decode and trimming output arrays after tree validation.
- Removed fixed size caps for RAD loading and decoding, SPZ packed models, and SOG ZIP directories.
- Removed the 4 GiB PLY/SPZ input-length restriction using 64-bit lengths and SPZ v4 byte counters, preserving incremental decoding and length validation.
- Reduced SOG streaming update and statistics overhead by tracking only active chunks.

## [1.0.2] - 2026-09-11

### Changed

- Allowed native WebGPU rendering after shared kernels, the full sorter, and the first projection slot compile, warming the remaining slots asynchronously.
- Used stable storage binding names to allow native WebGPU projection slots to share shader programs.
- Removed the separate native WebGPU indirect-draw reset dispatch by initializing fixed arguments once and updating instance counts in the projection finish pass, preserving the maximum count across views.

## [1.0.1] - 2026-09-11

### Added

- Added runtime `splatBudget` updates to `RadStreamScheduler` and `SogStreamScheduler`. Assigning a positive safe integer requests a new LOD selection even for stationary views, discards results computed for an older budget, and preserves displayed coverage through loading and fades.

### Changed

- Changed streamed SOG LOD selection to distance-based priorities with a level multiplier of 1.5, using camera-to-bounds distance instead of region size or authored errors.
- Changed streamed SOG refinement to use the finest cached LOD up to the target. Gaps of at least four levels load a midpoint; smaller gaps and coarsening load the target directly. Regions without usable coverage start at the coarsest LOD.
- Reworked RAD LOD scoring to prepare camera position and projection bounds once per view, using camera pixel scale and inverse object-space center distance for perspective and orthographic cameras. Nodes inside the actual viewport receive full priority, accounting for zoom and view offsets; off-screen priority tapers toward 5%, with 5% retained behind the camera. Non-invertible transforms are rejected.
- Changed RAD LOD radius estimates from the largest axis scale to the arithmetic mean of the three axis scales, lowered the base pixel threshold from `2` to `1`, and reduced hysteresis from 15% to 5%.
- Reduced RAD traversal work by marking child ranges per page, skipping per-node work on leaf-only pages, and pruning refinements that cannot fit the remaining budget while preserving single-child refinements and stable source order.
- Kept RAD selection baselines in the LOD worker and referenced them by ID, avoiding per-request copies of the displayed cut. Combined changed-page detection and fade preparation into one pass, skipped fade-buffer allocation for unchanged cuts, and included retained worker selections in resident-byte statistics.
- Moved streamed RAD page downloads and local page reads into decoding workers, keeping application URL and file resolution on the calling thread. Preserved Range validation and checked resource versions and lengths across parallel responses before publication; local inputs send only the requested page.
- Reduced RAD streaming replies to packed render records and a scalar root radius, transferring tree arrays to the LOD worker without duplicate copies or unused sort centers on the main thread. Updated pending-byte estimates and removed the unreachable non-LOD radius fallback.
- Simplified internal RAD selection clearing and removed unused duplicate-index fade handling, keeping prepared selection commits and shared fade groups.
- Unified RAD/SOG load lifecycle handling in `StreamWorkerPool`, including worker leases, task IDs, cancellation, download accounting, and balanced `LoadingManager` notifications, while retaining separate pools and format-specific cache ownership.
- Reduced SOG streaming transfers and pending-copy reservations with tightly packed region records that omit per-region texture padding and duplicate sort centers.
- Reduced streamed SOG metadata to four fields per LOD, keeping the spatial tree and a float32 upgrade-ratio table in the LOD worker. Memory statistics include both threads' retained arrays.
- Shared ordering texture allocation, resizing and disposal between the WebGL backends while preserving their partial-upload paths; removed unused native WebGPU CPU-ordering members.
- Optimized `postDecode` by combining single-use multiply/add and add/multiply expressions while preserving intermediate float32 rounding and operand order, caching decoded scale values on demand, and combining related packed-field and sort-center writes.
- Compacted native WebGPU projection output into visible slots and repurposed the source-index buffer for stable coverage seeds, preserving the 32-byte projected record layout without an extra seed texture.
- Kept RAD validation and assembly helpers and TSL texture-layout constants local to their modules by removing unused exports.
- Set viewer camera damping to `0.1`.

### Removed

- Removed unused `SplatEdits.sdfFloatData` and `editFloatData` fields. Float views can be created from the current `sdfData.buffer` and `editData.buffer` when needed.
- Removed the unused `debugFlag` uniform and its automatic updates. Custom shaders that use it must now define and update their own uniform.
- Removed `utils.threeMrtArray`; all supported Three.js versions provide array-based multiple render targets.
- Removed the unused `mode` tag from the internal serialized `postDecode` condition format.

### Fixed

- Stabilized stochastic color and depth coverage when streamed LOD selections or combined mesh ranges are remapped. All three rendering backends now derive sampling seeds from mesh identity and physical source records, preventing unchanged Splats from receiving new noise patterns after remapping.
- Removed camera-rotation-dependent scale inflation from RAD LOD scoring.
- Corrected viewer overlay stacking so the drop overlay and toast messages appear above other controls.

## [1.0.0] - 2026-09-09

### Added

- Added `WebGPURenderer` support for native WebGPU, `forceWebGL`, and automatic WebGL2 fallback, using shared TSL shaders. Native WebGPU projects and culls Splats before 32-bit GPU sorting and indirect drawing; both WebGL backends use asynchronous Worker/WASM sorting. The new read-only `synchronousSort` property reports the backend's sorting mode.
- Added `stochastic` and `autoStochastic` for sorting-free transparency, plus `renderDepth` for companion depth draws with stochastic alpha coverage. Automatic mode uses stochastic rendering during camera motion until a fresh sort is ready.
- Added `StochasticResolvePass` for spatial noise reduction through direct scene composition, WebGL `EffectComposer`, or a custom render graph. Manual stochastic rendering and per-eye resolve support WebGL/WebGPU XR; automatic switching is disabled in XR.
- Added SOG V1/V2 loading from ZIP bundles or directory metadata through the existing loading APIs, with HTTP Range access, concurrent property-image downloads, and grouped decoding.
- Added Spark RAD version 1 loading for monolithic `.rad` files and split files with external `.radc` pages, including all property codecs and SH0–SH3/codebooks. Ordinary loading detects the RAD0 signature and extracts leaf records before applying `postDecode`.
- Added `RadStreamScheduler` and `SogStreamScheduler` for camera-driven LOD and on-demand loading of RAD pages and Streamed SOG `lod-meta.json` scenes. Both support WebGL/WebGPU rendering, SDF edits, raycasting, visibility fades, LOD crossfades, cancellation, retries, and streaming statistics.
- Added shared streaming controls for Splat budgets, upload allowance, load concurrency, and cooldown retirement. Defaults are 3,000,000 Splats, 8 MiB per update, four concurrent loads, 100 cooldown ticks, and 200 ms fades. LOD workers run separately from decoding workers and coalesce pending requests to the latest view; fixed source slots, compact visible indices, and partial uploads reduce repeated work.
- Added `resolveFile` for local SOG companion images and RAD pages, accepting synchronous or asynchronous URL, Blob, or byte-array results with cancellation support.
- Added an optional `AbortSignal` to `SplatLoader.loadAsync()`. Disposing loaded sources or replacing their initialization cancels pending downloads and decoding.
- Added `Splats.extractRange()` to copy packed records, spherical harmonics, and sort centers into an independent source.
- Added Splat record indices to raycast hits and `RadStreamScheduler.getGlobalIndex()` to map current batch indices to stable file-global RAD node indices.
- Added viewer backend switching, output color-space and stochastic controls, WebGPU Inspector integration, and a toggleable grid with X/Z reference axes. The viewer accepts SOG/RAD files, streamed scene URLs, and multi-file selection or drop for local split assets.

### Changed

- Updated the Three.js peer dependency from `>=0.185.1` to `>=0.186.0`, pinned development to `0.186.0`, and removed compatibility workarounds fixed upstream.
- Replaced `stream` and `streamLength` loading inputs with `file: Blob` (including `File`) in `Splats` and `SplatMesh`. PLY/SPZ files stream inside the worker; local SOG/RAD files use random reads. Existing `url` and `fileBytes` inputs remain available.
- Changed the default `preBlurAmount` from `0` to `0.3` and `blurAmount` from `0.3` to `0`, expanding projected Splats without the previous blur opacity compensation. Set them to `0` and `0.3`, respectively, to restore the previous behavior.
- Corrected `minPixelRadius` to use screen pixels independently of `focalAdjustment`. Its default remains `1`; divide previous values by `focalAdjustment` to preserve the old cutoff.
- Increased the default `SplatMesh.minRaycastOpacity` from `0.1` to `0.15`.
- Moved built-in Splat color conversion to vertex shaders and trimmed wide-kernel coverage using a conservative alpha bound while preserving the full-support visibility cutoff. Native WebGPU projection quantization can produce slight visual differences, and equal-depth Splats have no guaranteed source order.
- Unified PLY/SPZ/SOG/RAD decoding around the platform-independent Rust library and shared receiver output, with thin WASM bridges. Reused PLY batches and SPZ decompression buffers, and reduced packed-buffer reads, writes, and temporary allocations.
- Reorganized source code into data, loaders, runtime, scene, rendering, and utility modules while preserving existing package entry-point exports. Extracted offscreen capture, shared packed-data loading, and separate post-decode building, compilation and execution modules without changing public APIs. Simplified the README and API references, and added streaming guides.
- Updated the viewer to use reversed depth buffers where supported and allow only one GPU frame in flight while retaining pending redraws and processing camera input. Replaced the bundled Lion model with Multi Material Splats by hybridherbst in SPZ v4 with SH3 data and CC BY 4.0 attribution.
- Changed `npm run dev` to serve source directly through Vite, consolidated WASM builds into a cross-platform Node script, and split ES module and CommonJS bundle builds. Removed `build:watch` and the platform-specific WASM scripts.

### Fixed

- Corrected shared SH exponent selection in Rust and TypeScript so coefficients between powers of two no longer saturate at the lower power. Preserved finite color channels when another channel is NaN, and preserved the SH2 coefficient stored alongside SH1 when updating SH1. The packed layout and shader decoding are unchanged.
- Rebuilt Splat textures when either source buffer, typed-array offset, or length changes, preventing stale GPU data.
- Validated legacy SPZ gzip header and payload checksums, decoded sizes, trailers, and trailing data. Validated SPZ v4 Zstandard checksums and declared frame sizes against the stream table, rejecting corrupt or inconsistent files.
- Corrected WebXR projection to use each eye's viewport dimensions instead of the full drawing buffer.
- Recreated terminated WebGL sorting workers on the next sort and discarded late sorting results after renderer disposal.

## [0.1.16] - 2026-09-03

### Changed

- Increased the default `SplatMesh.minRaycastOpacity` from `0.05` to `0.1`.
- Accepted only the ellipsoid entry intersection, so rays starting inside a Splat or entering before the near plane no longer select its exit surface.

### Fixed

- Updated scene world matrices before Splat renderer updates read camera, mesh, and edit transforms, including explicit `update()` calls made before rendering.

## [0.1.15] - 2026-09-01

### Changed

- Switched the default Splat material to front-face culling with matching quad winding.
- Raycast thin nonzero Splats as ellipsoids, reserving flat-disk intersection for an exact zero scale axis.

### Removed

- Removed the optional 2DGS rendering path and the `GaussianSplatRenderer.enable2DGS` option.

## [0.1.14] - 2026-08-31

### Added

- Added hover details to the Viewer JavaScript heap statistic.

### Changed

- Restored the default `GaussianSplatRenderer.minAlpha` to `0.5 / 255` to reduce visible Gaussian cutoff boundaries.

## [0.1.13] - 2026-08-31

### Added

- Added `tan`, `asin`, `atan`, and vector-aware `atan2(y, x)` operations to the post-decode expression API.

## [0.1.12] - 2026-08-31

### Changed

- Short-circuited arbitrary nested post-decode `when` expressions per worker block, routing only matching Splats through each AND/OR/NOT branch and compacting survivors before evaluating patch outputs.
- Reworked post-decode flow compilation with logical constant folding, iterative condition traversal, and reusable generation-based register maps, avoiding call-stack limits and repeated register-map allocation for deeply nested or shared condition graphs.
- Reduced post-decode condition-flow compilation scratch memory by allocating its traversal stack only for logical branches, storing only pending AND/OR continuations, and remapping emitted flow nodes directly without reachability or ordering passes.
- Enforced fixed 4096-instruction and 4096-flow-node post-decode limits, rejecting oversized programs instead of falling back to eager condition evaluation.
- Specialized post-decode unary, binary, ordered-comparison, and vector-construction block loops so opcode and vector-width dispatch no longer runs once per Splat.
- Reduced decode-worker setup and execution overhead with packed `Uint16Array` bytecode, stage-indexed register carry events, precomputed instruction and output-write plans, and field-major patch and spherical-harmonic writeback.

## [0.1.11] - 2026-08-30

### Changed

- Evaluated dynamic post-decode `when` guards before output-only expressions and compacted matching Splats within each worker block, skipping unnecessary attribute reads and arithmetic for rejected Splats.
- Pruned unused post-decode instructions, constants, and attributes during serialization, including folding constant `when` conditions.
- Reused post-decode temporary registers after their final use and allocated exact value widths, reducing worker scratch memory and increasing block sizes for long expression programs.
- Replaced recursive post-decode liveness traversal with an iterative worklist so maximum-length programs do not depend on the JavaScript call-stack limit.
- Avoided redundant `NaN` initialization before fully copying sort-center updates.

## [0.1.10] - 2026-08-29

### Changed

- Treated `streamLength` as an optional progress estimate for caller-provided streams instead of requiring it to match the decoded byte count exactly.
- Simplified byte-array and chunked-stream decoding without intermediate `ReadableStream` wrappers.

### Fixed

- Cancelled and released caller-provided stream readers when loading or worker decoding fails.

### Removed

- Removed the internal shared `workerPool` from the package entry-point exports.

## [0.1.9] - 2026-08-28

### Added

- Exported the shared `workerPool` from the package entry point.

## [0.1.8] - 2026-08-28

### Fixed

- Initialized the shared empty Splat texture with zero-valued pixel data so WebGL texture-array uploads no longer select an invalid pixel-unpack-buffer path.

## [0.1.7] - 2026-08-28

### Added

- Added read/write `GaussianSplatRenderer.transparent`, `depthTest`, and `depthWrite` properties for changing material behavior after construction.

## [0.1.6] - 2026-08-28

### Changed

- Reduced accumulator shader work by projecting quaternion vector parts directly during octahedral encoding and constructing packed SH scale factors from exact float exponent bits.
- Reduced rendering shader work by clipping ordinary Gaussian support to the configured alpha threshold, precomputing wide-kernel powers per vertex, and projecting covariance without intermediate matrices.

### Fixed

- Preserved wide-kernel semantic opacity when applying SDF opacity edits or mesh-wide opacity, including fully hiding meshes whose opacity is zero.

## [0.1.5] - 2026-08-27

### Added

- Added `Splats.getByteLength()` for current retained array storage.

## [0.1.4] - 2026-08-27

### Added

- Added `GaussianSplatRenderer.shrinkResources()` for synchronizing the current scene and shrinking renderer work resources to their current allocation tiers while preserving the current display until any replacement is ready.
- Added `setSplats()`, `pushSplats()`, and `removeSplats()` batch mutation APIs to `Splats` and `SplatMesh`, with optional SH0/1/2/3 input and aligned main, spherical-harmonic, and sort-center data.
- Added `postDecode`, a serializable per-Splat expression API for transforming logical position, scale, quaternion, opacity, alpha, color, and spherical harmonics inside the decode worker, with support for external attributes.

### Changed

- Changed the default `GaussianSplatRenderer.minAlpha` from `0.5 / 255` to `1 / 255`.
- Made the encoded Splat, sort-center, and SH array properties private.
- `Splats.getSplat()` now returns decoded spherical-harmonic coefficients by default; pass `false` to skip SH decoding.
- Replaced `Splats.reinitialize()` with a unified `initialize()` entry point, rejected conflicting initialization inputs, and isolated asynchronous initialization so superseded work cannot overwrite newer data.
- Made direct encoded-array initialization and the Splat record encoder internal implementation details; code-generated data now uses the managed `setSplats()` and `pushSplats()` APIs.
- Optimized `pushSplats()` and `setSplats()` with direct center-array views, common opacity and identity-quaternion fast paths, and no transient append-index or per-coefficient SH arrays, while preserving whole-batch validation.
- Optimized `removeSplats()` by compacting contiguous survivor ranges and using already sorted unique removal indices without temporary sets or sorting.
- Cleared mappings when pooled accumulators are disposed during resource cleanup, and released CPU ordering buffers when the renderer is disposed.
- Renamed the SDF blend modes to `MULTIPLY_RGBA`, `SET_RGBA`, and `ADD_RGBA`; all modes now modify only explicitly assigned color and opacity channels.
- Scaled idle decode-worker lifetime from three minutes at 64 MiB of peak WASM memory down to three seconds at 256 MiB, and preferred smaller idle workers for reuse so large workers can expire promptly.
- Generated contiguous raw sort centers during decoding and cached them in the sort worker; axial sorting now folds each mesh matrix into the view direction without materializing transformed centers, radial sorting creates transformed centers lazily, and switching modes replaces the worker and releases its previous WASM instance.
- Made the renderer's ordering texture internal and reused two transferable ordering buffers across depth sorts, avoiding per-sort allocations while keeping the texture's CPU-side data attached.

### Removed

- Removed the public `SplatSource` extension interface; `SplatMesh` now accepts only the built-in `Splats` data source.

## [0.1.3] - 2026-08-25

### Added

- Added the `SET_RGB` SDF RGBA blend mode, which replaces RGB while multiplying the existing alpha by the SDF opacity.

### Changed

- Reworked SPZ v4 decoding to process Zstandard streams incrementally with bounded buffers and to skip supported header-extension data.
- Passed logarithmic scales directly through the PLY/SPZ decode and generation pipelines, avoiding redundant exponential and logarithmic conversions.
- Deferred fetching each Splat's second texture record until its center passes view-frustum checks.
- Disposed idle decode workers after three seconds so completed loads do not retain the full worker pool.

### Fixed

- Treated `streamLength` as an exact byte count, rejecting invalid, truncated, or oversized streams before unsafe SPZ allocation.
- Validated SPZ point counts and packed renderer allocation sizes, with a default 2 GiB packed-model limit.

## [0.1.2] - 2026-08-25

### Changed

- Standardized source and accumulator records with alpha in the low float16 lane and special-kernel shape amount in the high float16 lane of the first record's final word.
- Updated TypeScript and Rust encoders to preserve raw source opacity through 1000 by storing its nonlinear LoD kernel encoding in the shape-amount lane and reconstructing the raw value for public reads.
- Removed the separate shape texture attachment and render-time texture fetch.
- Reused retired sort-center mesh IDs so Worker/WASM cache slots stay bounded by active scene churn rather than lifetime mesh count.

### Removed

- Removed `SplatAccumulator.getSplatShapeTexture()` now that generated shape data is carried by the main records.

## [0.1.1] - 2026-08-24

### Changed

- Standardized accumulator intermediates on the two-record representation, preserving camera-relative positions as 32-bit floats and color, alpha, and log-scale values as 16-bit floats.
- Kept enlarged SDF kernel shape independent from opacity and clamped generated opacity to the standard `[0, 1]` range.

### Removed

- Removed the `accumPackedSplats` option and the packed accumulator codec, shader path, and Viewer control.
- Removed the `focalDistance` and `apertureAngle` options together with the built-in depth-of-field shader path and Viewer controls.
- Removed the obsolete `LN_SCALE_MIN` and `LN_SCALE_MAX` exports that were only used by packed accumulator quantization.

## [0.1.0] - 2026-08-24

### Added

- Initial public release of the Three.js Gaussian Splatting renderer.

[Unreleased]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v2.0.1...HEAD
[2.0.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.11.1...v2.0.0
[1.11.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.11.0...v1.11.1
[1.11.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.10.3...v1.11.0
[1.10.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.10.2...v1.10.3
[1.10.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.10.1...v1.10.2
[1.10.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.10.0...v1.10.1
[1.10.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.9.0...v1.10.0
[1.9.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.8.1...v1.9.0
[1.8.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.6.2...v1.7.0
[1.6.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.5.4...v1.6.0
[1.5.4]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.5.3...v1.5.4
[1.5.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.5.2...v1.5.3
[1.5.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.5.1...v1.5.2
[1.5.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.4.3...v1.5.0
[1.4.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.3.2...v1.4.0
[1.3.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.8...v1.2.0
[1.1.8]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.7...v1.1.8
[1.1.7]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.6...v1.1.7
[1.1.6]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.5...v1.1.6
[1.1.5]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.0.4...v1.1.0
[1.0.4]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.16...v1.0.0
[0.1.16]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.15...v0.1.16
[0.1.15]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.14...v0.1.15
[0.1.14]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.13...v0.1.14
[0.1.13]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.12...v0.1.13
[0.1.12]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.11...v0.1.12
[0.1.11]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.10...v0.1.11
[0.1.10]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.9...v0.1.10
[0.1.9]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/compare/788ba378ac5e3b2358313f625c4c466edd8c6fc5...v0.1.1
[0.1.0]: https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/releases/tag/v0.1.0
