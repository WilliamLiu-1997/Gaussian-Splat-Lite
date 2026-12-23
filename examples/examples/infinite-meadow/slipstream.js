import {
  ProceduralSplats,
  SplatMesh,
  SplatModifier,
} from "gaussian-splat-lite";
import { MathUtils, Quaternion, Vector3, Vector4 } from "three";
import {
  cos,
  float,
  hash,
  int,
  mix,
  sin,
  smoothstep,
  uniform,
  uniformArray,
  vec3,
  vec4,
} from "three/tsl";
import { preset } from "./preset.js";

const { damp } = MathUtils;

// Each path holds its last positions at a fixed interval, whatever the frame
// rate. A wing leaves two: the leading primary's tip and one further in.
const stations = 50,
  interval = 1 / 60,
  paths = 6,
  life = (stations - 3) * interval,
  reach = 10;
const fibres = 12,
  alongFibre = preset.slipstream / (fibres * 3);
// Just above the opacity below which a Splat is not drawn.
const faint = 0.0025;
// The share of the beat that the trails take over from the wing tips.
const sway = 0.08;
// The drift of the wisps repeats after this many seconds.
const period = 20 * Math.PI;

function rotateAbout(v, axis, angle) {
  const c = cos(angle);
  return v
    .mul(c)
    .add(axis.cross(v).mul(sin(angle)))
    .add(axis.mul(axis.dot(v).mul(c.oneMinus())));
}

/**
 * White vapour that hangs in the air behind the wing tips and tail. It follows
 * the line of flight and the bank of the wings. Their beat runs back along it
 * as a slight wave at half the speed of flight, and dies down within a few
 * metres.
 */
