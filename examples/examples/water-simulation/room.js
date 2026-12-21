import { BackSide, BoxGeometry, Mesh, Vector2, Vector3 } from "three";
import { positionWorld, select, uniform, vec2 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { display } from "./display.js";
import { roomBounds, studioColor } from "./studio.js";
import { createStudioSurfaces } from "./studioSurfaces.js";

// The hall is a box seen from the inside.
export function createRoom() {
  const surfaces = createStudioSurfaces();
  // Where the container stands, how far its shadow reaches, and how dark it
  // is.
  const container = uniform(new Vector3());
  const shadow = uniform(new Vector2());
  // The container shades the floor under and around it.
  const reach = positionWorld.xz
    .sub(container.xz)
    .sub(vec2(0.07, 0.06).mul(shadow.x))
    .length();
  const dark = reach.div(shadow.x);
  const shade = dark
    .mul(-0.8)
    .add(0.75)
    .max(dark.oneMinus().mul(0.7))
    .max(0)
    .mul(shadow.y);
  const material = new MeshBasicNodeMaterial({ side: BackSide });
  material.colorNode = display(studioColor(surfaces)).mul(
    select(positionWorld.y.lessThan(1e-3), shade.oneMinus(), 1),
  );
  const size = roomBounds.getSize(new Vector3());
  const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z), material);
  roomBounds.getCenter(mesh.position);
  return {
    mesh,
    ready: surfaces.ready,
    // Call when the container has moved. size is how much room it takes.
    // shaded false leaves its shadow out.
    update(place, size, shaded = true) {
      container.value.copy(place);
      shadow.value.set(1.75 * size, shaded ? 0.04 : 0);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      surfaces.dispose();
    },
  };
}
