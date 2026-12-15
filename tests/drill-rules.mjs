import assert from "node:assert/strict";
import {
  newMine,
  tickMine,
  sampleMinePose,
  purchase,
  mineSettings as s,
} from "../game/drill-rules.ts";

const idle = { x: 0, z: 0 };
const reversal = newMine("D01"),
  preview = { x: 0, z: 0, angle: 0 };
tickMine(reversal, { x: 1, z: 0 }, 1 / 60);
sampleMinePose(reversal, { x: -1, z: 0 }, 1 / 120, preview);
assert.ok(
  preview.x < reversal.x,
  "the next drawn subframe follows a reversed stick",
);
assert.equal(reversal.bag.length, 0);
const baseX = reversal.x;
tickMine(reversal, { x: -1, z: 0 }, 1 / 60);
assert.ok(Math.abs((reversal.x + baseX) / 2 - preview.x) < 1e-8);
const collar = newMine("D01"),
  seam = collar.rocks[0];
seam.kind="crystal";
for (let i = 0; i < 70; i++) tickMine(collar, { x: 0, z: -1 }, 1 / 60);
assert.ok(
  seam.damage > 0 && collar.z - seam.z > 1.4,
  "the nose cuts without burying the cab",
);
// The sale is eligible on the final simulation instant, and can be committed only once.
const atClose = newMine("D01");
const dockCut = newMine("D01");
dockCut.rocks = [
  {
    x: dockCut.x,
    z: dockCut.z - s.drillReach,
    kind: "copper",
    damage: 0.999,
    readyAt: 0,
  },
];
const dockEvents = tickMine(dockCut, idle, 1 / 60);
assert.deepEqual(
  dockEvents.map((e) => e.kind),
  ["contact", "break", "sale"],
);
assert.equal(dockEvents[1].slot, 0);
assert.equal(dockCut.bag.length, 0);
assert.equal(dockCut.money, 10);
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
