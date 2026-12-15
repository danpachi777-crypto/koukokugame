import assert from "node:assert/strict";
import { screwStages, newBoard, moveScrew } from "../game/puzzle-data.ts";
import {
  planScrewMotion,
  visualPlatePose,
  trayPose,
} from "../game/screw-motion.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} ≠ ${b}`);
const stage = screwStages.S01,
  initial = newBoard(stage),
  hung = moveScrew(stage, initial, 1, 3);
const swing = planScrewMotion(stage, initial, hung),
  pivot = swing.motions[1].pivot;
const radius = Math.hypot(
  initial.poses[1].x - pivot.x,
  initial.poses[1].y - pivot.y,
);
const sample = (f) =>
  visualPlatePose(stage, swing, 1, 0.1 + f * swing.motions[1].travel);
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
  const pose = sample(f);
  near(Math.hypot(pose.x - pivot.x, pose.y - pivot.y), radius);
}
assert.ok(
  Math.abs(sample(0.5).a - sample(0.25).a) >
    Math.abs(sample(0.25).a - sample(0).a),
);
near(visualPlatePose(stage, swing, 1, swing.duration).a, hung.poses[1].a);
let b = hung;
for (const [plate, material, from, to] of [
  [0, "metal", 2, 1],
  [1, "wood", 0, 2],
]) {
  const next = moveScrew(stage, b, from, to),
    plan = planScrewMotion(stage, b, next);
  const hit = plan.cues.find((c) => c.plate === plate && c.kind === material);
  const settled = trayPose(stage, next, plate);
  assert.ok(hit);
  near(visualPlatePose(stage, plan, plate, hit.time).y, settled.y);
  const peak = visualPlatePose(
    stage,
    plan,
    plate,
    hit.time + plan.motions[plate].rebound / 2,
  );
  near(settled.y - peak.y, material === "wood" ? 9.5 : 3.8);
  const last = visualPlatePose(stage, plan, plate, plan.duration);
  near(last.x, settled.x);
  near(last.y, settled.y);
  near(last.a, settled.a);
  b = next;
}
const blocked = screwStages.S03,
  old = newBoard(blocked),
  next = moveScrew(blocked, old, 1, 6);
const impact = planScrewMotion(blocked, old, next);
assert.ok(impact.cues.some((c) => c.kind === "knock-wood"));
console.log(
  "S01 swing radius, accelerating release, continuous metal/wood landings and rebounds, S03 pivot collision passed.",
);
