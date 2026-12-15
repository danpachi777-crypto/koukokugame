import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { screwStages } from "../game/puzzle-data.ts";
import { captureFlags, startClip, stopClip } from "./tab-record.mjs";

const base = process.env.TEST_ORIGIN ?? "http://localhost:3197";
const dir = "evidence/polish";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader", ...captureFlags],
});
try {
  const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    }),
    p = await context.newPage();
  p.setDefaultTimeout(90000);
  const outcomes = [];
  for (const [id, moves] of [
    [
      "S01",
      [
        [1, 3],
        [2, 1],
        [0, 2],
      ],
    ],
    [
      "S02",
      [
        [1, 5],
        [3, 4],
        [0, 3],
        [2, 0],
      ],
    ],
    ["S03", [[1, 6]]],
  ]) {
    await p.goto(base + "/?stage=" + id, { waitUntil: "domcontentloaded" });
    const scene = p.locator(".scene");
    await scene.locator("canvas").waitFor();
    await p.locator(".veil").waitFor({ state: "hidden" });
    const b = await scene.boundingBox(),
      s = Math.min(b.width / 360, b.height / 444);
    const tap = async (n) => {
      const pt = screwStages[id].holes[n];
      await p.touchscreen.tap(
        b.x + (b.width - s * 360) / 2 + pt.x * s,
        b.y + (b.height - s * 444) / 2 + pt.y * s,
      );
    };
    if (id === "S01") {
      await startClip(p);
      await p.waitForTimeout(470);
    }
    for (const [i, [from, to]] of moves.entries()) {
      await tap(from);
      await p.waitForTimeout(140);
      await tap(to);
      await p.waitForFunction(
        (n) => document.querySelector(".stat")?.textContent === n + " 手",
        i + 1,
      );
      if (i === 0) {
        await p.waitForTimeout(id === "S02" ? 460 : 310);
        await scene.screenshot({ path: dir + "/" + id + "-swing.png" });
      }
      await p.waitForTimeout(970);
    }
    const events = await p.evaluate(() => window.foundryPerf.events);
    if (id === "S03") {
      assert.ok(events.some((e) => e.kind === "knock-wood"));
      await p.getByRole("button", { name: "一手戻す" }).click();
      assert.equal(await p.locator(".stat").innerText(), "0 手");
    } else {
      await p.getByText("クリア！", { exact: true }).waitFor();
      assert.equal(
        await p.locator(".dialog strong").innerText(),
        moves.length + " 手",
      );
    }
    if (id === "S01") {
      assert.ok(
        ["wood", "metal", "settle-wood", "settle-metal"].every((k) =>
          events.some((e) => e.kind === k),
        ),
      );
      await stopClip(p, dir + "/S01-polish.webm");
    }
    outcomes.push({ id, moves: moves.length, events });
    console.log(id, moves.length, events.map((e) => e.kind).join(" "));
  }
  await writeFile(dir + "/screw-touch.json", JSON.stringify(outcomes, null, 2));
} finally {
  await browser.close();
}
