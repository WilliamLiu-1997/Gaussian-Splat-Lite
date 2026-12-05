import {
  ColorManagement,
  HalfFloatType,
  RenderTarget,
  Vector2,
  Vector3,
} from "three";
import { createBubbleAssets } from "../bubble/bubbleAssets.js";
import { createBubbleFilm } from "../bubble/bubbleFilm.js";
import { createBubbleMotion } from "../bubble/bubbleMotion.js";
import { scaleSide } from "../bubble/bubbleSqueeze.js";
import { cross } from "./crossing.js";
import { preparePortalModifiers } from "./portalModifiers.js";
import { findOpenings } from "./portalPlacement.js";
import { createPortalView } from "./portalView.js";

const interval = 10;
const burstDuration = 1.1;

function createTarget() {
  return new RenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    colorSpace: ColorManagement.workingColorSpace,
  });
}

function createEnd(map, opening, phase, pool, target) {
  const film = createBubbleFilm(
    target.texture,
    phase,
    map.metre,
    pool,
    opening.squeeze,
  );
  map.openings.add(film.group);
  return { ...opening, center: film.group.position, map, target, film };
}

function aimStream(end, yaw) {
  const { anchor, scan } = end.map;
  anchor.position.copy(end.floor);
  anchor.position.y += scan.eyeHeight;
  anchor.rotation.y = yaw;
}

export function createBubblePortals(renderer, camera) {
  const view = createPortalView(renderer, camera);
  const pool = createBubbleAssets();
  const viewport = new Vector2();
  const pixelDepthAxis = new Vector3();
  const pairs = new Set();
  const previousEye = new Vector3();
  const previousFeet = new Vector3();
  let current;
  let nextAt = 0;
  let first = true;
  let nextCrossMap;
  let search;

  function retire(time) {
    if (!current) return;
    current.popAt = time;
    const [a, b] = current.ends;
    if (a.map === b.map && a.map.stream.hasCamera(a.map.viewer))
      a.map.stream.deleteCamera(a.map.anchor);
    current = undefined;
  }

  function spawn(time, from, getOther, feet, yaw) {
    nextCrossMap ??= Math.random() < 0.5;
    const to = nextCrossMap ? getOther() : from;
    if (!to.walkable) return 0.75;
    search ??= findOpenings(from, to, feet.clone(), yaw, first);
    const deadline = performance.now() + 1;
    let result;
    do {
      result = search.next();
    } while (!result.done && performance.now() < deadline);
    if (!result.done) return 0;
    search = undefined;
    if (!result.value) return 0.75;
    const [entry, landing] = result.value;

    retire(time);
    const phase = Math.random() * 2 * Math.PI;
    const a = createEnd(from, entry, phase, pool, createTarget());
    const b = createEnd(
      to,
      landing,
      phase,
      pool,
      from === to ? createTarget() : a.target,
    );
    aimStream(b, entry.angle);
    to.stream.setCamera(to.anchor);
    current = {
      ends: [a, b],
      motion: createBubbleMotion(entry.size / from.metre, phase),
      born: time,
      popAt: Number.POSITIVE_INFINITY,
    };
    pairs.add(current);
    nextCrossMap = undefined;
    first = false;
    return interval;
  }

  function remove(pair) {
    const [a, b] = pair.ends;
    a.film.dispose();
    b.film.dispose();
    a.target.dispose();
    if (b.target !== a.target) b.target.dispose();
    pairs.delete(pair);
  }

  function update(time, map, getOther, feet, yaw) {
    // The walker can also respawn after falling out of the scan.
    const walked =
      !first &&
      !feet.equals(previousFeet) &&
      previousFeet.distanceToSquared(feet) <= map.scan.eyeHeight ** 2;
    if (time >= nextAt) nextAt = time + spawn(time, map, getOther, feet, yaw);
    let travel;
    for (const pair of pairs) {
      const age = time - pair.born;
      if (time - pair.popAt >= burstDuration) {
        remove(pair);
        continue;
      }
      if (pair !== current) continue;
      const { motion } = pair;
      motion.update(age);
      for (const end of pair.ends) {
        scaleSide(end.center.copy(motion.offset), end.squeeze)
          .multiplyScalar(end.size)
          .add(end.floor);
        end.film.group.scale.setScalar(end.size * motion.radius);
      }
      if (!walked) continue;
      for (const [i, end] of pair.ends.entries()) {
        if (end.map !== map) continue;
        travel = cross(
          end,
          pair.ends[1 - i],
          previousEye,
          camera.position,
          feet,
        );
        if (travel) {
          search = undefined;
          aimStream(end, yaw + Math.PI);
          break;
        }
      }
    }
    previousEye.copy(travel ? travel.eye : camera.position);
    previousFeet.copy(travel ? travel.landing : feet);
    return travel;
  }

  function drawView(map, time) {
    if (!map) return;
    view.updateFrustum();
    renderer.getSize(viewport);
    camera
      .getWorldDirection(pixelDepthAxis)
      .multiplyScalar(2 / (viewport.y * camera.projectionMatrix.elements[5]));
    for (const { ends, born, popAt, motion } of pairs) {
      for (const [i, end] of ends.entries()) {
        if (end.map !== map) continue;
        // Bursting dust keeps its release pose and flies beyond the intact shell.
        if (time < popAt && !view.seesFilm(end, motion)) {
          end.film.group.visible = false;
          continue;
        }
        end.film.animate(
          time - born,
          time >= popAt ? time - popAt : -1,
          camera.position,
          pixelDepthAxis,
          end.floor.y,
          motion,
        );
        end.film.group.visible = true;
        view.draw(end, ends[1 - i], motion.extent);
      }
    }
  }

  function clear() {
    search = undefined;
    retire(0);
    for (const pair of pairs) remove(pair);
    first = true;
    nextAt = 0;
    nextCrossMap = undefined;
  }

  return {
    /** Open and bursting pairs: { ends, motion, born, popAt }. Read only. */
    pairs,
    prepare(mainSplats) {
      return Promise.all([
        preparePortalModifiers(mainSplats),
        preparePortalModifiers(view.splats),
      ]);
    },
    update,
    drawView,
    clear,
    dispose() {
      clear();
      pool.dispose();
      view.dispose();
    },
  };
}
