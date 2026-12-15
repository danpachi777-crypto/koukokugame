import {
  Application,
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Spritesheet,
  Text,
  Texture,
} from "pixi.js";
import type { Mount, Panel } from "./api";
import {
  pinStages,
  towerStages,
  screwStages,
  newBoard,
  moveScrew,
  visible,
  world,
} from "./puzzle-data";
import type { Board, Point, Pose, Pin, PinStage } from "./puzzle-data";
import {
  canDistribute,
  resolveArrival,
  type Arrival,
} from "./pin-tower-levels";

const W = 360,
  H = 444;
const point = (x: number, y: number): Point => ({ x, y });
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => {
  const v = clamp(t);
  return v * v * (3 - 2 * v);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Point, b: Point, t: number) =>
  point(mix(a.x, b.x, t), mix(a.y, b.y, t));
const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
class Paint {
  root = new Container();
  shapes: Graphics[] = [];
  images: Sprite[] = [];
  labels: Text[] = [];
  ng = 0;
  ns = 0;
  nt = 0;
  order = 0;
  constructor(readonly textures: Record<string, Texture>) {
    this.root.sortableChildren = true;
  }
  begin() {
    this.ng = this.ns = this.nt = this.order = 0;
  }
  end() {
    for (const [items, n] of [
      [this.shapes, this.ng],
      [this.images, this.ns],
      [this.labels, this.nt],
    ] as const)
      for (let i = n; i < items.length; i++) items[i].visible = false;
  }
  g() {
    let g = this.shapes[this.ng];
    if (!g) {
      g = new Graphics();
      this.shapes.push(g);
      this.root.addChild(g);
    }
    this.ng++;
    g.visible = true;
    g.zIndex = this.order++;
    g.clear();
    return g;
  }
  box(x: number, y: number, w: number, h: number, color: number, r = 0, a = 1) {
    return this.g().roundRect(x, y, w, h, r).fill({ color, alpha: a });
  }
  dot(x: number, y: number, r: number, color: number, a = 1) {
    return this.g().circle(x, y, r).fill({ color, alpha: a });
  }
  ring(x: number, y: number, r: number, color: number, a = 1, width = 2) {
    return this.g().circle(x, y, r).stroke({ color, alpha: a, width });
  }
  path(pts: Point[], color: number, width: number, alpha = 1) {
    if (pts.length < 2) return;
    const g = this.g().moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
    g.stroke({ width, color, alpha, cap: "round", join: "round" });
  }
  art(
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    a = 0,
    alpha = 1,
    tint = 0xffffff,
  ) {
    const tex = this.textures[name];
    if (!tex) return;
    let spr = this.images[this.ns];
    if (!spr) {
      spr = new Sprite(tex);
      spr.anchor.set(0.5);
      this.images.push(spr);
      this.root.addChild(spr);
    }
    this.ns++;
    spr.texture = tex;
    spr.visible = true;
    spr.zIndex = this.order++;
    spr.position.set(x, y);
    spr.rotation = a;
    spr.width = w;
    spr.height = h;
    spr.alpha = alpha;
    spr.tint = tint;
  }
  txt(text: string, x: number, y: number, size: number, color = 0xfff6df) {
    let t = this.labels[this.nt];
    if (!t) {
      t = new Text({
        text: "",
        style: {
          fontFamily: "Arial, sans-serif",
          fontWeight: "900",
          align: "center",
          stroke: { color: 0x182124, width: 3, join: "round" },
        },
      });
      t.anchor.set(0.5);
      this.labels.push(t);
      this.root.addChild(t);
    }
    this.nt++;
    t.visible = true;
    t.zIndex = this.order++;
    t.text = text;
    t.style.fontSize = size;
    t.style.fill = color;
    t.position.set(x, y);
  }
}
function route(stage: PinStage, pin: Pin) {
  const dest =
    pin.action === "drain" ? stage.drain : stage.lava[pin.target ?? 0];
  const pinP = pin.p,
    start = stage.tanks[pin.tank ?? 0];
  const contactX =
    pin.action === "drain"
      ? dest.x
      : dest.x + Math.max(-16, Math.min(16, (pinP.x - dest.x) * 0.3));
  return [
    point(start.x, start.y + 21),
    point(pinP.x, pinP.y - 15),
    point(pinP.x, pinP.y + 18),
    point(contactX, Math.min(dest.y - 21, pinP.y + 50)),
    point(contactX, dest.y - (pin.action === "drain" ? 8 : 3)),
  ];
}
function sample(ps: Point[], ratio: number) {
  const lengths = ps.slice(1).map((p, i) => d(p, ps[i])),
    total = lengths.reduce((a, b) => a + b, 0);
  let remain = clamp(ratio) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (remain <= lengths[i])
      return blend(ps[i], ps[i + 1], remain / (lengths[i] || 1));
    remain -= lengths[i];
  }
  return ps[ps.length - 1];
}
function backdrop(v: Paint, kind: string) {
  v.box(
    0,
    0,
    W,
    H,
    kind === "P" ? 0x1c2e34 : kind === "T" ? 0x232b38 : 0x272a29,
  );
  for (let y = 0; y < H; y += 38)
    for (let x = y % 76 === 0 ? -40 : 0; x < W; x += 82) {
      const seed = Math.abs(x * 5 + y * 11) % 13;
      const base = kind === "P" ? 0x23363a : kind === "T" ? 0x29313e : 0x353b3a;
      v.box(x + 2, y + 1, 78, 35, base + seed * 0x010101, 4);
      v.box(x + 5, y + 2, 71, 2, 0xcaccbb, 1, 0.045);
    }
}
function floor(v: Paint, x: number, y: number, w: number) {
  v.box(x, y + 4, w, 34, 0x182125, 5);
  for (let dx = 0; dx < w; dx += 32)
    v.art(
      "stone",
      x + dx + Math.min(w - dx, 32) / 2,
      y + 15,
      Math.min(w - dx, 32) + 1,
      33,
    );
}
interface Flow {
  path: Point[];
  crust: number[];
  arrival: Arrival;
  pin: Pin;
  time: number;
  water: boolean;
  impact: boolean;
  fail: number;
}
function pins(id: string, ui: Panel) {
  const s = pinStages[id];
  const capacity = s.charges ?? s.tanks.map(() => 1);
  const demand = s.demand ?? s.lava.map(() => 1);
  const markers = ["①", "②", "③"];
  const impactAt = 1.12,
    spreadDuration = 0.49;
  const width = s.lava.length === 1 ? 68 : 53;
  let crust = s.lava.map(() => new Set<number>());
  let used = new Set<string>(),
    cooled = new Set<number>(),
    waterLeft = [...capacity],
    filled = demand.map(() => 0),
    queue: Pin[] = [],
    act: Flow | null = null,
    finish = false;
  function begin() {
    const pin = queue.shift();
    if (!pin || finish) return;
    const tank = pin.tank ?? 0;
    const water = waterLeft[tank] > 0;
    const arrival = resolveArrival(s, pin, filled);
    const path = pin.action === "release" ? [] : route(s, pin);
    if (arrival === "steam") path.pop();
    act = {
      pin,
      time: 0,
      water,
      arrival,
      path,
      crust: [],
      impact: false,
      fail: s.lava.findIndex((_, i) => !cooled.has(i)),
    };
    if (pin.action !== "release" && water) waterLeft[tank]--;
    ui.sound("click");
  }
  function reset() {
    used = new Set();
    cooled = new Set();
    waterLeft = [...capacity];
    filled = demand.map(() => 0);
    crust = s.lava.map(() => new Set<number>());
    queue = [];
    act = null;
    finish = false;
    ui.stat("救助待機中");
    ui.hint(
      s.upstream
        ? "「①が先」なら、①を固めてから注水"
        : s.charges
          ? "各ピンは水1杯。番号の床に必要な量を送ろう"
          : "ピンを抜いて、通路を冷やそう",
    );
    ui.actions([]);
  }
  function input(p: Point) {
    if (finish) return;
    const hits = s.pins
      .filter(
        (b) =>
          !used.has(b.key) &&
          Math.abs(b.p.x - p.x) < 48 &&
          Math.abs(b.p.y - p.y) < 23,
      )
      .sort((a, b) => d(a.p, p) - d(b.p, p));
    if (!hits.length) return;
    ui.start();
    if (s.charges && hits[0].action !== "release") {
      const tank = hits[0].tank ?? 0;
      const reserved = queue.filter(
        (pin) => pin.action !== "release" && pin.tank === tank,
      ).length;
      if (waterLeft[tank] <= reserved) {
        ui.hint(String.fromCharCode(65 + tank) + "の水は使い切りました");
        return;
      }
    }
    used.add(hits[0].key);
    queue.push(hits[0]);
    if (!act) begin();
    else ui.hint(hits[0].key + " を受付");
  }
  function step(dt: number) {
    if (!act || finish) return;
    const f = act;
    f.time += dt;
    if (f.pin.action === "release") {
      if (f.time > 1.65) {
        finish = true;
        const win = f.fail < 0;
        ui.sound(win ? "win" : "fall");
        ui.end({
          win,
          score: win ? 1 : 0,
          reason: win
            ? "冷えた通路を渡って救出成功！"
            : f.fail + 1 + "か所目に溶岩が残っています",
        });
      }
      return;
    }
    if (f.time >= impactAt && !f.impact) {
      f.impact = true;
      if (f.water) {
        ui.sound("splash");
        if (f.arrival === "fill") {
          const target = f.pin.target ?? 0;
          const hit = f.path[f.path.length - 1],
            basin = s.lava[target];
          const order = Array.from({ length: 12 }, (_, i) => i).filter(
            (i) => !crust[target].has(i),
          );
          const offset = (i: number) =>
            Math.abs(basin.x + ((i + 0.5) / 12 - 0.5) * (width + 6) - hit.x);
          const newCells =
            Math.round((12 * (filled[target] + 1)) / demand[target]) -
            crust[target].size;
          f.crust = order
            .sort((a, b) => offset(a) - offset(b))
            .slice(0, newCells);
          if (++filled[target] === demand[target]) cooled.add(target);
        }
      }
      ui.stat("固化 " + cooled.size + " / " + s.lava.length);
    }
    if (f.time > 1.85) {
      for (const cell of f.crust) crust[f.pin.target ?? 0].add(cell);
      if (s.charges && f.water && f.arrival !== "fill") {
        finish = true;
        const source = (s.upstream?.[f.pin.target ?? 0] ?? 1) - 1;
        const reason =
          f.arrival === "drain"
            ? "排水口へ流れ、冷却水が1杯不足"
            : f.arrival === "overflow"
              ? "固まった床に水を使い、冷却水が1杯不足"
              : markers[source] + "が高温のまま。水が途中で蒸発しました";
        ui.end({ win: false, score: 0, reason });
        return;
      }
      if (s.charges) {
        const spent = new Set(used);
        for (const waiting of queue) spent.delete(waiting.key);
        if (!canDistribute(s, waterLeft, filled, spent)) {
          finish = true;
          const missing = demand
            .map((amount, i) => (filled[i] < amount ? markers[i] : ""))
            .join("");
          ui.end({
            win: false,
            score: 0,
            reason: missing + "への流路に必要な水が残っていません",
          });
          return;
        }
      }
      if (
        f.pin.action === "drain" &&
        f.water &&
        s.pins.some(
          (x) =>
            x.action === "cool" &&
            x.tank === f.pin.tank &&
            !cooled.has(x.target ?? 0),
        )
      ) {
        finish = true;
        ui.end({
          win: false,
          score: 0,
          reason: "水が排水口へ流れ、溶岩を冷やせませんでした",
        });
        return;
      }
      act = null;
      begin();
    }
  }
  function draw(v: Paint, now: number) {
    for (const pin of s.pins)
      if (pin.action !== "release") {
        const ps = route(s, pin);
        v.path(ps, 0x997b57, 32);
        v.path(ps, 0x253139, 25);
        v.path(ps, 0x121f27, 17);
      }
    if (s.pins.some((x) => x.action === "drain")) {
      v.box(s.drain.x - 17, s.drain.y - 10, 34, 20, 0x152126, 4);
      for (let dx = -12; dx <= 12; dx += 8)
        v.path(
          [
            point(s.drain.x + dx, s.drain.y - 8),
            point(s.drain.x + dx, s.drain.y + 7),
          ],
          0x879892,
          3,
        );
    }
    for (let i = 0; i < s.tanks.length; i++) {
      const t = s.tanks[i],
        draining =
          act?.pin.action !== "release" && act?.pin.tank === i && act?.water;
      const level =
        (waterLeft[i] + (draining ? 1 - clamp((act!.time - 0.22) / 0.92) : 0)) /
        capacity[i];
      v.box(t.x - 48, t.y - 39, 96, 78, 0x192429, 9);
      v.box(t.x - 44, t.y - 37, 88, 68, 0x567578, 7);
      v.box(t.x - 40, t.y - 34, 80, 61, 0x183b4a, 5);
      if (level > 0.01) {
        v.art("water", t.x, t.y + 24 - 24 * level, 77, 48 * level);
        v.path(
          [
            point(t.x - 35, t.y + 24 - 47 * level),
            point(t.x - 7, t.y + 22 - 47 * level),
            point(t.x + 22, t.y + 25 - 47 * level),
            point(t.x + 34, t.y + 22 - 47 * level),
          ],
          0x94f4ff,
          2,
          0.8,
        );
      }
      for (const dx of [-42, 42]) v.dot(t.x + dx, t.y - 32, 2, 0xebc790);
      if (s.charges)
        v.txt(
          String.fromCharCode(65 + i) + "  " + waterLeft[i] + "杯",
          t.x,
          t.y,
          18,
        );
    }
    const sorted = [...s.lava].sort((a, b) => a.x - b.x),
      lw = width;
    let last = 14;
    for (const l of sorted) {
      floor(v, last, l.y + 5, l.x - lw / 2 - last);
      last = l.x + lw / 2;
    }
    floor(v, last, s.lava[0].y + 5, 346 - last);
    for (let i = 0; i < s.lava.length; i++) {
      const l = s.lava[i];
      const spreading =
        act && (act.pin.target ?? 0) === i && act.crust.length > 0;
      const fraction = spreading
        ? clamp((act!.time - impactAt) / spreadDuration)
        : 0;
      const done = cooled.has(i) && (!spreading || fraction >= 1);
      v.art(done ? "platform" : "lava", l.x, l.y + 10, lw + 6, done ? 30 : 37);
      if (!done) {
        v.box(l.x - lw / 2, l.y - 3, lw, 16, 0xb43e18, 5);
        v.box(l.x - lw / 2 + 2, l.y - 4, lw - 4, 8, 0xff8124, 4);
        for (let j = 0; j < 4; j++) {
          const x = l.x - lw * 0.44 + j * lw * 0.22,
            yy = l.y + 3 + Math.sin(now * 3 + j) * 2;
          v.path(
            [
              point(x, yy),
              point(x + 5, yy + 4),
              point(x + 9, yy + 1),
              point(x + 13, yy + 3),
            ],
            0xffce54,
            2,
          );
        }
      }
      if (!done)
        for (let j = 0; j < 4; j++) {
          const t = (now * 0.55 + j * 0.27) % 1;
          v.dot(
            l.x - 18 + j * 12 + Math.sin(t * 6) * 3,
            l.y - 2 - t * 14,
            2.2 - t,
            0xffb139,
            0.8 * (1 - t),
          );
        }
      if (!done) {
        const sliceWidth = (lw + 6) / 12;
        for (let j = 0; j < 12; j++) {
          const index = spreading ? act!.crust.indexOf(j) : -1;
          const progress = crust[i].has(j)
            ? 1
            : index < 0
              ? 0
              : clamp(fraction * act!.crust.length - index);
          if (!progress) continue;
          const x = l.x + (j - 5.5) * sliceWidth;
          v.art("crust" + j, x, l.y + 10, sliceWidth + 0.15, 30, 0, progress);
          if (index >= 0 && progress < 1)
            v.dot(x, l.y - 1, 3.4, 0xffd595, 1 - progress);
        }
      }
    }
    v.art("exit", s.exit.x, s.exit.y - 18, 49, 75);
    if (s.demand)
      s.lava.forEach((l, i) => {
        v.box(l.x - 35, l.y + 33, 70, 22, 0x173333, 5);
        v.txt(
          markers[i] + " " + filled[i] + "/" + demand[i],
          l.x,
          l.y + 44,
          16,
          cooled.has(i) ? 0x9ff2d2 : 0xffd494,
        );
        const prior = s.upstream?.[i];
        if (prior)
          v.txt(
            markers[prior - 1] + "が先",
            l.x,
            l.y + 67,
            15,
            cooled.has(prior - 1) ? 0x9ff2d2 : 0xffbf75,
          );
      });
    if (act && act.pin.action !== "release" && act.water) {
      const f = act,
        ps = f.path,
        head = clamp((f.time - 0.2) / (impactAt - 0.2)),
        streamHead = clamp((f.time - 0.37) / 0.86),
        tail = clamp((f.time - 0.92) / 0.62);
      if (streamHead > tail) {
        const poly = Array.from({ length: 19 }, (_, i) =>
          sample(ps, mix(tail, streamHead, i / 18)),
        );
        v.path(poly, 0x21b9eb, 12, 0.94);
        v.path(poly, 0xa7efff, 3, 0.88);
      }
      if (head > 0 && !f.impact) {
        const drop = sample(ps, head),
          trail = sample(ps, Math.max(0, head - 0.026));
        v.path([trail, drop], 0x40bff1, 6);
        v.dot(drop.x, drop.y, 4.7, 0x7beaff);
        v.dot(drop.x - 1.2, drop.y - 1.1, 1.7, 0xecffff);
      }
      if (f.impact) {
        const p = ps[ps.length - 1],
          t = clamp((f.time - impactAt) / 0.72);
        for (let j = 0; j < 12; j++) {
          const a = j * 2.4;
          v.dot(
            p.x + Math.sin(a) * t * 32,
            p.y - Math.abs(Math.cos(a)) * t * 38 + 10 * t * t,
            2 + t * (j % 4),
            j % 2 ? 0xe2f7f8 : 0x8addf0,
            1 - t,
          );
        }
      }
    }
    const walk =
        act?.pin.action === "release" ? smooth((act.time - 0.32) / 1.15) : 0,
      dest =
        act?.fail !== undefined && act.fail >= 0 ? s.lava[act.fail] : s.exit;
    v.art(
      "worker",
      mix(s.worker.x, dest.x, walk),
      s.worker.y - 18 - Math.abs(Math.sin(walk * 31)) * 4,
      40,
      54,
    );
    for (const pin of s.pins) {
      const active = act?.pin.key === pin.key,
        queued = queue.some((q) => q.key === pin.key);
      if (used.has(pin.key) && !active && !queued) continue;
      const t = active ? clamp(act!.time / 0.34) : 0;
      if (t >= 1) continue;
      const x = pin.p.x + t * 54,
        y = pin.p.y;
      if (queued) v.ring(x, y, 23, 0x94f6c8);
      if (pin.action === "release") {
        v.box(x - 12, y + 2, 7, 26, 0x8d6540, 2, 1 - t);
        v.box(x - 9, y + 3, 2, 23, 0xe4af62, 1, 1 - t);
      }
      const dry =
        s.charges &&
        pin.action !== "release" &&
        !active &&
        !queued &&
        !waterLeft[pin.tank ?? 0];
      v.art("pin", x, y, 74, 25, 0, (1 - t) * (dry ? 0.4 : 1));
      const label =
        s.charges && pin.action !== "release"
          ? pin.key +
            "→" +
            (pin.action === "drain" ? "排水" : markers[pin.target ?? 0])
          : pin.key;
      const wide = label.length > 2 ? 55 : 30;
      v.box(x - wide / 2, y - 29, wide, 18, 0x243035, 5, 1 - t);
      v.txt(
        label,
        x,
        y - 21,
        14,
        dry ? 0x9da5a3 : queued ? 0x92ffc3 : 0xffdf98,
      );
    }
  }
  return { reset, input, step, draw };
}
function tower(id: string, ui: Panel) {
  const rooms = towerStages[id];
  const contactAt = 0.46,
    gainAt = 0.94,
    settledAt = 1.24;
  let curr = 0,
    power = 0,
    visited: number[] = [],
    finish = false,
    walk: {
      from: number;
      to: number;
      t: number;
      old: number;
      won: boolean;
      hit: boolean;
    } | null = null;
  function reset() {
    curr = 0;
    power = rooms[0].value;
    visited = [0];
    finish = false;
    walk = null;
    ui.stat("戦力 " + power);
    ui.hint("橋の先の部屋をタップ");
    ui.actions([]);
  }
  function input(p: Point) {
    if (finish || walk) return;
    const dest = rooms[curr].next
      .filter(
        (i) =>
          Math.abs(p.x - rooms[i].x) < 47 && Math.abs(p.y - rooms[i].y) < 44,
      )
      .sort((a, b) => d(rooms[a], p) - d(rooms[b], p))[0];
    if (dest === undefined) return;
    ui.start();
    ui.sound("click");
    walk = {
      from: curr,
      to: dest,
      t: 0,
      old: power,
      won: power > rooms[dest].value,
      hit: false,
    };
  }
  function step(dt: number) {
    if (finish || !walk) return;
    const a = walk;
    a.t += dt;
    if (a.t >= contactAt && !a.hit) {
      a.hit = true;
      ui.sound("hit");
    }
    if (a.t >= gainAt && a.won && curr !== a.to) {
      curr = a.to;
      visited.push(curr);
      power += rooms[curr].value;
      ui.stat("戦力 " + power);
      ui.sound("gain");
    }
    if (a.t >= settledAt) {
      walk = null;
      const next = rooms[curr].next;
      if (
        !a.won ||
        !next.length ||
        next.every((i) => power <= rooms[i].value)
      ) {
        const win = a.won && !next.length;
        const need = !a.won
          ? rooms[a.to].value + 1
          : Math.min(...next.map((i) => rooms[i].value)) + 1;
        finish = true;
        ui.end({
          win,
          score: win ? 1 : 0,
          reason: win
            ? "頂上の門を開きました"
            : "現在 " + power + " ・ 必要 " + need,
        });
      }
    }
  }
  function draw(v: Paint, now: number) {
    for (let j = 0; j < 15; j++) {
      let x = (j * 87 + 39) % 358,
        y = H - ((j * 43 + now * ((j % 3) + 2)) % H);
      v.dot(x, y, 1.5, 0xe9af5f, 0.5);
    }
    const floorGap = Math.min(
      ...rooms.flatMap((room) =>
        room.next.map((j) => Math.abs(room.y - rooms[j].y)),
      ),
    );
    const compact = Number(id.slice(1)) >= 4 && floorGap < 85;
    const rw = compact ? 83 : 100;
    const rh = id === "T03" ? 65 : compact ? Math.min(58, floorGap - 19) : 77;
    const actorHeight = compact ? 29 : 38;
    const labelY = compact ? 15 : 22;
    for (let i = 0; i < rooms.length; i++)
      for (const j of rooms[i].next) {
        const a = rooms[i],
          b = rooms[j],
          hot = !walk && curr === i && !finish;
        const mid = blend(a, b, 0.5),
          ang = Math.atan2(b.y - a.y, b.x - a.x);
        v.path([a, b], 0x1e242b, 19);
        v.art(
          "bridge",
          mid.x,
          mid.y,
          d(a, b),
          16,
          ang,
          1,
          hot ? 0xffdfaa : 0x8d9295,
        );
        // Brass chevron points in the direction the player can travel.
        const c = Math.cos(ang),
          s = Math.sin(ang);
        v.path(
          [
            point(mid.x - 4 * c - 4 * s, mid.y - 4 * s + 4 * c),
            point(mid.x + 3 * c, mid.y + 3 * s),
            point(mid.x - 4 * c + 4 * s, mid.y - 4 * s - 4 * c),
          ],
          hot ? 0xfbc16d : 0x98a4a3,
          2.6,
        );
      }
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i],
        on = !walk && rooms[curr].next.includes(i),
        boss = !room.next.length;
      v.box(room.x - rw / 2, room.y - rh / 2 + 5, rw, rh, 0x151a21, 7);
      v.art("room", room.x, room.y + 3, rw, rh);
      if (on || walk?.to === i)
        v.box(
          room.x - rw * 0.39,
          room.y + rh * 0.39,
          rw * 0.78,
          3,
          0xffcb74,
          1,
        );
      if (boss) v.art("gate", room.x, room.y + 2, 46, rh * 0.79);
      if (on || boss) {
        for (const r of [22, 15, 8])
          v.dot(room.x - rw * 0.32, room.y + 6, r, 0xffaf42, 0.09);
        v.art("lamp", room.x - rw * 0.32, room.y + 4, 12, 23);
      }
      if (
        i > 0 &&
        !visited.includes(i) &&
        !(walk?.to === i && walk.hit && walk.won)
      ) {
        v.g()
          .moveTo(room.x - 11, room.y - 4)
          .lineTo(room.x - 15, room.y - 14)
          .lineTo(room.x - 4, room.y - 7)
          .fill(0xbd744e);
        v.g()
          .moveTo(room.x + 11, room.y - 4)
          .lineTo(room.x + 15, room.y - 14)
          .lineTo(room.x + 4, room.y - 7)
          .fill(0xbd744e);
        v.art(
          "enemy",
          room.x,
          room.y + 4,
          actorHeight * 0.82,
          actorHeight,
          0,
          1,
          boss ? 0xffbeaf : 0xffffff,
        );
        v.txt(String(room.value), room.x, room.y - labelY, compact ? 20 : 23);
      }
    }
    let pos: Point = rooms[curr];
    if (walk) {
      const a = walk;
      const runup = 1 - Math.min(30 / d(rooms[a.from], rooms[a.to]), 0.4);
      const t =
        a.t < contactAt
          ? runup * smooth(a.t / contactAt)
          : runup +
            (a.won
              ? (1 - runup) * smooth((a.t - gainAt) / (settledAt - gainAt))
              : 0);
      pos = blend(rooms[a.from], rooms[a.to], t);
      pos = point(
        pos.x,
        pos.y -
          (a.t < contactAt ? Math.sin((Math.PI * a.t) / contactAt) * 7 : 0),
      );
    }
    const pulse =
      walk?.won && walk.t >= gainAt
        ? 1 - clamp((walk.t - gainAt) / (settledAt - gainAt))
        : 0;
    if (pulse > 0)
      v.ring(
        pos.x,
        pos.y - labelY - 2,
        12 + 15 * (1 - pulse),
        0xa9ffdd,
        pulse * 0.8,
        2.4,
      );
    v.art("hero", pos.x, pos.y + 4, compact ? 26 : 35, compact ? 33 : 43);
    v.txt(
      String(power),
      pos.x,
      pos.y - labelY - 2,
      (compact ? 21 : 24) + 8 * pulse,
      0x95ffcd,
    );
    if (walk?.hit && walk.won && walk.t < gainAt) {
      const t = smooth((walk.t - contactAt) / (gainAt - contactAt));
      const enemy = rooms[walk.to];
      const arc = (u: number) =>
        point(
          mix(enemy.x, pos.x, u),
          mix(enemy.y - labelY, pos.y + 4, u) - Math.sin(Math.PI * u) * 23,
        );
      const glyph = arc(t);
      v.path(
        [arc(Math.max(t - 0.26, 0)), arc(Math.max(t - 0.13, 0)), glyph],
        0xffbc55,
        3,
        0.7,
      );
      v.dot(glyph.x, glyph.y, 10, 0xffbd52, 0.2);
      v.txt("+" + enemy.value, glyph.x, glyph.y, 22 - 5 * t, 0xffdf8d);
    }
  }
  return { reset, input, step, draw };
}
import {
  planScrewMotion,
  visualPlatePose,
  trayPose,
  type ScrewMotion,
} from "./screw-motion";

