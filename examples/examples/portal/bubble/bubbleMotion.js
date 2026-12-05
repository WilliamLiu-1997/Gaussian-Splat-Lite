import { MathUtils, Matrix3, Vector2, Vector3 } from "three";

const { lerp, smoothstep } = MathUtils;

// Lengths are in final bubble radii, measured from the floor point under the bubble.
const step = 1 / 240;
const hoverHeight = 1.46;
const initialRadius = 0.18;
const release = 2.65;
// A soap bubble is mostly air: it sinks gently and drag caps its speed (metres).
const gravity = 2.6;
const terminalSpeed = 1.5;
// Pressure steps. The first two puff the bubble up a little while it darts about.
const stages = [
  [0, 0.34],
  [0.86, 0.52],
  [1.74, 1],
];
const grownAt = 1.74;

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The five shape modes of a traceless symmetric matrix: vertical stretch, x against z,
// and the three shears. The bubble's axes are exp(Q) times its radius, so volume holds.
function addStretch(target, direction, amount) {
  const { x, y, z } = direction;
  target[0] += amount * (y * y - 1 / 3);
  target[1] += amount * 0.5 * (x * x - z * z);
  target[2] += amount * x * y;
  target[3] += amount * y * z;
  target[4] += amount * x * z;
}

function fillMatrix(m, [q, u, xy, yz, xz], scale) {
  m.set(
    (-q / 2 + u) * scale,
    xy * scale,
    xz * scale,
    xy * scale,
    q * scale,
    yz * scale,
    xz * scale,
    yz * scale,
    (-q / 2 - u) * scale,
  );
}

// exp(X) by Taylor series on X / 4, then two squarings.
const term = new Matrix3();
const power = new Matrix3();
function exponential(target, x) {
  power.copy(x).multiplyScalar(0.25);
  target.identity();
  term.identity();
  for (let k = 1; k <= 5; k++) {
    term.multiply(power).multiplyScalar(1 / k);
    for (let i = 0; i < 9; i++) target.elements[i] += term.elements[i];
  }
  return target.multiply(target).multiply(target);
}

function lowestEigenvalue(a, b, d) {
  return (a + d) / 2 - Math.hypot((a - d) / 2, b);
}

/**
 * The bubble as a small physical system: a centre that darts between random points while
 * it inflates, falls with drag and lands with a squash and rebound, and five ringing shape
 * modes that stretch along each dart, lag behind each pressure step and wobble on impact.
 * It advances at a fixed rate from birth.
 */
