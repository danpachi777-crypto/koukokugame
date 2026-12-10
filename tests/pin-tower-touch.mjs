import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { solvePins, solveTower } from "./pin-tower-campaign.mjs";
import { pinStages, towerStages } from "../game/puzzle-data.ts";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", "--disable-renderer-backgrounding"],
});
try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage(),
    summary = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const ids = process.argv.slice(2);
  await mkdir("evidence/campaign", { recursive: true });
  for (const id of ids.length
    ? ids
    : ["P04", "P17", "P30", "T04", "T17", "T30"]) {
    await page.goto(
      (process.env.TEST_ORIGIN || "http://localhost:3097") + "/?stage=" + id,
    );
    const scene = page.locator(".scene"),
      canvas = scene.locator("canvas");
    await canvas.waitFor({ timeout: 90000 });
    await page.locator(".veil").waitFor({ state: "hidden" });
    const b = await canvas.boundingBox(),
      scale = Math.min(b.width / 360, b.height / 444);
    const tap = (p) =>
      page.touchscreen.tap(
        b.x + (b.width - scale * 360) / 2 + p.x * scale,
        b.y + (b.height - scale * 444) / 2 + p.y * scale,
      );
    if (id.endsWith("30"))
      await page.screenshot({ path: "evidence/campaign/" + id + ".png" });
    const isPin = id.startsWith("P"),
      route = isPin
        ? solvePins(pinStages[id])
        : solveTower(towerStages[id]).wins[0];
    for (const [i, key] of route.entries()) {
      await tap(
        isPin
          ? pinStages[id].pins.find((p) => p.key === key).p
          : towerStages[id][key],
      );
      if (!isPin && i < route.length - 1) {
        await page.waitForFunction((k) => {
          const s = window.foundryPerf.events.filter((e) => e.kind === "click")[
            k
          ];
          return (
            s &&
            window.foundryPerf.samples.reduce(
              (a, b) => a + Math.min(0.25, b / 1000),
              0,
            ) >
              s.t + 1.28
          );
        }, i);
      }
    }
    await page
      .getByText("クリア！", { exact: true })
      .waitFor({ timeout: 45000 });
    assert.equal(
      await page.evaluate((k) => localStorage.getItem("foundry:" + k), id),
      "1",
    );
    summary.push({ id, route });
    console.log(id, "cleared");
  }
  assert.deepEqual(errors, []);
  await writeFile(
    "evidence/campaign/pin-tower-touch.json",
    JSON.stringify({ viewport: [360, 740], summary, errors }, null, 2),
  );
} finally {
  await browser.close();
}
