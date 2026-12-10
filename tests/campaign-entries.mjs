import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const root = process.env.TEST_ORIGIN || "http://127.0.0.1:3188";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [],
    loaded = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(60000);
  for (const key of "GPDTS") {
    await page.goto(root + "/?game=" + key);
    await page.locator(".stages a").first().waitFor();
    assert.equal(await page.locator(".stages a").count(), 30);
    assert.equal(await page.locator(".chapter").count(), 5);
    const links = await page
      .locator(".stages a")
      .evaluateAll((nodes) => nodes.map((n) => n.href));
    for (const [i, url] of links.entries()) {
      const id = key + String(i + 1).padStart(2, "0");
      assert.ok(url.endsWith("stage=" + id));
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        (id) =>
          document.querySelector('[data-stage="' + id + '"] canvas') &&
          !document.querySelector(".veil"),
        id,
      );
      assert.equal(
        await page
          .locator(".head b")
          .innerText()
          .then((s) => s.startsWith(i + 1 + " / 30")),
        true,
      );
      loaded.push(id);
    }
    console.log(key + " 30 entries");
  }
  for (const id of ["G00", "P31", "T1", "X30"]) {
    await page.goto(root + "/?stage=" + id);
    await page.locator(".shelf").waitFor();
  }
  await page.evaluate(() => {
    for (let i = 1; i <= 9; i++)
      localStorage.setItem("foundry:G" + String(i).padStart(2, "0"), "24");
  });
  await page.goto(root + "/?game=G");
  await page.getByRole("button", { name: "第10面から遊ぶ" }).click();
  await page.locator('[data-stage="G10"] canvas').waitFor();
  assert.deepEqual(errors, []);
  await mkdir("evidence/campaign", { recursive: true });
  await writeFile(
    "evidence/campaign/entries.json",
    JSON.stringify(
      {
        width: 360,
        height: 740,
        opened: loaded,
        invalid: ["G00", "P31", "T1", "X30"],
        resume: "G10",
        errors,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
