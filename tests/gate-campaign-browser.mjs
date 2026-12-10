import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { gateProfiles } from "./gate-campaign.mjs";
import { tracks } from "../game/gate-data.ts";

const origin = process.env.TEST_ORIGIN || "http://localhost:3187";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Advance the game's usual rAF loop on demand. Each 100ms slice runs its real 60Hz ticks.
  // This replay tests logic and real pointer handlers; its timing is unsuitable for FPS claims.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let time = performance.now();
    const pending = [];
    window.requestAnimationFrame = (cb) =>
      raf((ts) => {
        time = Math.max(ts, time);
        if (window.freezeGate) pending.push(cb);
        else cb(time);
      });
    window.advanceGate = async (ms) => {
      const end = time + ms;
      while (time + 0.001 < end) {
        while (!pending.length) await new Promise((r) => setTimeout(r, 1));
        time = Math.min(end, time + 100);
        for (const cb of pending.splice(0)) cb(time);
      }
    };
  });
  const profiles = process.argv.includes("--sample")
    ? gateProfiles.filter((p) =>
        ["G04", "G09", "G10", "G29", "G30"].includes(p.id),
      )
    : gateProfiles;
  const results = [];
  for (const p of profiles) {
    if (page.url() !== origin + "/?stage=" + p.id)
      await page.goto(origin + "/?stage=" + p.id, {
        waitUntil: "domcontentloaded",
      });
    await page.waitForFunction(
      () =>
        document.querySelector(".unitBadge") &&
        !document.querySelector(".veil"),
    );
    if (p.id === "G30") {
      await mkdir("evidence/campaign", { recursive: true });
      await page.screenshot({ path: "evidence/campaign/G30-start.png" });
    }
    const c = tracks[p.id],
      host = await page.locator(".scene").boundingBox();
    const x = host.x + host.width * 0.48,
      y = host.y + host.height * 0.68;
    await page.evaluate(() => {
      window.freezeGate = true;
    });
    await page.mouse.move(x, y);
    await page.mouse.down();
    let seconds = 0;
    for (let j = 0; j < c.gates.length; j++) {
      const side = p.bestSides[j];
      await page.mouse.move(x + (side === 1 ? 0.31 : -0.2) * host.width, y);
      const deadline = c.gates[j].splitUntil + 0.04;
      await page.evaluate(
        (ms) => window.advanceGate(ms),
        (deadline - seconds) * 1000,
      );
      seconds = deadline;
    }
    await page.mouse.up();
    await page.evaluate(
      (ms) => window.advanceGate(ms),
      (c.duration - seconds + 0.5) * 1000,
    );
    await page.getByText("クリア！", { exact: true }).waitFor();
    const actual = parseInt(
      await page.locator(".dialog strong").innerText(),
      10,
    );
    assert.equal(actual, p.best, p.id);
    results.push({ id: p.id, score: actual, target: c.target });
    await page.evaluate(() => {
      window.freezeGate = false;
    });
    if (p.id === "G30")
      assert.equal(
        await page.getByRole("button", { name: "次の面へ" }).count(),
        0,
      );
    else {
      await page.getByRole("button", { name: "次の面へ" }).click();
      assert.ok(
        page
          .url()
          .endsWith(
            "stage=G" + String(Number(p.id.slice(1)) + 1).padStart(2, "0"),
          ),
      );
    }
    console.log(p.id, actual);
  }
  assert.deepEqual(errors, []);
  await mkdir("evidence/campaign", { recursive: true });
  await writeFile(
    "evidence/campaign/gates-browser.json",
    JSON.stringify(results, null, 2),
  );
} finally {
  await browser.close();
}
