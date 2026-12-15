// Replays a successful ordinary-input route on the phone-sized UI at real speed.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";

export async function playRoute(id, layout, controls) {
  const browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
    ],
  });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 360, height: 800 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    await page.routeWebSocket(/\/_next\/webpack-hmr/,()=>{});
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(
      (process.env.TEST_ORIGIN || "http://localhost:3097") + "/?stage=" + id,
    );
    await page.waitForFunction(
      () => window.foundryPerf?.mine?.() && !document.querySelector(".veil"),
    );
    const canvas = page.locator(".scene canvas"),
      b = await canvas.boundingBox();
    const ox = b.x + b.width * 0.5,
      oy = b.y + b.height * 0.71;
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, dx = 0, dz = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd" ? [] : [{ x: ox + dx * 55, y: oy + dz * 55 }],
      });
    const read = () => page.evaluate(() => window.foundryPerf.mine());
    const trips = [];
    await touch("touchStart");
    for (const { target, broken, buy } of controls) {
      const sale = target === "sell",
        before = await read();
      if (before.time >= 45 || before.sales >= layout.target) break;
      const [x, z] = sale ? [0, 4.15] : layout.deposits[target];
      for (let i = 0; i < 125; i++) {
        const m = await read();
        if (m.time >= 45) break;
        if (sale && m.sales > before.sales) {
          trips.push([+m.time.toFixed(2), m.sales]);
          break;
        }
        // A planned trip back can itself cut a vein. Resume the next
        // route leg on that cut, and do not wait for a second sale at an empty depot.
        if (sale && !m.bag) break;
        if (broken!==undefined && m.rocks[broken]) break;
        if (!sale && (m.rocks[target] || m.bag>=6)) break;
        const dx = x - m.x,
          dz = z - m.z,
          len = Math.max(0.001, Math.hypot(dx, dz));
        await touch("touchMove", dx / len, dz / len);
        await page.waitForTimeout(75);
      }
      if (buy && (await read()).time < 44) {
        await touch("touchEnd");
        const button = page.getByRole("button", {
          name: buy === "power" ? /刃を強化/ : /速度強化/,
        });
        if (await button.isEnabled()) await button.click();
        await touch("touchStart");
      }
    }
    await touch("touchEnd");
    await page.locator(".dialog strong").waitFor({ timeout: 60000 });
    const score = Number(
      (await page.locator(".dialog strong").innerText()).split(" ")[0],
    );
    const result = await page.locator(".dialog").innerText();
    const data = {
      id,
      viewport: [360, 800],
      input: "CDP touch",
      score,
      target: layout.target,
      trips,
      result,
      errors,
    };
    console.log(data);
    await mkdir("evidence/campaign", { recursive: true });
    await writeFile(
      "evidence/campaign/" + id + "-campaign-touch.json",
      JSON.stringify(data, null, 2) + "\n",
    );
    await page.screenshot({
      path: "evidence/campaign/" + id + "-campaign-clear.png",
    });
    assert.deepEqual(errors, []);
    assert.ok(score >= layout.target);
  } finally {
    await browser.close();
  }
}
