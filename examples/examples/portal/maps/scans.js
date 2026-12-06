import { Vector3 } from "three";

// position is the walker's feet at spawn, target is its look-at point.
export const scans = {
  hotel: {
    name: "Hotel Old Mill",
    background: 0x87ceeb,
    directory: "Hotel-Old-Mill-SOG",
    source: "https://superspl.at/scene/d27352df",
    author: "yabemute",
    eyeHeight: 3,
    position: new Vector3(86.32, -8.8, 75.32),
    target: new Vector3(60.76, -7.7, 53.6),
  },
  trogir: {
    name: "Trogir",
    background: 0x182535,
    directory: "Trogir-SOG",
    source: "https://superspl.at/scene/14bac5b2",
    author: "tosolini",
    eyeHeight: 1.4,
    position: new Vector3(14.775, -0.5, 42.9),
    target: new Vector3(16.262, 0.72, 44.223),
  },
  him: {
    name: "HIM",
    background: 0x000000,
    directory: "HIM-SOG",
    source: "https://superspl.at/scene/074676b2",
    author: "shehabmekky",
    license: "by-nc",
    eyeHeight: 1,
    position: new Vector3(-2.7, -2, -7.4),
    target: new Vector3(-2, 0.74, -4.19),
  },
  reception: {
    name: "Reception room",
    background: 0x000000,
    directory: "Reception-room-SOG",
    source: "https://superspl.at/scene/bda7d0fb",
    author: "ethan3111",
    eyeHeight: 20,
    position: new Vector3(7.7, 0.3, 45.6),
    target: new Vector3(1.69, 18.22, -4.82),
  },
};

export function pickDestination(currentId, previousId) {
  const others = Object.keys(scans).filter(
    (id) => id !== currentId && id !== previousId,
  );
  return others[Math.floor(Math.random() * others.length)];
}
