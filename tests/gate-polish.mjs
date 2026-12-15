import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { captureFlags, startClip, stopClip } from "./tab-record.mjs";
import assert from "node:assert/strict";
const variant = process.argv[2] || "after",
  record = process.argv.includes("--video");
const dir = "evidence/polish";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-renderer-backgrounding",
    ...(record ? captureFlags : []),
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(
    (process.env.TEST_ORIGIN || "http://localhost:3197") + "/?stage=G01",
  );
  await page.locator(".unitBadge").waitFor();
  await page.locator(".veil").waitFor({ state: "hidden" });
  const b = await page.locator(".scene").boundingBox(),
    cdp = await page.context().newCDPSession(page);
  const touch = (type, x = 0.42) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [{ x: b.x + b.width * x, y: b.y + b.height * 0.74 }],
    });
  if (record) await startClip(page);
  await touch("touchStart");
  await touch("touchMove", 0.69);
  await page.waitForTimeout(370);
  const startX = await page
    .locator(".unitBadge")
    .evaluate((n) => parseFloat(n.style.left));
  await page.evaluate((x) => {
    document.addEventListener("pointermove", () => {
      const start = performance.now();
      function sample() {
        if (parseFloat(document.querySelector(".unitBadge").style.left) < x - 1) {
          window.__reversedMs = performance.now() - start;
        } else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }, {capture: true, once: true});
  }, startX);
  await touch("touchMove", 0.39);
  await page.waitForFunction(
    (x) => parseFloat(document.querySelector(".unitBadge").style.left) < x - 1,
    startX,
  );
  await page.waitForFunction(
    () => document.querySelector(".unitBadge").textContent === "14 機",
  );
  await touch("touchMove", 0.73);
  await page.waitForFunction(
    () => document.querySelector(".unitBadge").textContent === "28 機",
  );
  await touch("touchEnd");
  await page.waitForFunction(() =>
    window.foundryPerf.events.some((e) => e.kind === "break"),
  );
  if (!record)
    await page.screenshot({ path: dir + "/G01-" + variant + "-breach.png" });
  await page.getByRole("button", { name: "もう一度遊ぶ" }).waitFor();
  assert.equal(parseInt(await page.locator(".dialog strong").innerText()), 28);
  if (record) await stopClip(page, dir + "/G01-" + variant + ".webm");
  const r = await page.evaluate(() => {
    const { samples, events } = window.foundryPerf;
    const a = samples.slice().sort((x, y) => x - y);
    return {
      median: a[Math.floor(a.length * 0.5)],
      p95: a[Math.floor(a.length * 0.95)],
      n: a.length,
      events,
    };
  });
  assert.deepEqual(errors, []);
  const reversalMs = await page.evaluate(() => window.__reversedMs);
  assert.ok(Number.isFinite(reversalMs));
  Object.assign(r, { count: 28, reversal: true, reversalMs, viewport: [360, 740], errors });
  await writeFile(
    dir + "/G01-" + variant + (record ? "-record" : "") + ".json",
    JSON.stringify(r, null, 2),
  );
  console.log(variant, r.count, r.p95);
} finally {
  await browser.close();
}
