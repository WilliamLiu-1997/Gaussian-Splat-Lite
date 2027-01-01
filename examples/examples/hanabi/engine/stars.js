import { SplatModifier } from "gaussian-splat-lite";
import { Vector3, Vector4 } from "three";
import { stageWidth } from "../show/metres.js";
import { cueAt, duration } from "../show/score.js";
import { liftSignature } from "./ascent.js";
import { mounts } from "./launch-sites.js";
import { burstProfile } from "./shaders/burst.js";
import { reserved } from "./shaders/lift.js";
import { buildBody, glslBody } from "./shaders/particles.js";

export { flightSlots, reserved } from "./shaders/lift.js";

export function makeModifier(groundOnly = false) {
  const body = buildBody(groundOnly);
  const v4 = () => ({ type: "vec4", value: new Vector4() });
  const v3 = () => ({ type: "vec3", value: new Vector3() });
  return new SplatModifier({
    wgsl: body,
    glsl: glslBody(body),
    uniforms: {
      model: v4(),
      residueInfo: v4(),
      smokeLinear: v4(),
      smokeCurve: v4(),
      origin: v4(),
      sockets: v4(),
      timing: v4(),
      targetA: v4(),
      styleA: v4(),
      infoA: v4(),
      targetB: v4(),
      styleB: v4(),
      infoB: v4(),
      primary: v3(),
      secondary: v3(),
      heart: v3(),
      // Keep the bank type uniform. Constant folding changes rounding in ground trails.
      ground: { type: "int", value: Number(groundOnly) },
      variant: { type: "int", value: 0 },
      bankWidth: { type: "float", value: 1 },
      exposure: { type: "float", value: 1 },
      kind: { type: "int", value: 0 },
      pool: { type: "float", value: 1 },
    },
  });
}

function flightSettings(mesh, cue, channel) {
  const ornament =
    cue.name === "nobori" ? cue.variant : cue.pattern.silverTrace ? 4 : -1;
  mesh.setParameter(`style${channel}`, new Vector4(...liftSignature(cue)));
  mesh.setParameter(
    `info${channel}`,
    new Vector4(cue.launch, cue.exposure, ornament, mounts.get(cue).y),
  );
}

// SplatMesh copies vector parameters on assignment. Keep the per-frame
// scratch vectors independent of the number of active banks.
const targets = { A: new Vector4(), B: new Vector4() };
const timing = new Vector4();

function aim(mesh, cue, remaining, channel) {
  const p =
    remaining <= cue.launch + 1e-6
      ? Math.max(0, 1 - remaining / cue.launch)
      : -1;
  mesh.setParameter(
    `target${channel}`,
    targets[channel].set(cue.x, cue.y, cue.z, p),
  );
}

export function animate(
  mesh,
  lane,
  time,
  firstLap,
  smoke,
  cue = cueAt(lane, time),
) {
  const {
    age: currentAge,
    current,
    previous,
    incoming,
    next,
    following,
    untilFollowing,
  } = cue;
  const {
    primary = mesh.numSplats,
    keep = 0,
    residual = false,
  } = mesh.userData.part ?? {};
  const e = residual ? previous : current;
  const age = residual ? (time - e.at + duration) % duration : currentAge;
  const p = e.pattern;
  // Cold start has no embers from a previous lap. Subsequent laps overlap.
  const hidden = firstLap && age > time + 1e-6;
  if (mesh.userData.cue !== e || hidden !== mesh.userData.hidden) {
    mesh.userData.hidden = hidden;
    mesh.userData.cue = e;
    if (!p.ground && !residual) {
      flightSettings(mesh, incoming, "A");
      flightSettings(mesh, following, "B");
      const a = mounts.get(incoming),
        b = mounts.get(following);
      mesh.setParameter("sockets", new Vector4(a.x, a.z, b.x, b.z));
    }
    mesh.setParameter("origin", new Vector4(e.x, e.y, e.z, e.r));
    mesh.setParameter(
      "model",
      new Vector4(p.stars, e.drag ?? p.drag, p.gravity, p.life),
    );
    mesh.setParameter("kind", e.kind);
    mesh.setParameter("variant", e.variant ?? 0);
    mesh.setParameter("bankWidth", stageWidth / 6);
    mesh.setParameter("exposure", hidden ? 0 : e.exposure);
    // Keep the same virtual pool for both halves, including grain times.
    // Residual indices are always below pool so they never generate lifts.
    mesh.setParameter("pool", primary - (p.ground ? 0 : reserved));
    mesh.setParameter(
      "residueInfo",
      new Vector4(keep, Number(!!e.pendant), ...burstProfile(e)),
    );
    ["primary", "secondary", "heart"].forEach((name, i) => {
      mesh.setParameter(name, new Vector3(...e.inks[i]));
    });
  }
  smoke?.apply(mesh, e);
  if (!p.ground && !residual) {
    aim(mesh, incoming, next, "A");
    aim(mesh, following, untilFollowing, "B");
  }
  mesh.setParameter(
    "timing",
    timing.set(age, p.trail, residual ? 0 : next, e.key),
  );
}