function screws(id: string, ui: Panel) {
  const s = screwStages[id];
  let b = newBoard(s),
    undo: Board[] = [],
    sel = -1,
    anim: {
      plan: ScrewMotion;
      t: number;
      from: number;
      to: number;
      cue: number;
      reveal: number[];
    } | null = null,
    finish = false;
  const glint = new Map<number, number>();
  function buttons() {
    ui.actions([
      {
        label: "一手戻す",
        run: () => {
          if (!undo.length || finish) return;
          ui.start();
          b = undo.pop()!;
          sel = -1;
          anim = null;
          glint.clear();
          ui.sound("click");
          update();
        },
        disabled: undo.length === 0,
      },
    ]);
  }
  function update() {
    buttons();
    ui.stat(b.moves + " 手");
    ui.hint(sel >= 0 ? "光った空き穴をタップ" : "ネジを選んで、空き穴に移す");
  }
  function reset() {
    b = newBoard(s);
    sel = -1;
    undo = [];
    anim = null;
    finish = false;
    glint.clear();
    update();
  }
  function input(p: Point) {
    if (finish || anim) return;
    const hits = s.holes
      .map((h, i) => ({ i, dist: d(p, h) }))
      .filter((h) => h.dist < 23 && visible(s, b, h.i))
      .sort((a, b) => a.dist - b.dist);
    if (!hits.length) return;
    const i = hits[0].i;
    if (b.occupied.includes(i)) {
      ui.start();
      sel = sel === i ? -1 : i;
      ui.sound("click");
      update();
      return;
    }
    if (sel < 0) return;
    const next = moveScrew(s, b, sel, i);
    if (!next) return;
    ui.start();
    ui.sound("screw");
    undo.push(b);
    const reveal = s.holes
      .map((_, index) => index)
      .filter((index) => !visible(s, b, index) && visible(s, next, index));
    anim = {
      plan: planScrewMotion(s, b, next),
      t: 0,
      from: sel,
      to: i,
      cue: 0,
      reveal,
    };
    b = next;
    sel = -1;
    update();
  }
  function step(dt: number) {
    for (const [hole, remaining] of glint) {
      if (remaining <= dt) glint.delete(hole);
      else glint.set(hole, remaining - dt);
    }
    if (!anim || finish) return;
    const a = anim;
    a.t += dt;
    while (a.cue < a.plan.cues.length && a.plan.cues[a.cue].time <= a.t) {
      ui.sound(a.plan.cues[a.cue++].kind);
    }
    if (a.reveal.length) {
      const shown = {
        ...b,
        poses: s.plates.map((_, i) => visualPlatePose(s, a.plan, i, a.t)),
      };
      a.reveal = a.reveal.filter((index) => {
        if (!visible(s, shown, index)) return true;
        glint.set(index, 0.9);
        return false;
      });
    }
    if (a.t >= a.plan.duration) {
      anim = null;
      if (b.poses.every((q) => q.gone)) {
        finish = true;
        ui.end({ win: true, score: b.moves, reason: "すべての板が落ちました" });
      } else if (
        !b.occupied.some((f) =>
          s.holes.some(
            (_, to) =>
              visible(s, b, f) && visible(s, b, to) && !b.occupied.includes(to),
          ),
        )
      )
        ui.hint("移動先がありません。一手戻せます");
    }
  }
  function screwHead(
    v: Paint,
    x: number,
    y: number,
    rotation: number,
    lift: number,
  ) {
    const radius = 10.0 + lift * 0.08;
    v.g()
      .ellipse(
        x + 1.6 + lift * 0.09,
        y + 2 + lift * 0.25,
        radius + 1,
        Math.max(3, radius * 0.66),
      )
      .fill({ color: 0x15130e, alpha: 0.35 });
    v.art("screw", x, y, 28 + lift * 0.09, 28 + lift * 0.09, rotation);
    // Two recessed cuts catch the light on their lower bevel. Lighting stays
    // fixed on the bench while the cross turns with the threaded head.
    for (const offset of [Math.PI / 4, -Math.PI / 4]) {
      const theta = rotation + offset,
        dx = 4.7 * Math.cos(theta),
        dy = 4.7 * Math.sin(theta);
      v.path(
        [point(x - dx, y - dy + 1), point(x + dx, y + dy + 1)],
        0xf1dfb7,
        1.5,
        0.8,
      );
      v.path(
        [point(x - dx, y - dy), point(x + dx, y + dy)],
        0x253538,
        2.0,
        0.94,
      );
    }
  }
  function draw(v: Paint, now: number) {
    for (const h of s.holes) v.art("hole", h.x, h.y, 19, 19);
    v.art("tray", 180, 400, 320, 64);
    const drawn = s.plates.map((_, i) =>
      anim ? visualPlatePose(s, anim.plan, i, anim.t) : b.poses[i],
    );
    const shown = { ...b, poses: drawn };
    for (let i = 0; i < s.plates.length; i++) {
      const pl = s.plates[i],
        q = drawn[i].gone ? trayPose(s, b, i) : drawn[i];
      const motion = anim?.plan.motions[i];
      const swing = motion
        ? Math.sin(Math.PI * clamp((anim!.t - 0.1) / motion.travel))
        : 0;
      const rest =
        q.gone || (motion?.kind === "fall" && anim!.t >= 0.1 + motion.travel);
      const gap = rest
        ? 2
        : 3.2 +
          Math.min(3, pl.z) * 0.85 +
          swing * (pl.material === "wood" ? 5.3 : 3);
      v.art(
        pl.material,
        q.x + gap * 0.43,
        q.y + gap,
        pl.w + 1.4,
        pl.h + 1,
        q.a,
        0.42,
        0x171914,
      );
      v.art(
        pl.material,
        q.x + 1,
        q.y + 2.1,
        pl.w,
        pl.h,
        q.a,
        1,
        pl.material === "wood" ? 0x906143 : 0x676b69,
      );
      v.art(pl.material, q.x, q.y, pl.w, pl.h, q.a);
      for (const hole of pl.holes) {
        const h = world(hole, q);
        v.art("hole", h.x, h.y, 18, 18, q.a);
      }
    }
    for (let i = 0; i < s.holes.length; i++) {
      const h = s.holes[i],
        carried = anim?.to === i && anim.t < 0.24;
      if (!carried && !visible(s, shown, i)) continue;
      const glow = glint.get(i);
      if (glow) {
        const t = 1 - glow / 0.9,
          color = b.occupied.includes(i) ? 0xffdf8f : 0x95efd4;
        v.ring(h.x, h.y, 11 + 12 * t, color, Math.min(1, glow * 2.3) * 0.85, 2);
      }
      if (sel >= 0 && !b.occupied.includes(i)) {
        v.ring(h.x, h.y, 13.5, 0xa1f6cb, 0.92, 2);
        v.dot(h.x, h.y, 4.8, 0x9ce0c5, 0.58);
      }
      if (!b.occupied.includes(i)) continue;
      const fly = carried ? clamp(anim!.t / 0.24) : 1;
      const at = carried ? blend(s.holes[anim!.from], h, smooth(fly)) : h;
      const lift = carried ? 22 * Math.sin(fly * Math.PI) : sel === i ? 4 : 0;
      if (sel === i)
        v.ring(at.x, at.y, 16 + Math.sin(now * 7) * 1.5, 0xffda86, 0.97, 2.1);
      screwHead(v, at.x, at.y - lift, carried ? fly * Math.PI * 2 : 0, lift);
    }
  }
  return { reset, input, step, draw };
}
export const mount: Mount = async (host, id, ui) => {
  const kind = id[0],
    app = new Application();
  const [, sheet] = await Promise.all([
    app.init({
      width: W,
      height: H,
      preference: "webgl",
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      antialias: true,
      backgroundColor: 0x202b30,
      autoStart: false,
      sharedTicker: false,
    }),
    Assets.load<Spritesheet>("/art/" + kind + ".json"),
  ]);
  const textures = { ...sheet.textures };
  if (kind === "P") {
    const { source, frame } = textures.platform;
    for (let i = 0; i < 12; i++) {
      const x = Math.round((i * frame.width) / 12),
        right = Math.round(((i + 1) * frame.width) / 12);
      textures["crust" + i] = new Texture({
        source,
        frame: new Rectangle(frame.x + x, frame.y, right - x, frame.height),
      });
    }
  }
  const v = new Paint(textures);
  const staticLayer = new Paint(textures);
  if (kind === "S") {
    staticLayer.box(0, 0, W, H, 0x273031);
    staticLayer.art("bench", 180, 221, 360, 444);
    staticLayer.box(16, 36, 328, 321, 0x172522, 11, 0.47);
    for (let x = 32; x < 336; x += 18)
      for (let y = 50; y < 350; y += 18)
        staticLayer.dot(x, y, 1, 0xd2c6a3, 0.19);
  } else backdrop(staticLayer, kind);
  staticLayer.root.cacheAsTexture({
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  const boardLayer = new Container();
  boardLayer.addChild(staticLayer.root, v.root);
  app.stage.addChild(boardLayer);
  host.appendChild(app.canvas);
  app.canvas.setAttribute(
    "aria-label",
    kind === "P" ? "救助坑道" : kind === "T" ? "石塔の部屋" : "工具台とネジ",
  );
  Object.assign(app.canvas.style, {
    width: "100%",
    height: "100%",
    display: "block",
    touchAction: "none",
  });
  let scale = 1,
    ox = 0,
    oy = 0;
  function resize() {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight);
    app.renderer.resize(w, h);
    scale = Math.min(w / W, h / H);
    ox = (w - W * scale) / 2;
    oy = (h - H * scale) / 2;
    boardLayer.scale.set(scale);
    boardLayer.position.set(ox, oy);
    app.render();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  const game =
    kind === "P" ? pins(id, ui) : kind === "T" ? tower(id, ui) : screws(id, ui);
  let now = 0,
    last = -1;
  function draw() {
    if (last === now) return;
    last = now;
    v.begin();
    game.draw(v, now);
    v.end();
    app.render();
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    const box = app.canvas.getBoundingClientRect();
    game.input(
      point(
        (e.clientX - box.left - ox) / scale,
        (e.clientY - box.top - oy) / scale,
      ),
    );
    last = -1;
    draw();
  }
  app.canvas.addEventListener("pointerdown", down);
  return {
    reset() {
      now = 0;
      last = -1;
      game.reset();
      draw();
    },
    step(dt) {
      now += dt;
      game.step(dt);
    },
    draw,
    cancel() {},
    dispose() {
      ro.disconnect();
      app.canvas.removeEventListener("pointerdown", down);
      app.destroy(true, {
        children: true,
        texture: false,
        textureSource: false,
      });
      if (kind === "P")
        for (let i = 0; i < 12; i++) textures["crust" + i].destroy(false);
    },
  };
};