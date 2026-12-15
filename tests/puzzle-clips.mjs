import { chromium } from "playwright";
import { captureFlags, startClip, stopClip } from "./tab-record.mjs";
import { pinStages, towerStages, screwStages } from "../game/puzzle-data.ts";
import { mkdir } from "node:fs/promises";
const base = process.env.TEST_ORIGIN || "http://localhost:3097";
const outputDir=process.env.EVIDENCE_DIR || "evidence";
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    ...captureFlags,
  ],
});
try {
  for (const kind of process.argv[2] || "PTS") {
    const id = kind + "01",
      ctx = await browser.newContext({
        viewport: { width: 360, height: 740 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      });
    try {
      const p = await ctx.newPage();
      await p.goto(base + "/?stage=" + id);
      const scene = p.locator(".scene");
      await scene.locator("canvas").waitFor({ timeout: 120000 });
      await p.locator(".veil").waitFor({ state: "hidden" });
      const b = await scene.boundingBox(),
        k = Math.min(b.width / 360, b.height / 444);
      const tap = (pos) =>
        p.touchscreen.tap(
          b.x + (b.width - k * 360) / 2 + k * pos.x,
          b.y + (b.height - k * 444) / 2 + k * pos.y,
        );
      await startClip(p);
      await p.waitForTimeout(1600);
      if (kind === "P") {
        await tap(pinStages[id].pins[0].p);
        await p.waitForTimeout(3750);
        await tap(pinStages[id].pins[1].p);
      }
      if (kind === "T") {
        for (const i of [1, 3, 5]) {
          await tap(towerStages[id][i]);
          await p.waitForTimeout(2450);
        }
      }
      if (kind === "S") {
        for (const [a, z] of [
          [1, 3],
          [2, 1],
          [0, 2],
        ]) {
          await tap(screwStages[id].holes[a]);
          await p.waitForTimeout(620);
          await tap(screwStages[id].holes[z]);
          await p.waitForTimeout(1850);
        }
      }
      await p
        .getByText("クリア！", { exact: true })
        .waitFor({ timeout: 20000 });
      await stopClip(p, outputDir+"/" + id + "-tab-audio.webm");
      console.log("Captured", id);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
