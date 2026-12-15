import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { pinStages, towerStages } from "../game/puzzle-data.ts";
import { canDistribute, resolveArrival } from "../game/pin-tower-levels.ts";
export function solvePins(stage) {
  const capacity = stage.charges ?? stage.tanks.map(() => 1);
  const demand = stage.demand ?? stage.lava.map(() => 1);
  const heat = demand.map(() => 0),
    spent = new Set(),
    left = [...capacity];
  function search(path) {
    if (demand.every((n, i) => heat[i] === n))
      return [...path, stage.pins.find((p) => p.action === "release").key];
    if (!canDistribute(stage, left, heat, spent)) return;
    for (const pin of stage.pins) {
      const tank = pin.tank ?? 0,
        target = pin.target ?? 0;
      if (
        pin.action !== "cool" ||
        spent.has(pin.key) ||
        !left[tank] ||
        resolveArrival(stage, pin, heat) !== "fill"
      )
        continue;
      spent.add(pin.key);
      left[tank]--;
      heat[target]++;
      const solution = search([...path, pin.key]);
      spent.delete(pin.key);
      left[tank]++;
      heat[target]--;
      if (solution) return solution;
    }
  }
  return search([]);
}
export function solveTower(rooms) {
  const wins = [],
    losses = [];
  function climb(i, power, path) {
    if (!rooms[i].next.length) {
      wins.push(path);
      return;
    }
    for (const next of rooms[i].next) {
      if (rooms[next].value < power)
        climb(next, power + rooms[next].value, [...path, next]);
      else losses.push([...path, next]);
    }
  }
  climb(0, rooms[0].value, []);
  return { wins, losses };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // T04 rewards keeping right. Repeating that gesture in T05 leaves
  // the player below the summit threshold after the third fight.
  for (const [id, expectedWin] of [
    ["T04", true],
    ["T05", false],
  ]) {
    const rooms = towerStages[id];
    let at = 0,
      power = rooms[0].value;
    while (rooms[at].next.length) {
      const next = rooms[at].next.reduce((a, b) =>
        rooms[a].x > rooms[b].x ? a : b,
      );
      if (power <= rooms[next].value) break;
      power += rooms[next].value;
      at = next;
    }
    assert.equal(
      rooms[at].next.length === 0,
      expectedWin,
      id + " all-right route",
    );
  }
  assert.equal(towerStages.T05.filter((r) => r.y === 217).length, 3);
  let greedyTraps = 0;
  for (let n = 1; n <= 30; n++) {
    const suffix = String(n).padStart(2, "0"),
      pin = pinStages["P" + suffix],
      rooms = towerStages["T" + suffix],
      path = solvePins(pin);
    assert.ok(path, "unsolvable P" + suffix);
    const { wins, losses } = solveTower(rooms);
    assert.ok(wins.length && losses.length, "trivial or unsolvable T" + suffix);
    let power = rooms[0].value,
      at = 0;
    while (rooms[at].next.length) {
      const choices = rooms[at].next
        .filter((j) => rooms[j].value < power)
        .sort((a, b) => rooms[b].value - rooms[a].value);
      if (!choices.length) {
        if (n >= 4) greedyTraps++;
        break;
      }
      at = choices[0];
      power += rooms[at].value;
    }
    if (n >= 4) {
      const pinKeys = pin.pins.map((p) => p.key);
      assert.equal(new Set(pinKeys).size, pinKeys.length);
      for (const p of pin.pins)
        for (const q of pin.pins) {
          if (p !== q)
            assert.ok(
              Math.abs(p.p.x - q.p.x) > 50 || Math.abs(p.p.y - q.p.y) > 32,
            );
        }
      for (const room of rooms)
        for (const j of room.next) assert.ok(room.y - rooms[j].y >= 57);
      assert.ok(
        pin.charges.reduce((a, b) => a + b, 0) ===
          pin.demand.reduce((a, b) => a + b, 0),
      );
    }
    console.log(
      "P" + suffix,
      path.join(" / "),
      "T" + suffix,
      wins[0].map((i) => rooms[i].value).join(" / "),
      wins.length,
      "winning routes",
    );
  }
  assert.ok(greedyTraps >= 18);
  console.log(greedyTraps + " added tower stages defeat a greedy route");
}
