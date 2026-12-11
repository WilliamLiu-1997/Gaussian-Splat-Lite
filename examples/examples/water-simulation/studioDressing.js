import { float, mix, smoothstep, vec2, vec3 } from "three/tsl";
import { inside, strip, wrap } from "./studioWindows.js";

// A framed painting centered on (x, y). picture gives its colors from a
// position across it, 0 to 1 each way.
function painting(u, v, w, color, light, { x, y, width, height, picture }) {
  const edge = u
    .sub(x)
    .abs()
    .sub(width / 2)
    .max(
      v
        .sub(y)
        .abs()
        .sub(height / 2),
    );
  const shadow = u
    .sub(x + 0.045)
    .abs()
    .sub(width / 2)
    .max(
      v
        .sub(y - 0.05)
        .abs()
        .sub(height / 2),
    );
  color.mulAssign(inside(shadow.negate(), w.add(0.024)).mul(-0.27).add(1));
  const frame = vec3(0.38, 0.235, 0.1)
    .mul(light)
    .mul(strip(edge.add(0.022), 0.012, w).mul(0.72).add(0.82));
  color.assign(mix(color, frame, inside(edge.negate(), w)));
  const at = vec2(
    u.sub(x - width / 2 + 0.07).div(width - 0.14),
    v.sub(y - height / 2 + 0.07).div(height - 0.14),
  );
  color.assign(
    mix(
      color,
      picture(at, w.div(height - 0.14)).mul(light),
      inside(edge.add(0.07).negate(), w),
    ),
  );
}

export const walls = {
  // Facing the windows: a sideboard and two paintings.
  east: {
    light: 0.84,
    dressing(u, v, w, color, light) {
      const body = inside(float(3).sub(u.abs()), w).mul(
        inside(float(0.82).sub(v), w),
      );
      const drawers = inside(
        wrap(u.add(3), 1.5).sub(0.75).abs().sub(0.008),
        w,
      ).mul(inside(v.sub(0.78).abs().sub(0.008), w));
      const front = wrap(u.add(3), 1.5).sub(0.75);
      const inset = float(0.64)
        .sub(front.abs())
        .min(float(0.265).sub(v.sub(0.44).abs()));
      const wood = vec3(0.25, 0.135, 0.068)
        .mul(drawers.mul(0.5).add(0.5))
        .mul(strip(inset, 0.014, w).mul(-0.38).add(1))
        .add(vec3(0.12, 0.08, 0.05).mul(inside(v.sub(0.8), w)));
      color.assign(mix(color, wood.mul(light), body));
      const pull = inside(float(0.09).sub(front.abs()), w).mul(
        strip(v.sub(0.64), 0.018, w),
      );
      color.assign(
        mix(color, vec3(0.63, 0.4, 0.16).mul(light), pull.mul(body)),
      );
      painting(u, v, w, color, light, {
        x: -1.6,
        y: 2.2,
        width: 1.9,
        height: 1.4,
        picture: (at, edge) => {
          const peak = float(0.82).sub(at.x.sub(0.37).abs().mul(1.35));
          const ridge = float(0.62).sub(at.x.sub(0.78).abs().mul(1.1));
          const snowline = at.x.sub(0.37).abs().sub(0.06).abs().add(0.55);
          const rock = mix(
            vec3(0.15, 0.29, 0.32),
            vec3(0.98, 0.94, 0.8),
            inside(at.y.sub(snowline), edge),
          );
          const mountains = mix(
            vec3(0.88, 0.69, 0.49),
            rock,
            inside(peak.max(ridge).sub(at.y), edge),
          );
          const foothills = at.x.mul(5).sin().mul(0.09).add(0.26);
          return mix(
            mountains,
            vec3(0.07, 0.18, 0.16),
            inside(foothills.sub(at.y), edge),
          );
        },
      });
      painting(u, v, w, color, light, {
        x: 1.6,
        y: 2.2,
        width: 1.9,
        height: 1.4,
        picture: (at, edge) => {
          const sea = mix(
            vec3(0.08, 0.36, 0.4),
            vec3(0.59, 0.8, 0.79),
            inside(at.y.sub(0.28), edge),
          );
          const aboveDeck = at.y.sub(0.36);
          const sail = at.x
            .sub(0.23)
            .mul(1.85)
            .sub(aboveDeck)
            .min(float(0.51).sub(at.x))
            .min(aboveDeck);
          const jib = float(0.76)
            .sub(at.x)
            .mul(2)
            .sub(aboveDeck)
            .min(at.x.sub(0.54))
            .min(aboveDeck);
          const mainsail = mix(sea, vec3(0.98, 0.93, 0.76), inside(sail, edge));
          const sails = mix(mainsail, vec3(0.8, 0.25, 0.13), inside(jib, edge));
          const keel = at.y.sub(0.24);
          const hull = keel
            .min(float(0.32).sub(at.y))
            .min(keel.add(0.22).sub(at.x.sub(0.5).abs()));
          return mix(sails, vec3(0.055, 0.12, 0.18), inside(hull, edge));
        },
      });
    },
  },
  // A doorway and a landscape.
  south: {
    light: 0.72,
    dressing(u, v, w, color, light) {
      const door = inside(float(0.9).sub(u.sub(3.4).abs()), w).mul(
        inside(float(3.1).sub(v), w),
      );
      const trim = inside(float(1.04).sub(u.sub(3.4).abs()), w).mul(
        inside(float(3.24).sub(v), w),
      );
      color.assign(mix(color, vec3(0.84, 0.83, 0.8).mul(light), trim));
      const panel = float(0.32)
        .sub(u.sub(3.4).abs().sub(0.41).abs())
        .min(float(0.59).sub(wrap(v.sub(0.12), 1.45).sub(0.725).abs()));
      const timber = vec3(0.245, 0.132, 0.072)
        .mul(light)
        .mul(
          inside(panel, w)
            .mul(-0.21)
            .add(1)
            .add(strip(panel, 0.025, w).mul(0.34)),
        );
      color.assign(mix(color, timber, door));
      const handle = inside(float(0.11).sub(u.sub(3.98).abs()), w).mul(
        strip(v.sub(1.12), 0.021, w),
      );
      color.assign(mix(color, vec3(0.63, 0.4, 0.16).mul(light), handle));
      painting(u, v, w, color, light, {
        x: -3,
        y: 2.4,
        width: 2.8,
        height: 1.7,
        picture: (at) =>
          mix(
            mix(
              vec3(0.2, 0.3, 0.16),
              vec3(0.4, 0.46, 0.3),
              at.x.mul(9).sin().mul(0.5).add(0.5),
            ),
            vec3(0.7, 0.8, 0.88),
            smoothstep(0.42, 0.46, at.y.sub(at.x.mul(4).sin().mul(0.06))),
          ),
      });
    },
  },
  west: { light: 0.58, windows: true },
  north: { light: 0.64, windows: true },
};
