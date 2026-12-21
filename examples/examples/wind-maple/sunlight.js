import { HalfFloatType, LinearSRGBColorSpace, Vector3 } from "three";
import {
  Fn,
  If,
  colorSpaceToWorking,
  exp,
  float,
  floor,
  fract,
  log,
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
import { createShadows, pass, shadowCeiling, target } from "./shadows.js";

const sample = (tex, coord) => texture(tex, coord).level(0);
const mistFloor = -1.34;

function layerDensity(y) {
  return smoothstep(mistFloor, 0.06, y).div(y.max(0).mul(0.36).add(1).pow(2));
}

// Integrate four blocks of six-metre rays. Each channel stores one more
// prefix integral, giving 16 depth slices with no temporal history.
export function createSunlight(renderer, shadow) {
  const sun = uniform(new Vector3()),
    time = uniform(1.2);
  const shadows = createShadows(renderer, shadow, sun, time);
  const W = 192,
    H = 176;
  const [blocks, column, volume] = [0, 1, 2].map(() =>
    target(W * 2, H * 2, { type: HalfFloatType }),
  );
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

  const shadowLoss = Fn(([p, depth]) => {
    const vis = shadows.visibility(p, { level: 1.5 });
    const trans = float(1).div(depth.mul(0.057).add(1));
    return vis.oneMinus().mul(layerDensity(p.y)).mul(trans);
  }).setLayout({
    name: "mapleShadowLoss",
    type: "float",
    inputs: [
      { name: "p", type: "vec3" },
      { name: "depth", type: "float" },
    ],
  });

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
      const y0 = origin.y.add(ray.y.mul(start));
      const y1 = y0.add(ray.y.mul(6));
      const prefix = vec4(0).toVar();
      // Outside this band the mist is absent or fully lit.
      If(
        y0
          .max(y1)
          .greaterThan(mistFloor)
          .and(y0.min(y1).lessThan(shadowCeiling)),
        () => {
          const x = origin.add(ray.mul(start.add(0.09375))).toVar();
          const sum = float(0).toVar();
          for (let j = 0; j < 32; j++) {
            sum.addAssign(shadowLoss(x, start.add((j + 0.5) * 0.1875)));
            if (j % 8 === 7) prefix.element(j >> 3).assign(sum.mul(1 / 32));
            x.addAssign(ray.mul(0.1875));
          }
        },
      );
      return prefix;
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
        If(block.greaterThan(j), () => {
          integral.addAssign(sample(blocks.texture, atlas(at, float(j))).w);
        });
      }
      return integral.mul(0.75);
    })(),
  );
  // Lift each shaft over the mean shade around it, scale by scale, keeping
  // the clear-sky reference fixed. The gaps between boughs gain as much as
  // the fine shafts, so the pattern keeps the irregular spacing of the
  // canopy. Bound taps to their own slice.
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
      for (const sign of [-1, 1]) {
        core.addAssign(tap(stride.mul(1.45 * sign)).mul(0.2));
        core.addAssign(tap(stride.mul(3.1 * sign)).mul(0.1));
      }
      const detail = vec4(0).toVar();
      let fine = core.add(0.02);
      for (const [across, along, gain] of [
        [2.2, 1.2, 6],
        [5.5, 2.2, 7],
        [13, 3.4, 4],
      ]) {
        const wide = vec4(0.02).toVar();
        for (const sign of [-1, 1])
          for (const [x, y] of [
            [across, along],
            [across * 0.55, along * -1.7],
          ])
            wide.addAssign(
              tap(side.mul(x * sign).add(stride.mul(y * sign))).mul(0.25),
            );
        detail.addAssign(log(fine.div(wide)).mul(gain));
        fine = wide;
      }
      return center.mul(exp(detail.clamp(-1.4, 1.1)));
    })(),
  );
  function radiance(v) {
    const ray = normalize(v).toVar();
    const z = ray.dot(front).max(0.001);
    const ndc = vec2(ray.dot(right).div(aspect), ray.dot(up)).div(z.mul(lens));
    const coord = grid(ndc.mul(0.5).add(0.5)).toVar();
    const k = v.length().div(1.5).min(16).toVar();
    // Four consecutive depths share one texel. Only the first interval
    // in each later block needs the previous block's final depth.
    const interval = floor(k).min(15);
    const block = floor(interval.div(4));
    const i = interval.mod(4);
    const depths = sample(volume.texture, atlas(coord, block)).toVar();
    const lower = depths
      .element(i.sub(1).max(0).toInt())
      .mul(interval.min(1))
      .toVar();
    If(i.equal(0).and(block.greaterThan(0)), () => {
      lower.assign(sample(volume.texture, atlas(coord, block.sub(1))).w);
    });
    // The texture stores the sun lost to branches, integrated along
    // the view ray. The unshadowed reference uses the same height fog.
    const loss = mix(lower, depths.element(i.toInt()), k.sub(interval)).mul(8);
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
  function surface(p, c, q, scale, material, stem) {
    const wood = material.greaterThan(0.9).and(material.lessThan(0.99));
    const leaf = material
      .greaterThan(0.78)
      .and(material.lessThan(0.86))
      .or(material.greaterThan(0.375).and(material.lessThan(0.57)));
    // Wood takes the shade of the leaves alone. A leaf takes shade blurred
    // to the size of its shoot, which hides its own caster. Elsewhere the
    // sun flecks soften with the distance below the crown.
    const light = shadows
      .visibility(vec3(p.x, p.y.sub(stem), p.z).add(sun.mul(0.178)), {
        side: wood.select(0.5, 0),
        lift: wood.select(0.4, leaf.select(0.25, 0)),
        level: leaf.select(2.5, float(1.2).sub(p.y.mul(0.35)).max(0)),
      })
      .toVar();
    const low = smoothstep(0.4, 1.5, p.y).oneMinus();
    const gain = light
      .mul(low.mul(0.509).add(0.246))
      .sub(low.mul(0.394).add(0.117))
      .toVar();
    const sheen = float(0).toVar();
    const bark = material
      .greaterThan(0.9)
      .and(material.lessThan(0.917))
      .or(material.greaterThan(0.94).and(material.lessThan(0.96)));
    If(leaf.or(bark), () => {
      const n = vec3(
        q.x.mul(q.z).add(q.w.mul(q.y)).mul(2),
        q.y.mul(q.z).sub(q.w.mul(q.x)).mul(2),
        q.x.mul(q.x).add(q.y.mul(q.y)).mul(-2).add(1),
      ).toVar();
      const facing = n.dot(sun).toVar();
      const exposed = light.add(0.45);
      If(leaf, () => {
        // A blade is lit on one face and seen from either. Facing the
        // viewer it reflects the sun. From behind it glows with the light
        // that passes through, most of all when the eye looks into the sun.
        const eye = normalize(origin.sub(p)).toVar();
        const turned = n.dot(eye).toVar();
        const side = facing.mul(turned).div(turned.abs().add(0.1)).toVar();
        const into = eye.dot(sun).negate().max(0);
        const through = side
          .negate()
          .max(0)
          .mul(into.mul(into).mul(0.9).add(0.8))
          .mul(light.mul(0.7).add(0.3))
          .toVar();
        const diffuse = facing.abs().mul(0.57).add(through.mul(0.3)).add(0.67);
        gain.assign(diffuse.mul(exposed).sub(1));
        const grey = c.rgb.dot(vec3(0.3, 0.6, 0.1));
        c.rgb.assign(c.rgb.sub(grey).mul(through.mul(0.28).add(1)).add(grey));
        c.g.addAssign(light.mul(light).mul(0.06));
        const gloss = n
          .dot(normalize(sun.add(eye)))
          .abs()
          .pow(24);
        sheen.assign(gloss.mul(side.max(0)).mul(light).mul(0.3));
      }).Else(() => {
        const lit = facing.max(0);
        gain.assign(lit.mul(light.mul(1.9).add(0.25)).sub(0.5));
      });
    }).ElseIf(scale.x.lessThan(scale.y), () => {
      const n = vec3(
        q.y.mul(q.y).add(q.z.mul(q.z)).mul(-2).add(1),
        q.x.mul(q.y).add(q.w.mul(q.z)).mul(2),
        q.x.mul(q.z).sub(q.w.mul(q.y)).mul(2),
      );
      gain.addAssign(n.dot(sun).max(0).sub(0.45).mul(light).mul(0.54));
    });
    c.rgb.mulAssign(vec3(1).add(vec3(1, 0.89, 0.69).mul(gain)));
    c.rgb.addAssign(vec3(1, 0.95, 0.84).mul(sheen));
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
