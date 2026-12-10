export type Point = { x: number; y: number };
export type PinKey = string;
export type Pin = {
  key: PinKey;
  p: Point;
  action: "cool" | "release" | "drain";
  tank?: number;
  target?: number;
};
export interface PinStage {
  charges?: number[];
  demand?: number[];
  upstream?: number[];
  tanks: Point[];
  lava: Point[];
  pins: Pin[];
  drain: Point;
  worker: Point;
  exit: Point;
}
const p = (x: number, y: number): Point => ({ x, y });
export const pinStages: Record<string, PinStage> = {
  P01: {
    tanks: [p(161, 100)],
    lava: [p(189, 321)],
    pins: [
      { key: "A", p: p(166, 152), action: "cool", tank: 0, target: 0 },
      { key: "B", p: p(94, 298), action: "release" },
    ],
    drain: p(295, 373),
    worker: p(50, 327),
    exit: p(313, 318),
  },
  P02: {
    tanks: [p(185, 83)],
    lava: [p(137, 318)],
    pins: [
      { key: "A", p: p(127, 154), action: "cool", tank: 0, target: 0 },
      { key: "B", p: p(259, 176), action: "drain", tank: 0 },
      { key: "C", p: p(85, 295), action: "release" },
    ],
    drain: p(287, 262),
    worker: p(48, 325),
    exit: p(311, 317),
  },
  P03: {
    tanks: [p(97, 92), p(261, 92)],
    lava: [p(117, 323), p(230, 323)],
    pins: [
      { key: "W1", p: p(92, 155), action: "cool", tank: 0, target: 0 },
      { key: "W2", p: p(219, 172), action: "cool", tank: 1, target: 1 },
      { key: "E", p: p(298, 212), action: "drain", tank: 1 },
      { key: "D", p: p(77, 295), action: "release" },
    ],
    drain: p(310, 265),
    worker: p(42, 326),
    exit: p(319, 319),
  },
};
export interface Room extends Point {
  value: number;
  next: number[];
}
const r = (x: number, y: number, value: number, ...next: number[]): Room => ({
  x,
  y,
  value,
  next,
});
export const towerStages: Record<string, Room[]> = {
  T01: [
    r(180, 375, 8, 1, 2),
    r(90, 275, 3, 3),
    r(270, 275, 7, 4),
    r(90, 170, 9, 5),
    r(270, 170, 16, 5),
    r(180, 66, 19),
  ],
  T02: [
    r(180, 375, 10, 1, 2),
    r(90, 275, 8, 3),
    r(270, 275, 6, 4),
    r(90, 170, 17, 5),
    r(270, 170, 11, 5),
    r(180, 66, 29),
  ],
  T03: [
    r(180, 390, 10, 1, 2),
    r(75, 301, 6, 3, 5),
    r(285, 301, 9, 4),
    r(60, 200, 8, 5),
    r(285, 200, 14, 5),
    r(180, 142, 16, 6),
    r(177, 51, 43),
  ],
};
import { expandedPins, expandTowers } from "./pin-tower-levels.ts";
import { towerPlans } from "./tower-blueprints.ts";
Object.assign(pinStages, expandedPins());
Object.assign(towerStages, expandTowers(towerPlans));

export interface PlateDef {
  at: Point;
  w: number;
  h: number;
  holes: Point[];
  z: number;
  material: "wood" | "metal";
  angle?: number;
}
export interface ScrewStage {
  holes: Point[];
  occupied: number[];
  plates: PlateDef[];
}
const bar = (
  x: number,
  y: number,
  w: number,
  h: number,
  z: number,
  material: "wood" | "metal",
  ...xs: number[]
): PlateDef => ({
  at: p(x, y),
  w,
  h,
  z,
  material,
  holes: xs.map((dx) => p(dx, 0)),
});
export const screwStages: Record<string, ScrewStage> = {
  S01: {
    holes: [p(107, 174), p(251, 174), p(251, 273), p(157, 85)],
    occupied: [0, 1, 2],
    plates: [
      bar(251, 273, 92, 40, 0, "metal", 0),
      bar(179, 174, 186, 46, 1, "wood", -72, 72),
    ],
  },
  S02: {
    holes: [
      p(98, 163),
      p(242, 163),
      p(98, 263),
      p(242, 263),
      p(170, 163),
      p(164, 83),
    ],
    occupied: [0, 1, 2, 3],
    plates: [
      bar(98, 263, 102, 40, 0, "metal", 0),
      bar(242, 263, 100, 42, 0, "wood", 0),
      bar(170, 163, 191, 52, 1, "metal", -72, 72),
    ],
  },
  S03: {
    holes: [
      p(104, 166),
      p(232, 166),
      p(229, 266),
      p(132, 302),
      p(163, 190),
      p(182, 205),
      p(94, 80),
      p(268, 82),
    ],
    occupied: [0, 1, 2, 3],
    plates: [
      bar(229, 266, 118, 44, 1, "metal", 0),
      bar(132, 302, 95, 40, 1, "wood", 0),
      bar(168, 166, 174, 44, 1, "wood", -64, 0, 64),
    ],
  },
};
import { advancedScrewStages } from "./screw-levels.ts";
Object.assign(screwStages, advancedScrewStages);

