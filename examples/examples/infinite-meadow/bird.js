import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { Euler, Group, MathUtils, Quaternion, Vector3 } from "three";
import { random } from "../storm-meadow/splats.js";
import { createDownwash } from "./downwash.js";
import { createPoise } from "./poise.js";
import { head, rectrices, rectrix, tail, torso } from "./skeleton.js";
import { createSkin } from "./skin.js";
import { createSlipstream } from "./slipstream.js";
import { buffet, createStroke } from "./stroke.js";
import { createWing } from "./wings.js";

const { abs, cos, sin } = Math;
const { damp, lerp } = MathUtils;
const neck = new Vector3(0, 0.008, -0.17),
  rump = new Vector3(0, 0.004, 0.21);

export function createBird(data, sky) {
  const mesh = new SplatMesh({
    splats: new ProceduralSplats(data),
    editable: false,
    raycastable: false,
  });
  const slipstream = createSlipstream(sky);
  const body = new Group();
  body.add(mesh, slipstream.mesh);
  const { modifier, pose } = createSkin(sky);
  const wings = [-1, 1].map((side) => createWing(pose, side));
  const wrists = wings.map(({ wrist }, k) => [k ? 1 : -1, wrist]);
  const beat = createStroke(),
    poise = createPoise();
  const wake = createDownwash();

  const angles = new Euler(0, 0, 0, "YXZ");
  const attitude = new Quaternion(),
    joint = new Quaternion(),
    feather = new Quaternion();
  const origin = new Vector3(),
    point = new Vector3(),
    turned = new Vector3();
  const corners = [new Vector3(), new Vector3()];
  const trails = [
    ...wings.flatMap(({ tip, inside }) => [tip, inside]),
    ...corners,
  ];
  // No two tail feathers lie alike.
  const rand = random(6173);
  const loose = corners.map(() => rectrices.map(() => rand() - 0.5));
  let fan = 0.2,
    steering = 0;

  function write(index, q, p, bend = 0) {
    pose[2 * index].copy(q);
    pose[2 * index + 1].set(p.x, p.y, p.z, bend);
  }

  // A frame that turns the resting body about `pivot`.
  function hinge(index, pivot, pitch, yaw, roll) {
    joint.setFromEuler(angles.set(pitch, yaw, roll)).premultiply(attitude);
    point
      .copy(pivot)
      .applyQuaternion(attitude)
      .add(origin)
      .sub(turned.copy(pivot).applyQuaternion(joint));
    write(index, joint, point);
  }

  function fly(dt, flight, eye) {
    const { yaw, climb, bank, turn, load } = flight;
    const stroke = beat.update(dt, flight);
    const { time, effort, angle, flare, tuck } = stroke;

    const air = poise.update(dt, flight);

    // It drifts on the air. Downstrokes lift it and upstrokes let it sink.
    origin.set(
      air.x * cos(yaw),
      air.y - 0.036 * effort * sin(angle - 0.4),
      -air.x * sin(yaw),
    );
    attitude.setFromEuler(
      angles.set(
        climb +
          0.05 +
          0.05 * (load - 1) +
          0.028 * effort * cos(angle - 0.3) +
          0.022 * buffet(time * 0.8, 1),
        yaw + 0.02 * buffet(time * 0.6, 5),
        -bank - air.roll,
      ),
    );
    write(torso, attitude, origin);

    // The head stays level while the body rolls and nods around it.
    steering = damp(steering, turn, 5, dt);
    hinge(
      head,
      neck,
      -0.04 -
        0.05 * (load - 1) -
        0.028 * effort * cos(angle - 0.3) -
        climb * 0.25 +
        air.pitch,
      -steering * 0.42 + air.yaw,
      0.72 * bank + 0.9 * air.roll,
    );

    fan = damp(
      fan,
      lerp(0.3, 0.17, tuck) + 0.42 * flare + 0.14 * abs(steering),
      5,
      dt,
    );
    const elevator =
      0.02 +
      0.16 * flare +
      0.03 * effort * sin(angle - 1.1) +
      0.04 * buffet(time * 1.1, 17) -
      0.1 * tuck;
    hinge(tail, rump, elevator, -steering * 0.12, -steering * 0.35);
    for (const [k, side] of [-1, 1].entries()) {
      for (let i = 0; i < rectrices.length; i++) {
        const out = (i + 0.35) / (rectrices.length - 0.65);
        feather
          .setFromEuler(
            angles.set(
              0.02 * i * flare,
              side * (fan * out ** 1.1 + 0.045 * loose[k][i]),
              side * (0.05 + 0.12 * loose[1 - k][i]),
            ),
          )
          .premultiply(joint);
        point
          .set(
            side * 0.0046 * (i + 0.5),
            -0.0013 * i,
            0.012 * (1 - out) + 0.2 + 0.012 * loose[k][i],
          )
          .sub(rump)
          .applyQuaternion(joint)
          .add(origin)
          .add(turned.copy(rump).applyQuaternion(attitude));
        const flutter = 0.12 * buffet(time * 4, 20 + i * side) * out;
        const bend = 0.3 * load + flutter - 0.2;
        write(rectrix + 2 * i + k, feather, point, bend);
        if (i === rectrices.length - 1) {
          const l = rectrices[i];
          corners[k]
            .set(side * 0.02 * l, (bend / 2) * l * l - 0.04 * l, l)
            .applyQuaternion(feather)
            .add(point);
        }
      }
    }
    for (const [k, wing] of wings.entries())
      wing.update(attitude, origin, stroke.wings[k]);

    for (const part of [mesh, slipstream.mesh])
      part.setParameter("observer", eye);
    mesh.setParameter("pivot", body.position);
    slipstream.update(dt, body.position, attitude, trails, flight, stroke);
    wake.update(dt, wrists, flight, stroke.down);
  }

  return {
    body,
    mesh,
    wake,
    fly,
    slipstream,
    modifier,
    initialized: Promise.all([mesh.initialized, slipstream.mesh.initialized]),
    reset() {
      wake.reset();
      slipstream.reset();
    },
    dispose() {
      body.removeFromParent();
      wake.dispose();
      slipstream.mesh.dispose();
      mesh.dispose();
    },
  };
}
