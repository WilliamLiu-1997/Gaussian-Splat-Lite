import {
  BoxGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
} from "three";

export function createHandleCubes(parent, accent) {
  const geometry = new BoxGeometry();
  const normals = geometry.getAttribute("normal");
  const colors = [];
  for (let i = 0; i < normals.count; i++) {
    const shade = 0.8 + 0.16 * normals.getY(i) - 0.12 * normals.getX(i);
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));

  const material = new MeshBasicMaterial({
    color: accent,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const highlight = material.clone();
  highlight.vertexColors = false;

  return {
    add() {
      const cube = new Mesh(geometry, material);
      cube.renderOrder = 2;
      cube.raycast = () => {};
      parent.add(cube);
      return cube;
    },
    highlight(cube, active) {
      cube.material = active ? highlight : material;
    },
    setOpacity(value) {
      material.opacity = highlight.opacity = value;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      highlight.dispose();
    },
  };
}
