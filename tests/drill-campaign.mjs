import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  mineLayouts,
  mineSettings,
  newMine,
  purchase,
  tickMine,
} from "../game/drill-rules.ts";
import { drillLevelNames } from "../game/drill-names.ts";

const dt = 1 / 60;
const depot = mineSettings.station;
function route(id, policy) {
  const m = newMine(id),
    history = [],
    controls = [];
  const worth = (r) => mineSettings.ore[r.kind].value;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // Snapshot the joystick direction at 6 Hz. All movement, rotation, collision,
  // mineral recovery, purchases and scoring go through the shipping rules.
  let target = null,
    axis = { x: 0, z: 0 },
    idle = 12,
    frame = 0,
    saleTrips = 0;
  const choose = () => {
    const load = m.bag.reduce((v, k) => v + mineSettings.ore[k].value, 0);
    const tripTime =
      distance(m, depot) / (mineSettings.speed * (1 + m.speed * 0.33));
    if (
      load &&
      (m.bag.length >= policy.batch ||
        m.sales + load >= m.target ||
        (!m.sales && load >= policy.seedSale) ||
        m.time + tripTime + 3 >= 45)
    )
      return depot;
    const available = m.rocks.filter(
      (r) => r.readyAt <= m.time && (!policy.copperOnly || r.kind === "copper"),
    );
    if (!available.length) return depot;
    const cost = (r) =>
      (0.32 +
        distance(m, r) / (mineSettings.speed * (1 + m.speed * 0.33)) +
        mineSettings.ore[r.kind].seconds / (1 + m.power * 0.8) +
        policy.homeBias * distance(depot, r)) /
      Math.pow(worth(r) / 10, policy.gradeBias);
    return available.reduce((a, b) => (cost(a) <= cost(b) ? a : b));
  };
  while (m.time < 45 && m.sales < m.target) {
    if (!target) {
      target = choose();
      frame = 0;
      if (target === depot && !m.bag.length) target = null;
      if (target)
        controls.push({
          target: target === depot ? "sell" : m.rocks.indexOf(target),
        });
    }
    if (idle) {
      axis = { x: 0, z: 0 };
      idle--;
    } else if (target && frame % 10 === 0) {
      const dx = target.x - m.x,
        dz = target.z - m.z,
        len = Math.hypot(dx, dz);
      axis = { x: dx / Math.max(0.001, len), z: dz / Math.max(0.001, len) };
    }
    if (!target) axis = { x: 0, z: 0 };
    const events = tickMine(m, axis, dt);
    for (const e of events) {
      if (e.kind === "sale") {
        history.push("sell " + e.value + " @" + m.time.toFixed(1));
        saleTrips++;
        const first = policy.firstUpgrade;
        for (const upgrade of [
          first,
          first === "power" ? "speed" : "power",
          first,
        ]) {
          if (policy.upgrade && purchase(m, upgrade)) {
            history.push(upgrade);
            controls.at(-1).buy = upgrade;
            break;
          }
        }
        target = null;
        idle = 10;
      }
      if (e.kind === "break") {
        controls.at(-1).broken = e.index;
        history.push(String(e.index));
        target = null;
        idle = 8;
      }
    }
    frame++;
    if (target !== depot && target && target.readyAt > m.time) target = null;
  }
  return { score: m.sales, time: m.time, trips: saleTrips, history, controls };
}

const layouts = Object.entries(mineLayouts)
  .filter(([k]) => Number(k.slice(1)) >= 4)
  .sort();
assert.equal(layouts.length, 27);
assert.equal(drillLevelNames.length, 27);
const maps = new Set();
const report = [];
let last = 70;
for (const [id, layout] of layouts) {
  assert.ok(layout.target > last);
  last = layout.target;
  const map = JSON.stringify(layout.deposits);
  assert.ok(!maps.has(map));
  maps.add(map);
  const positions = new Set();
  for (const [x, z] of layout.deposits) {
    assert.ok(Math.abs(x) <= 3.35 && Math.abs(z) <= 5.15);
    assert.ok(!positions.has(x + "," + z));
    positions.add(x + "," + z);
  }
  let best = null;
  for (const batch of [3, 4, 5, 6])
    for (const gradeBias of [0.45, 0.85, 1.3])
      for (const homeBias of [0.1, 0.4])
        for (const firstUpgrade of ["power", "speed"]) {
          const attempt = route(id, {
            batch,
            gradeBias,
            homeBias,
            firstUpgrade,
            upgrade: true,
            seedSale: 30,
          });
          if (
            !best ||
            (attempt.score >= layout.target &&
              (best.score < layout.target || attempt.time < best.time)) ||
            (best.score < layout.target && attempt.score > best.score)
          )
            best = attempt;
        }
  const simple = route(id, {
    batch: 3,
    gradeBias: 0,
    homeBias: 0.15,
    firstUpgrade: "power",
    upgrade: false,
    copperOnly: true,
    seedSale: 30,
  });
  report.push({
    id,
    goal: last,
    sales: best.score,
    seconds: +best.time.toFixed(2),
    trips: best.trips,
    copperOnly: simple.score,
  });
  if (best.score < last) console.log(id, best.history);
  if (process.argv.includes(id)) {
    console.log(id, "successful route", best.controls);
    if (process.argv.includes("--browser")) {
      const { playRoute } = await import("./drill-campaign-touch.mjs");
      await playRoute(id, layout, best.controls);
    }
  }
}
console.table(report);
if (process.argv.includes("--report")) {
  await mkdir("evidence/campaign", { recursive: true });
  await writeFile(
    "evidence/campaign/drill-routes.json",
    JSON.stringify(
      {
        method:
          "60 Hz simulation, steering sampled at 6 Hz; best time among 48 tested policies",
        stages: report,
      },
      null,
      2,
    ) + "\n",
  );
}
assert.ok(
  report.every((r) => r.sales >= r.goal),
  "unreachable timed goal",
);
assert.ok(
  report.every((r) => r.seconds <= 43),
  "leave margin for finger input",
);
assert.ok(
  report.slice(-5).every((r) => r.copperOnly < r.goal),
  "final district should reward crystal routes",
);
assert.ok(
  report.slice(0, 5).every((r) => r.seconds < 20),
  "opening district travel time",
);
assert.ok(
  report.slice(-7).every((r) => r.seconds >= 30 && r.trips >= 3),
  "final district needs sustained collection and return trips",
);
