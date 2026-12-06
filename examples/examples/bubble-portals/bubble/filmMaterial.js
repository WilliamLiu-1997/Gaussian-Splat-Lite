import { DoubleSide } from "three";
import {
  Fn,
  If,
  cameraNear,
  cameraPosition,
  max,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  normalView,
  positionGeometry,
  positionView,
  reference,
  screenCoordinate,
  select,
  sqrt,
  step,
  uniformTexture,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { bubbleShape, outlineWidth } from "./bubbleShape.js";
import { bubbleTear, tearEdge } from "./bubbleTear.js";
import { pearl, thinFilm } from "./filmColor.js";

export function createFilmMaterial(target) {
  const field = (name, type) => reference(`userData.${name}`, type);
  const squeezeWidth = field("squeezeWidth", "float");
  const time = field("time", "float");
  const wave = field("wave", "float");
  const shellPose = field("shellPose", "vec4");
  const shellShape = field("shellShape", "mat3");
  const closest = field("closest", "float");
  const burst = field("burst", "float");
  const burstEye = field("burstEye", "vec3");
  const punctures = field("punctures", "mat3");
  const useCap = field("useCap", "bool");
  const capMatrix = field("capMatrix", "mat4");
  const previewOrigin = field("previewOrigin", "vec2");
  const preview = uniformTexture(target).onObjectUpdate(
    ({ object }) => object.userData.preview,
  );
  const material = new MeshBasicNodeMaterial({
    alphaTest: 0.5,
    side: DoubleSide,
    toneMapped: false,
  });
  const normal = positionGeometry.normalize();
  const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const shape = bubbleShape(
    normal,
    eye.normalize(),
    time,
    wave,
    shellPose,
    shellShape,
    squeezeWidth,
  );
  const surface = positionGeometry.mul(shape.radius);
  // Pull the window forward along each eye ray, in front of all of this world's bubble
  // Splats: it covers the same pixels, and inside it the twin drawn into the far world
  // shows them instead. Front and back keep their order.
  const ray = surface.sub(eye);
  const distance = ray.length();
  const direction = ray.div(distance);
  const middle = eye.dot(direction).negate();
  const glitter = middle.sub(
    sqrt(
      max(
        0,
        middle
          .mul(middle)
          .sub(eye.dot(eye))
          .add(1.8 * 1.8),
      ),
    ),
  );
  const pulled = glitter.max(closest).min(distance);
  // A hemisphere with its equator on the contact Splats gives the window their exact
  // projected contour, including when that contour passes through the camera plane.
  // Widen each meridian of the cap like the film's, so the folds and the body's stretch
  // stay up close: seen from the eye the silhouette angle scales by the same width.
  const capAcross = capMatrix.mul(
    vec4(positionGeometry.x, positionGeometry.y, 0, 0),
  ).xyz;
  const capWidth = outlineWidth(
    capAcross.div(capAcross.length().max(1e-6)),
    eye.normalize(),
    time,
    wave,
    shellShape,
    squeezeWidth,
  ).width;
  const capPoint = capMatrix.mul(
    vec4(positionGeometry.xy.mul(capWidth), positionGeometry.z, 1),
  ).xyz;
  const capDepth = modelViewMatrix.mul(vec4(capPoint, 1)).z.negate();
  const pull = cameraNear.mul(3).div(capDepth.max(cameraNear)).min(1);
  const filmPoint = select(useCap, capPoint, surface);
  const pullScale = select(
    useCap,
    pull,
    mix(pulled, distance, 0.02).div(distance),
  );
  material.positionNode = eye.add(filmPoint.sub(eye).mul(pullScale));

  // Undo the vertex pull in perspective interpolation to locate the tear on the original film.
  const filmPosition = varying(vec4(filmPoint, 1).mul(pullScale));
  const tear = bubbleTear(
    filmPosition.xyz.div(filmPosition.w),
    burstEye,
    punctures,
    burst,
  );
  const ahead = tear.w.sub(burst);
  material.opacityNode = step(0, ahead);
  // The close-up cap meets the rim at its equator; the full film meets it at grazing incidence.
  const filmFacing = varying(
    select(useCap, positionGeometry.z, shape.normal.dot(direction)).mul(
      pullScale,
    ),
  ).div(filmPosition.w);
  material.colorNode = Fn(() => {
    const seen = preview.load(screenCoordinate.sub(previewOrigin)).rgb.toVar();
    const glow = filmFacing.abs().saturate().oneMinus().pow2().mul(0.12);
    seen.assign(mix(seen, vec3(0.9, 0.85, 1), glow));
    If(burst.greaterThanEqual(0), () => {
      const facing = normalView.dot(positionView.negate().normalize()).abs();
      const film = thinFilm(normal, facing, time);
      const edge = tearEdge(tear, burst, time);
      seen.assign(mix(seen, pearl(film, 0.1), edge.mul(0.85)));
    });
    return seen;
  })();
  return material;
}
