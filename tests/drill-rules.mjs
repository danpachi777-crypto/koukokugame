import assert from "node:assert/strict";
import {
  newMine,
  tickMine,
  purchase,
  mineSettings as s,
} from "../game/drill-rules.ts";

const idle = { x: 0, z: 0 };
// The sale is eligible on the final simulation instant, and can be committed only once.
const atClose = newMine("D01");
atClose.time = 45 - 1 / 60;
atClose.bag = ["crystal", "copper"];
const last = tickMine(atClose, idle, 1 / 60);
assert.deepEqual(
  last.map((e) => e.kind),
  ["sale", "end"],
);
assert.equal(atClose.sales, 45);
assert.deepEqual(tickMine(atClose, idle, 1 / 60), []);
assert.equal(purchase(atClose, "power"), false);
const tooLate = newMine("D01");
tooLate.z = s.station.z - s.saleRadius - 0.2;
tooLate.time = 45 - 1 / 60;
tooLate.bag = ["crystal"];
tickMine(tooLate, { x: 0, z: 1 }, 1 / 60);
assert.equal(tooLate.sales, 0);
assert.deepEqual(tooLate.bag, ["crystal"]);
// The same hardness, contact distance, fixed tick and starting orientation on both passes.
function durationAtRock(power) {
  const m = newMine("D01"),
    ore = m.rocks[3];
  m.x = ore.x;
  m.z = ore.z + s.drillReach;
  m.power = power;
  while (m.bag.length === 0) tickMine(m, idle, 1 / 60);
  return m.time;
}
const base = durationAtRock(0),
  boosted = durationAtRock(1);
assert.ok(Math.abs(base - 2.8) < 0.02 && Math.abs(boosted - 2.8 / 1.8) < 0.02);
const speed = newMine("D01");
speed.money = speed.sales = 30;
assert.ok(purchase(speed, "speed"));
assert.equal(speed.sales, 30);
assert.equal(speed.money, 0);
assert.equal(speed.speed, 1);
assert.equal(purchase(speed, "power"), false);
const capped = newMine("D01");
capped.x = 0;
capped.z = 1.8 + s.drillReach;
capped.bag = Array(6).fill("copper");
for (let i = 0; i < 120; i++) tickMine(capped, idle, 1 / 60);
assert.equal(capped.bag.length, 6);
console.log(
  JSON.stringify({
    lastSale: atClose.sales,
    unsold: tooLate.bag.length,
    baseSeconds: base,
    powerSeconds: boosted,
    speedMultiplier: 1.33,
  }),
);