export type Pose = { x: number; y: number; a: number; gone: boolean };
export type Board = { occupied: number[]; poses: Pose[]; moves: number };
export function newBoard(s: ScrewStage): Board {
  return {
    occupied: [...s.occupied],
    poses: s.plates.map((b) => ({
      x: b.at.x,
      y: b.at.y,
      a: b.angle || 0,
      gone: false,
    })),
    moves: 0,
  };
}
export function world(h: Point, b: Pose): Point {
  return p(
    b.x + Math.cos(b.a) * h.x - Math.sin(b.a) * h.y,
    b.y + Math.sin(b.a) * h.x + Math.cos(b.a) * h.y,
  );
}
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function inside(h: Point, d: PlateDef, b: Pose) {
  const x = h.x - b.x,
    y = h.y - b.y;
  return (
    Math.abs(Math.cos(b.a) * x + Math.sin(b.a) * y) < d.w / 2 + 1 &&
    Math.abs(-Math.sin(b.a) * x + Math.cos(b.a) * y) < d.h / 2 + 1
  );
}
function matches(h: Point, d: PlateDef, b: Pose) {
  return d.holes.some((k) => dist(world(k, b), h) < 4);
}
export function visible(s: ScrewStage, b: Board, id: number) {
  return s.plates.every(
    (d, i) =>
      b.poses[i].gone ||
      !inside(s.holes[id], d, b.poses[i]) ||
      matches(s.holes[id], d, b.poses[i]),
  );
}
function overlap(a: Pose, A: PlateDef, b: Pose, B: PlateDef) {
  for (const t of [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2]) {
    const ad =
      (A.w / 2) * Math.abs(Math.cos(a.a - t)) +
      (A.h / 2) * Math.abs(Math.sin(a.a - t));
    const bd =
      (B.w / 2) * Math.abs(Math.cos(b.a - t)) +
      (B.h / 2) * Math.abs(Math.sin(b.a - t));
    if (
      Math.abs((a.x - b.x) * Math.cos(t) + (a.y - b.y) * Math.sin(t)) >=
      ad + bd - 0.4
    )
      return false;
  }
  return true;
}
export function moveScrew(
  s: ScrewStage,
  b: Board,
  from: number,
  to: number,
): Board | null {
  if (
    from === to ||
    !b.occupied.includes(from) ||
    b.occupied.includes(to) ||
    !visible(s, b, from) ||
    !visible(s, b, to)
  )
    return null;
  const n: Board = {
    occupied: b.occupied.map((i) => (i === from ? to : i)),
    poses: b.poses.map((x) => ({ ...x })),
    moves: b.moves + 1,
  };
  const pins = s.plates.map((d, i) =>
    n.occupied.filter((h) => matches(s.holes[h], d, n.poses[i])),
  );
  for (let i = 0; i < n.poses.length; i++)
    if (!pins[i].length) n.poses[i].gone = true;
  for (let tick = 0; tick < 180; tick++) {
    let changed = false;
    for (let i = 0; i < s.plates.length; i++) {
      const d = s.plates[i],
        q = n.poses[i];
      if (q.gone || pins[i].length !== 1) continue;
      const pivot = s.holes[pins[i][0]],
        x = q.x - pivot.x,
        y = q.y - pivot.y,
        delta = Math.atan2(x, y);
      if (Math.abs(delta) < 0.000001 || Math.hypot(x, y) < 0.01) continue;
      const a = Math.sign(delta) * Math.min(Math.abs(delta), Math.PI / 180);
      const next = {
        x: pivot.x + x * Math.cos(a) - y * Math.sin(a),
        y: pivot.y + x * Math.sin(a) + y * Math.cos(a),
        a: q.a + a,
        gone: false,
      };
      if (
        s.plates.some(
          (other, j) =>
            i !== j &&
            other.z === d.z &&
            !n.poses[j].gone &&
            overlap(next, d, n.poses[j], other),
        )
      )
        continue;
      n.poses[i] = next;
      changed = true;
    }
    if (!changed) break;
  }
  return n;
}
