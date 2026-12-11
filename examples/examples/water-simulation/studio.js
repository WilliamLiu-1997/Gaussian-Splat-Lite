import { Box3, Vector3 } from "three";
import {
  Fn,
  If,
  cameraPosition,
  float,
  hash,
  mix,
  normalGeometry,
  positionWorld,
  select,
  smoothstep,
  uint,
  vec2,
  vec3,
} from "three/tsl";
import { walls } from "./studioDressing.js";
import {
  inside,
  repeatedStrip,
  strip,
  windowColor,
  windowLight,
  wrap,
} from "./studioWindows.js";

const half = 12;
const ceiling = 9;
export const roomBounds = new Box3(
  new Vector3(-half, 0, -half),
  new Vector3(half, ceiling, half),
);
const sun = new Vector3(-0.78, 0.42, -0.46).normalize();
const sunNode = vec3(sun.x, sun.y, sun.z);

const sunlight = Fn(([point, width]) => {
  const west = point.x.add(half).div(-sun.x);
  const north = point.z.add(half).div(-sun.z);
  const distance = west.min(north);
  const hit = point.add(sunNode.mul(distance));
  const onWest = west.lessThan(north);
  const slope = select(
    onWest,
    vec2(sun.z, sun.y).div(-sun.x),
    vec2(-sun.x, sun.y).div(-sun.z),
  );
  // Penumbra grows with distance from the sash and the angular radius of the sun.
  const blur = width.add(distance.mul(0.0047));
  return windowLight(
    select(onWest, hit.z, hit.x.negate()),
    hit.y,
    vec2(blur),
    slope,
  );
}).setLayout({
  name: "studioSunlight",
  type: "float",
  inputs: [
    { name: "point", type: "vec3" },
    { name: "width", type: "float" },
  ],
});

const cellHash = (cell) =>
  hash(uint(cell.x.add(8192)).add(uint(cell.y.add(8192)).mul(16384)));

function floorColor(hit, sizes, surfaces) {
  const tile = 0.4;
  const xz = hit.xz;
  const lines = repeatedStrip(xz, tile, 0.006, sizes);
  const grout = lines.x.add(lines.y).sub(lines.x.mul(lines.y));
  const at = xz.div(tile);
  const seed = cellHash(at.floor());
  const shade = seed.mul(0.043).add(0.843);
  const grain = surfaces.stoneGrain(
    at.fract(),
    seed,
    sizes.x.max(sizes.y).div(tile),
  );
  const stone = vec3(0.0235, 0.0118, -0.0157).add(shade).mul(grain);

  const light = mix(
    vec3(0.84, 0.86, 0.88),
    vec3(1.16, 1.12, 1.05),
    sunlight(hit, sizes.x.min(sizes.y)),
  );
  const corner = float(half)
    .sub(xz.x.abs().max(xz.y.abs()))
    .div(0.8)
    .clamp(0, 1)
    .mul(0.25)
    .add(0.75);
  return mix(stone, vec3(0.667, 0.663, 0.643), grout)
    .mul(light)
    .mul(corner)
    .pow(2.2);
}

function wallFinish(u, v, sizes, surface) {
  const width = sizes.x.max(sizes.y);
  const plaster = vec3(0.79, 0.72, 0.62).mul(surface).toVar();
  const dado = inside(float(1.22).sub(v), sizes.y);
  const inset = float(0.48)
    .sub(wrap(u.add(0.6), 1.2).sub(0.6).abs())
    .min(float(0.38).sub(v.sub(0.68).abs()))
    .toVar();
  const joinery = vec3(0.21, 0.3, 0.247)
    .mul(surface.mul(0.23).add(0.77))
    .mul(
      inside(inset, width)
        .mul(-0.13)
        .add(1)
        .add(strip(inset.add(0.018), 0.012, width).mul(0.33))
        .sub(strip(inset.sub(0.014), 0.012, width).mul(0.25)),
    );
  plaster.assign(mix(plaster, joinery, dado));

  // Pilasters cast a soft contact shadow down one side of each bay.
  const bay = wrap(u.add(2.5), 5).sub(2.5);
  const shaft = inside(float(0.21).sub(bay.abs()), sizes.x);
  const capital = strip(v.sub(8.28), 0.19, sizes.y);
  const cap = inside(float(0.33).sub(bay.abs()), sizes.x).mul(capital);
  const reveal = strip(bay.sub(0.245), 0.045, sizes.x.add(0.028));
  plaster.mulAssign(reveal.mul(-0.18).add(1));
  const face = vec3(0.82, 0.75, 0.63)
    .mul(surface)
    .mul(
      strip(bay.add(0.175), 0.023, sizes.x)
        .mul(0.19)
        .add(1)
        .sub(strip(bay.sub(0.175), 0.025, sizes.x).mul(0.16)),
    );
  plaster.assign(mix(plaster, face, shaft.max(cap).mul(dado.oneMinus())));

  const wood = vec3(0.22, 0.24, 0.18);
  plaster.assign(mix(plaster, wood, inside(float(0.17).sub(v), sizes.y)));
  const trim = vec3(0.73, 0.67, 0.55).mul(surface);
  plaster.assign(mix(plaster, trim, strip(v.sub(1.24), 0.063, sizes.y)));
  plaster.mulAssign(
    strip(v.sub(1.16), 0.025, sizes.y)
      .mul(-0.31)
      .add(1)
      .add(strip(v.sub(1.295), 0.012, sizes.y).mul(0.23)),
  );
  plaster.assign(mix(plaster, trim, inside(v.sub(8.49), sizes.y)));
  plaster.mulAssign(
    strip(v.sub(8.51), 0.028, sizes.y)
      .mul(-0.32)
      .add(1)
      .add(strip(v.sub(8.63), 0.045, sizes.y).mul(0.21))
      .sub(strip(v.sub(8.77), 0.035, sizes.y).mul(0.23)),
  );
  return plaster;
}

