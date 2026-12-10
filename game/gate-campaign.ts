import type { Choice, Obstacle, Track } from "./gate-data.ts";

// A signed load after the gate is either a rescue crate or a compulsory barrier.
type Lane = { gate: Choice; load: number };
type Fork = readonly [Lane, Lane];
const add = (value: number, load = 0): Lane => ({
  gate: { symbol: "+", value },
  load,
});
const double = (load = 0): Lane => ({ gate: { symbol: "×", value: 2 }, load });
const forks: Record<string, Fork> = {
  A: [add(9, -6), add(3, 5)],
  B: [add(5, 4), add(11, -5)],
  C: [double(-7), add(8, 2)],
  D: [add(6, 3), double(-10)],
  E: [add(12, -8), add(3, 7)],
  F: [add(6, 5), add(14, -6)],
  H: [double(-14), add(10, 2)],
  J: [add(4, 8), double(-16)],
  K: [add(14, -9), add(5, 8)],
  L: [add(6, 8), add(15, -7)],
  M: [double(-20), add(7, 8)],
  N: [add(5, 9), double(-22)],
};
// Uppercase uses the lane arrangement above. Lowercase mirrors the fork.
// Chapters introduce more forks, less changeover time, and a smaller passing fraction.
const plans = [
  "AB",
  "bC",
  "DaB",
  "cEA",
  "BCd",
  "aFE",
  "CdB",
  "ABhD",
  "dBEc",
  "fCeA",
  "BJaF",
  "ecDB",
  "AHfJ",
  "jEFC",
  "KcBL",
  "FaHJ",
  "bKjC",
  "aLHeB",
  "KcfJN",
  "eALMh",
  "bKjFM",
  "LcFhN",
  "fAMkJ",
  "aKfHMn",
  "LBemJc",
  "KfaMjN",
  "AlFkMn",
];
export function buildGateCampaign(): Record<string, Track> {
  const levels: Record<string, Track> = {};
  plans.forEach((plan, i) => {
    const n = i + 4,
      start = 7 + (i % 4),
      gap = 4.15 - i * 0.042,
      transit = 2.12,
      first = 2.9;
    const gates: Track["gates"] = [],
      obstacles: Obstacle[] = [];
    let scores = [start],
      peak = start;
    [...plan].forEach((key, j) => {
      const fork = forks[key.toUpperCase()];
      const lanes = key === key.toUpperCase() ? fork : [fork[1], fork[0]];
      const at = first + j * gap;
      gates.push({
        at,
        left: lanes[0].gate,
        right: lanes[1].gate,
        splitUntil: at + transit,
      });
      scores = scores.flatMap((units) =>
        lanes.map((l) => {
          if (units === 0) return 0;
          const passed =
            l.gate.symbol === "×" ? units * l.gate.value : units + l.gate.value;
          peak = Math.max(peak, passed, passed + l.load);
          return Math.max(0, passed + l.load);
        }),
      );
      lanes.forEach((l, index) =>
        obstacles.push({
          at: at + transit,
          lane: index === 0 ? -1 : 1,
          kind: l.load > 0 ? "box" : "rail",
          hp: l.load > 0 ? 2 : 10000,
          loss: Math.max(0, -l.load),
          reward: Math.max(0, l.load),
          fixedLane: true,
        }),
      );
    });
    scores.sort((a, b) => b - a);
    const passShare = 0.7 - (0.65 * i) / (plans.length - 1);
    const target = scores[Math.floor((scores.length - 1) * passShare)];
    const finalWall = first + (plan.length - 1) * gap + transit + 2.4;
    obstacles.push({
      at: finalWall,
      lane: 0,
      kind: "wall",
      hp: Math.max(8, 7 * Math.floor(target / 4)),
      loss: 4,
      reward: 0,
    });
    levels["G" + String(n).padStart(2, "0")] = {
      start,
      gates,
      obstacles,
      duration: finalWall + 1.6,
      speed: 3.15 + i * 0.026,
      target,
      capacity: Math.max(90, peak),
    };
  });
  return levels;
}
