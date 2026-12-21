import { select, vec2, vec3, vec4 } from "three/tsl";

// A splat is thin along its Z axis, which its flat face looks along, and
// long along its X axis. These turn one in a splat modifier.

// The way a splat faces: the Z axis of its rotation.
export function normalOf(rotation) {
  const axis = rotation.normalize().toVar();
  return vec3(
    axis.x.mul(axis.z).add(axis.w.mul(axis.y)).mul(2),
    axis.y.mul(axis.z).sub(axis.w.mul(axis.x)).mul(2),
    axis.x.mul(axis.x).add(axis.y.mul(axis.y)).mul(-2).add(1),
  );
}

// The rotation of a splat that faces a direction.
export function flatTo(direction) {
  const axis = select(direction.z.lessThan(0), direction.negate(), direction);
  return vec4(axis.y.negate(), axis.x, 0, axis.z.add(1)).normalize();
}

// The same, with the splat's long axis turned as near to a second direction
// as that leaves room for.
export function lying(direction, along) {
  const turned = flatTo(direction).toVar();
  const way = along.toVar();
  const lie = vec2(
    way
      .dot(
        vec3(
          turned.y.mul(turned.y).mul(-2).add(1),
          turned.x.mul(turned.y).mul(2),
          turned.w.mul(turned.y).mul(-2),
        ),
      )
      .add(1e-5),
    way.dot(
      vec3(
        turned.x.mul(turned.y).mul(2),
        turned.x.mul(turned.x).mul(-2).add(1),
        turned.w.mul(turned.x).mul(2),
      ),
    ),
  ).toVar();
  const heading = lie
    .normalize()
    .mul(select(lie.x.lessThan(0), -1, 1))
    .toVar();
  const half = heading.x.add(1).mul(0.5).sqrt().toVar();
  const spin = heading.y.div(half.mul(2)).toVar();
  return vec4(
    turned.x.mul(half).add(turned.y.mul(spin)),
    turned.y.mul(half).sub(turned.x.mul(spin)),
    turned.w.mul(spin),
    turned.w.mul(half),
  );
}
