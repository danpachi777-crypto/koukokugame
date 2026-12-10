import type { PinStage, Pin, Point, Room } from "./puzzle-data";

export type Arrival = "fill" | "drain" | "steam" | "overflow";
// There are at most nine outlets. Try assigning each unused outlet to an
// outstanding cup without exceeding its source tank's remaining supply.
export function canDistribute(
  stage: PinStage,
  remaining: number[],
  filled: number[],
  spent: Set<string>,
): boolean {
  const cups = [...remaining],
    need = filled.map((n, i) => (stage.demand?.[i] ?? 1) - n);
  const outlets = stage.pins.filter(
    (pin) => pin.action === "cool" && !spent.has(pin.key),
  );
  function assign(i: number): boolean {
    if (need.every((n) => n === 0)) return true;
    if (i === outlets.length) return false;
    const pin = outlets[i],
      tank = pin.tank ?? 0,
      target = pin.target ?? 0;
    if (cups[tank] && need[target]) {
      cups[tank]--;
      need[target]--;
      const complete = assign(i + 1);
      cups[tank]++;
      need[target]++;
      if (complete) return true;
    }
    return assign(i + 1);
  }
  return assign(0);
}
export function resolveArrival(
  stage: PinStage,
  pin: Pin,
  filled: number[],
): Arrival {
  if (pin.action === "drain") return "drain";
  const target = pin.target ?? 0,
    upstream = (stage.upstream?.[target] ?? 0) - 1;
  if (upstream >= 0 && filled[upstream] < (stage.demand?.[upstream] ?? 1))
    return "steam";
  return filled[target] >= (stage.demand?.[target] ?? 1) ? "overflow" : "fill";
}