function wallColor(d, hit, u, sizes, slope, spread, wall, surfaces) {
  const v = hit.y;
  const finish = surfaces.plaster(vec2(u, v), sizes);
  const side = smoothstep(0, 1.6, float(half).sub(u.abs()));
  const base = smoothstep(0, 0.85, v);
  const top = smoothstep(0, 1.45, float(ceiling).sub(v));
  const bounce = v.div(ceiling).oneMinus().mul(0.19).add(0.81);
  const shade = side
    .mul(0.22)
    .add(0.78)
    .mul(base.mul(0.16).add(0.84))
    .mul(top.mul(0.25).add(0.75))
    .mul(bounce);
  const light = vec3(0.97, 1.0, 1.045).mul(shade).mul(wall.light).toVar();
  if (!wall.windows)
    light.addAssign(
      vec3(0.95, 0.78, 0.55).mul(sunlight(hit, sizes.x.min(sizes.y))),
    );
  const color = wallFinish(u, v, sizes, finish).mul(light).toVar();
  wall.dressing?.(u, v, sizes.x.max(sizes.y), color, light);
  if (wall.windows) {
    windowColor(color, light, u, v, sizes, slope, surfaces.outdoors(d, spread));
  }
  return color;
}

function ceilingColor(d, xz, sizes, surfaces) {
  const local = wrap(xz.add(1.5), 3).sub(1.5);
  const near = float(1.31).sub(local.x.abs().max(local.y.abs()));
  const offset = d.xz.div(d.y.max(0.001)).mul(0.24);
  const panel = local.add(offset);
  const far = float(1.31).sub(panel.x.abs().max(panel.y.abs()));
  const w = sizes.x.max(sizes.y);
  const grain = surfaces.plaster(xz.add(offset), sizes);
  const oak = vec3(0.24, 0.153, 0.083).mul(grain);
  const border = strip(near.add(0.07), 0.022, w);
  const beam = oak.mul(border.mul(0.35).add(0.92));
  const cove = vec3(0.7, 0.595, 0.435)
    .mul(grain)
    .mul(
      strip(far.sub(0.075), 0.027, w)
        .mul(0.24)
        .add(0.8)
        .sub(strip(far.sub(0.15), 0.022, w).mul(0.22)),
    );
  const ceilingPanel = vec3(0.82, 0.77, 0.66)
    .mul(grain)
    .mul(smoothstep(0.16, 0.58, far).mul(0.22).add(0.78));
  const inset = mix(cove, ceilingPanel, inside(far.sub(0.19), w));
  const color = mix(
    beam,
    mix(oak.mul(0.67), inset, inside(far, w)),
    inside(near, w),
  );
  const toWall = float(half).sub(xz.x.abs().max(xz.y.abs()));
  const daylight = smoothstep(0, 2.3, toWall).mul(0.13).add(0.65);
  const radius = xz.abs().sub(4.5).length();
  const bezel = inside(float(0.34).sub(radius), w);
  const brass = vec3(0.43, 0.28, 0.128).mul(
    strip(radius.sub(0.31), 0.016, w).mul(0.55).add(0.65),
  );
  const globe = vec3(1.75, 1.37, 0.89).mul(
    radius.div(0.27).pow2().mul(-0.35).add(1),
  );
  return mix(
    mix(color.mul(daylight), brass, bezel),
    globe,
    inside(float(0.265).sub(radius), w),
  );
}

export function studioColor(surfaces) {
  return Fn(() => {
    const hit = positionWorld;
    const ray = hit.sub(cameraPosition).toVar();
    const d = ray.normalize().toVar();
    const spread = d.fwidth().length().mul(0.7).toVar();
    const width = ray.length().mul(spread).max(1e-3).toVar();
    const footprint = (slope) => slope.mul(slope).add(1).sqrt().mul(width);
    const color = vec3(0).toVar();

    const paintWall = (wall, u, slope) => {
      color.assign(
        wallColor(d, hit, u, footprint(slope), slope, spread, wall, surfaces),
      );
    };

    If(normalGeometry.y.abs().greaterThan(0.5), () => {
      const sizes = footprint(d.xz.div(d.y.abs().max(1e-4))).toVar();
      If(normalGeometry.y.lessThan(0), () => {
        color.assign(floorColor(hit, sizes, surfaces));
      }).Else(() => {
        color.assign(ceilingColor(d, hit.xz, sizes, surfaces));
      });
    })
      .ElseIf(normalGeometry.x.abs().greaterThan(0.5), () => {
        const slope = d.zy.div(d.x.abs().max(1e-4)).toVar();
        If(normalGeometry.x.lessThan(0), () => {
          paintWall(walls.west, hit.z, slope);
        }).Else(() => {
          paintWall(walls.east, hit.z.negate(), slope);
        });
      })
      .Else(() => {
        const slope = vec2(d.x.negate(), d.y).div(d.z.abs().max(1e-4)).toVar();
        If(normalGeometry.z.lessThan(0), () => {
          paintWall(walls.north, hit.x.negate(), slope);
        }).Else(() => {
          paintWall(walls.south, hit.x, slope);
        });
      });
    return color;
  })();
}
