import { LinearSRGBColorSpace, Vector3 } from "three";
import {
  Fn,
  If,
  colorSpaceToWorking,
  exp,
  float,
  floor,
  fract,
  mix,
  normalize,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  workingToColorSpace,
} from "three/tsl";
import { createShadows, pass, target } from "./shadows.js";

const sample = (tex, coord) => texture(tex, coord).level(0);
// Share the soft lower boundary of the mist between both integrals.
function layerDensity(y) {
  return smoothstep(-1.34, 0.06, y).div(y.max(0).mul(0.36).add(1).pow(2));
}

// Integrate four blocks of six-metre rays. Each channel stores one more
// prefix integral, giving 16 depth slices with no temporal history.
export function createSunlight(renderer, shadow) {
  const sun = uniform(new Vector3()),
    time = uniform(1.2);
  const shadows = createShadows(renderer, shadow, sun, time);
  const W = 192,
    H = 176;
  const blocks = target(W * 2, H * 2),
    column = target(W * 2, H * 2),
    volume = target(W * 2, H * 2);
  const origin = uniform(new Vector3()),
    right = uniform(new Vector3()),
    up = uniform(new Vector3()),
    front = uniform(new Vector3());
  const lens = uniform(1),
    aspect = uniform(1);
  const grid = (p) =>
    p.clamp(vec2(0.5 / W, 0.5 / H), vec2(1 - 0.5 / W, 1 - 0.5 / H));
  const atlas = (coord, block) =>
    coord.add(vec2(block.mod(2), floor(block.div(2)))).mul(0.5);
  const march = pass(
    Fn(() => {
      const xy = uv().mul(2),
        tile = floor(xy);
      const block = tile.x.add(tile.y.mul(2));
      const ndc = fract(xy).mul(2).sub(1);
      const ray = normalize(
        front
          .add(right.mul(ndc.x.mul(lens).mul(aspect)))
          .add(up.mul(ndc.y.mul(lens))),
      ).toVar();
      const start = block.mul(6);
      const x = origin.add(ray.mul(start.add(0.09375))).toVar();
      const sum = float(0).toVar(),
        prefix = [];
      for (let j = 0; j < 32; j++) {
        // Every unoccluded sample sees the sun. A branch attenuates only
        // the direct term behind it. Optical depth grows towards the ground.
        const vis = shadows.visibility(x);
        const rho = layerDensity(x.y);
        const trans = float(1).div(
          start
            .add((j + 0.5) * 0.1875)
            .mul(0.057)
            .add(1),
        );
        sum.addAssign(vis.oneMinus().mul(rho).mul(trans));
        if (j % 8 === 7) prefix.push(sum.mul(1 / 32).toVar());
        x.addAssign(ray.mul(0.1875));
      }
      return vec4(...prefix);
    })(),
  );
  const scan = pass(
    Fn(() => {
      const xy = uv().mul(2),
        tile = floor(xy),
        at = fract(xy);
      const block = tile.x.add(tile.y.mul(2));
      const integral = sample(blocks.texture, uv()).toVar();
      for (let j = 0; j < 3; j++) {
        const f = sample(blocks.texture, atlas(at, float(j))).w;
        integral.addAssign(f.mul(block.greaterThan(j).select(1, 0)));
      }
      return integral.mul(0.75);
    })(),
  );
  // Enhance fine differences in integrated shadow length, keeping the
  // clear-sky reference fixed. Bound taps to their own slice.
  const contrast = pass(
    Fn(() => {
      const xy = uv().mul(2),
        tile = floor(xy),
        at = fract(xy);
      // Work in angular coordinates, with the projected sun as the
      // vanishing point. Smooth along shafts, measure contrast across them.
      const sunDir = sun;
      const plane = vec2(sunDir.dot(right).div(aspect), sunDir.dot(up)).div(
        lens,
      );
      const axis = plane
        .sub(at.mul(2).sub(1).mul(sunDir.dot(front)))
        .mul(vec2(W, H));
      const dir = axis.div(axis.length().max(1));
      const stride = dir.div(vec2(W, H));
      const side = vec2(dir.y.negate(), dir.x).div(vec2(W, H));
      const tap = (offset) =>
        sample(column.texture, grid(at.add(offset)).add(tile).mul(0.5));
      const center = sample(column.texture, uv()).toVar();
      const core = center.mul(0.4).toVar();
      const mean = vec4(0).toVar();
      for (const sign of [-1, 1]) {
        core.addAssign(tap(stride.mul(1.45 * sign)).mul(0.2));
        core.addAssign(tap(stride.mul(3.1 * sign)).mul(0.1));
        for (const [x, y] of [
          [2.6, 1.5],
          [5, -1.3],
          [7.5, 2.6],
          [10, -2.1],
        ])
          mean.addAssign(
            tap(side.mul(x * sign).add(stride.mul(y * sign))).mul(0.125),
          );
      }
      const delta = core.sub(mean);
      return center.add(delta.mul(7.8)).max(0).min(center.mul(2.25));
    })(),
  );
  function radiance(v) {
    const ray = normalize(v).toVar();
    const z = ray.dot(front).max(0.001);
    const ndc = vec2(ray.dot(right).div(aspect), ray.dot(up)).div(z.mul(lens));
    const coord = grid(ndc.mul(0.5).add(0.5)).toVar();
    const k = v.length().div(1.5).min(16).toVar();
    function read(idx) {
      const b = idx.sub(1).max(0);
      const f = sample(volume.texture, atlas(coord, floor(b.div(4))));
      return f.element(b.mod(4).toInt()).mul(idx.min(1));
    }
    const a = floor(k);
    // The texture stores the sun lost to branches, integrated along
    // the view ray. The unshadowed reference uses the same height fog.
    const loss = mix(read(a), read(a.add(1).min(16)), fract(k)).mul(8);
    const span = k.mul(1.5);
    const slope = ray.y.mul(span);
    const heightAt = (f) => origin.y.add(slope.mul(f));
    const layer = (f) =>
      layerDensity(heightAt(f)).div(span.mul(0.057 * f).add(1));
    const path = span.mul(layer(0).add(layer(0.5).mul(4)).add(layer(1))).div(6);
    // Keep full sun at zero occlusion. Concentrate contrast in the
    // partially shaded air between neighbouring branches.
    const scatter = exp(path.mul(-0.137)).oneMinus().mul(0.334);
    const depth = loss.div(path.add(1.45)).mul(4.6).toVar();
    const shadow = float(1).div(depth.mul(depth).mul(depth).add(1));
    const light = scatter.mul(shadow);
    const cosine = ray.dot(sun).max(0);
    const phase = cosine.mul(cosine).mul(1.32).add(0.94);
    const source = light.mul(0.89).mul(phase);
    const direct = source.div(source.mul(1.37).add(1));
    // The diffuse sky remains visible even in full shade. Only remove
    // the solar fraction of the mist, never the underlying surface.
    const shade = shadow.oneMinus().mul(scatter).mul(1.19);
    return vec2(direct, shade);
  }
  function composite(rgb, mist, light) {
    const ambient = rgb
      .sub(vec3(0.616, 0.596, 0.516).mul(mist).mul(light.y))
      .toVar();
    return ambient.add(
      vec3(1, 0.883, 0.682).sub(ambient.mul(0.73)).mul(light.x),
    );
  }
  const passes = [
    [blocks, march],
    [column, scan],
    [volume, contrast],
  ];
  function update(camera, t, direction) {
    time.value = t;
    sun.value.copy(direction);
    origin.value.copy(camera.position);
    right.value.setFromMatrixColumn(camera.matrixWorld, 0);
    up.value.setFromMatrixColumn(camera.matrixWorld, 1);
    front.value.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    aspect.value = camera.aspect;
    lens.value = Math.tan((camera.fov * Math.PI) / 360);
    const old = renderer.getRenderTarget();
    try {
      shadows.render();
      for (const [rt, quad] of passes) {
        renderer.setRenderTarget(rt);
        quad.render(renderer);
      }
    } finally {
      renderer.setRenderTarget(old);
    }
  }

  // Local +Z follows the relief of the bark and the leaf plane. Ground
  // and rock splats instead have their shortest axis along local +X.
  function surface(p, c, q, scale, material) {
    const light = shadows.visibility(p.add(sun.mul(0.178))).toVar();
    const low = smoothstep(0.4, 1.5, p.y).oneMinus();
    const gain = light
      .mul(low.mul(0.509).add(0.246))
      .sub(low.mul(0.394).add(0.117))
      .toVar();
    const leaf = material.greaterThan(0.78).and(material.lessThan(0.86));
    const bark = material
      .greaterThan(0.9)
      .and(material.lessThan(0.917))
      .or(material.greaterThan(0.94).and(material.lessThan(0.96)));
    If(leaf.or(bark), () => {
      const n = vec3(
        q.x.mul(q.z).add(q.w.mul(q.y)).mul(2),
        q.y.mul(q.z).sub(q.w.mul(q.x)).mul(2),
        q.x.mul(q.x).add(q.y.mul(q.y)).mul(-2).add(1),
      );
      const facing = n.dot(sun);
      const diffuse = leaf.select(
        facing.abs().mul(0.57).add(0.67),
        facing.max(0).mul(0.85).add(0.69),
      );
      const exposed = light.mul(0.84).add(0.55);
      gain.assign(diffuse.mul(exposed).sub(1));
      // Amber transmission through the sunlit parts of the crown.
      c.g.addAssign(leaf.select(light.mul(light).mul(0.06), 0));
    }).ElseIf(scale.x.lessThan(scale.y), () => {
      const n = vec3(
        q.y.mul(q.y).add(q.z.mul(q.z)).mul(-2).add(1),
        q.x.mul(q.y).add(q.w.mul(q.z)).mul(2),
        q.x.mul(q.z).sub(q.w.mul(q.y)).mul(2),
      );
      gain.addAssign(n.dot(sun).max(0).sub(0.45).mul(light).mul(0.54));
    });
    c.rgb.mulAssign(vec3(1).add(vec3(1, 0.89, 0.69).mul(gain)));
  }
  function air(p, c, mist) {
    const l = radiance(p.sub(origin)).toVar();
    c.rgb.assign(composite(c.rgb, mist, l));
  }
  function sky(ray, base) {
    return Fn(() => {
      const light = radiance(ray.mul(25))
        .mul(smoothstep(0.11, 0.55, ray.y).mul(-0.85).add(1))
        .toVar();
      // Use angular separation in world space. Camera translation only
      // affects the distant trees, never the position of the solar disk.
      const r2 = ray.sub(sun).lengthSq().toVar();
      const disk = smoothstep(0.000012, 0.000036, r2).oneMinus();
      const halo = float(0.000167)
        .div(r2.add(0.00028))
        .add(exp(r2.mul(-32)).mul(0.224))
        .add(exp(r2.mul(-5)).mul(0.116));
      const rgb = composite(base.rgb, base.a, light).max(0);
      const bg = workingToColorSpace(vec4(rgb, 1), LinearSRGBColorSpace).rgb;
      const solar = vec3(1, 0.877, 0.694).mul(halo.add(disk));
      return colorSpaceToWorking(vec4(bg.add(solar), 1), LinearSRGBColorSpace);
    })();
  }
  const dust = (p) =>
    shadows
      .visibility(p)
      .mul(1.14)
      .add(0.09)
      .mul(smoothstep(2.6, 5.6, p.y).mul(-0.82).add(1));
  return {
    origin,
    sun,
    update,
    air,
    sky,
    surface,
    dust,
    dispose() {
      shadows.dispose();
      for (const [rt, quad] of passes) {
        rt.dispose();
        quad.material.dispose();
      }
    },
  };
}
