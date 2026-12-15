import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { pinStages, towerStages } from "../game/puzzle-data.ts";
import { solveTower } from "./pin-tower-campaign.mjs";
const base = process.env.TEST_ORIGIN || "http://localhost:3197";
const before = process.argv.includes("--baseline");
const variant = before ? "before" : "after";
const dir = "evidence/polish";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const log = [],
    errors = [];
  for (const [id, mode] of [
    ["P01", "film"],
    ["T01", "film"],
    ...(before
      ? []
      : [
          ["T04", "right"],
          ["T05", "right"],
          ["T05", "clear"],
        ]),
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 740 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.clock.install();
    await page.goto(base + "/?stage=" + id, { timeout: 120000 });
    const scene = page.locator(".scene"),
      canvas = scene.locator("canvas");
    await canvas.waitFor({ timeout: 120000 });
    await page.locator(".veil").waitFor({ state: "hidden" });
    await page.clock.pauseAt(
      new Date(await page.evaluate(() => Date.now() + 75)),
    );
    const b = await canvas.boundingBox(),
      scale = Math.min(b.width / 360, b.height / 444);
    const tap = (p) =>
      page.touchscreen.tap(
        b.x + (b.width - 360 * scale) / 2 + p.x * scale,
        b.y + (b.height - 444 * scale) / 2 + p.y * scale,
      );
    let at = 0;
    async function advance(ms) {
      await page.clock.runFor(ms - at);
      at = ms;
    }
    async function snap(ms, name) {
      await advance(ms);
      await scene.screenshot({
        path: dir + "/" + id + "-" + variant + "-" + name + ".png",
        timeout: 30000,
      });
    }
    if (mode === "film" && id === "P01") {
      await tap(pinStages.P01.pins[0].p);
      await snap(520, "first-drop");
      await snap(1280, "freeze");
      await snap(1670, "bridge");
      await advance(1880);
      await tap(pinStages.P01.pins[1].p);
      await advance(3700);
      assert.ok(await page.getByText("クリア！", { exact: true }).isVisible());
    } else if (mode === "film") {
      await tap(towerStages.T01[1]);
      await snap(620, "transfer");
      assert.equal(await page.locator(".stat").innerText(), "戦力 8");
      await snap(995, "total");
      assert.equal(await page.locator(".stat").innerText(), "戦力 11");
      await snap(1340, "route");
    } else {
      const rooms = towerStages[id];
      const path = mode === "clear" ? solveTower(rooms).wins[0] : [];
      if (mode === "right") {
        let current = 0,
          strength = rooms[0].value;
        while (rooms[current].next.length) {
          const next = rooms[current].next.reduce((a, b) =>
            rooms[a].x > rooms[b].x ? a : b,
          );
          if (strength <= rooms[next].value) break;
          path.push(next);
          current = next;
          strength += rooms[next].value;
        }
      }
      for (const i of path) {
        await tap(rooms[i]);
        await page.clock.runFor(1360);
      }
      const expected = id === "T05" && mode === "right" ? "再挑戦" : "クリア！";
      assert.ok(
        await page.getByText(expected, { exact: true }).isVisible(),
        id + " " + mode,
      );
      if (expected === "再挑戦")
        assert.match(await page.locator(".dialog p").innerText(), /64.*66/);
    }
    const events = await page.evaluate(() => window.foundryPerf.events);
    if (!before && id === "T01") {
      const hit = events.find((x) => x.kind === "hit"),
        gain = events.find((x) => x.kind === "gain");
      assert.ok(hit && gain && gain.t - hit.t > 0.43);
    }
    log.push({ id, mode, events });
    console.log(id, mode, "checked");
    await ctx.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(
    dir + "/pin-tower-" + variant + ".json",
    JSON.stringify(
      {
        viewport: [360, 740],
        clock: "controlled animation time, no FPS measurement",
        log,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
