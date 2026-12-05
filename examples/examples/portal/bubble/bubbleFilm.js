import {
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { scaleSide } from "./bubbleSqueeze.js";
import { placePunctures } from "./bubbleTear.js";
import {
  contactLimit,
  placeContactRim,
  updateContactWidth,
} from "./contactRim.js";

export function createBubbleFilm(target, phase, unit, pool, squeeze) {
  const group = new Group();
  const center = group.position;
  const { sphere, cap } = pool;
  const window = new Mesh(sphere, pool.filmMaterial(target));
  const film = window.userData;
  film.time = 0;
  film.wave = 1;
  film.closest = 0;
  film.burst = -1;
  film.useCap = false;
  film.preview = target;
  film.previewOrigin = new Vector2();
  film.shellPose = new Vector4();
  film.shellShape = new Matrix3();
  film.burstEye = new Vector3();
  film.punctures = new Matrix3();
  film.capMatrix = new Matrix4();
  window.frustumCulled = false;
  // Apply the lateral squeeze after the film and its close-up cap are shaped.
  const filmShape = new Group();
  const x = scaleSide(new Vector3(1, 0, 0), squeeze);
  const z = scaleSide(new Vector3(0, 0, 1), squeeze);
  filmShape.matrix.makeBasis(x, new Vector3(0, 1, 0), z);
  filmShape.matrixAutoUpdate = false;
  filmShape.add(window);
  const splats = pool.rim();
  const twin = pool.rim();
  const dust = pool.dust();
  const farDust = pool.dust();
  dust.setParameter("dustUnit", unit);
  const contact = pool.contact();
  const farContact = pool.contact();
  for (const mesh of [splats, twin, dust, farDust, contact, farContact])
    mesh.setParameter("squeeze", squeeze);
  const farShell = new Group();
  const localEye = new Vector3();
  const rimCircle = new Vector2();
  group.add(filmShape, splats, contact, dust);
  farShell.add(twin, farContact, farDust);
  let shellRadius = 1;
  let punctured = false;
  let haveDustFrame = false;
  const rimEye = new Vector3();
  const drift = new Vector3();
  const viewAxis = new Vector3();
  return {
    group,
    previewOrigin: film.previewOrigin,
    get usesCap() {
      return film.useCap;
    },
    animate(age, burstTime, eye, pixelDepthAxis, floorY, motion) {
      const r = group.scale.x;
      const clearance = Math.max(0, center.y - floorY - r);
      const groundContact = 1 - Math.min(1, clearance / (0.25 * r));
      localEye.subVectors(eye, center).divideScalar(r);
      scaleSide(localEye, squeeze, 1 / squeeze.z);
      const distance = localEye.length();
      const gap = Math.max(0, distance - 1);
      // Ease the silhouette through the eye plane when strafing across the surface.
      // An unmodified sphere sweeps across half the view in the last few centimetres.
      const t = Math.min(1, gap / 0.55);
      const shellScale = 1 + gap * (1 - t * t * (3 - 2 * t));
      window.scale.setScalar(shellScale);
      splats.scale.setScalar(shellScale);
      shellRadius = r * shellScale;
      // Keep the window beyond the camera's near plane.
      film.closest = 0.05 / shellRadius;
      const ratio = distance / shellScale;
      placeContactRim(contact, localEye, shellScale, ratio, burstTime);
      film.useCap = ratio < contactLimit;
      window.geometry = film.useCap ? cap : sphere;
      if (film.useCap) {
        rimCircle.set(
          contact.position.length() / shellScale,
          contact.scale.x / shellScale,
        );
        contact.updateMatrix();
        film.capMatrix
          .makeScale(1 / shellScale, 1 / shellScale, 1 / shellScale)
          .multiply(contact.matrix);
      } else rimCircle.set(1 / ratio, Math.sqrt(1 - 1 / (ratio * ratio)));
      film.time = age + motion.shift + phase;
      // The folds and the body's stretch stay at full strength up close: the cap,
      // contact rim and sparks follow them. Only the lean eases out near the surface.
      const freeRim = Math.min(1, Math.max(0, (ratio - contactLimit) * 2.5));
      film.wave = motion.ripple;
      film.shellShape.copy(motion.shape);
      viewAxis.copy(pixelDepthAxis).normalize();
      updateContactWidth(
        contact,
        center,
        film.time,
        eye,
        viewAxis,
        film.wave,
        film.shellShape,
      );
      film.shellPose.set(
        freeRim * motion.lean.x,
        freeRim * motion.lean.y,
        groundContact,
        0,
      );
      // Sparks trail the bubble while it darts about.
      scaleSide(drift.copy(motion.velocity), squeeze).multiplyScalar(
        r / motion.radius / unit,
      );
      // Up close more of the sphere grazes the view; narrow the rim so it stays a line.
      const rim = Math.min(1, Math.max(0.25, gap / 1.2));
      if (burstTime >= 0 && !punctured) {
        punctured = true;
        film.burstEye.copy(localEye).divideScalar(shellScale);
        placePunctures(film.punctures, film.burstEye, phase);
        for (const mesh of [splats, twin, dust, farDust]) {
          mesh.setParameter("punctures", film.punctures);
          mesh.setParameter("burstEye", film.burstEye);
        }
      }
      film.burst = burstTime;
      for (const mesh of [splats, dust]) {
        mesh.setParameter("origin", center);
        mesh.setParameter("eye", eye);
      }
      splats.setParameter("radius", shellRadius);
      for (const mesh of [splats, twin]) {
        mesh.setParameter("viewAxis", viewAxis);
        mesh.setParameter("age", age);
        mesh.setParameter("rim", rim);
        mesh.setParameter("shapeTime", film.time);
        mesh.setParameter("wave", film.wave);
        mesh.setParameter("shellPose", film.shellPose);
        mesh.setParameter("shellShape", film.shellShape);
        mesh.setParameter("burst", burstTime);
      }

      // Keep the last intact dust positions and visibility while the film keeps tearing.
      if (burstTime < 0 || !haveDustFrame || !group.visible) {
        haveDustFrame = true;
        rimEye.copy(localEye).divideScalar(shellScale);
        const dustAge = age - Math.max(0, burstTime);
        for (const mesh of [dust, farDust]) {
          mesh.setParameter("rimEye", rimEye);
          mesh.setParameter("rimRadius", shellRadius / unit);
          mesh.setParameter("rimCircle", rimCircle);
          mesh.setParameter("rimPixelDepthAxis", pixelDepthAxis);
          mesh.setParameter("age", dustAge);
          mesh.setParameter("shapeTime", dustAge + phase);
          mesh.setParameter("wave", film.wave);
          mesh.setParameter("shellPose", film.shellPose);
          mesh.setParameter("shellShape", film.shellShape);
          mesh.setParameter("rim", rim);
          mesh.setParameter("drift", drift);
        }
      }
      for (const mesh of [dust, farDust]) {
        mesh.setParameter("pixelDepthAxis", pixelDepthAxis);
        mesh.setParameter("burst", burstTime);
      }
    },
    /**
     * Place the twin for the far world's view: this bubble scaled by `scale` about the
     * eye and moved with it to `view`, so every Splat lands on the same pixel.
     */
    placeTwin(eye, view, scale) {
      farShell.position.subVectors(center, eye).multiplyScalar(scale).add(view);
      farShell.scale.setScalar(scale * group.scale.x);
      twin.scale.copy(splats.scale);

      farContact.position.copy(contact.position);
      farContact.quaternion.copy(contact.quaternion);
      farContact.scale.copy(contact.scale);
      farContact.opacity = contact.opacity;
      farContact.visible = contact.visible;
      updateContactWidth(
        farContact,
        farShell.position,
        film.time,
        view,
        viewAxis,
        film.wave,
        film.shellShape,
      );
      for (const mesh of [twin, farDust]) {
        mesh.setParameter("origin", farShell.position);
        mesh.setParameter("eye", view);
      }
      twin.setParameter("radius", scale * shellRadius);
      farDust.setParameter("dustUnit", scale * unit);
      return farShell;
    },
    dispose() {
      group.removeFromParent();
      farShell.removeFromParent();
      for (const mesh of [splats, twin, dust, farDust, contact, farContact]) {
        mesh.splats = undefined;
        mesh.dispose();
      }
      window.dispose();
    },
  };
}
