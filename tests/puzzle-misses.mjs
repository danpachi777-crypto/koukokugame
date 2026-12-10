import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pinStages, towerStages } from "../game/puzzle-data.ts";
const cases = [
  ["P02", ["B"], "排水口"],
  ["P03", ["W1", "D"], "2か所目"],
  ["P03", ["E"], "排水口"],
  ["T02", [2, 4], "必要 30"],
  ["T03", [1, 5], "必要 17"],
  ["T03", [1, 3, 5], "必要 44"],
];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const report = [];
  for (const [id, route, reason] of cases) {
    await page.goto(
      (process.env.TEST_ORIGIN || "http://localhost:3097") + "/?stage=" + id,
    );
    const canvas = page.locator(".scene canvas");
    await canvas.waitFor({ timeout: 120000 });
    await page.locator(".veil").waitFor({ state: "hidden" });
    const b = await canvas.boundingBox(),
      s = Math.min(b.width / 360, b.height / 444);
    for (const [index, k] of route.entries()) {
      const pos =
        id[0] === "P"
          ? pinStages[id].pins.find((x) => x.key === k).p
          : towerStages[id][k];
      await page.touchscreen.tap(
        b.x + (b.width - 360 * s) / 2 + pos.x * s,
        b.y + (b.height - 444 * s) / 2 + pos.y * s,
      );
      if (id[0] === "T" && index < route.length - 1) {
        await page.waitForFunction(
          (n) =>
            window.foundryPerf.events.filter((x) => x.kind === "gain").length >=
            n,
          index + 1,
        );
        await page.waitForFunction(
          (n) =>
            window.foundryPerf.samples.reduce(
              (a, d) => a + Math.min(0.25, d / 1000),
              0,
            ) >
            window.foundryPerf.events.filter((x) => x.kind === "gain")[n - 1]
              .t +
              0.76,
          index + 1,
        );
      }
    }
    await page.getByText("再挑戦", { exact: true }).waitFor();
    const actual = await page.locator(".dialog p").innerText();
    assert.ok(actual.includes(reason));
    report.push({ id, route, reason: actual });
    console.log(id, actual);
  }
  await writeFile(
    "evidence/puzzle-misses.json",
    JSON.stringify(report, null, 2),
  );
} finally {
  await browser.close();
}
