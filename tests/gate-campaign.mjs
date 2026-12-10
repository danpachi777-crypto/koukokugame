import assert from "node:assert/strict";
import { through, tracks } from "../game/gate-data.ts";

// Enumerate gate choices including all compulsory fork consequences.
// The final wall must be destructible for every designated winning route.
export function routes(course) {
  let paths = [{ count: course.start, sides: [] }];
  for (const gate of course.gates) {
    paths = paths.flatMap((path) =>
      [-1, 1].map((side) => {
        const load = course.obstacles.find(
          (o) => o.lane === side && o.at === gate.splitUntil,
        );
        const after = path.count
          ? through(path.count, side === -1 ? gate.left : gate.right)
          : 0;
        assert.ok(after <= course.capacity);
        const count = path.count
          ? Math.max(0, after + load.reward - load.loss)
          : 0;
        assert.ok(count <= course.capacity);
        return { count, sides: [...path.sides, side] };
      }),
    );
  }
  const wall = course.obstacles.at(-1);
  for (const path of paths.filter((p) => p.count >= course.target)) {
    assert.ok(
      8 * Math.floor(path.count / 4) >= wall.hp,
      "final wall exceeds shooting window",
    );
  }
  return paths.sort((a, b) => b.count - a.count);
}
export const gateProfiles = Object.entries(tracks)
  .filter(([, c]) => c.target)
  .map(([id, c]) => {
    const all = routes(c),
      wins = all.filter((r) => r.count >= c.target);
    assert.ok(wins.length > 0 && wins.length < all.length, id);
    return {
      id,
      target: c.target,
      decisions: c.gates.length,
      wins: wins.length,
      paths: all.length,
      best: all[0].count,
      bestSides: all[0].sides,
    };
  });
assert.equal(gateProfiles.length, 27);
assert.ok(
  gateProfiles.at(-1).wins / gateProfiles.at(-1).paths <
    gateProfiles[0].wins / gateProfiles[0].paths,
);
if (process.argv[1]?.endsWith("gate-campaign.mjs"))
  console.table(gateProfiles.map(({ bestSides, ...r }) => r));
