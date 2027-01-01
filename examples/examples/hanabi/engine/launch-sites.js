import { launchDepth, stageWidth } from "../show/metres.js";
import { score } from "../show/score.js";
import { groundPorts } from "./ports.js";

// The original six fan centres land on every eighteenth rack. Keep the
// same pitch out to the wings, with a single centre rack on the axis.
export const spacing = 0.52;
export const mouth = 1.46;
export const pitch = (stageWidth * 0.163) / 18;
export const halfRow = Math.round(stageWidth / (2 * pitch));
export const sites = Array.from({ length: 2 * halfRow + 1 }, (_, i) => {
  const x = (i - halfRow) * pitch;
  const sockets = Array.from({ length: 11 }, (_, j) => ({
    x: x + (j - 5) * spacing,
    y: mouth,
    z: launchDepth,
    column: j - 5,
    rack: i,
  }));
  return { x, z: launchDepth, sockets, pulses: [] };
});

const nearest = (value, limit) =>
  Math.min(limit, Math.max(-limit, Math.floor(value + 0.5)));
export function rackAt(x) {
  return sites[halfRow + nearest(x / pitch, halfRow)];
}
export function socketAt(x) {
  const rack = rackAt(x);
  return rack.sockets[5 + nearest((x - rack.x) / spacing, 5)];
}

// Aim the high shells almost overhead. For a few choreographed runs,
// choose a slightly inboard rack for opening palms and the reverse
// for crossing stars. The angle is local, independent of stage width.
// The seed and the socket are fixed, including during an orbit or seek.
function aerialSocket(e) {
  const bits = Math.imul(e.key ^ 0x2d73, 0x7feb352d) >>> 0;
  const trim = ((bits & 1023) + ((bits >>> 10) & 1023) - 1023) / 1024;
  let slope = (e.y >= 300 ? 0.029 : 0.048) * trim;
  if (Math.abs(e.x) > 55 && e.y < 300) {
    const side = Math.sign(e.x);
    if (e.name === "palm" || e.name === "happo")
      slope = side * 0.103 + 0.014 * trim;
    if (e.name === "crossette") slope = -side * 0.074 + 0.012 * trim;
  }
  return socketAt(e.x - slope * (e.y - mouth));
}

export const mounts = new Map();
function pulse(socket, at, span, strength) {
  sites[socket.rack].pulses.push({ at, span, strength, column: socket.column });
}

for (const lane of score)
  for (const e of lane.events) {
    if (!e.pattern.ground) {
      const socket = aerialSocket(e);
      pulse(
        socket,
        e.at - e.launch,
        0,
        0.72 + 0.64 * Math.min(1, e.liftRadius / 215),
      );
      mounts.set(e, socket);
      continue;
    }
    // All eleven jets of a fan use one frame, including offset exchanges.
    const sockets = groundPorts(e, spacing).map((p) => {
      const socket =
        e.name === "fan"
          ? rackAt(e.x).sockets[5 + Math.round((p.x - e.x) / spacing)]
          : socketAt(p.x);
      if (e.name !== "waterfall" || e.variant !== 0) {
        pulse(
          socket,
          e.at + p.delay,
          p.span,
          e.exposure * (e.name === "waterfall" ? 0.17 : 1),
        );
      }
      return socket;
    });
    mounts.set(e, sockets);
  }
