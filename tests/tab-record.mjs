import { writeFile } from "node:fs/promises";
/** Chromium QA capture. Selects only the current tab and records its actual mixed audio. */
export const captureFlags = [
  "--auto-accept-this-tab-capture",
  "--autoplay-policy=no-user-gesture-required",
];
export async function startClip(page) {
  await page.evaluate(() => {
    window.__recReady = new Promise((ok, fail) => {
      addEventListener(
        "keydown",
        async () => {
          try {
            const original = window.AudioContext,
              connect = AudioNode.prototype.connect;
            const audio = new original(),
              mix = audio.createMediaStreamDestination(),
              clock = audio.createConstantSource();
            clock.offset.value = 0;
            clock.connect(mix);
            clock.start();
            await audio.resume();
            window.AudioContext = new Proxy(original, {
              construct: () => audio,
            });
            AudioNode.prototype.connect = function (target, ...args) {
              if (target === audio.destination)
                connect.call(this, mix, ...args);
              return connect.call(this, target, ...args);
            };
            const tab = await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: 30 },
              audio: false,
              preferCurrentTab: true,
              selfBrowserSurface: "include",
            });
            const video = tab.getVideoTracks()[0];
            if (video.getSettings().displaySurface !== "browser")
              throw Error("Current tab required");
            const stream = new MediaStream([
              video,
              ...mix.stream.getAudioTracks(),
            ]);
            const started = performance.now(),
              chunks = [],
              rec = new MediaRecorder(stream, {
                mimeType: "video/webm;codecs=vp8,opus",
                videoBitsPerSecond: 3500000,
              });
            rec.ondataavailable = (e) => {
              if (e.data.size) chunks.push(e.data);
            };
            window.__endClip = () =>
              new Promise((resolve, reject) => {
                rec.onstop = async () => {
                  window.AudioContext = original;
                  AudioNode.prototype.connect = connect;
                  const settings = video.getSettings();
                  clock.stop();
                  stream.getTracks().forEach((t) => t.stop());
                  try {
                    const blob = new Blob(chunks, { type: rec.mimeType }),
                      decoded = await audio.decodeAudioData(
                        await blob.arrayBuffer(),
                      );
                    let peak = 0;
                    for (const sample of decoded.getChannelData(0))
                      peak = Math.max(peak, Math.abs(sample));
                    if (peak < 0.0001)
                      throw Error("Audio stream contains no signal");
                    const reader = new FileReader();
                    reader.onload = () =>
                      resolve({
                        base64: reader.result.slice(
                          reader.result.lastIndexOf(",") + 1,
                        ),
                        elapsedSeconds: (performance.now() - started) / 1000,
                        audioDecodedSeconds: decoded.duration,
                        peak,
                        width: settings.width,
                        height: settings.height,
                      });
                    reader.onerror = reject;
                    reader.readAsDataURL(blob);
                  } catch (e) {
                    reject(e);
                  }
                };
                rec.stop();
              });
            rec.start(250);
            ok();
          } catch (e) {
            fail(e);
          }
        },
        { once: true },
      );
    });
  });
  await page.keyboard.press("q");
  await page.evaluate(() => window.__recReady);
}
export async function stopClip(page, dest) {
  await page.waitForTimeout(550);
  const payload = await page.evaluate(() => window.__endClip());
  const { base64, ...metrics } = payload;
  console.log(dest, metrics);
  await writeFile(dest + ".json", JSON.stringify(metrics, null, 2));
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length < 2000 || bytes.readUInt32BE(0) !== 0x1a45dfa3)
    throw Error("Invalid WebM capture");
  await writeFile(dest, bytes);
}
