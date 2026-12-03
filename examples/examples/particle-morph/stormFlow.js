import * as N from "three/tsl";

export function stormPosition(local, progress, storageIndex, grain) {
  const wind = progress.mul(progress.oneMinus()).mul(4).toVar();

  // Scatter around each moving Gaussian with equal probability in every direction.
  const azimuth = N.hash(storageIndex.add(19)).mul(2 * Math.PI);
  const y = N.hash(storageIndex.add(41)).mul(2).sub(1);
  const horizontal = y.mul(y).oneMinus().max(0).sqrt();
  const drift = N.vec3(
    horizontal.mul(azimuth.cos()),
    y,
    horizontal.mul(azimuth.sin()),
  );
  const reach = N.hash(storageIndex.add(83)).pow(3).mul(3.25).add(0.12);
  const cloud = local.add(drift.mul(reach.mul(wind))).toVar();

  const shear = local.y.mul(0.3).add(grain.sub(0.5).mul(0.85));
  const angle = progress
    .mul(2 * Math.PI)
    .add(wind.mul(shear))
    .toVar();
  const c = angle.cos();
  const s = angle.sin();
  return N.vec3(
    cloud.x.mul(c).sub(cloud.z.mul(s)),
    cloud.y,
    cloud.x.mul(s).add(cloud.z.mul(c)),
  );
}
