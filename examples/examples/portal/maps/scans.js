import { Vector3 } from "three";

// The two scans the portals join. Positions are the walker's spawn (feet) and the point
// it first looks at; eyeHeight sets the scale of a metre in each scan.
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
};
