import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { chromium } from "playwright";
import { screwStages } from "../game/puzzle-data.ts";

const output = "evidence/polish";
await mkdir(output, { recursive: true });
const origins = [
  process.env.BASELINE_ORIGIN ?? "http://127.0.0.1:3198",
  process.env.TEST_ORIGIN ?? "http://localhost:3197",
];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const [which, origin] of origins.entries()) {
    const label = which ? "after" : "before";
    for (const id of ["S01", "S02"]) {
      const ctx = await browser.newContext({
        viewport: { width: 360, height: 740 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();
      await page.clock.install();
      page.setDefaultTimeout(90000);
      await page.goto(origin + "/?stage=" + id, {
        waitUntil: "domcontentloaded",
      });
      const scene = page.locator(".scene");
      await scene.locator("canvas").waitFor();
      await page.locator(".veil").waitFor({ state: "hidden" });
      await page.clock.pauseAt(
        new Date(await page.evaluate(() => Date.now() + 60000)),
      );
      const r = await scene.boundingBox(),
        scale = Math.min(r.width / 360, r.height / 444);
      const tap = async (j) => {
        const h = screwStages[id].holes[j];
        await page.touchscreen.tap(
          r.x + (r.width - scale * 360) / 2 + h.x * scale,
          r.y + (r.height - scale * 444) / 2 + h.y * scale,
        );
      };
      const save = (name) =>
        scene.screenshot({
          path: output + "/" + id + "-" + label + "-" + name + ".png",
          timeout: 30000,
        });
      if (id === "S01") {
        await tap(1);
        await page.clock.runFor(160);
        await tap(3);
        await page.clock.runFor(365);
        await save("pivot");
        await page.clock.runFor(720);
        await tap(2);
        await page.clock.runFor(160);
        await tap(1);
        await page.clock.runFor(500);
        await save("landing");
      } else {
        await tap(1);
        await page.clock.runFor(160);
        await tap(5);
        await page.clock.runFor(470);
        await save("revealed");
      }
      await ctx.close();
      console.log(label,id);
    }
  }
  const scenes = ["S01-pivot", "S01-landing", "S02-revealed"];
  const captions = [
    "S01   •   Swing at 365 ms",
    "S01   •   Drop at 500 ms",
    "S02   •   Exposed socket at 470 ms",
  ];
  const meta = await sharp(output + "/S01-before-pivot.png").metadata();
  const w = meta.width,
    h = meta.height,
    header = 54,
    gap = 9,
    foot = 36;
  const overlays = [];
  const tags = (txt, x, y) => ({
    input: Buffer.from(
      `<svg width="${w}" height="30"><text x="3" y="22" fill="#f3e7cb" font-family="Arial,sans-serif" font-size="18">${txt}</text></svg>`,
    ),
    left: x,
    top: y,
  });
  overlays.push(tags("Before", 0, 8), tags("After", w + gap, 8));
  for (const [i, scene] of scenes.entries()) {
    const [id, name] = scene.split("-"),
      y = header + i * (h + foot);
    for (const [j, label] of ["before", "after"].entries()) {
      overlays.push({
        input: output + "/" + id + "-" + label + "-" + name + ".png",
        left: j * (w + gap),
        top: y,
      });
    }
    overlays.push(tags(captions[i], 0, y + h));
  }
  await sharp({
    create: {
      width: w * 2 + gap,
      height: header + scenes.length * (h + foot),
      channels: 3,
      background: "#20332e",
    },
  })
    .composite(overlays)
    .png()
    .toFile(output + "/S-comparison.png");
  await writeFile(
    output + "/S-comparison.json",
    JSON.stringify(
      {
        viewport: [360, 740],
        firstMoveMs: 365,
        fallMs: 500,
        revealMs: 470,
        clock: "animation clock advanced equally at both origins",
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
