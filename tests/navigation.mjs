import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const root = process.env.TEST_ORIGIN || "http://localhost:3097";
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
  await page.goto(root);
  await mkdir("evidence", { recursive: true });
  for (const k of ["G", "P", "D", "T", "S"]) {
    await page.locator('a[href="?game=' + k + '"]').click();
    assert.equal(await page.locator(".stages a").count(), 30);
    await page.locator(".stages a").first().click();
    await page.waitForFunction(
      () =>
        document.querySelector(".scene canvas") &&
        !document.querySelector(".veil"),
    );
    await page.getByRole("button", { name: "ゲーム一覧" }).click();
    assert.equal(await page.locator("canvas").count(), 0);
  }
  await page.screenshot({ path: "evidence/home-360.png", fullPage: true });
  await page.goto(root + "/?stage=G03");
  await page.locator(".unitBadge").waitFor();
  const scene = page.locator(".scene"),
    bounds = await scene.boundingBox();
  const session = await page.context().newCDPSession(page);
  const touch = (type) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchStart"
          ? [
              {
                x: bounds.x + bounds.width * 0.5,
                y: bounds.y + bounds.height * 0.6,
              },
            ]
          : [],
    });
  await touch("touchStart");
  await page.waitForTimeout(400);
  await touch("touchCancel");
  await page.getByText("一時停止", { exact: true }).waitFor();
  const paused = await page.locator(".stat").innerText();
  await page.waitForTimeout(1150);
  assert.equal(await page.locator(".stat").innerText(), paused);
  await page.getByRole("button", { name: "再開する" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.getByRole("button", { name: "再開する" }).click();
  await page
    .getByRole("button", { name: "もう一度遊ぶ" })
    .waitFor({ timeout: 60000 });
  const fail = await page.locator(".dialog p").innerText();
  assert.match(fail, /全滅/);
  await page.getByRole("button", { name: "もう一度遊ぶ" }).click();
  assert.equal(await page.locator(".unitBadge").innerText(), "9 機");
  await page.getByRole("button", { name: "消音切替" }).click();
  await page.reload();
  await page.getByText("音 OFF", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  await writeFile(
    "evidence/navigation.json",
    JSON.stringify(
      {
        viewport: [360, 740],
        homeAndBack: ["G", "P", "D", "T", "S"],
        touchCancel: paused,
        blurResume: true,
        mutedOnReload: true,
        G03failure: fail,
        retry: 9,
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
