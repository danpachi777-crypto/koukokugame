import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pinStages, towerStages, screwStages } from "../game/puzzle-data.ts";
const origin = process.env.TEST_ORIGIN || "http://localhost:3097";
const which = process.argv[2] || "PTS";
const result = [];
const formatSamples = (xs) => {
  const a = [...xs].sort((a, b) => a - b);
  return {
    samples: a.length,
    median: a[Math.floor(a.length * 0.5)],
    p95: a[Math.floor(a.length * 0.95)],
  };
};
await Promise.all(
  ["public/covers", "evidence"].map((dir) => mkdir(dir, { recursive: true })),
);
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
  ],
});
const pins = { P01: ["A", "B"], P02: ["A", "C"], P03: ["W1", "W2", "D"] };
const towers = { T01: [1, 3, 5], T02: [1, 3, 5], T03: [2, 4, 5, 6] };
const screws = {
  S01: [
    [1, 3],
    [2, 1],
    [0, 2],
  ],
  S02: [
    [1, 5],
    [3, 4],
    [0, 3],
    [2, 0],
  ],
  S03: [
    [1, 6],
    [2, 4],
    [4, 1],
    [0, 2],
    [3, 0],
  ],
};
try {
  for (const kind of which)
    for (const n of [1, 2, 3]) {
      const id = kind + "0" + n,
        record = n === 1;
      const context = await browser.newContext({
        viewport: { width: 360, height: 740 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
        ...(record
          ? {
              recordVideo: {
                dir: "evidence",
                size: { width: 360, height: 740 },
              },
            }
          : {}),
      });
      const page = await context.newPage(),
        errs = [];
      page.on("pageerror", (e) => errs.push(String(e)));
      page.on("console", (e) => {
        if (e.type() === "error") console.warn(id, e.text());
      });
      try {
        if (record) {
          await page.goto(origin);
          await page.locator('a[href="?game=' + kind + '"]').click();
          await page.locator('a[href="?stage=' + id + '"]').click();
        } else await page.goto(origin + "/?stage=" + id);
        const scene = page.locator(".scene"),
          canvas = scene.locator("canvas"),
          stat = page.locator(".stat");
        await canvas.waitFor({ timeout: 120000 });
        await page.locator(".veil").waitFor({ state: "hidden" });
        const b = await canvas.boundingBox(),
          scale = Math.min(b.width / 360, b.height / 444);
        async function tap(p) {
          await page.touchscreen.tap(
            b.x + (b.width - 360 * scale) / 2 + p.x * scale,
            b.y + (b.height - 444 * scale) / 2 + p.y * scale,
          );
        }
        if (record) {
          await scene.screenshot({
            path: "public/covers/" + kind + ".jpg",
            quality: 93,
          });
          await scene.screenshot({ path: "evidence/" + id + "-start.png" });
        }
        if (kind === "P") {
          for (const key of pins[id]) {
            await tap(pinStages[id].pins.find((p) => p.key === key).p);
            await page.waitForTimeout(90);
          }
          if (record) {
            await page.waitForTimeout(1100);
            await scene.screenshot({ path: "evidence/" + id + "-impact.png" });
          }
        } else if (kind === "T") {
          for (const [j, k] of towers[id].entries()) {
            await tap(towerStages[id][k]);
            if (record && j === 0) {
              await page.waitForTimeout(630);
              await scene.screenshot({
                path: "evidence/" + id + "-absorb.png",
              });
            }
            if (j < towers[id].length - 1) {
              const event = j + 1;
              await page.waitForFunction(
                (n) =>
                  window.foundryPerf.events.filter((x) => x.kind === "gain")
                    .length >= n,
                event,
              );
              await page.waitForFunction(
                (n) =>
                  !document.querySelector(".veil") &&
                  window.foundryPerf.samples.length > 0 &&
                  window.foundryPerf.samples.reduce(
                    (a, d) => a + Math.min(0.25, d / 1000),
                    0,
                  ) >
                    window.foundryPerf.events.filter((x) => x.kind === "gain")[
                      n - 1
                    ].t +
                      0.76,
                event,
              );
            }
          }
        } else {
          for (const [j, [from, to]] of screws[id].entries()) {
            await tap(screwStages[id].holes[from]);
            await tap(screwStages[id].holes[to]);
            await page.waitForFunction(
              (j) => document.querySelector(".stat").textContent === j + " 手",
              j + 1,
            );
            if (record && j === 0) {
              await page.waitForTimeout(480);
              await scene.screenshot({ path: "evidence/" + id + "-swing.png" });
            }
            if (j < screws[id].length - 1)
              await page.waitForFunction(
                (j) =>
                  window.foundryPerf.samples.reduce(
                    (a, d) => a + Math.min(0.25, d / 1000),
                    0,
                  ) >
                  window.foundryPerf.events.filter((x) => x.kind === "screw")[j]
                    .t +
                    1.01,
                j,
              );
          }
        }
        await page
          .getByText("クリア！", { exact: true })
          .waitFor({ timeout: 45000 });
        const saved = await page.evaluate(
          (id) => localStorage.getItem("foundry:" + id),
          id,
        );
        assert.equal(Number(saved), kind === "S" ? screws[id].length : 1);
        const metrics = await page.evaluate(() => ({
          frames: window.foundryPerf.samples,
          ua: navigator.userAgent,
        }));
        const retry = await page.evaluate(async () => {
          const start = performance.now();
          [...document.querySelectorAll("button")]
            .find((b) => b.textContent === "もう一度遊ぶ")
            .click();
          while (document.querySelector(".veil"))
            await new Promise(requestAnimationFrame);
          return performance.now() - start;
        });
        let extra = "";
        if ((kind === "P" || kind === "T") && n === 1) {
          if (kind === "P") await tap(pinStages[id].pins[1].p);
          else await tap(towerStages[id][2]);
          await page.getByText("再挑戦", { exact: true }).waitFor();
          extra = await page.locator(".dialog p").innerText();
          assert.ok(
            kind === "P" ? extra.includes("溶岩") : extra.includes("17"),
          );
        }
        if (kind === "S" && n === 1) {
          await tap(screwStages[id].holes[0]);
          await tap(screwStages[id].holes[3]);
          await page.getByRole("button", { name: "一手戻す" }).click();
          assert.equal(await stat.innerText(), "0 手");
          await tap(screwStages[id].holes[1]);
          await tap(screwStages[id].holes[3]);
          assert.equal(await stat.innerText(), "1 手");
          extra = "逆方向の回転を一手戻し、反対側からやり直し";
        }
        assert.deepEqual(errs, []);
        const route =
          kind === "P" ? pins[id] : kind === "T" ? towers[id] : screws[id];
        result.push({
          id,
          route,
          score: Number(saved),
          extra,
          retryMs: retry,
          frames: formatSamples(metrics.frames),
          ua: metrics.ua,
        });
        console.log(id, JSON.stringify(result.at(-1)));
        await writeFile(
          "evidence/puzzles-" + which + ".json",
          JSON.stringify(result, null, 2),
        );
      } finally {
        const video = page.video();
        await context.close();
        if (video) {
          await video.saveAs("evidence/" + id + ".webm");
          await video.delete();
        }
      }
    }
} finally {
  await browser.close();
}
