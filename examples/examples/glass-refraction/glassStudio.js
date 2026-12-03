import {
  CanvasTexture,
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
} from "three";

export function createStudioEnvironment(panorama) {
  const { width, height } = panorama;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.translate(0, height);
  ctx.scale(1, -1);
  ctx.drawImage(panorama, 0, 0);
  const backdrop = ctx.getImageData(0, 0, width, height).data;
  const linear = Float32Array.from({ length: 256 }, (_, i) => {
    const srgb = i / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  const pixels = new Uint16Array(width * height * 4);
  const half = DataUtils.toHalfFloat;

  for (let i = 0; i < pixels.length; i += 4) {
    const red = linear[backdrop[i]];
    const green = linear[backdrop[i + 1]];
    const blue = linear[backdrop[i + 2]];
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    // Expand sunlit texels into the radiance range needed for glass reflections.
    const highlight = MathUtils.smoothstep(luminance, 0.62, 1);
    const gain = 0.78 + 6.5 * highlight * highlight;
    pixels[i] = half(red * gain);
    pixels[i + 1] = half(green * gain);
    pixels[i + 2] = half(blue * gain);
    pixels[i + 3] = half(1);
  }

  const map = new DataTexture(pixels, width, height, RGBAFormat, HalfFloatType);
  map.mapping = EquirectangularReflectionMapping;
  map.colorSpace = LinearSRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function createFloorShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  const shade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  shade.addColorStop(0, "rgba(0, 0, 0, 0.75)");
  shade.addColorStop(0.5, "rgba(0, 0, 0, 0.35)");
  shade.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = shade;
  context.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(
    new PlaneGeometry(3.8, 3),
    new MeshBasicMaterial({
      map: new CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.22, -1.05, -0.16);
  shadow.renderOrder = -1;
  shadow.raycast = () => {};
  return shadow;
}