export function createBubbleMotion(radiusMetres, phase) {
  const seed = Math.floor((phase / (2 * Math.PI)) * 2 ** 32);
  const direction = new Vector3(
    Math.cos(phase),
    0.7,
    Math.sin(phase),
  ).normalize();
  const g = gravity / radiusMetres;
  const vt = terminalSpeed / radiusMetres;

  // Darts: a quick hop to a new spot, swerving on the way. Medium hops while the
  // bubble inflates, small ones once it is full size.
  const darts = [];
  {
    const rand = random(seed);
    const previous = new Vector3();
    let t = 0.1;
    while (t < release - 0.2) {
      const grown = smoothstep(t, grownAt, grownAt + 0.45);
      const reach = lerp(0.3, 0.05, grown);
      const target = new Vector3();
      for (let tries = 0; tries < 8; tries++) {
        const angle = rand() * 2 * Math.PI;
        const r = reach * Math.sqrt(lerp(0.35, 1, rand()));
        target.set(
          Math.cos(angle) * r,
          (rand() - 0.5) * 1.2 * reach,
          Math.sin(angle) * r,
        );
        if (target.distanceTo(previous) > 0.7 * reach) break;
      }
      previous.copy(target);
      const swerve = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5);
      darts.push({ time: t, target, swerve, grown });
      t += lerp(0.26, 0.5, rand()) * lerp(1, 1.6, grown);
    }
  }
  const gusts = [];
  {
    const rand = random(seed ^ 0x9e3779b9);
    for (let t = 3 + rand(); t < 40; t += lerp(1.1, 2.6, rand()))
      gusts.push({
        time: t,
        kick: Array.from({ length: 5 }, () => rand() - 0.5),
        lean: new Vector2(rand() - 0.5, rand() - 0.5),
      });
  }
  const wander = Array.from({ length: 8 }, (_, i) => phase * (i + 1.7) + i);

  const state = {
    time: 0,
    R: initialRadius,
    Rv: 0,
    p: new Vector3(0, hoverHeight, 0).addScaledVector(
      direction,
      initialRadius - 1,
    ),
    v: new Vector3(),
    Q: [0, 0, 0, 0, 0],
    Qv: [0, 0, 0, 0, 0],
    grounded: false,
    lean: new Vector2(),
    leanV: new Vector2(),
    excite: 0,
    shift: 0,
    dart: -1,
    gust: 0,
  };
  const target = [0, 0, 0, 0, 0];
  const base = new Vector3();
  const goal = new Vector3();
  const unit = new Vector3();
  const leanGoal = new Vector2();
  const matrix = new Matrix3();
  const shape = new Matrix3();

  function advance(dt) {
    const s = state;
    const t = s.time;
    const grown = smoothstep(t, grownAt, grownAt + 0.6);

    // Inflation: each pressure step overshoots a little, then breathes once grown.
    let radius = initialRadius;
    for (const [start, r] of stages) if (t >= start) radius = r;
    radius *= 1 + 0.012 * grown * Math.sin(1.9 * t + wander[0]);
    const wR = 9.5;
    s.Rv += (wR * wR * (radius - s.R) - 2 * 0.52 * wR * s.Rv) * dt;
    s.R += s.Rv * dt;

    // Smaller bubbles ring faster, like real ones.
    const w2 = Math.min(16, 6.5 * s.R ** -0.75);
    const z2 = 0.16;
    target.fill(0);
    // Slow drift of the overall shape, so the full-size bubble never sits still.
    for (let i = 0; i < 5; i++)
      target[i] +=
        0.032 *
        (Math.sin(0.61 * t * (1 + 0.13 * i) + wander[i]) +
          0.6 * Math.sin(1.37 * t * (1 - 0.07 * i) + wander[i + 3]));
    // Inflow stretches the leading side; the rest catches up and overshoots.
    const growth = Math.max(0, s.Rv / s.R);
    addStretch(target, direction, (0.22 * growth) / (growth + 2.5));
    // Darting stretches the bubble along its path.
    const speed = s.v.length() / (3 * s.R);
    if (speed > 1e-4)
      addStretch(
        target,
        unit.copy(s.v).normalize(),
        (0.24 * speed * speed) / (speed * speed + 1),
      );

    base.set(0, hoverHeight, 0).addScaledVector(direction, s.R - 1);
    while (s.dart + 1 < darts.length && darts[s.dart + 1].time <= t) {
      const dart = darts[++s.dart];
      // Squash along the new heading as it pushes off, and swerve off the straight line.
      unit.copy(base).add(dart.target).sub(s.p);
      const length = unit.length();
      unit.normalize();
      addStretch(s.Qv, unit, -lerp(0.1, 0.03, dart.grown) * w2);
      const swerve = dart.swerve
        .clone()
        .addScaledVector(unit, -dart.swerve.dot(unit));
      s.v.addScaledVector(swerve.normalize(), 3.5 * length);
      s.excite += 0.22 * (1 - dart.grown);
    }
    while (s.gust < gusts.length && gusts[s.gust].time <= t) {
      const gust = gusts[s.gust++];
      for (let i = 0; i < 5; i++) s.Qv[i] += 0.16 * gust.kick[i];
      s.leanV.addScaledVector(gust.lean, 0.35);
      s.excite += 0.12;
    }

    if (t < release) {
      goal.copy(base);
      if (s.dart >= 0) goal.add(darts[s.dart].target);
      const drift = 0.035 * (1 - 0.6 * grown);
      goal.x += drift * Math.sin(2.1 * t + wander[1]);
      goal.y += drift * Math.sin(2.9 * t + wander[2]);
      goal.z += drift * Math.sin(1.7 * t + wander[4]);
      const wp = 11;
      s.v.addScaledVector(goal.sub(s.p), wp * wp * dt);
      s.v.addScaledVector(s.v, -2 * 0.42 * wp * dt);
      s.p.addScaledVector(s.v, dt);
    } else {
      const wh = 3.5;
      s.v.x += (wh * wh * (base.x - s.p.x) - 2 * 0.6 * wh * s.v.x) * dt;
      s.v.z += (wh * wh * (base.z - s.p.z) - 2 * 0.6 * wh * s.v.z) * dt;
      s.p.x += s.v.x * dt;
      s.p.z += s.v.z * dt;
    }

    const height = s.R * Math.exp(s.Q[0]);
    for (let i = 0; i < 5; i++) {
      let force = -w2 * w2 * (s.Q[i] - target[i]) - 2 * z2 * w2 * s.Qv[i];
      if (i === 0 && s.grounded) {
        // Resting on the floor: the centre rides on the squash, so the bubble's weight
        // (half carried by the air inside) loads the shape. When the shape springs back
        // harder than that it leaves the floor.
        if (force < 0 && s.Qv[0] > 0) {
          s.grounded = false;
          s.v.y = height * s.Qv[0];
        } else force -= (0.5 * g) / height;
      }
      s.Qv[i] += force * dt;
      s.Q[i] += s.Qv[i] * dt;
    }

    if (t >= release) {
      if (s.grounded) {
        s.p.y = s.R * Math.exp(s.Q[0]);
        s.v.y = s.p.y * s.Qv[0];
      } else {
        s.v.y -= g * (1 + Math.sign(s.v.y) * (s.v.y / vt) ** 2) * dt;
        s.p.y += s.v.y * dt;
        const bottom = s.R * Math.exp(s.Q[0]);
        if (s.p.y <= bottom && s.v.y < bottom * s.Qv[0]) {
          // The floor stops the bottom; the rest of the bubble keeps going and squashes.
          s.grounded = true;
          const impact = Math.max(0, -s.v.y);
          s.Qv[0] = s.v.y / bottom;
          s.p.y = bottom;
          if (impact > 0.15) {
            // Uneven contact sets the sides wobbling and rocks the contact point.
            s.Qv[1] += 0.25 * impact * Math.sin(wander[5]);
            s.Qv[4] += 0.25 * impact * Math.cos(wander[5]);
            s.leanV.x += 0.9 * s.v.x + 0.35 * impact * Math.cos(wander[6]);
            s.leanV.y += 0.9 * s.v.z + 0.35 * impact * Math.sin(wander[6]);
            s.excite += Math.min(0.9, 0.6 * impact);
          }
        }
      }
    }

    // The contact point wanders over the floor and rocks after each knock.
    const sway = 0.17 * grown;
    leanGoal.set(
      sway *
        (0.75 * Math.sin(0.53 * t + wander[3]) +
          0.4 * Math.sin(1.21 * t + wander[7])),
      sway *
        (0.75 * Math.sin(0.67 * t + wander[6]) +
          0.4 * Math.sin(1.03 * t + wander[2])),
    );
    const wl = 3.2;
    s.leanV.x +=
      (wl * wl * (leanGoal.x - s.lean.x) - 2 * 0.28 * wl * s.leanV.x) * dt;
    s.leanV.y +=
      (wl * wl * (leanGoal.y - s.lean.y) - 2 * 0.28 * wl * s.leanV.y) * dt;
    s.lean.addScaledVector(s.leanV, dt);

    // Knocks make the film ripple harder and faster for a moment.
    s.shift += 1.1 * s.excite * dt;
    s.excite *= Math.exp(-2.2 * dt);
    s.time += dt;
  }

  return {
    /** Centre, in final radii from the floor point. */
    offset: new Vector3(),
    /** Vertical semi-axis in final radii; the film's scale. */
    radius: initialRadius,
    /** Ellipsoid of the film in its own scale: n·(shape n) = 1 / r², with shape.yy = 1. */
    shape: new Matrix3(),
    /** Widest horizontal semi-axis over the vertical one. */
    extent: 1,
    /** Where the contact point sits under the centre, in film radii (x, z). */
    lean: new Vector2(),
    /** Strength of the film's ripples. */
    ripple: 1,
    /** Seconds the ripples ran ahead of the clock. */
    shift: 0,
    /** Centre velocity in final radii per second. */
    velocity: new Vector3(),
    update(age) {
      while (state.time + step <= age) advance(step);
      const s = state;

      // The film shader takes n·(M n) with M = exp(-2Q), normalised to unit height.
      fillMatrix(matrix, s.Q, -2);
      exponential(shape, matrix);
      const e = shape.elements;
      const yy = e[4];
      this.radius = s.R / Math.sqrt(yy);
      this.shape.copy(shape).multiplyScalar(1 / yy);
      const m = this.shape.elements;
      this.extent =
        1 / Math.sqrt(Math.max(0.2, lowestEigenvalue(m[0], m[2], m[8])));
      this.offset.copy(s.p);
      // Keep the drawn bottom on the floor while the simulated one rests there.
      this.offset.y += this.radius - s.R * Math.exp(s.Q[0]);
      if (s.grounded) this.offset.y = this.radius;
      this.lean.copy(s.lean);
      this.ripple = 1 + 0.9 * Math.exp(-4.5 * age) + 0.7 * s.excite;
      this.shift = s.shift;
      this.velocity.copy(s.v);
    },
  };
}
