import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { gateProfiles } from "./gate-campaign.mjs";
const peak = gateProfiles.reduce((a, b) => (a.best > b.best ? a : b));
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
  await page.goto(
    (process.env.TEST_ORIGIN || "http://127.0.0.1:3188") + "/?stage=" + peak.id,
  );
  const scene = page.locator(".scene");
  await page.locator(".unitBadge").waitFor();
  const bounds = await scene.boundingBox(),
    cdp = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width * 0.48,
    y = bounds.y + bounds.height * 0.7;
  const touch = (type, offset = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd" ? [] : [{ x: x + offset * bounds.width, y }],
    });
  await touch("touchStart");
  for (let i = 0; i < peak.bestSides.length; i++) {
    await touch("touchMove", peak.bestSides[i] === 1 ? 0.31 : -0.2);
    await page.waitForFunction(
      (n) =>
        window.foundryPerf.events.filter((e) => e.kind === "gain").length >= n,
      i + 1,
    );
  }
  await touch("touchEnd");
  await page.getByRole("button", { name: "もう一度遊ぶ" }).waitFor();
  const count = parseInt(await page.locator(".dialog strong").innerText());
  assert.equal(count, peak.best);
  const perf = await page.evaluate(() => window.foundryPerf);
  const quantiles = (s) => {
    const a = s.slice().sort((x, y) => x - y);
    return {
      n: a.length,
      median: a[Math.floor(a.length * 0.5)],
      p95: a[Math.floor(a.length * 0.95)],
    };
  };
  const start = perf.events.filter((e) => e.kind === "gain").at(-1).t;
  let seconds = 0;
  const finale = perf.samples.filter((dt) => {
    seconds += Math.min(dt / 1000, 0.25);
    return seconds >= start;
  });
  const report = {
    stage: peak.id,
    viewport: [360, 740],
    count,
    normal: quantiles(perf.samples),
    lastGateThroughExit: quantiles(finale),
    ua: await page.evaluate(() => navigator.userAgent),
  };
  await mkdir("evidence/campaign", { recursive: true });
  await writeFile(
    "evidence/campaign/gate-peak.json",
    JSON.stringify(report, null, 2),
  );
  console.log(report);
} finally {
  await browser.close();
}
