import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { newMine, purchase } from "../game/drill-rules.ts";
import { captureFlags, startClip, stopClip } from "./tab-record.mjs";

const id = process.argv[2] ?? "D01",
  failed = process.argv.includes("--fail");
const capture = process.argv.includes("--video");
const tabAudio = process.argv.includes("--audio");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-background-timer-throttling",
    ...(tabAudio ? captureFlags : []),
  ],
});
const dir = path.resolve("evidence"),
  covers = path.resolve("public/covers");
await fs.mkdir(dir, { recursive: true });
await fs.mkdir(covers, { recursive: true });
const context = await browser.newContext({
  viewport: { width: 360, height: 800 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  ...(capture
    ? {
        recordVideo: {
          dir: path.resolve("evidence"),
          size: { width: 360, height: 800 },
        },
      }
    : {}),
});
const page = await context.newPage();
page.on("pageerror", (err) => console.log("PAGE ERROR", String(err)));
try {
  await page.goto(
    (process.env.TEST_ORIGIN ?? "http://localhost:3097") + "/?stage=" + id,
    { waitUntil: "domcontentloaded", timeout: 90000 },
  );
  const canvas = page.locator(".scene canvas");
  await canvas.waitFor({ timeout: 90000 });
  await page.waitForFunction(() =>
    document.querySelector(".stat")?.textContent?.includes("45"),
  );
  const box = await canvas.boundingBox(),
    ox = box.x + box.width / 2,
    oy = box.y + box.height * 0.73;
  const cdp = await context.newCDPSession(page);
  const touch = async (type, points) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const begin = () => touch("touchStart", [{ x: ox, y: oy }]);
  const direction = (x, z) =>
    touch("touchMove", [{ x: ox + x * 58, y: oy + z * 58 }]);
  const release = () => touch("touchEnd", []);
  const model = newMine(id);
  let finished = false,
    cover = false,
    upgraded = false,
    lastStatus = "";
  const controls = [];
  const read = () => page.locator(".stat").innerText();
  const elapsed = async () =>
    45 - Number((await read()).match(/残り\s*(\d+)/)?.[1] ?? 45);
  if (tabAudio) await startClip(page);
  await begin();
  if (!failed) {
    const targets =
      id === "D01"
        ? [
            [0, 1.8],
            [0, 0.35],
            [0, -1.1],
            "sell",
            "buy",
            [0, -3.75],
            "sell",
            [2.3, -2.65],
            "sell",
            [0, 1.8],
            "sell",
          ]
        : id === "D02"
          ? [
              [-0.55, 1.85],
              [-1.85, 1.35],
              [-2.6, 0.2],
              "sell",
              "buy",
              [-1.5, -3.65],
              "sell",
            ]
          : [
              [1.15, 1.55],
              [2.45, 1.2],
              [2.5, -0.25],
              "sell",
              "buy",
              [2.4, -3.1],
              [1.15, -3.8],
              "sell",
            ];
    for (const target of targets) {
      if (target === "buy") {
        await release();
        const button = page.getByRole("button", { name: /刃を強化/ });
        if (await button.isEnabled()) {
          await button.click();
          purchase(model, "power");
          upgraded = true;
        }
        await begin();
        continue;
      }
      const sell = target === "sell",
        [tx, tz] = sell ? [0, 4.15] : target;
      const before = await page.evaluate(() => window.foundryPerf.mine());
      let tries = 0;
      while ((await elapsed()) < 44 && tries++ < 90) {
        const current = await page.evaluate(() => window.foundryPerf.mine());
        const dx = tx - current.x,
          dz = tz - current.z,
          len = Math.hypot(dx, dz);
        const x = dx / Math.max(0.001, len),
          z = dz / Math.max(0.001, len);
        await direction(x, z);
        await page.waitForTimeout(115);
        const status = await read();
        const index = model.rocks.findIndex((r) => r.x === tx && r.z === tz);
        const reached = sell
          ? current.sales > before.sales
          : current.rocks[index];
        if (
          id === "D01" &&
          !cover &&
          Number(status.match(/荷台\s*(\d+)/)?.[1]) >= 2
        ) {
          await canvas.screenshot({
            path: path.join(covers, "D.jpg"),
            type: "jpeg",
            quality: 92,
          });
          cover = true;
        }
        if (status !== lastStatus) {
          lastStatus = status;
          controls.push(status);
        }
        if (reached) break;
      }
    }
  }
  await release();
  await page.locator(".dialog strong").waitFor({ timeout: 90000 });
  if (tabAudio) await stopClip(page, path.join(dir, id + "-tab-audio.webm"));
  const result = await page.locator(".dialog").innerText();
  const fps = await page.evaluate(() => {
    const samples = window.foundryPerf.samples,
      events = window.foundryPerf.events;
    const sorted = [...samples].sort((a, b) => a - b),
      q = (s, p) => (s.length ? s[Math.ceil(p * s.length) - 1] : null);
    const times = [];
    let t = 0;
    for (const d of samples) {
      times.push(t);
      t += Math.min(0.25, d / 1000);
    }
    const peak = samples
      .filter((_, i) =>
        events.some(
          (e) =>
            /sell|break/.test(e.kind) &&
            times[i] >= e.t - 0.08 &&
            times[i] <= e.t + 0.6,
        ),
      )
      .sort((a, b) => a - b);
    return {
      frames: samples.length,
      p50: q(sorted, 0.5),
      p95: q(sorted, 0.95),
      peakFrames: peak.length,
      peakP50: q(peak, 0.5),
      peakP95: q(peak, 0.95),
      events,
    };
  });
  const score = Number(
    (await page.locator(".dialog strong").innerText()).match(/\d+/)[0],
  );
  await page.screenshot({
    path: path.join(dir, id + (failed ? "-fail" : "") + "-result.png"),
  });
  const start = performance.now();
  await page.getByRole("button", { name: "もう一度遊ぶ" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector(".stat")?.textContent?.includes("残り 45秒") &&
      !document.querySelector(".dialog"),
  );
  const retryMs = performance.now() - start;
  await begin();
  await direction(0, -1);
  await page.waitForTimeout(300);
  await release();
  assert.equal(await page.locator(".dialog").count(), 0);
  const stats = {
    stage: id,
    result,
    score,
    upgraded,
    failed,
    retryMs,
    ...fps,
    controls,
  };
  await fs.writeFile(
    path.join(dir, id + (failed ? "-fail" : "") + "-metrics.json"),
    JSON.stringify(stats, null, 2),
  );
  console.log(
    JSON.stringify({
      id,
      result,
      score,
      retryMs,
      upgraded,
      frames: fps.frames,
      p50: fps.p50,
      p95: fps.p95,
    }),
  );
  finished = failed ? score === 0 : score >= model.target;
  assert.ok(finished, "stage result did not meet the itinerary");
} finally {
  const v = page.video();
  await context.close();
  if (v) {
    await v.saveAs(path.join(dir, id + "-play.webm"));
    await v.delete();
  }
  await browser.close();
}
