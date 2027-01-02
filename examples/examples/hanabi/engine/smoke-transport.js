import { Vector4 } from "three";
import { If, dot } from "three/tsl";

// The cumulative line integral through a unit (1-r²)² billow. A star
// inside a cloud only sees the portion between itself and the observer.
export function chord(u) {
  if (u <= -1) return 0;
  if (u >= 1) return 1;
  return 0.5 + (u * (15 + u * u * (3 * u * u - 10))) / 16;
}

export const extinction = 0.21;

// A second-order fit in shell space, sampled before projection so the
// attenuation follows individual stars as the eye moves through a cloud.
// Coordinates remain in metres until the polynomial is evaluated.
export function smokeAttenuation({
  index,
  pool,
  power,
  pos,
  metres,
  origin,
  smokeCurve,
  smokeLinear,
}) {
  If(index.lessThan(pool.add(3)).and(power.greaterThan(0)), () => {
    const point = pos
      .mul(metres)
      .sub(origin.xyz)
      .mul(smokeCurve.w)
      .clamp(-1.25, 1.25);
    const obscured = dot(
      point,
      smokeLinear.xyz.add(point.mul(smokeCurve.xyz)),
    ).add(smokeLinear.w);
    power.mulAssign(obscured.clamp(0, 0.48).oneMinus());
  });
}

export function createTransport() {
  const puffs = [];
  const linear = new Vector4(),
    curve = new Vector4();
  let count = 0,
    eye;
  function reset(camera) {
    count = 0;
    eye = camera.position;
  }
  function add(x, y, z, radius, mass, source) {
    puffs[count] ??= {};
    const p = puffs[count++];
    p.x = x - eye.x;
    p.y = y - eye.y;
    p.z = z - eye.z;
    p.r2 = radius * radius;
    p.radius = radius;
    p.outside = p.x * p.x + p.y * p.y + p.z * p.z - p.r2;
    p.mass = mass;
    p.source = source;
  }
  function absorbed(x, y, z, source) {
    const dx = x - eye.x,
      dy = y - eye.y,
      dz = z - eye.z;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (length < 0.001) return 0;
    const u = dx / length,
      v = dy / length,
      w = dz / length;
    let column = 0;
    for (let i = 0; i < count; i++) {
      const p = puffs[i];
      const along = u * p.x + v * p.y + w * p.z;
      const h2 = along * along - p.outside;
      if (h2 <= 0 || (along <= 0 && p.outside >= 0)) continue;
      const h = Math.sqrt(h2);
      if (along - h >= length) continue;
      const span = chord((length - along) / h) - chord(-along / h);
      const factor = h2 / p.r2;
      // The shell's own burning rim surrounds a partially hollow centre.
      column +=
        span *
        factor *
        factor *
        (h / p.radius) *
        p.mass *
        (source === p.source ? 0.45 : 1);
    }
    return 1 - Math.exp(-extinction * column);
  }
  function apply(mesh, e) {
    if (e.pattern.ground) return;
    const { x, y, z } = e;
    const d = e.r * 0.83;
    const c = absorbed(x, y, z, e);
    const xp = absorbed(x + d, y, z, e),
      xm = absorbed(x - d, y, z, e);
    const yp = absorbed(x, y + d, z, e),
      ym = absorbed(x, y - d, z, e);
    const zp = absorbed(x, y, z + d, e),
      zm = absorbed(x, y, z - d, e);
    mesh.setParameter(
      "smokeLinear",
      linear.set((xp - xm) / 2, (yp - ym) / 2, (zp - zm) / 2, c),
    );
    mesh.setParameter(
      "smokeCurve",
      curve.set((xp + xm) / 2 - c, (yp + ym) / 2 - c, (zp + zm) / 2 - c, 1 / d),
    );
  }
  return { reset, add, absorbed, apply };
}
