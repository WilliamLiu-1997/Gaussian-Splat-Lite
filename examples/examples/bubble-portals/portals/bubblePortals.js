import { Vector2, Vector3 } from "three";
import { createBubbleAssets } from "../bubble/bubbleAssets.js";
import { createBubbleFilm } from "../bubble/bubbleFilm.js";
import { createBubbleMotion } from "../bubble/bubbleMotion.js";
import { scaleHorizontal } from "../bubble/bubbleSqueeze.js";
import { pickDestination } from "../maps/scans.js";
import { cross } from "./crossing.js";
import { preparePortalModifiers } from "./portalModifiers.js";
import { findOpenings } from "./portalPlacement.js";
import { createTarget } from "./portalPreview.js";
import { createPortalView } from "./portalView.js";

const interval = 10;
const burstDuration = 1.1;

function createEnd(map, opening, phase, pool, target) {
  const film = createBubbleFilm(
    target.texture,
    phase,
    map.body.metre,
    pool,
    opening.squeeze,
  );
  map.openings.add(film.group);
  return {
    ...opening,
    center: film.group.position,
    viewCenter: new Vector3(),
    map,
    target,
    film,
  };
}

function aimStream(end, yaw) {
  const { anchor, scan } = end.map;
  anchor.position.copy(end.floor);
  anchor.position.y += scan.eyeHeight;
  anchor.rotation.y = yaw;
}

export function createBubblePortals(renderer, camera, getMap) {
  const view = createPortalView(renderer, camera);
  const pool = createBubbleAssets();
  const viewport = new Vector2();
  const pixelDepthAxis = new Vector3();
  const pairs = new Set();
  const previousEye = new Vector3();
  const previousFeet = new Vector3();
  const searchOrigin = new Vector3();
  let current;
  let nextAt = 0;
  let retryAt = 0;
  let nextMap;
  let searchYaw = 0;
  let search;
  let openings;

  function retire(time) {
    if (!current) return;
    current.popAt = time;
    current = undefined;
  }

  function prepareNext(from) {
    const previous = current?.ends.find((end) => end.map !== from);
    const map = getMap(pickDestination(from.id, previous?.map.id));
    nextMap = map;
    map.ready.catch(() => {
      if (nextMap === map) nextMap = undefined;
    });
  }

  function spawn(time, from, feet, yaw) {
    if (time < retryAt) return;
    if (!nextMap) prepareNext(from);
    const to = nextMap;
    if (!to.walkable) return;
    // A prepared entrance should still be near the player and in their view.
    if (
      searchOrigin.distanceToSquared(feet) > from.body.metre ** 2 ||
      Math.cos(yaw - searchYaw) < Math.cos(Math.PI / 6)
    ) {
      search = undefined;
      openings = undefined;
    }
    if (!openings) {
      if (!search) {
        searchOrigin.copy(feet);
        searchYaw = yaw;
        search = findOpenings(from, to, searchOrigin, yaw);
      }
      const deadline = performance.now() + 1;
      let result;
      do {
        result = search.next();
      } while (!result.done && performance.now() < deadline);
      if (!result.done) return;
      search = undefined;
      openings = result.value;
      if (!openings) {
        prepareNext(from);
        retryAt = time + 0.75;
        return;
      }
    }
    if (time < nextAt) return;
    const [entry, landing] = openings;
    openings = undefined;

    retire(time);
    const phase = Math.random() * 2 * Math.PI;
    const a = createEnd(from, entry, phase, pool, createTarget());
    const b = createEnd(to, landing, phase, pool, a.target);
    aimStream(b, entry.angle);
    to.stream.setCamera(to.anchor);
    current = {
      ends: [a, b],
      motion: createBubbleMotion(entry.size / from.body.metre, phase),
      born: time,
      popAt: Number.POSITIVE_INFINITY,
    };
    pairs.add(current);
    nextAt = time + interval;
    prepareNext(from);
  }

  function remove(pair) {
    const [a, b] = pair.ends;
    a.film.dispose();
    b.film.dispose();
    a.target.dispose();
    pairs.delete(pair);
  }

  function update(time, map, feet, yaw) {
    // The walker can also respawn after falling out of the scan.
    const walked =
      current &&
      !feet.equals(previousFeet) &&
      previousFeet.distanceToSquared(feet) <= map.scan.eyeHeight ** 2;
    spawn(time, map, feet, yaw);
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
        end.viewCenter.copy(end.floor).addScaledVector(motion.offset, end.size);
        scaleHorizontal(end.center.copy(motion.offset), end.squeeze)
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
          openings = undefined;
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
    openings = undefined;
    current = undefined;
    for (const pair of pairs) remove(pair);
    nextAt = 0;
    retryAt = 0;
    nextMap = undefined;
  }

  return {
    /** Open and bursting pairs: { ends, motion, born, popAt }. Read only. */
    pairs,
    prepareNext,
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
