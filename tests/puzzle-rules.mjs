import assert from "node:assert/strict";
import {
  newBoard,
  moveScrew,
  screwStages,
  towerStages,
  visible,
} from "../game/puzzle-data.ts";
// Keep exhaustive breadth-first search on the tutorial boards. The larger
// workshop blueprints have their proven input sequences in screw-campaign.mjs.
for (const id of ["S01", "S02", "S03"]) {
  const s = screwStages[id];
  const b = newBoard(s),
    queue = [[b, []]],
    seen = new Set();
  for (let k = 0; k < queue.length; k++) {
    const [state, path] = queue[k];
    if (state.poses.every((x) => x.gone)) {
      console.log(id, JSON.stringify(path));
      break;
    }
    for (const from of state.occupied)
      for (let to = 0; to < s.holes.length; to++) {
        const n = moveScrew(s, state, from, to);
        if (!n) continue;
        const key =
          n.occupied.slice().sort().join() +
          "/" +
          n.poses
            .map((q) =>
              q.gone ? "-" : [q.x, q.y, q.a * 1000].map(Math.round).join(),
            )
            .join("/");
        if (!seen.has(key)) {
          seen.add(key);
          queue.push([n, [...path, [from, to]]]);
        }
      }
    assert.ok(k + 1 < queue.length, "unsolvable " + id);
  }
}
const s = screwStages.S01;
assert.equal(visible(s, moveScrew(s, newBoard(s), 0, 3), 2), false);
assert.equal(visible(s, moveScrew(s, newBoard(s), 1, 3), 2), true);
for (const [id, rooms] of Object.entries(towerStages)) {
  const wins = [];
  function visit(i, power, path) {
    if (!rooms[i].next.length) wins.push(path);
    for (const j of rooms[i].next)
      if (power > rooms[j].value)
        visit(j, power + rooms[j].value, [...path, j]);
  }
  visit(0, rooms[0].value, []);
  assert.ok(wins.length);
  console.log(id, wins);
}
const s2 = screwStages.S02;
assert.equal(visible(s2, newBoard(s2), 4), false);
assert.equal(visible(s2, moveScrew(s2, newBoard(s2), 1, 5), 4), true);
const s3 = screwStages.S03;
const original = newBoard(s3),
  swung = moveScrew(s3, original, 1, 6);
assert.ok(swung.poses[2].a > 0 && swung.poses[2].a < Math.PI / 2);
const refastened = moveScrew(s3, swung, 2, 4);
assert.deepEqual(refastened.poses[2], swung.poses[2]);
assert.deepEqual(original, newBoard(s3));
assert.deepEqual(swung, moveScrew(s3, newBoard(s3), 1, 6));