const pt = (x: number, y: number): Point => ({ x, y });
type Pipes = {
  exits: string[];
  charges: number[];
  demand: number[];
  upstream?: number[];
};
// Each tank meters one cup when one of its outlet pins is pulled.
// Outlet digits name the basin (1–3), 0 denotes a waste pipe.
// upstream lists the hot section a basin's inlet crosses (0 = clear).
const pipes: Pipes[] = [
  { exits: ["12", "1"], charges: [1, 1], demand: [1, 1] },
  { exits: ["2", "21"], charges: [1, 1], demand: [1, 1] },
  { exits: ["20", "12"], charges: [1, 1], demand: [1, 1] },
  { exits: ["12", "1"], charges: [2, 1], demand: [2, 1] },
  { exits: ["21", "20"], charges: [2, 1], demand: [1, 2] },
  { exits: ["10", "12", "21"], charges: [1, 1, 1], demand: [1, 2] },
  { exits: ["12", "2", "31"], charges: [1, 1, 1], demand: [1, 1, 1] },
  { exits: ["31", "13", "2"], charges: [1, 1, 1], demand: [1, 1, 1] },
  { exits: ["23", "12", "21"], charges: [1, 1, 1], demand: [1, 1, 1] },
  { exits: ["12", "23", "3"], charges: [2, 1, 1], demand: [1, 2, 1] },
  { exits: ["31", "12", "32"], charges: [1, 2, 1], demand: [2, 1, 1] },
  { exits: ["12", "31", "23"], charges: [1, 1, 2], demand: [1, 1, 2] },
  {
    exits: ["13", "2", "31"],
    charges: [1, 1, 1],
    demand: [1, 1, 1],
    upstream: [0, 1, 0],
  },
  {
    exits: ["12", "32", "13"],
    charges: [1, 2, 1],
    demand: [1, 2, 1],
    upstream: [3, 0, 0],
  },
  {
    exits: ["32", "13", "21"],
    charges: [2, 1, 1],
    demand: [1, 1, 2],
    upstream: [0, 0, 1],
  },
  {
    exits: ["12", "23", "31"],
    charges: [2, 2, 1],
    demand: [2, 2, 1],
    upstream: [0, 0, 2],
  },
  {
    exits: ["23", "31", "12"],
    charges: [2, 1, 2],
    demand: [1, 2, 2],
    upstream: [0, 3, 0],
  },
  {
    exits: ["12", "31", "23"],
    charges: [1, 2, 2],
    demand: [1, 2, 2],
    upstream: [0, 1, 1],
  },
  {
    exits: ["12", "23", "31"],
    charges: [2, 1, 2],
    demand: [2, 1, 2],
    upstream: [0, 1, 2],
  },
  {
    exits: ["31", "12", "23"],
    charges: [2, 2, 1],
    demand: [2, 1, 2],
    upstream: [2, 0, 1],
  },
  {
    exits: ["23", "12", "31"],
    charges: [2, 2, 1],
    demand: [1, 2, 2],
    upstream: [3, 1, 0],
  },
  {
    exits: ["123", "31", "23"],
    charges: [2, 1, 2],
    demand: [2, 1, 2],
    upstream: [0, 3, 1],
  },
  {
    exits: ["231", "12", "31"],
    charges: [2, 2, 1],
    demand: [1, 2, 2],
    upstream: [2, 0, 1],
  },
  {
    exits: ["312", "23", "12"],
    charges: [2, 1, 2],
    demand: [2, 2, 1],
    upstream: [3, 1, 0],
  },
  {
    exits: ["123", "312", "13"],
    charges: [2, 2, 2],
    demand: [3, 1, 2],
    upstream: [0, 1, 2],
  },
  {
    exits: ["321", "12", "231"],
    charges: [2, 2, 2],
    demand: [2, 3, 1],
    upstream: [2, 0, 1],
  },
  {
    exits: ["132", "321", "213"],
    charges: [2, 2, 2],
    demand: [1, 2, 3],
    upstream: [3, 1, 0],
  },
];
export function expandedPins(): Record<string, PinStage> {
  const stages: Record<string, PinStage> = {};
  pipes.forEach((spec, index) => {
    const lanes = spec.charges.length === 2 ? [100, 255] : [62, 180, 298];
    const tanks = lanes.map((x, i) => pt(x, 62 + (i % 2) * 7));
    const lava = (spec.demand.length === 2 ? [125, 235] : [89, 180, 268]).map(
      (x) => pt(x, 340),
    );
    const pins: Pin[] = [];
    spec.exits.forEach((exits, tank) => {
      [...exits].forEach((digit, slot) => {
        const target = Number(digit) - 1;
        pins.push({
          key: String.fromCharCode(65 + tank) + (slot + 1),
          p: pt(lanes[tank] + (slot - 1) * 9, 143 + slot * 65 + (tank % 2) * 9),
          action: target < 0 ? "drain" : "cool",
          tank,
          target,
        });
      });
    });
    pins.push({ key: "救出", p: pt(45, 310), action: "release" });
    stages["P" + String(index + 4).padStart(2, "0")] = {
      tanks,
      lava,
      pins,
      drain: pt(320, 299),
      worker: pt(24, 342),
      exit: pt(333, 338),
      charges: spec.charges,
      demand: spec.demand,
      upstream: spec.upstream,
    };
  });
  return stages;
}

type Floor = [number[], number[][]];
type Blueprint = { start: number; floors: Floor[]; boss: number };
// Each floor stores enemy strengths left-to-right and upward connections.
// Blueprints are checked with exhaustive path search by tests/pin-tower-campaign.mjs.
export function expandTowers(plans: Blueprint[]): Record<string, Room[]> {
  const result: Record<string, Room[]> = {};
  plans.forEach((plan, i) => {
    const start: Room = {
      x: 180,
      y: 397,
      value: plan.start,
      next: plan.floors[0][0].map((_, j) => j + 1),
    };
    const rooms = [start],
      height = 360 / (plan.floors.length + 1);
    for (const [level, [values, links]] of plan.floors.entries()) {
      const next = rooms.length + values.length;
      const xs = values.length === 2 ? [90, 270] : [60, 180, 300];
      values.forEach((value, j) =>
        rooms.push({
          x: xs[j],
          y: Math.round(397 - (level + 1) * height),
          value,
          next: links[j].map((k) => next + k),
        }),
      );
    }
    rooms.push({ x: 180, y: 37, value: plan.boss, next: [] });
    result["T" + String(i + 4).padStart(2, "0")] = rooms;
  });
  return result;
}
