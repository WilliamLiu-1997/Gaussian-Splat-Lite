import * as THREE from "three";
import { fromHalf, uintBitsToFloat } from "../utils/numeric.js";
import {
  decodeQuatSmallestThree32ToArray,
  decodeSplatOpacity,
} from "./splatCodec.js";

function readColor(words, i, color) {
  color.r = fromHalf(words[i] & 0xffff);
  color.g = fromHalf(words[i] >>> 16);
  color.b = fromHalf(words[i + 1] & 0xffff);
}

function readScales(words, i, scales) {
  scales.x = Math.exp(fromHalf(words[i + 1] >>> 16));
  scales.y = Math.exp(fromHalf(words[i + 2] & 0xffff));
  scales.z = Math.exp(fromHalf(words[i + 2] >>> 16));
}

function readHalfScales(halves, i, scales) {
  scales.set(
    Math.exp(halves[i * 2 + 3]),
    Math.exp(halves[i * 2 + 4]),
    Math.exp(halves[i * 2 + 5]),
  );
}

export function decodeSplat([a, b], index) {
  const i = index * 4;
  const result = {
    center: new THREE.Vector3(
      uintBitsToFloat(a[i]),
      uintBitsToFloat(a[i + 1]),
      uintBitsToFloat(a[i + 2]),
    ),
    scales: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    color: new THREE.Color(),
    opacity: decodeSplatOpacity(a[i + 3]),
  };
  readScales(b, i, result.scales);
  decodeQuatSmallestThree32(b[i + 3], result.quaternion);
  readColor(b, i, result.color);
  return result;
}

export function createSplatSample(options) {
  const splat = { index: 0, storageIndex: 0 };
  if (options.center !== false) splat.center = new THREE.Vector3();
  if (options.scales !== false) splat.scales = new THREE.Vector3();
  if (options.quaternion !== false) splat.quaternion = new THREE.Quaternion();
  if (options.color !== false) splat.color = new THREE.Color();
  if (options.opacity !== false) splat.opacity = 0;
  return splat;
}

export function createSplatReader(splat, centers, [a, b]) {
  const { center, scales, quaternion, color } = splat;
  const readOpacity = splat.opacity !== undefined;
  const halves =
    (scales || color) && globalThis.Float16Array
      ? new globalThis.Float16Array(b.buffer, b.byteOffset, b.length * 2)
      : undefined;
  if (center && scales && quaternion && color && readOpacity && halves) {
    return (index, storageIndex) => {
      const i = storageIndex * 4;
      splat.index = index;
      splat.storageIndex = storageIndex;
      center.fromArray(centers, i);
      readHalfScales(halves, i, scales);
      decodeQuatSmallestThree32(b[i + 3], quaternion);
      splat.opacity = decodeSplatOpacity(a[i + 3]);
      color.fromArray(halves, i * 2);
      return splat;
    };
  }
  return (index, storageIndex) => {
    const i = storageIndex * 4;
    splat.index = index;
    splat.storageIndex = storageIndex;
    if (center) center.fromArray(centers, i);
    if (scales) {
      if (halves) readHalfScales(halves, i, scales);
      else readScales(b, i, scales);
    }
    if (quaternion) decodeQuatSmallestThree32(b[i + 3], quaternion);
    if (readOpacity) splat.opacity = decodeSplatOpacity(a[i + 3]);
    if (color) {
      if (halves) color.fromArray(halves, i * 2);
      else readColor(b, i, color);
    }
    return splat;
  };
}

const decodedQuaternion = [0, 0, 0, 1];
export function decodeQuatSmallestThree32(encoded, out) {
  decodeQuatSmallestThree32ToArray(encoded, decodedQuaternion);
  return out.fromArray(decodedQuaternion);
}
