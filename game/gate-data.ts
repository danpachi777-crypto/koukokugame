import { buildGateCampaign } from "./gate-campaign.ts";
export type Choice = { symbol: "+" | "×"; value: number };
export type Gate = {
  at: number;
  left: Choice;
  splitUntil?: number;
  right: Choice;
};
export type Obstacle = {
  at: number;
  lane: -1 | 0 | 1;
  kind: "wall" | "box" | "rail";
  hp: number;
  loss: number;
  reward: number;
  fixedLane?: boolean;
};
export type Track = {
  target?: number;
  capacity?: number;
  start: number;
  duration: number;
  speed: number;
  gates: Gate[];
  obstacles: Obstacle[];
};
const pair = (at: number, n: number): Gate => ({
  at,
  left: { symbol: "+", value: n },
  right: { symbol: "×", value: 2 },
});
export const tracks: Record<string, Track> = {
  ...buildGateCampaign(),
  G01: {
    start: 6,
    duration: 15,
    speed: 3,
    gates: [pair(4, 8), pair(8, 6)],
    obstacles: [{ at: 13, lane: 0, kind: "wall", hp: 38, loss: 2, reward: 0 }],
  },
  G02: {
    start: 8,
    duration: 15,
    speed: 3,
    gates: [pair(5, 10)],
    obstacles: [
      {
        at: 10,
        lane: -1,
        kind: "wall",
        hp: 110,
        loss: 6,
        reward: 0,
        fixedLane: true,
      },
      {
        at: 10,
        lane: 1,
        kind: "box",
        hp: 14,
        loss: 0,
        reward: 6,
        fixedLane: true,
      },
    ],
  },
  G03: {
    start: 9,
    duration: 15,
    speed: 3.2,
    gates: [pair(3, 8), pair(9, 4)],
    obstacles: [
      { at: 6.7, lane: 1, kind: "box", hp: 12, loss: 0, reward: 6 },
      { at: 11, lane: -1, kind: "rail", hp: 100, loss: 10, reward: 0 },
      { at: 13.5, lane: 0, kind: "wall", hp: 56, loss: 3, reward: 0 },
    ],
  },
};
export function through(n: number, c: Choice) {
  return c.symbol === "+" ? n + c.value : n * c.value;
}
