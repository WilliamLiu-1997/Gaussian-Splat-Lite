import { exp } from "three/tsl";

// A pearl starts with no downward speed. Released grains inherit the
// derivative of the eased drop at the instant they separate.
export function drop({ pos, extraVelocity }, age, drag, speed, coast) {
  const decay = exp(age.mul(-1.6 * drag));
  const slip = decay.oneMinus();
  const fall = speed.mul(slip);
  const velocity = fall.mul(3.2).mul(decay);
  pos.y.subAssign(fall.mul(slip).div(drag).add(velocity.mul(coast)));
  extraVelocity.y.subAssign(velocity);
}
