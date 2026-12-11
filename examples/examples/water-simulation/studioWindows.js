import { atan, float, mix, select, smoothstep, vec2, vec3 } from "three/tsl";

export const inside = (distance, width) =>
  smoothstep(width.negate(), width, distance);
export const wrap = (value, period) =>
  value.sub(value.div(period).floor().mul(period));

export function strip(offset, radius, width) {
  const lo = offset.sub(width).clamp(-radius, radius);
  const hi = offset.add(width).clamp(-radius, radius);
  return hi.sub(lo).div(width.mul(2));
}

export function repeatedStrip(value, period, radius, width) {
  const area = (end) => {
    const at = end.add(radius).div(period);
    return at
      .floor()
      .mul(2 * radius)
      .add(
        at
          .fract()
          .mul(period)
          .min(2 * radius),
      );
  };
  return area(value.add(width))
    .sub(area(value.sub(width)))
    .div(width.mul(2))
    .clamp(0, 1);
}

function arch(at, w) {
  const curve = vec2(at.x, at.y.sub(5.6).max(0)).toVar();
  const radius = curve.length();
  const side = float(1.2).sub(radius);
  const sill = at.y.sub(0.9);
  const edge = side.min(sill).toVar();
  const width = select(
    sill.lessThan(side),
    w.y,
    curve.mul(w).length().div(radius.max(0.001)),
  ).max(0.003);
  return { edge, width, sill, curve, radius };
}

function windowAt(u, v, sizes, slope) {
  const w = vec2(sizes).max(0.003);
  const at = vec2(wrap(u, 5).sub(2.5), v).toVar();
  const end = inside(float(9.8).sub(u.abs()), w.x);
  const front = arch(at, w);
  // The sash sits behind a 34 cm masonry reveal. Keep the far intersection
  // in this bay even when looking almost parallel to the wall.
  const pane = at.add(slope.mul(0.34)).toVar();
  const back = arch(pane, w);
  const opening = inside(front.edge, front.width).mul(end);
  const sash = inside(back.edge.sub(0.065), back.width);
  const y = pane.y.sub(5.6);
  const lower = repeatedStrip(pane.y.sub(0.9), 0.94, 0.023, w.y).max(
    strip(pane.x.abs().sub(0.4), 0.024, w.x),
  );
  const diagonal = pane.x.abs().sub(y).mul(Math.SQRT1_2);
  const fan = strip(diagonal, 0.023, w.x.add(w.y).mul(Math.SQRT1_2))
    .max(strip(pane.x, 0.023, w.x))
    .max(strip(back.radius.sub(0.34), 0.024, back.width));
  const bars = mix(lower, fan, inside(y, w.y)).max(strip(y, 0.055, w.y));
  return { at, front, back, end, opening, sash, bars };
}

export function windowLight(u, v, sizes, slope) {
  const { opening, sash, bars } = windowAt(u, v, sizes, slope);
  return opening.mul(sash).mul(bars.oneMinus());
}

export function windowColor(color, light, u, v, sizes, slope, outside) {
  const { at, front, back, end, opening, sash, bars } = windowAt(
    u,
    v,
    sizes,
    slope,
  );
  const { edge, width } = front;
  const stone = vec3(0.74, 0.66, 0.52).mul(light);
  const casing = inside(edge.add(0.24), width).mul(end);
  const angle = atan(front.curve.x, front.curve.y.max(0.001));
  const joints = select(
    v.greaterThan(5.6),
    repeatedStrip(angle, Math.PI / 11, 0.004, width.div(1.3)),
    repeatedStrip(v.sub(0.9), 0.47, 0.006, sizes.y),
  );
  const profile = strip(edge.add(0.205), 0.018, width)
    .mul(0.29)
    .sub(strip(edge.add(0.16), 0.012, width).mul(0.18))
    .add(0.86)
    .sub(joints.mul(0.22));
  color.assign(mix(color, stone.mul(profile), casing));

  const ledge = inside(float(1.48).sub(at.x.abs()), sizes.x).mul(end);
  color.mulAssign(
    strip(v.sub(0.72), 0.045, sizes.y.add(0.025)).mul(ledge).mul(-0.28).add(1),
  );
  color.assign(
    mix(color, stone.mul(1.28), strip(v.sub(0.84), 0.055, sizes.y).mul(ledge)),
  );
  const reveal = stone.mul(
    select(
      back.sill.lessThan(back.edge.add(0.01)),
      1.42,
      back.curve.x.div(back.radius.max(0.01)).mul(-0.17).add(0.72),
    ),
  );
  const bronze = mix(vec3(0.12, 0.092, 0.064), vec3(0.035, 0.043, 0.039), bars);
  const glazing = mix(outside, bronze.mul(light), bars);
  color.assign(mix(color, mix(reveal, glazing, sash), opening));
}
