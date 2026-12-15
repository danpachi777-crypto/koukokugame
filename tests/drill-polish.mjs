import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { captureFlags, startClip, stopClip } from "./tab-record.mjs";
import { mineLayouts } from "../game/drill-rules.ts";

const before = process.argv.includes("--before"),
  silent = process.argv.includes("--no-video");
const name = before ? "D01-before" : "D01-after";
const dir = path.resolve("evidence/polish");
await fs.mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader", ...captureFlags],
});
const context = await browser.newContext({
  viewport: { width: 360, height: 800 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
const page = await context.newPage(),
  errors = [];
// The QA server may be shared with another scene being authored. Keep the
// loaded build stable for the whole continuous take.
await page.routeWebSocket(/\/_next\/webpack-hmr/, () => {});
page.on("pageerror", (e) => errors.push(String(e)));
try {
  const origin =
    process.env.TEST_ORIGIN ?? "http://localhost:" + (before ? 3198 : 3197);
  await page.goto(origin + "/?stage=D01", {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await page.waitForFunction(() => window.foundryPerf?.mine?.()?.time === 0);
  const surface = page.locator(".scene canvas");
  await surface.screenshot({ path: path.join(dir, name + "-idle.png") });
  const rect = await surface.boundingBox(),
    centre = { x: rect.x + rect.width * 0.7, y: rect.y + rect.height * 0.72 };
  const cdp = await context.newCDPSession(page);
  const touch = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  const start = () => touch("touchStart", [centre]),
    end = () => touch("touchEnd", []);
  const steer = (dx, dz) =>
    touch("touchMove", [{ x: centre.x + dx * 49, y: centre.y + dz * 49 }]);
  const mine = () => page.evaluate(() => window.foundryPerf.mine());
  if (!silent) await startClip(page);
  await start();
  await steer(1, 0);
  await page.waitForTimeout(320);
  // Listen to the same pointer event as the game. Samples begin at its dispatch on the browser clock.
  await page.evaluate(() => {
    const target = document.querySelector(".scene canvas");
    target.addEventListener(
      "pointermove",
      () => {
        const initial = window.foundryPerf.mine(),
          t0 = performance.now(),
          samples = [];
        window.__reversal = { samples, logicMs: null, renderMs: null };
        let x = initial.x,
          shown = initial.displayed?.x;
        function measure() {
          const snap = window.foundryPerf.mine(),
            ms = performance.now() - t0;
          samples.push({ ms, x: snap.x, shown: snap.displayed?.x });
          if (snap.x < x - 0.00001 && window.__reversal.logicMs === null)
            window.__reversal.logicMs = ms;
          if (
            shown != null &&
            snap.displayed.x < shown - 0.00001 &&
            window.__reversal.renderMs === null
          )
            window.__reversal.renderMs = ms;
          x = snap.x;
          shown = snap.displayed?.x;
          if (ms < 150) requestAnimationFrame(measure);
        }
        requestAnimationFrame(measure);
      },
      { once: true, capture: true },
    );
  });
  await steer(-1, 0);
  await page.waitForTimeout(170);
  const reversal = await page.evaluate(() => window.__reversal);
  const snapshots = [],
    byStage = new Map();
  async function save(label) {
    if (byStage.has(label)) return;
    byStage.set(label, true);
    await surface.screenshot({
      path: path.join(dir, name + "-" + label + ".png"),
      timeout: 5000,
    });
  }
  const targets = [0, 1, 2, 5, "sell", "buy", 4, "sell", 5, "sell"];
  let upgraded = false;
  for (const target of targets) {
    if (target === "buy") {
      await end();
      const button = page.getByRole("button", { name: /刃を強化/ });
      assert.ok(await button.isEnabled());
      await button.click();
      upgraded = true;
      await start();
      continue;
    }
    const isSale = target === "sell",
      current = await mine(),
      [x, z] = isSale ? [0, 4.15] : mineLayouts.D01.deposits[target];
    let reachedAt = null;
    for (let tries = 0; tries < 130; tries++) {
      const s = await mine();
      if (s.time >= 44.7) break;
      if (isSale ? s.sales > current.sales : s.rocks[target]) break;
      const dx = x - s.x,
        dz = z - s.z,
        d = Math.max(0.001, Math.hypot(dx, dz));
      await steer(dx / d, dz / d);
      await page.waitForTimeout(85);
      snapshots.push({
        t: s.time,
        power: s.power,
        contact: s.contact,
        progress: s.progress,
        rpm: s.RPM,
      });
      if (!before && s.progress > 0.62 && s.contact >= 3)
        await save(s.power ? "powered-cut" : "stock-cut");
      if (before && typeof target === "number" && target >= 3 && d < 1.5) {
        reachedAt ??= s.time;
        if (s.time - reachedAt > (upgraded ? 0.9 : 1.7))
          await save(upgraded ? "powered-cut" : "stock-cut");
      }
    }
    if (isSale && (await mine()).sales > current.sales) await save("sale");
  }
  await end();
  await page.locator(".dialog strong").waitFor({ timeout: 85000 });
  if (!silent) await stopClip(page, path.join(dir, name + ".webm"));
  const text = await page.locator(".dialog").innerText(),
    perf = await page.evaluate(() => {
      const { samples, events } = window.foundryPerf;
      return { samples, events };
    });
  const sorted = [...perf.samples].sort((a, b) => a - b),
    percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  const report = {
    id: "D01",
    mode: name,
    origin,
    viewport: "360×800 / DPR 1",
    reversal,
    score: text,
    p50: percentile(0.5),
    p95: percentile(0.95),
    events: perf.events,
    errors,
    snapshots,
  };
  await fs.writeFile(
    path.join(dir, name + ".json"),
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify({
      mode: name,
      p50: report.p50,
      p95: report.p95,
      score: text,
      logicMs: reversal.logicMs,
      renderMs: reversal.renderMs,
      errors,
    }),
  );
  assert.equal(errors.length, 0);
  assert.match(text, /クリア/);
  assert.ok(reversal.logicMs !== null);
  if (!before) {
    assert.ok(reversal.renderMs !== null);
    assert.ok(byStage.has("stock-cut") && byStage.has("powered-cut"));
  }
} finally {
  await browser.close();
}
