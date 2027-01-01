import { kinds, patterns } from "../fireworks/index.js";
import { counterpoint } from "./counterpoint.js";
import { crescendos } from "./crescendos.js";
import { matchBloomSizes } from "./formation.js";
import { harbourPassage } from "./harbourPassage.js";
import { highlights } from "./highlights.js";
import { overture, placeMetres } from "./metres.js";
import { panoramas } from "./panoramas.js";
import { acts, inks } from "./program.js";
import { weave } from "./repertoire.js";
import { transitions } from "./transitions.js";

export { launchDepth, stageAspect, stageWidth } from "./metres.js";
export { acts };
export const duration = 600;

const mod = (a, n) => ((a % n) + n) % n;
const pick = (list, i) => list[mod(i, list.length)];
const slotDuration = (bank) => (bank < 6 ? 6 : 4);
const distribution = [15, 15, 7, 7, 7, 7, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4];
export const score = distribution.map((weight) => ({ weight, events: [] }));
const counters = new Map();
function nextForm(name) {
  const count = counters.get(name) ?? 0;
  counters.set(name, count + 1);
  return count % patterns[name].variants.length;
}
function add(bank, ...args) {
  const events = score[bank].events;
  events.push(makeCue(bank, events.length, ...args));
}
function makeCue(
  bank,
  index,
  when,
  name,
  variant,
  palette,
  x,
  y,
  r,
  z,
  exposure = 1,
) {
  const family = patterns[name];
  const profile = family.profiles?.[variant];
  const pattern = profile ? { ...family, ...profile } : family;
  const key = bank * 137 + 23 * index + 11;
  return {
    at: mod(when, duration),
    name,
    variant,
    pattern,
    kind: kinds.indexOf(name),
    inks: inks[palette],
    x,
    y,
    r,
    z,
    key,
    exposure,
    opening: bank === 0 && when === 0,
  };
}