export function createSlipstream(sky) {
  const mesh = new SplatMesh({
    splats: new ProceduralSplats({
      centers: new Float32Array(preset.slipstream * 3),
    }),
    editable: false,
    raycastable: false,
  });
  const track = Array.from({ length: stations * paths }, () => new Vector4());
  const points = uniformArray(track, "vec4");
  const lag = uniform(0),
    clock = uniform(0),
    phase = uniform(0),
    pace = uniform(18);

  // A quadratic B-spline through the samples, by the air's age in seconds.
  function sample(path, age) {
    const x = age
      .lessThan(lag)
      .select(age.div(lag), age.sub(lag).div(interval).add(1))
      .clamp(0, stations - 1.51);
    const near = x.add(0.5).floor().toVar();
    const f = x.add(0.5).sub(near).toVar();
    const first = path.mul(stations).toVar();
    const at = (offset) =>
      points.element(first.add(int(near.add(offset).clamp(0, stations - 1))));
    const a = at(-1).toVar(),
      b = at(0).toVar(),
      c = at(1).toVar();
    const position = a
      .mul(f.oneMinus().pow(2).mul(0.5))
      .add(b.mul(f.sub(0.5).pow(2).oneMinus().sub(0.25)))
      .add(c.mul(f.mul(f).mul(0.5)))
      .toVar();
    const direction = mix(b.sub(a), c.sub(b), f).xyz;
    return { position, direction };
  }

  const modifier = new SplatModifier({
    uniforms: {
      pivot: { type: "worldPosition", value: new Vector3() },
      observer: { type: "worldPosition", value: new Vector3() },
    },
    tsl(splat, { pivot, observer }) {
      const { storageIndex, center, scale, rotation, color, shapeAmount } =
        splat;
      const fibre = float(storageIndex.mod(fibres * 3)).toVar();
      const slot = float(storageIndex.div(fibres * 3));
      const seed = hash(storageIndex).toVar();
      // Each Splat stays where it was shed until it has faded.
      const age = slot
        .add(seed)
        .div(alongFibre)
        .add(phase)
        .fract()
        .mul(life)
        .toVar();
      const u = age.div(life).max(age.mul(pace).div(reach)).min(1).toVar();
      const strand = fibre.mod(fibres).add(0.5).div(fibres).toVar();
      const tail = fibre.greaterThanEqual(fibres * 2).toVar();
      const left = tail.select(strand.lessThan(0.5), fibre.lessThan(fibres));

      const path = int(tail.select(left.select(4, 5), left.select(0, 2)));
      const outer = sample(path, age);
      const inner = sample(tail.select(path, path.add(1)), age);
      const axis = outer.direction
        .add(vec3(1e-5, 0, 0))
        .normalize()
        .toVar();

      // The sheet shed by the outer primaries winds itself into a thin core.
      const share = strand.mul(hash(storageIndex.add(193)).mul(0.7).add(0.3));
      const spin = left
        .select(1, -1)
        .mul(age.mul(-6).exp().oneMinus().mul(3.4).div(strand.add(0.35)));
      const sheet = inner.position.sub(outer.position).xyz.mul(share);
      const gather = age.mul(-11).exp().mul(0.76).add(age.mul(0.2)).add(0.07);
      const wound = rotateAbout(sheet.mul(gather), axis, spin);

      // Eddies stay where the bird left them.
      const born = clock.sub(age).toVar();
      const shift = strand.mul(17).add(fibre.mul(0.7)).toVar();
      const wander = vec3(
        sin(born.mul(4.1).add(shift)),
        sin(born.mul(5.3).add(shift.mul(1.7))),
        sin(born.mul(3.7).sub(shift)),
      );
      const loose = age.mul(age).mul(0.16).add(age.mul(0.05));
      const stray = vec3(
        hash(storageIndex.add(417)),
        hash(storageIndex.add(851)),
        hash(storageIndex.add(1303)),
      ).sub(0.5);
      const mist = hash(storageIndex.add(77)).greaterThan(0.72).toVar();
      const width = age.mul(mist.select(0.2, 0.065)).add(0.005).toVar();
      center.assign(
        pivot
          .add(outer.position.xyz)
          .add(tail.select(stray.mul(age.mul(0.09).add(0.006)), wound))
          .add(wander.mul(loose))
          .add(stray.mul(width).mul(mist.select(2.4, 0.8))),
      );
      const thread = pace.mul(life / alongFibre).mul(1.1);
      scale.assign(vec3(thread.max(width), width, width));
      rotation.assign(
        vec4(0, axis.z.negate(), axis.y, axis.x.add(1.0001)).normalize(),
      );
      shapeAmount.assign(0);

      const wisps = sin(born.mul(7.3).add(shift.mul(2.3)))
        .mul(sin(born.mul(4.7).sub(shift)))
        .mul(0.4)
        .add(0.6);
      const fade = smoothstep(0.002, 0.09, age).mul(u.oneMinus().pow(1.7));
      const sight = center.sub(observer).toVar();
      const range = sight.length().toVar();
      sight.divAssign(range);
      const close = smoothstep(0.7, 2.6, range);
      // Seen end on, a thread would pile up into a bright knot.
      const aside = axis.cross(sight).length();
      const alpha = outer.position.w
        .mul(wisps)
        .mul(fade)
        .mul(close)
        .mul(smoothstep(0, 0.24, aside).mul(0.8).add(0.2))
        .mul(mist.select(0.026, 0.075))
        .mul(tail.select(0.45, 1))
        .min(0.6)
        .toVar();
      // WebGL draws from a list a few frames old that leaves out Splats that are
      // clear or out of view. Those about to be shed again stay on it: they wait
      // at the root, too small to be seen.
      const waiting = alpha.lessThan(faint).toVar();
      const root = points.element(path.mul(stations)).xyz.add(pivot);
      center.assign(waiting.select(root, center));
      scale.mulAssign(waiting.select(0.001, 1));
      color.a.assign(alpha.max(faint));
      const glow = sight.dot(sky.sun).max(0).pow(6).mul(0.3).add(0.34);
      color.rgb.assign(
        sky.ambient.add(sky.beam.mul(sky.direct).mul(glow)).mul(1.06),
      );
    },
  });

  const record = () => ({
    time: 0,
    ends: Array.from({ length: paths }, () => new Vector4()),
    beats: Array.from({ length: paths }, () => new Vector3()),
  });
  const now = record();
  const means = now.ends.map(() => [new Vector3(), new Vector3()]);
  const inverse = new Quaternion(),
    tip = new Vector3();
  let previous, history, time, strength;

  function reset() {
    history = [];
    previous = undefined;
    time = strength = 0;
  }
  reset();

  function update(
    dt,
    origin,
    attitude,
    tips,
    { speed, thrust, load },
    { tuck },
  ) {
    const effort = 0.4 + 0.3 * thrust + 0.35 * Math.max(0, load - 1);
    // Wings drawn in for a dive shed next to nothing.
    const shed = Math.min(1.1, effort) * (1 - 0.9 * tuck);
    strength = damp(strength, shed, 3, dt);
    inverse.copy(attitude).invert();
    // Average each tip over the beat in the frame of the body, then bank it.
    // Tucked wings do not beat, so there it can follow closely.
    const keep = previous ? Math.exp(-(2.2 + 14 * tuck ** 2) * dt) : 0;
    for (const [i, [mean, mid]] of means.entries()) {
      tip.copy(tips[i]).applyQuaternion(inverse);
      mid.lerpVectors(tip, mid, keep);
      mean.lerpVectors(mid, mean, keep);
      now.beats[i]
        .subVectors(tip, mean)
        .multiplyScalar(sway)
        .applyQuaternion(attitude);
      tip.copy(mean).applyQuaternion(attitude).add(origin);
      now.ends[i].set(tip.x, tip.y, tip.z, strength);
    }
    if (!previous) {
      previous = record();
      history = Array.from({ length: 2 * stations - 2 }, (_, k) => {
        const entry = record();
        entry.time = -k * interval;
        for (const [i, end] of entry.ends.entries())
          end.copy(now.ends[i]).setW(0);
        return entry;
      });
      now.ends.forEach((end, i) => {
        previous.ends[i].copy(end);
      });
    }
    const before = time;
    time += dt;
    while (time - history[0].time >= interval) {
      const entry = history.pop();
      entry.time = history[0].time + interval;
      const t = (entry.time - before) / dt;
      for (let i = 0; i < paths; i++) {
        entry.ends[i].lerpVectors(previous.ends[i], now.ends[i], t);
        entry.beats[i].lerpVectors(previous.beats[i], now.beats[i], t);
      }
      history.unshift(entry);
    }
    const part = (time - history[0].time) / interval;
    const calm = (4 * speed * interval) / reach;
    for (let i = 0; i < paths; i++) {
      previous.ends[i].copy(now.ends[i]);
      previous.beats[i].copy(now.beats[i]);
      tip.copy(now.beats[i]);
      for (let k = 0; k < stations; k++) {
        // At half speed the wave took twice as long to get here as the air. It
        // fades faster than the trail grows on screen towards the camera.
        if (k)
          tip
            .lerpVectors(
              history[2 * k - 2].beats[i],
              history[2 * k - 1].beats[i],
              part,
            )
            .multiplyScalar(Math.exp(-calm * (k - 1 + part)));
        const end = k ? history[k - 1].ends[i] : now.ends[i];
        tip.add(end).sub(origin);
        track[i * stations + k].set(tip.x, tip.y, tip.z, end.w);
      }
    }
    lag.value = Math.max(1e-4, time - history[0].time);
    clock.value = time % period;
    phase.value = (time / life) % 1;
    pace.value = speed;
    mesh.setParameter("pivot", origin);
  }
  return { mesh, modifier, update, reset };
}
