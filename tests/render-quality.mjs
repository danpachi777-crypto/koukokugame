import assert from "node:assert/strict";
import { createRenderQuality } from "../game/render-quality.ts";
globalThis.devicePixelRatio = 3;
const settings = [];
const quality = createRenderQuality((high, ratio) =>
  settings.push([high, ratio]),
);
function frames(count, dt) {
  for (let i = 0; i < count; i++) quality.sample(dt);
}
frames(500, 2);
frames(179, 0.03);
assert.deepEqual(settings, [[true, 1.8]]);
frames(181, 0.03);
assert.deepEqual(settings.slice(1), [
  [false, 1.8],
  [false, 1.15],
]);
frames(1800, 1 / 60);
assert.deepEqual(settings.slice(3), [
  [false, 1.8],
  [true, 1.8],
]);
quality.dispose();
frames(360, 0.03);
assert.equal(settings.length, 5);
console.log(
  "Adaptive quality thresholds, outliers, recovery and disposal passed.",
);
