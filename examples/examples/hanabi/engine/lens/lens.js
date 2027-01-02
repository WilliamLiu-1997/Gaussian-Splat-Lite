import {
  Fn,
  dot,
  exp,
  floor,
  fract,
  length,
  mix,
  pow,
  sRGBTransferEOTF,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  HalfFloatType,
  NoBlending,
  NodeMaterial,
  QuadMesh,
  RenderTarget,
  Vector2,
  Vector3,
} from "three/webgpu";
import { duration, stageAspect } from "../../show/score.js";
import { createSmoke } from "../smoke.js";
import { bloomKernel } from "./bloom.js";
import { noiseTexture, smokeAxes, smokeDrift } from "./noise.js";

function pass(fragment) {
  const material = new NodeMaterial();
  material.depthWrite = false;
  material.depthTest = false;
  material.blending = NoBlending;
  material.fragmentNode = Fn(fragment)();
  return new QuadMesh(material);
}
// Every sample stays in the original linear, high dynamic range colour space
// until the final exposure curve. A six-level pyramid models wide lens scatter.
export function createLens(renderer, noiseData) {
  const plumes = createSmoke();
  const frames = Array.from(
    { length: 7 },
    (_, level) =>
      new RenderTarget(1, 1, {
        type: HalfFloatType,
        depthBuffer: level === 0,
        stencilBuffer: false,
      }),
  );
  const levels = frames.map((frame) => texture(frame.texture));
  const steps = frames.map(() => uniform(new Vector2(1, 1)));
  const aspect = uniform(1),
    clock = uniform(0),
    right = uniform(new Vector3()),
    up = uniform(new Vector3()),
    noise = texture(noiseTexture(noiseData));
  const tap = (i, p) => levels[i].sample(p).rgb;
  const down = frames.slice(1).map((_, i) =>
    pass(() => {
      const p = uv();
      const sum = vec3(0).toVar();
      for (const [x, y, weight] of bloomKernel(i + 1)) {
        const sample = tap(i, p.add(steps[i].mul(vec2(x, y))));
        sum.addAssign(sample.mul(weight));
      }
      return vec4(sum, 1);
    }),
  );
  // Cubic B-spline reconstruction. Four hardware-filtered samples blend
  // sixteen neighbours, with continuous derivatives across coarse texels.
  function smoothLight(i, p, plume = null) {
    const step = plume
      ? vec2(1 / plumes.texture.image.width, 1 / plumes.texture.image.height)
      : steps[i];
    const read = plume ? (at) => plume.sample(at) : (at) => tap(i, at);
    const f = fract(p.div(step).sub(0.5)).toVar();
    const c = f.oneMinus();
    const w0 = c.mul(c).mul(c).div(6).toVar();
    const w3 = f.mul(f).mul(f).div(6).toVar();
    const left = w0
      .add(2 / 3)
      .sub(f.mul(f))
      .add(w3.mul(3))
      .toVar();
    const right = left.oneMinus();
    const lo = p.sub(step.mul(f.add(w0.div(left)))).toVar();
    const hi = p.add(step.mul(c.add(w3.div(right)))).toVar();
    return mix(
      mix(read(lo), read(vec2(hi.x, lo.y)), right.x),
      mix(read(vec2(lo.x, hi.y)), read(hi), right.x),
      right.y,
    );
  }
  function cloud(coord, drift) {
    const p = coord.toVar();
    const sum = vec2(0).x.toVar();
    let amp = 0.51;
    for (let i = 0; i < 6; i++) {
      const advected = p.add(vec3(...drift[i]).mul(clock)).toVar();
      const coord = advected.xy.add(vec2(37, 17).mul(floor(advected.z)));
      const slices = noise.sample(coord.div(256)).rg.toVar();
      sum.addAssign(
        mix(slices.x, slices.y, smoothstep(0, 1, fract(advected.z))).mul(amp),
      );
      amp *= 0.545;
      p.assign(
        vec3(
          p.x.mul(1.68).sub(p.y.mul(1.14)),
          p.x.mul(1.14).add(p.y.mul(1.68)),
          p.z.mul(2.03),
        ),
      );
    }
    return sum;
  }
  const output = pass(() => {
    const p = uv();
    const light = tap(0, p);
    const near = tap(1, p).mul(0.53).add(tap(2, p).mul(0.47));
    const middle = smoothLight(3, p).mul(0.49).add(smoothLight(4, p).mul(0.51));
    const wide = smoothLight(5, p)
      .mul(0.52)
      .add(smoothLight(6, p).mul(0.48))
      .toVar();
    const height = p.y.oneMinus();
    const field = right
      .mul(p.x.sub(0.5).mul(aspect))
      .add(up.mul(height.sub(0.5)))
      .add(vec3(stageAspect * 0.5, 0.5, 0))
      .mul(vec3(8, 9.28, 8))
      .toVar();
    const w = cloud(field.mul(0.77), smokeDrift[0]);
    const n = cloud(
      field.mul(2.1).add(vec3(2.55, 1.55, 0).mul(w)),
      smokeDrift[1],
    );
    const haze = smoothstep(0.31, 0.88, n.mul(0.69).add(w.mul(0.31))).toVar();
    // The camera can orbit below or behind the display. Use the projected
    // smoke column itself to bound scattering, not a screen-space horizon.
    const plume = smoothLight(null, p, texture(plumes.texture)).toVar();
    const textureGain = haze
      .mul(haze)
      .mul(0.83)
      .add(haze.mul(0.35))
      .add(0.115)
      .toVar();
    const fog = dot(wide, vec3(0.3, 0.57, 0.13)).toVar();
    // Scatter grows more slowly than the source in overlapping salvos.
    const scatter = textureGain
      .mul(plume.a.mul(1.78).add(0.11))
      .div(fog.mul(1.65).add(1));
    const smoke = wide.mul(0.72).add(fog.mul(0.28)).mul(scatter);
    const residue = plume.rgb
      .mul(0.103)
      .add(vec3(0.0038, 0.0044, 0.0056).mul(plume.a))
      .mul(textureGain);
    const radiance = light
      .add(near.mul(0.48))
      .add(middle.mul(0.215))
      .add(wide.mul(0.107))
      .add(smoke.mul(1.65))
      .add(residue.mul(1.17));
    // Limit veiling glare in clusters without global exposure pumping.
    const exposed = exp(radiance.mul(-1.26).div(fog.mul(0.26).add(1)))
      .oneMinus()
      .max(0);
    const rgb = pow(exposed, vec3(0.59)).toVar();
    const sky = mix(
      vec3(0.024, 0.024, 0.047),
      vec3(0.005, 0.007, 0.022),
      height,
    );
    rgb.addAssign(sky.mul(rgb.oneMinus()));
    const vignette = dot(p.sub(0.5), p.sub(0.5)).mul(0.68).oneMinus();
    rgb.mulAssign(mix(vignette, 1, smoothstep(0, 0.6, length(rgb))));
    const grain = noise.sample(p.div(steps[0]).div(256)).r.sub(0.5).div(255);
    return vec4(sRGBTransferEOTF(rgb.add(grain)), 1);
  });
  return {
    smoke: plumes,
    resize(w, h) {
      aspect.value = w / h;
      frames.forEach((f, i) => {
        f.setSize(Math.max(1, w >> i), Math.max(1, h >> i));
        steps[i].value.set(1 / f.width, 1 / f.height);
      });
    },
    dispose() {
      for (const target of frames) target.dispose();
      for (const quad of [...down, output]) quad.material.dispose();
      noise.value.dispose();
      plumes.texture.dispose();
    },
    draw(scene, camera, time) {
      renderer.setRenderTarget(frames[0]);
      renderer.render(scene, camera);
      down.forEach((quad, i) => {
        renderer.setRenderTarget(frames[i + 1]);
        quad.render(renderer);
      });
      smokeAxes(camera, right.value, up.value);
      clock.value = (time % duration) / duration - 0.5;
      renderer.setRenderTarget(null);
      output.render(renderer);
    },
  };
}
