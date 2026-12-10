import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.TEST_ORIGIN || "http://localhost:3097";
const dir = "evidence";
await Promise.all([
  mkdir(dir, { recursive: true }),
  mkdir("public/covers", { recursive: true }),
]);
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
  ],
});
const runs = process.argv.includes("--all")
  ? [
      ["G01", 0, 1, 28],
      ["G01", 0, 0, 20],
      ["G01", 1, 1, 24],
      ["G01", 1, 0, 18],
      ["G02", 0, 0, 12],
      ["G02", 1, 1, 22],
      ["G03", 1, 1, 0],
    ]
  : [["G01", 0, 1, 28]];
let results = [];
try {
  for (const [id, first, second, expected] of runs) {
    const record = results.length === 0;
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      ...(record
        ? { recordVideo: { dir, size: { width: 360, height: 740 } } }
        : {}),
    });
    const page = await ctx.newPage(),
      errors = [];
    page.setDefaultTimeout(120000);
    page.on("pageerror", (e) => errors.push(String(e)));
    try {
      if (record) {
        await page.goto(base);
        await page.locator('a[href="?game=G"]').click();
        await page.locator('a[href="?stage=G01"]').click();
      } else await page.goto(base + "/?stage=" + id);
      const scene = page.locator(".scene");
      await page.locator(".unitBadge").waitFor({ timeout: 120000 });
      await page.locator(".veil").waitFor({ state: "hidden" });
      const b = await scene.boundingBox(),
        x = b.x + b.width * 0.4,
        y = b.y + b.height * 0.77;
      let cdp = await ctx.newCDPSession(page);
      const touch = (type, x, y) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        });
      if (record) {
        await scene.screenshot({ path: dir + "/G01-start.png" });
        await scene.screenshot({ path: "public/covers/G.jpg", quality: 90 });
      }
      await touch("touchStart", x, y);
      if (first) await touch("touchMove", x + b.width * 0.31, y);
      if (id === "G01") {
        await page.waitForFunction(
          (n) =>
            document.querySelector(".unitBadge")?.textContent === n + " 機",
          first ? 12 : 14,
        );
        if (first !== second)
          await touch("touchMove", second ? x + b.width * 0.31 : x, y);
        await page.waitForFunction(
          (n) =>
            document.querySelector(".unitBadge")?.textContent === n + " 機",
          expected,
        );
        if (record) {
          await page.waitForTimeout(450);
          await scene.screenshot({ path: dir + "/G01-28.png" });
        }
      }
      await touch("touchEnd");
      await page
        .getByRole("button", { name: "もう一度遊ぶ" })
        .waitFor({ timeout: 90000 });
      const score = Number(
        (await page.locator(".dialog strong").innerText()).split(" ")[0],
      );
      if (id === "G02" || expected === 28) assert.equal(score, expected);
      const perf = await page.evaluate(() => ({
        samples: window.foundryPerf.samples,
        events: window.foundryPerf.events,
        userAgent: navigator.userAgent,
      }));
      const retry = await page.evaluate(async () => {
        const t = performance.now();
        [...document.querySelectorAll("button")]
          .find((b) => b.textContent === "もう一度遊ぶ")
          .click();
        while (document.querySelector(".veil"))
          await new Promise(requestAnimationFrame);
        return performance.now() - t;
      });
      assert.equal(
        await page.locator(".unitBadge").innerText(),
        { G01: 6, G02: 8, G03: 9 }[id] + " 機",
      );
      const stats = (arr) => {
        const a = arr.slice().sort((a, b) => a - b);
        return {
          n: a.length,
          median: a[Math.floor(a.length * 0.5)],
          p95: a[Math.floor(a.length * 0.95)],
        };
      };
      let sum = 0;
      const peak = perf.samples.filter((d) => {
        sum += Math.min(0.25, d / 1000);
        return sum >= 11 && sum <= 13.6;
      });
      results.push({
        id,
        first,
        second,
        expected,
        score,
        retryMs: retry,
        normal: stats(perf.samples),
        wall: stats(peak),
        events: perf.events,
        errors,
        userAgent: perf.userAgent,
      });
      console.log(JSON.stringify(results.at(-1)));
      assert.deepEqual(errors, []);
    } finally {
      const video = page.video();
      await ctx.close();
      if (video) {
        await video.saveAs(dir + "/G01.webm");
        await video.delete();
      }
    }
    await writeFile(dir + "/gate-tests.json", JSON.stringify(results, null, 2));
  }
} finally {
  await browser.close();
}
