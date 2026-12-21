import {
  AddEquation,
  BackSide,
  CustomBlending,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  OneFactor,
  PlaneGeometry,
  RenderTarget,
} from "three";
import {
  Fn,
  If,
  abs,
  cos,
  exp,
  float,
  fract,
  instanceIndex,
  ivec2,
  mix,
  normalize,
  sin,
  smoothstep,
  texture,
  textureLoad,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, QuadMesh } from "three/webgpu";
import { canopyFlex, canopyMotion, leafAngle } from "./wind.js";

const sample = (tex, coord) => texture(tex, coord).level(0);
const bands = vec4(0.84, 2.48, 3.95, 5.38);
const SIZE = 1024;
export const shadowCeiling = 6.25;

// Wood and leaves keep separate halves of one map, so that a branch can
// take the shade of the leaves without the shade of its own casters.
const half = (at, side) =>
  vec2(
    at.x
      .clamp(0.5 / SIZE, 1 - 0.5 / SIZE)
      .mul(0.5)
      .add(side),
    at.y,
  );
export const target = (w, h, options) =>
  new RenderTarget(w, h, {
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    ...options,
  });
export function pass(fragment) {
  const m = new MeshBasicNodeMaterial();
  m.depthTest = m.depthWrite = m.toneMapped = false;
  m.fragmentNode = fragment;
  const q = new QuadMesh(m);
  q.frustumCulled = false;
  return q;
}

function shadowPass({ data, n, width }, sun, time, mapUV, span) {
  const tex = new DataTexture(data, 3 * width, data.length / (12 * width));
  tex.type = FloatType;
  tex.needsUpdate = true;
  const q = pass(null),
    m = q.material;
  Object.assign(m, {
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendEquation: AddEquation,
  });
  q.count = n;
  q.geometry = new PlaneGeometry(2, 2);
  m.side = BackSide;
  const vertex = Fn(() => {
    const i = instanceIndex;
    const at = ivec2(i.mod(width).mul(3), i.div(width));
    const entry = textureLoad(tex, at).toVar(),
      p = entry.xyz;
    const reach = p.xz.length().toVar();
    const flex = canopyFlex(reach, p.y);
    const { shift, gust, tip } = canopyMotion(p, time, reach, flex);
    const pos = p.add(shift).toVar(),
      r = abs(entry.w);
    const extent = r.mul(1.47).add(0.026).toVar();
    const tau = r.mul(28).clamp(0.14, 1).toVar();
    If(entry.w.greaterThan(0), () => {
      const off = textureLoad(tex, at.add(ivec2(1, 0))).xyz.toVar();
      const normal = normalize(textureLoad(tex, at.add(ivec2(2, 0))).xyz);
      const angle = leafAngle(p.sub(off), time, tip, gust);
      const sn = sin(angle),
        cs = cos(angle);
      const rot = (v) =>
        vec3(v.x.mul(cs).sub(v.y.mul(sn)), v.y.mul(cs).add(v.x.mul(sn)), v.z);
      // One compact, nearly opaque disc at the middle of the blade. A wider,
      // fainter one would close the gaps that let the sun through the crown.
      pos.addAssign(rot(off).mul(0.6).sub(off));
      const projected = abs(rot(normal).dot(sun)).mul(0.82).add(0.18);
      extent.assign(r.mul(0.4).add(0.006));
      tau.assign(projected.mul(0.85));
    });
    const spot = mapUV(pos).toVar();
    const edge = spot.sub(0.5).abs();
    tau.mulAssign(edge.x.max(edge.y).lessThan(0.5).select(1, 0));
    const coord = spot.add(uv().mul(2).sub(1).mul(extent).div(span));
    const half = entry.w.greaterThan(0).select(0.5, 0);
    return vec4(
      vec2(coord.x.mul(0.5).add(half), coord.y).mul(2).sub(1).mul(vec2(1, -1)),
      pos.y,
      tau,
    );
  })();
  const altitude = vertex.z.toVarying();
  const point = () => uv().mul(2).sub(1);
  m.vertexNode = Fn(() => vec4(vertex.xy, 0, 1))();
  const shade = vertex.w.toVarying();
  m.fragmentNode = Fn(() => {
    const f = float(1).sub(point().dot(point())).max(0);
    const layer = vec4(altitude).sub(bands).div(1.5).abs().oneMinus().max(0);
    return layer.div(layer.dot(vec4(1)).max(0.001)).mul(shade.mul(f).mul(f));
  })();
  return { q, tex };
}

// Four cumulative transmittances along each sunlight ray. Linear sampling
// softens leaf edges while the height interpolation prevents self-shadowing.
function cumulative(d) {
  return vec4(d.dot(vec4(1)), d.y.add(d.z).add(d.w), d.z.add(d.w), d.w);
}
function resolveShadow(depth) {
  return pass(
    Fn(() => {
      const at = vec2(fract(uv().x.mul(2)), uv().y).toVar();
      const blur = (side) => {
        // Each bilinear tap contributes 0.18 at the center and 0.07 at a neighbor.
        const tap = (x, y) =>
          sample(depth, half(at.add(vec2(x, y).mul(0.28 / SIZE)), side));
        return tap(1, 0)
          .add(tap(-1, 0))
          .add(tap(0, 1))
          .add(tap(0, -1))
          .mul(0.25);
      };
      const d = blur(0.5).toVar();
      If(uv().x.lessThan(0.5), () => {
        d.addAssign(blur(0));
      });
      // A clear border keeps clamp-to-edge sampling beyond the shadow map lit.
      const edge = at.sub(0.5).abs();
      const coverage = smoothstep(0.485, 0.5, edge.x.max(edge.y)).oneMinus();
      return exp(cumulative(d).mul(-3.5).mul(coverage));
    })(),
  );
}

// The left half holds the shade of every caster, the right that of the leaves.
// A receiver can read the shade `lift` layers higher, clear of the casters
// beside it, and blurred to mip `level`.
function visibility(lit, p, mapUV, { side = 0, lift = 0, level = 0 } = {}) {
  const levels = texture(lit, half(mapUV(p), side))
    .level(level)
    .toVar();
  const k = p.y.sub(0.39).div(1.48).add(lift).clamp(0, 3);
  const direct = levels.dot(
    vec4(k)
      .sub(vec4(0, 1, 2, 3))
      .abs()
      .oneMinus()
      .max(0),
  );
  return mix(direct, float(1), smoothstep(4.86, shadowCeiling, p.y));
}

// Shear each caster onto the ground plane along the sunlight. Centre the
// map halfway up the crown and widen it as the shadows lengthen.
export function createShadows(renderer, shadow, sun, time) {
  const slope = sun.xz.div(sun.y);
  const span = slope.abs().mul(6.4).add(9.4).max(16);
  const mapUV = (p) =>
    p.xz
      .sub(slope.mul(p.y.sub(3)))
      .div(span)
      .add(0.5);
  const depth = target(SIZE * 2, SIZE),
    lit = target(SIZE * 2, SIZE, {
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
    });
  const { q, tex } = shadowPass(shadow, sun, time, mapUV, span);
  const resolve = resolveShadow(depth.texture);
  return {
    visibility: (p, options) => visibility(lit.texture, p, mapUV, options),
    render() {
      renderer.setRenderTarget(depth);
      renderer.render(q, q.camera);
      renderer.setRenderTarget(lit);
      resolve.render(renderer);
    },
    dispose() {
      q.geometry.dispose();
      q.material.dispose();
      resolve.material.dispose();
      tex.dispose();
      depth.dispose();
      lit.dispose();
    },
  };
}
