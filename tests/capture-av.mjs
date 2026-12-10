// Record the visible game tab and its own Web Audio mix in one MediaRecorder clock.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const origin = process.env.TEST_ORIGIN || "http://localhost:3097";
const title = "Pocket Foundry G01 recording";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--enable-unsafe-swiftshader",
    "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling",
    "--allow-http-screen-capture",
    "--enable-usermedia-screen-capturing",
    "--auto-select-tab-capture-source-by-title=" + title,
  ],
});
try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (err) => console.error(err));
  await page.goto(origin + "/?stage=G01");
  await page.locator(".unitBadge").waitFor();
  await page.locator(".veil").waitFor({ state: "hidden" });
  await page.evaluate((title) => {
    document.title = title;
    window.addEventListener(
      "keydown",
      async function start(e) {
        if (e.key !== "c") return;
        try {
          const audio = new AudioContext(),
            audioStream = audio.createMediaStreamDestination();
          await audio.resume();
          // Forward the actual game mix to a recording track before the first play input.
          const original = AudioNode.prototype.connect;
          const OriginalContext = window.AudioContext;
          window.AudioContext = class extends OriginalContext {
            constructor() {
              super();
              return audio;
            }
          };
          window.recordedAudioConnections = 0;
          AudioNode.prototype.connect = function (target, ...args) {
            if (target === audio.destination) {
              original.call(this, audioStream, ...args);
              window.recordedAudioConnections++;
            }
            return original.call(this, target, ...args);
          };
          const video = await navigator.mediaDevices.getDisplayMedia({
            video: {
              displaySurface: "browser",
              frameRate: 30,
              width: { ideal: 360 },
              height: { ideal: 740 },
            },
            audio: false,
            preferCurrentTab: true,
            selfBrowserSurface: "include",
          });
          const videoTrack = video.getVideoTracks()[0];
          const settings = videoTrack.getSettings();
          if (settings.displaySurface !== "browser")
            throw Error(
              "Expected tab capture, received " + JSON.stringify(settings),
            );
          const stream = new MediaStream([
            videoTrack,
            ...audioStream.stream.getAudioTracks(),
          ]);
          const recorder = new MediaRecorder(stream, {
            mimeType: "video/webm;codecs=vp8,opus",
            videoBitsPerSecond: 2500000,
            audioBitsPerSecond: 96000,
          });
          const chunks = [];
          recorder.ondataavailable = (e) => {
            if (e.data.size) chunks.push(e.data);
          };
          window.clipFinished = new Promise(
            (resolve) =>
              (recorder.onstop = async () => {
                const data = await new Blob(chunks).arrayBuffer();
                const bytes = new Uint8Array(data);
                let string = "";
                for (let i = 0; i < bytes.length; i += 65536)
                  string += String.fromCharCode(
                    ...bytes.subarray(i, i + 65536),
                  );
                resolve({
                  base64: btoa(string),
                  settings,
                  audioEvents: window.recordedAudioConnections,
                });
                stream.getTracks().forEach((t) => t.stop());
                await audio.close();
              }),
          );
          recorder.start(1000);
          window.stopClip = () => recorder.stop();
        } catch (err) {
          window.captureError = String(err);
        }
      },
      { once: true },
    );
  }, title);
  await page.keyboard.press("c");
  await page.waitForFunction(
    () => !!window.stopClip || !!window.captureError,
    null,
    { timeout: 20000 },
  );
  const error = await page.evaluate(() => window.captureError);
  if (error) throw Error(error);
  const host = await page.locator(".scene").boundingBox();
  const x = host.x + host.width * 0.35,
    y = host.y + host.height * 0.83;
  const cdp = await context.newCDPSession(page);
  const touch = (type, tx) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: tx, y }],
    });
  await touch("touchStart", x);
  await page.waitForFunction(
    () => document.querySelector(".unitBadge")?.textContent === "14 機",
  );
  for (let i = 1; i <= 7; i++) {
    await touch("touchMove", x + (host.width * 0.34 * i) / 7);
    await page.waitForTimeout(20);
  }
  await page.waitForFunction(
    () => document.querySelector(".unitBadge")?.textContent === "28 機",
  );
  await touch("touchEnd");
  await page.getByRole("button", { name: "もう一度遊ぶ" }).waitFor();
  assert.match(await page.locator(".dialog strong").innerText(), /28/);
  await page.waitForTimeout(500);
  const clip = await page.evaluate(async () => {
    window.stopClip();
    return await window.clipFinished;
  });
  assert.ok(clip.audioEvents > 0);
  await mkdir("evidence", { recursive: true });
  await writeFile("evidence/G01-av.webm", Buffer.from(clip.base64, "base64"));
  console.log(
    JSON.stringify({ settings: clip.settings, audioEvents: clip.audioEvents }),
  );
} finally {
  await browser.close();
}
