// Pack each puzzle's Blender renders into a single PixiJS texture.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "art",
);
const groups = {
  P: ["stone", "water", "lava", "pin", "worker", "exit", "platform"],
  T: ["room", "bridge", "hero", "enemy", "lamp", "gate"],
  S: ["wood", "metal", "screw", "hole", "tray", "bench"],
};
for (const [id, names] of Object.entries(groups)) {
  const cells = await Promise.all(
    names.map(async (name) => {
      const input = path.join(root, name + ".png");
      const { width: w, height: h } = await sharp(input).metadata();
      return { name, input, w, h };
    }),
  );
  cells.sort((a, b) => b.h - a.h);
  const frames = {},
    pieces = [];
  const pad = 4;
  let x = pad,
    y = pad,
    shelf = 0,
    w = 0;
  for (const cell of cells) {
    if (x + cell.w + pad > 1024) {
      x = pad;
      y += shelf + pad;
      shelf = 0;
    }
    frames[cell.name] = {
      frame: { x, y, w: cell.w, h: cell.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: cell.w, h: cell.h },
      sourceSize: { w: cell.w, h: cell.h },
      anchor: { x: 0.5, y: 0.5 },
    };
    pieces.push({ input: cell.input, left: x, top: y });
    shelf = Math.max(shelf, cell.h);
    x += cell.w + pad;
    w = Math.max(w, x);
  }
  const h = y + shelf + pad,
    image = id + ".webp";
  await sharp({
    create: {
      width: w,
      height: h,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(pieces)
    .webp({ quality: 88, alphaQuality: 95, effort: 5 })
    .toFile(path.join(root, image));
  const meta = {
    app: "Pocket Foundry",
    version: "1.0",
    image,
    format: "RGBA8888",
    size: { w, h },
    scale: "1",
  };
  await fs.writeFile(
    path.join(root, id + ".json"),
    JSON.stringify({ frames, meta }),
  );
}