const jewels = [
  "peony",
  "crossette",
  "bees",
  "strobe",
  "dahlia",
  "botan",
  "palm",
  "happo",
  "jikansa",
];
const poses = [
  -0.036, 0.138, -0.132, 0.004, 0.12, -0.1, 0.15, -0.017, -0.163, 0.05,
];
const replyBeat = [2.93, 2.52, 3.46, 2.71, 3.2, 2.88, 3.13, 2.61, 3.4, 2.78];
// Occasional single-shell showcases. Reserve the whole sky through the
// break and the first few seconds of the fall, including the lower banks.
const features = new Set([54, 132, 192, 306, 366, 450, 552]);
const fiveColours = ["pink", "lime", "orange", "aqua", "red"];
const finale = [
  ["silk", "fire", "silk", "scarlet"],
  ["scarlet", "silk", "scarlet", "silk"],
  ["silk", "silk", "silk", "pearl"],
  ["silk", "pearl", "silk", "pearl"],
];
// Time offsets within the six-second pairs make individual calls quick,
// let a long willow settle, and bring the last two volleys together.
const accents = [0, -0.46, 0.18, -0.34, 0.53, 0.14, -0.57, 0.32, -0.14, 0.2];
for (const [part, a] of acts.entries()) {
  const at = part * 60;
  const ink = (i) => pick(a.palette, i);
  for (let k = 0; k < 10; k++) {
    const t = at + 6 * k;
    const opening = t < 24;
    const coda = finale[(t - 576) / 6];
    const feature = features.has(t);
    const solo = feature || (!coda && t !== 0 && (k + a.beat) % 5 === 2);
    const lead = t === 594 ? "brocade" : a.leads[k],
      reply = a.replies[k];
    const x = solo || coda ? 0 : pick(poses, k + part * 3);
    const crown = lead === "willow" || lead === "shidare";
    const rise = solo ? 62 : crown ? 66 : 62 + 3 * Math.sin(t * 0.3);
    const radius = feature
      ? 39
      : solo
        ? 36
        : 34 - 2.6 * Math.abs(Math.sin(t * 0.15));
    const beat = k + 3 * part;
    const start = t + (opening || feature || coda ? 0 : pick(accents, beat));
    const turn = pick(replyBeat, k + part);
    let answer = turn;
    if (feature) answer = crown ? 4.48 : 3.61;
    else if (features.has(t + 6) || t === 312) answer = 1.97;
    else if (t === 594) answer = 3.08;
    else if (!opening && !coda) answer -= 0.72 * pick(accents, beat + 3);
    // The five-colour battery gets two clean passes under a single gold canopy.
    const wide = t === 318;
    add(
      0,
      start,
      lead,
      t === 594 ? 0 : nextForm(lead),
      coda?.[0] ?? (wide ? "silk" : ink(k)),
      wide ? 0 : x,
      wide ? 77 : rise,
      wide ? 24 : radius,
      t === 0 ? 5 : Math.cos(t) * 6,
    );
    add(
      1,
      start + answer,
      reply,
      nextForm(reply),
      coda?.[1] ?? ink(k + 2),
      coda ? 0 : x < 0 ? 0.16 : -0.147,
      coda ? 66 : 57 + Math.sin(t) * 4,
      coda ? 33 : 28 + Math.cos(t) * 2,
      -8,
      wide ? 0 : 1,
    );
    for (let phase = 0; phase < 2; phase++) {
      const finalWings =
        t === 594 ? ["willow", "strobe"] : t === 588 ? ["brocade"] : [];
      const name =
        finalWings[phase] ?? pick(a.wings, k * 2 + phase + Math.floor(k / 3));
      const form = finalWings[phase] ? 0 : nextForm(name);
      const swing = pick(
        [0.18, 0.56, -0.33, 0.75, 0.08, -0.24],
        k + phase + a.beat,
      );
      // Sometimes a wing leads the break, sometimes it follows as an echo.
      const spread = coda
        ? 0.068
        : opening
          ? swing
          : swing * pick([1.45, 0.53, 1.16], beat + phase);
      const dt =
        (phase ? answer + 0.18 : 0.25) +
        (opening || coda || feature || features.has(t + 6)
          ? 0
          : pick([-0.55, 0.65, 0.09, -0.23, 0.42], beat + phase));
      for (let side = 0; side < 2; side++) {
        const offset = side === 0 ? -1 : 1;
        const first = t === 0 && phase === 0;
        const palette = first
          ? side
            ? "crown"
            : "festival"
          : (coda?.[2 + phase] ??
            ink(k + phase + 1 + (a.beat === 2 ? side : 0)));
        const xPos = first ? 0.294 : 0.313 + 0.041 * Math.sin(t + 1.5 * phase);
        const level =
          wide || (t === 312 && phase) || ((feature || t === 264) && !phase)
            ? 0
            : solo && !phase
              ? 0.92
              : 1;
        const h = (phase ? 44 : 52) + 3 * Math.sin(0.11 * t);
        const stagger =
          opening || coda ? 0 : 4.7 * Math.sin(0.71 * t + phase * 5 + offset);
        add(
          2 + side * 2 + phase,
          start + dt + side * spread,
          name,
          first ? 0 : form,
          palette,
          xPos * offset,
          coda ? 52 + phase * 4 : h + stagger,
          first
            ? 24
            : coda
              ? t === 594
                ? 30
                : 25
              : (phase ? 18 : 22) + stagger * 0.35,
          (phase ? 7 - 3 * offset : -7 + 3 * offset) + stagger,
          level,
        );
      }
    }
  }
  for (let k = 0; k < 15; k++) {
    const t = at + 4 * k;
    const baseGround = pick(a.ground, k),
      lowVariant = nextForm(baseGround);
    const baseRow = pick(jewels, 2 * k + part + Math.floor(k / 4)),
      rowVariant = nextForm(baseRow);
    const opening = t < 24;
    const coda = t >= 576;
    const quiet = (k + 2 * a.beat) % 6 === 3 && !coda;
    const feature =
      features.has(t) || features.has(t - 2) || features.has(t + 2);
    const five = t === 316 || t === 320;
    const crown = t === 264 || t === 500 || t === 580;
    const low = five ? "fan" : baseGround;
    const row =
      t === 596 ? "palm" : crown || t === 592 || t === 588 ? "peony" : baseRow;
    const continuous = ["arch", "wave"].includes(low);
    const arch = !opening && ["arch", "crossfire", "lattice"].includes(low);
    const sync = !["fan", "mine", "crossfire"].includes(low);
    let lowerInk =
      coda || low === "waterfall" || t === 0 ? "silk" : ink(2 * k + 1);
    if (crown || t === 588 || t === 596) lowerInk = "pearl";
    let rowInk = t === 0 ? "fire" : ink(k + 3);
    if (coda) rowInk = t >= 592 ? "pearl" : "silk";
    if (crown) rowInk = "red";
    const group = k + a.beat + part;
    for (let j = 0; j < 6; j++) {
      const sign = j < 3 ? -1 : 1,
        col = Math.abs(j - 2.5) - 0.5;
      // Wide starmine. Five matched fans and peonies, followed by a fast
      // sweep back across the same firing points in reverse colour order.
      if (five) {
        const x = (j - 2) * 0.185;
        const pass = t === 320;
        const delay = pass ? (4 - j) * 0.24 : 0.08 * Math.abs(j - 2);
        const palette = fiveColours[pass ? 4 - j : j] ?? "silk";
        add(
          6 + j,
          t + delay + 0.56,
          "peony",
          0,
          palette,
          x,
          48 + 5 * Math.cos((j - 2) * 1.12),
          19.5,
          2 + 2 * j,
          j < 5 ? 1.32 : 0,
        );
        add(
          12 + j,
          t - 0.19 + delay,
          "fan",
          pass ? 2 : 1,
          palette,
          x,
          0,
          20,
          4,
          j < 5 ? 0.94 : 0,
        );
        continue;
      }
      const chase = pick(
        [
          col * 0.21,
          j * 0.24,
          (2 - col) * 0.27,
          (5 - j) * 0.26,
          (j % 2) * 0.49,
          0,
        ],
        k + a.beat,
      );
      // Spread the six firing positions across the stage so the inner pairs
      // keep separate rims when they reach their new full diameters.
      const p =
        sign * ([0.077, 0.234, 0.392][col] + Math.sin(t * 0.8 + j) * 0.008);
      const y = pick([32, 35, 30], col) + Math.sin(2.3 * k + col) * 3.7;
      const spot = pick([0.88, 0.84, 1, 0.8, 0.93], k + part);
      // Soft ground accents still carry full-strength points overhead.
      // The strobe shader controls the dark intervals within each burst.
      const opacity = t === 0 || quiet || coda ? 1 : spot;
      // Alternate bookends, a central pair, outward volleys and complete
      // banks. Keep the broad silhouettes clear below the largest shells.
      const active =
        opening ||
        crown ||
        coda ||
        pick(
          [
            col === 2,
            col !== 1,
            j % 2 === 0,
            true,
            col === 0,
            col !== 0,
            j % 2 === 1,
          ],
          group,
        );
      const pulse = crown ? col * 0.105 : coda ? (2 - col) * 0.19 : chase;
      let rowHeight = opening ? y : y + 3.2 * Math.sin(j * 2.1 + part);
      if (arch) rowHeight = 41 - 3.6 * col * col;
      if (crown) rowHeight = 48 - 3.9 * col * col;
      add(
        6 + j,
        t + 0.47 + pulse,
        row,
        t === 0 || crown || t >= 588 ? 0 : rowVariant,
        rowInk,
        arch ? (j - 2.5) * 0.148 : p,
        rowHeight,
        crown ? 15 : t >= 588 ? 14.5 : 10.7 + 2 * Math.sin(j + 1.3 * k),
        11 + 3 * col + 4 * sign,
        feature || !active ? 0 : crown ? 1.28 : opacity,
      );
      const wheel = low === "wheel";
      const delay = wheel
        ? 0.19 * col
        : sync
          ? 0
          : pick([col * 0.13, (2 - col) * 0.14, j * 0.097, 0], k + part);
      const level =
        feature || (wheel && col !== group % 3)
          ? 0
          : quiet && !crown
            ? 0.47
            : 1;
      add(
        12 + j,
        t - 0.24 + delay,
        low,
        crown ? 0 : lowVariant,
        lowerInk,
        (j - 2.5) * 0.163,
        0,
        21.5 + Math.cos(k + (continuous ? 1 : col)) * 3.4,
        4,
        level,
      );
    }
  }
}
// Every bank still owns the same capacity. Compose the larger scenes before
// pruning rests so their timing does not change any unrelated random seeds.
highlights((t, bank, offset, ...args) => {
  const i = t / slotDuration(bank);
  if (!Number.isInteger(i) || !score[bank].events[i])
    throw Error("Invalid score slot");
  score[bank].events[i] = makeCue(bank, i, t + offset, ...args);
});
weave(score, makeCue);
counterpoint(score);
panoramas(score, inks);
harbourPassage(score, inks);
transitions(score);
crescendos(score, inks);
// Maintain the established 600-second clock. The opening
// starts with a real ascent, without shifting the rest of the programme.
export const leadIn = 1.564;
for (const [bank, lane] of score.entries()) {
  const step = slotDuration(bank);
  for (const [i, e] of lane.events.entries()) {
    placeMetres(e, bank, step * i);
    e.at = mod(e.at + leadIn, duration);
    if (i === 0) overture(e, bank);
  }
}
matchBloomSizes(score);
for (const lane of score) {
  lane.events = lane.events.filter((e) => e.exposure > 0);
  lane.events.sort((a, b) => a.at - b.at);
}

// Find the first event strictly after the given time on either clock.
export function nextIndex(list, now) {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid].at <= now) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Binary search makes random seeking as cheap as advancing one frame.
export function cueAt({ events }, time) {
  const now = mod(time, duration);
  const lo = nextIndex(events, now);
  const current = pick(events, lo - 1),
    incoming = pick(events, lo),
    following = pick(events, lo + 1);
  return {
    age: mod(now - current.at, duration),
    current,
    previous: pick(events, lo - 2),
    incoming,
    next: mod(incoming.at - now, duration),
    following,
    untilFollowing: mod(following.at - now, duration),
  };
}
