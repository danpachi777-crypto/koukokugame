import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createRenderQuality } from "./render-quality";
import { tracks, through, type Obstacle } from "./gate-data";
import type { Mount } from "./api";

const loader = new GLTFLoader();
const props = new Map<string, Promise<T.Mesh>>();
function part(name: string) {
  if (!props.has(name))
    props.set(
      name,
      loader
        .loadAsync("/models/" + name + ".glb")
        .then((g) => g.scene.children[0] as T.Mesh)
        .catch((e) => {
          props.delete(name);
          throw e;
        }),
    );
  return props.get(name)!;
}
let model: Promise<T.Mesh> | undefined;
function robot() {
  return (model ??= loader
    .loadAsync("/models/robot.glb")
    .then((g) => {
      let mesh: T.Mesh | undefined;
      g.scene.traverse((o) => {
        if (!mesh && o instanceof T.Mesh) mesh = o;
      });
      if (!mesh) throw Error("robot mesh missing");
      mesh.updateWorldMatrix(true, false);
      const geom = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      geom.computeBoundingBox();
      const b = geom.boundingBox!;
      geom.translate(
        -(b.max.x + b.min.x) / 2,
        -b.min.y,
        -(b.max.z + b.min.z) / 2,
      );
      const s = 1 / (b.max.y - b.min.y);
      geom.scale(s, s, s);
      return new T.Mesh(geom, mesh.material);
    })
    .catch((e) => {
      model = undefined;
      throw e;
    }));
}
export const mount: Mount = async (host, id, ui) => {
  const data = tracks[id],
    scene = new T.Scene(),
    renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setClearColor(0x9bb3b4);
  renderer.outputColorSpace = T.SRGBColorSpace;
  scene.fog = new T.FogExp2(0x9bb3b4, 0.026);
  const camera = new T.PerspectiveCamera(44, 1, 0.1, 115);
  camera.position.set(0, 6.7, 8.5);
  camera.lookAt(0, 0.2, -3.8);
  const [source, deck, post, brick, chip] = await Promise.all([
    robot(),
    part("course"),
    part("gatepost"),
    part("block"),
    part("chip"),
  ]);
  scene.add(new T.HemisphereLight(0xfff8df, 0x74919e, 2.2));
  const sun = new T.DirectionalLight(0xffdfaa, 3);
  sun.position.set(-6, 12, 6);
  scene.add(sun);
  const rim = new T.DirectionalLight(0xb1e8f7, 1.6);
  rim.position.set(2, 4, -5);
  scene.add(rim);
  const detailScenery: T.Object3D[] = [];
  const labelSprites: T.Sprite[] = [];
  const course = new T.Group();
  scene.add(course);
  const mats = new Map<number, T.MeshStandardMaterial>();
  function mat(c: number) {
    if (!mats.has(c))
      mats.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.55,
          metalness: 0.18,
        }),
      );
    return mats.get(c)!;
  }
  const cube = new T.BoxGeometry(),
    dummy = new T.Object3D();
  function block(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    const o = new T.Mesh(cube, mat(c));
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    parent.add(o);
    return o;
  }
  function label(str: string, bg: string, w: number, h: number) {
    const can = document.createElement("canvas");
    can.width = 384;
    can.height = 176;
    const ctx = can.getContext("2d")!;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(5, 5, 374, 166, 25);
    ctx.fill();
    ctx.strokeStyle = "#e7ebcb";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = "#fff8da";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 110px Arial";
    ctx.fillText(str, 192, 95, 350);
    const tex = new T.CanvasTexture(can);
    tex.colorSpace = T.SRGBColorSpace;
    const m = new T.SpriteMaterial({ map: tex, fog: false });
    const sprite = new T.Sprite(m);
    const image = new Image();
    image.src = can.toDataURL();
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.style.cssText =
      "position:absolute;pointer-events:none;transform:translate(-50%,-50%);display:none";
    sprite.userData.overlay = image;
    sprite.scale.set(w, h, 1);
    labelSprites.push(sprite);
    return sprite;
  }
  // Static scenery uses shared instances, including sleepers and distant workshops.
  const scenery = new Map<number, number[][]>();
  function tile(c: number, ...v: number[]) {
    if (!scenery.has(c)) scenery.set(c, []);
    scenery.get(c)!.push(v);
  }
  const len = data.duration * data.speed + 24;
  tile(0x465e65, 0, -0.58, -len / 2 + 8, 8.4, 1, len);
  for (let n = -8; n < len - 8; n += 2) {
    tile(n % 4 === 0 ? 0xb6c0af : 0xc4c9b8, 0, -0.02, -n, 7.5, 0.18, 1.97);
    for (const side of [-1, 1]) {
      tile(0x273b45, side * 3.99, 0.13, -n, 0.35, 0.39, 1.98);
      tile(0xffbb43, side * 3.99, 0.36, -n, 0.25, 0.08, 0.82);
      tile(0xeee8ca, side * 3.35, 0.077, -n, 0.08, 0.02, 1.84);
    }
    tile(0xf3ecd7, 0, 0.078, -n, 0.07, 0.02, 0.7);
  }
  // Low contrast at the horizon keeps the gates in the foreground.
  const finishZ = -data.duration * data.speed;
  for (const side of [-1, 1]) {
    tile(0x304b50, side * 3.96, 1.47, finishZ, 0.5, 3, 0.65);
    tile(0xca9952, side * 3.96, 2.85, finishZ, 0.68, 0.34, 0.83);
    tile(0x91cfc0, side * 3.96, 1.7, finishZ + 0.37, 0.17, 1.55, 0.12);
    for (let j = 0; j < 4; j++) {
      tile(
        0x647d80,
        side * (5.6 + j * 0.8),
        -0.7,
        finishZ - j * 4,
        2.2,
        6.2,
        0.65,
      );
      tile(
        0x536f70,
        side * (5.6 + j * 0.8),
        2.5,
        finishZ - j * 4,
        2.4,
        0.22,
        0.85,
      );
    }
  }
  tile(0x3f595b, 0, 3.2, finishZ, 8.4, 0.36, 0.58);
  tile(0xe6ba65, 0, 3.44, finishZ, 8.1, 0.12, 0.55);
  for (let n = 0; n < 54; n += 4)
    for (const side of [-1, 1]) {
      const h = 1 + ((n * 7 + side + 2) % 6);
      tile(0x627d82, side * (8 + (n % 3)), -5 + h / 2, -n, 3.4, h, 3);
      tile(0x506973, side * (8 + (n % 3)), -5 + h, -n, 3.8, 0.3, 3.4);
    }
  for (let n = -4; n < len - 8; n += 8)
    for (const side of [-1, 1]) {
      tile(0x437a83, side * 6.4, -0.7, -n, 0.26, 3, 0.27);
      tile(0xd6a34a, side * 6.4, 0.84, -n, 0.46, 0.26, 0.48);
      tile(0x476a6a, side * 6.5, -1.7, -n, 0.58, 0.6, 8);
      tile(0x5b777a, side * 6.7, -4, -n, 0.6, 6, 1);
    }
  const tiles = Math.ceil(len / 3),
    decks = new T.InstancedMesh(deck.geometry, deck.material, tiles);
  for (let i = 0; i < tiles; i++) {
    dummy.scale.set(1.32, 1, 1);
    dummy.position.set(0, 0.082, 7 - i * 3);
    dummy.updateMatrix();
    decks.setMatrixAt(i, dummy.matrix);
  }
  course.add(decks);
  for (let j = 0; j < 14; j++)
    block(
      course,
      (j - 6.5) * 0.53,
      0.14,
      -data.duration * data.speed,
      0.53,
      0.03,
      0.65,
      j % 2 ? 0xf7e8bd : 0x34484b,
    );
  for (const [color, rows] of scenery) {
    const o = new T.InstancedMesh(cube, mat(color), rows.length);
    rows.forEach(([x, y, z, w, h, d], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      o.setMatrixAt(i, dummy.matrix);
    });
    course.add(o);
    if ([0x627d82, 0x506973, 0x437a83, 0x476a6a, 0x5b777a].includes(color))
      detailScenery.push(o);
  }
  const portals = data.gates.map((g) => {
    const group = new T.Group();
    group.position.z = -g.at * data.speed;
    course.add(group);
    for (const sign of [-1, 1]) {
      const c = sign < 0 ? g.left : g.right,
        col = sign < 0 ? 0x168781 : 0xc26c24;
      for (const p of [-1, 1]) {
        const pole = post.clone();
        pole.scale.set(0.8, 1.5, 0.85);
        pole.position.set(sign * 1.85 + p * 1.72, 0.1, 0);
        group.add(pole);
      }
      const l = label(
        c.symbol + c.value,
        sign < 0 ? "#17685f" : "#8c481b",
        3.15,
        1.45,
      );
      l.position.set(sign * 1.85, 2.53, 0);
      group.add(l);
      if (g.splitUntil) {
        const next = data.obstacles.find(
          (o) => o.at === g.splitUntil && o.lane === sign,
        );
        if (next) {
          const preview = label(
            next.reward ? "救援 +" + next.reward : "損失 −" + next.loss,
            next.reward ? "#155648" : "#713a31",
            2.25,
            0.74,
          );
          preview.position.set(sign * 1.85, 1.46, 0);
          group.add(preview);
        }
      }
      block(group, sign * 1.85, 0.09, 0, 3.35, 0.04, 0.24, col);
    }
    if (g.splitUntil)
      block(
        course,
        0,
        0.28,
        (-(g.at + g.splitUntil) * data.speed) / 2,
        0.15,
        0.46,
        (g.splitUntil - g.at) * data.speed,
        0xd4a153,
      );
    return group;
  });
  const obs = data.obstacles.map((o) => {
    const group = new T.Group();
    course.add(group);
    group.position.set(o.lane * 1.95, 0, -o.at * data.speed);
    const parts: T.Mesh[] = [],
      cols = o.lane === 0 ? 8 : 4,
      rows = o.kind === "box" ? 2 : 3;
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < cols; k++) {
        const p = brick.clone();
        p.position.set((k - (cols - 1) / 2) * 0.85, 0.12 + j * 0.65, 0);
        p.scale.set(0.84, 1.22, 1);
        const m = (brick.material as T.MeshStandardMaterial).clone();
        m.color.set(
          o.kind === "box"
            ? 0x64dbae
            : [0xffaa76, 0xffc48a, 0xeaa275][(k + j) % 3],
        );
        p.material = m;
        group.add(p);
        parts.push(p);
      }
    const l = label(
      o.kind === "box" ? "+" + o.reward : o.fixedLane ? "−" + o.loss : "▦",
      o.kind === "box" ? "#17685f" : "#73482c",
      1.25,
      0.58,
    );
    l.position.y = rows * 0.65 + 0.35;
    group.add(l);
    if (o.kind === "wall" && o.lane === 0) {
      // The breakable span has permanent, chipped jambs just outside the driving envelope.
      for (const side of [-1, 1])
        for (let row = 0; row < 3; row++) {
          const end = brick.clone();
          end.scale.set(0.72 - row * 0.1, 1.22, 1.15);
          end.position.set(side * (3.88 + row * 0.04), 0.12 + row * 0.65, 0);
          group.add(end);
        }
    }
    return {
      o,
      group,
      parts,
      label: l,
      hp: o.hp,
      done: false,
      hit: 0,
      breached: false,
    };
  });

  const capacity = data.capacity ?? 90;
  const bots = new T.InstancedMesh(source.geometry, source.material, capacity);
  bots.frustumCulled = false;
  scene.add(bots);
  const shadeCanvas = document.createElement("canvas");
  shadeCanvas.width = shadeCanvas.height = 64;
  const ctx = shadeCanvas.getContext("2d")!,
    grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, "rgba(17,31,33,.83)");
  grad.addColorStop(0.42, "rgba(24,40,42,.49)");
  grad.addColorStop(1, "rgba(27,42,41,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const shade = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shadeCanvas),
      transparent: true,
      depthWrite: false,
    }),
    capacity,
  );
  shade.frustumCulled = false;
  scene.add(shade);
  const shots = new T.InstancedMesh(
    cube,
    new T.MeshBasicMaterial({ color: 0xffe288 }),
    16,
  );
  shots.frustumCulled = false;
  scene.add(shots);
  const debris = new T.InstancedMesh(chip.geometry, chip.material, 128);
  debris.frustumCulled = false;
  scene.add(debris);
  type Barricade = (typeof obs)[number];
  type Volley = {
    launch: number;
    arrival: number;
    target: Barricade | undefined;
    damage: number;
    streams: { from: T.Vector3; to: T.Vector3; delay: number }[];
  };
  const flight = 0.15,
    volleys: Volley[] = [];
  let prevX = 0,
    prevTime = 0,
    rich = true;
  const previousSlots: T.Vector2[] = [];
  const directionVector = new T.Vector3(),
    forward = new T.Vector3(0, 0, 1),
    projected = new T.Vector3();
  type Chip = {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    size: number;
  };
  let chips: Chip[] = [],
    t = 0,
    count = 6,
    x = 0,
    target = 0,
    lastGate = 0,
    oldCount = 0,
    spawnTime = 0,
    nextArrival = 0.22,
    pid: number | null = null,
    startX = 0,
    origin = 0,
    ended = false,
    notice = "",
    noticeUntil = 0,
    direction = -1;
  const guide = block(scene, 0, 0.087, -3, 0.09, 0.02, 5, 0x14766e);
  const badge = document.createElement("div");
  badge.className = "unitBadge";
  host.append(renderer.domElement, badge);
  const feedback = (s: string) => {
    notice = s;
    noticeUntil = t + 1.25;
    ui.hint(s);
  };
  function burst(xx: number, zz: number, n: number, height = 0.55) {
    if (!rich) n = Math.ceil(n * 0.45);
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + t;
      chips.push({
        x: xx + Math.cos(a) * 0.4,
        y: height + (i % 3) * 0.12,
        z: zz,
        vx: Math.cos(a) * (1 + (i % 4)),
        vy: 2 + (i % 5),
        vz: Math.sin(a) * 2,
        life: 0.45 + (i % 5) * 0.11,
        size: i % 4 === 0 ? 0.34 : 0.13,
      });
    }
    chips = chips.slice(-128);
  }
  function updateHUD() {
    ui.stat(
      count +
        " 機　 ·　 残り " +
        Math.max(0, Math.ceil(data.duration - t)) +
        " 秒" +
        (data.target ? "　目標 " + data.target + " 機" : ""),
    );
    if (badge.textContent !== count + " 機") badge.textContent = count + " 機";
  }
  function resize() {
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.fov = Math.max(
      44,
      T.MathUtils.radToDeg(
        2 *
          Math.atan(
            ((Math.tan(T.MathUtils.degToRad(21)) / 0.72) * 0.72) /
              camera.aspect,
          ),
      ),
    );
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  const down = (e: PointerEvent) => {
    if (pid !== null || ended) return;
    ui.start();
    pid = e.pointerId;
    startX = e.clientX;
    origin = target;
    host.setPointerCapture(pid);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId === pid)
      target = T.MathUtils.clamp(
        origin + ((e.clientX - startX) / host.clientWidth) * 9,
        -2.65,
        2.65,
      );
  };
  const cancel = () => {
    pid = null;
  };
  host.addEventListener("pointerdown", down);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerup", cancel);
  host.addEventListener("pointercancel", cancel);
  function reset() {
    t = 0;
    count = data.start;
    target = prevX = x = -0.9;
    prevTime = 0;
    volleys.length = 0;
    previousSlots.length = 0;
    direction = -1;
    lastGate = 0;
    oldCount = count;
    spawnTime = -1;
    nextArrival = 0.22;
    chips = [];
    notice = "";
    noticeUntil = 0;
    ended = false;
    cancel();
    for (const e of obs) {
      e.done = false;
      e.hit = 0;
      e.hp = e.o.hp;
      e.breached = false;
      e.group.visible = true;
      e.label.visible = true;
      e.parts.forEach((p) => (p.visible = true));
    }
    portals.forEach((p) => (p.visible = true));
    updateHUD();
    ui.hint(
      data.target
        ? "増員と分岐先の救援・損失を見て進む"
        : "左右にドラッグして進路を選ぶ",
    );
  }
  function formationScale(n: number) {
    return Math.min(1, Math.sqrt(48 / Math.max(1, n)));
  }
  function aligned(o: Obstacle) {
    return (
      !o.lane ||
      (o.fixedLane
        ? direction === o.lane
        : Math.abs(x - o.lane * 1.95) < 1.12 + Math.min(count, 28) * 0.018)
    );
  }
  function slot(i: number, n: number) {
    const cols = Math.ceil(Math.sqrt(n * 1.25)),
      row = Math.floor(i / cols),
      last = Math.min(cols, n - row * cols);
    const scale = formationScale(n);
    return new T.Vector2(
      ((i % cols) - (last - 1) / 2) * 0.47 * scale,
      row * 0.49 * scale - 0.2,
    );
  }
  function recruit(n: number) {
    previousSlots.length = 0;
    for (let i = 0; i < count; i++) previousSlots.push(slot(i, count));
    oldCount = count;
    count = n;
    spawnTime = t;
  }
  function finishObstacle(e: Barricade, opening?: number) {
    e.done = true;
    e.label.visible = false;

    const fullWall = e.o.kind === "wall" && e.o.lane === 0;
    e.breached = fullWall && opening !== undefined;
    const width =
      ((Math.ceil(Math.sqrt(count * 1.25)) - 1) * 0.235 + 0.38) *
        formationScale(count) +
      0.55;
    for (const part of e.parts)
      if (
        opening === undefined ||
        !e.breached ||
        Math.abs(part.position.x - opening) < width
      )
        part.visible = false;
    e.group.visible = fullWall;
  }
  function launchVolley(arrival: number) {
    const e = obs.find(
      (v) =>
        !v.done && arrival < v.o.at && v.o.at - arrival < 1.85 && aligned(v.o),
    );
    const lanes = Math.min(count, Math.ceil(Math.sqrt(count * 1.25)));
    const launch = t;
    const contact = e?.parts
      .filter((p) => p.visible)
      .reduce<T.Mesh | undefined>((best, p) => {
        const px = x - e.group.position.x;
        const py = 0.55 + (e.hit % 3) * 0.37;
        const distance = (m: T.Mesh) =>
          (m.position.x - px) ** 2 + (m.position.y - py) ** 2 * 0.68;
        return !best || distance(p) < distance(best) ? p : best;
      }, undefined);
    const countShots = Math.min(lanes, rich ? 5 : 3),
      streams: Volley["streams"] = [];
    for (let j = 0; j < countShots; j++) {
      const idx = Math.round((j * (lanes - 1)) / Math.max(1, countShots - 1));
      const row = j % 2 === 1 && idx + lanes < count ? 1 : 0;
      const src = slot(idx + row * lanes, count);
      const from = new T.Vector3(
        x + src.x,
        0.58,
        src.y - 0.26 - launch * data.speed,
      );
      const to =
        contact && e
          ? new T.Vector3(
              e.group.position.x +
                contact.position.x +
                (j ? ((j % 3) - 1) * 0.12 : 0),
              contact.position.y + 0.28,
              e.group.position.z + 0.34,
            )
          : from.clone().add(new T.Vector3(0, 0.02, -4.8));
      streams.push({ from, to, delay: row * 0.027 + j * 0.003 });
    }
    volleys.push({
      launch,
      arrival,
      target: e,
      damage: Math.max(1, Math.floor(count / 4)),
      streams,
    });
  }
  function landVolley(v: Volley) {
    const e = v.target;
    if (!e || e.done || !v.streams.length) return;
    const hit = v.streams[0].to;
    e.hp -= v.damage;
    e.hit++;
    const visible = Math.ceil((e.parts.length * Math.max(0, e.hp)) / e.o.hp);
    const live = e.parts.filter((p) => p.visible);
    const distance = (p: T.Mesh) =>
      (p.position.x + e.group.position.x - hit.x) ** 2 +
      (p.position.y + 0.28 - hit.y) ** 2;
    const fraction = e.o.kind === "wall" && e.o.lane === 0 ? 0.48 : 1;
    const missing = Math.ceil((e.parts.length - visible) * fraction);
    live
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, Math.max(0, missing - (e.parts.length - live.length)))
      .forEach((p) => {
        p.visible = false;
      });
    const z = hit.z + t * data.speed;
    burst(hit.x, z, 5, hit.y);
    ui.sound("shot");
    if (e.hp <= 0) {
      finishObstacle(e, x);
      burst(hit.x, z, 36, hit.y);
      ui.sound("break");
      if (e.o.reward) {
        recruit(count + e.o.reward);
        ui.sound("rescue");
        feedback("救援 +" + e.o.reward);
      } else feedback("壁を突破！");
    }
  }
  function step(dt: number) {
    if (ended) return;
    prevTime = t;
    prevX = x;
    t += dt;
    const laneLocked =
      (id === "G02" && lastGate > 0 && obs.some((e) => t < e.o.at)) ||
      (lastGate > 0 && t < (data.gates[lastGate - 1].splitUntil ?? 0));
    const steer = laneLocked
      ? direction * Math.max(0.8, Math.abs(target))
      : target;
    const halfWidth =
      ((Math.ceil(Math.sqrt(count * 1.25)) - 1) * 0.235 + 0.34) *
      formationScale(count);
    x = T.MathUtils.damp(
      x,
      T.MathUtils.clamp(steer, halfWidth - 3.72, 3.72 - halfWidth),
      16,
      dt,
    );
    const g = data.gates[lastGate];
    if (g && t >= g.at) {
      direction = x < 0 ? -1 : 1;
      const c = direction < 0 ? g.left : g.right;
      recruit(through(count, c));
      spawnTime = t;
      portals[lastGate++].visible = false;
      ui.sound("gain");
      feedback(c.symbol + c.value + "　→　" + count + " 機");
    }
    if (t + flight >= nextArrival - 1e-8) {
      launchVolley(nextArrival);
      nextArrival += 0.22;
    }
    while (volleys.length && volleys[0].arrival <= t + 1e-8)
      landVolley(volleys.shift()!);
    for (const e of obs) {
      if (!e.done && t >= e.o.at) {
        e.done = true;
        finishObstacle(e);
        if (aligned(e.o) && e.o.loss) {
          const loss =
            e.o.fixedLane || e.o.kind === "rail"
              ? e.o.loss
              : Math.min(count, e.o.loss + Math.ceil(e.hp / 5));
          count = Math.max(0, count - loss);
          burst(x, 0, 30);
          ui.sound("impact");
          feedback("壁に接触　−" + loss + " 機");
        }
      }
    }
    for (const e of obs) {
      const span = (t - e.o.at) * data.speed;
      if (!e.breached || span < -0.55 || span > 3.8) continue;
      for (const part of e.parts)
        if (part.visible && Math.abs(part.position.x - x) < halfWidth + 0.4) {
          part.visible = false;
          burst(part.position.x, span, 4, part.position.y + 0.28);
        }
    }
    chips.forEach((c) => {
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy -= 12 * dt;
      c.z += (c.vz + data.speed) * dt;
    });
    chips = chips.filter((c) => c.life > 0);
    if (notice && t > noticeUntil) {
      notice = "";
      ui.hint(
        lastGate < data.gates.length
          ? "隊列の中心でゲートを選ぶ"
          : "出口へ進め",
      );
    }
    updateHUD();
    if (count <= 0 || t + 1e-7 >= data.duration) {
      ended = true;
      ui.end({
        win: count >= (data.target ?? 1),
        score: count,
        reason:
          count > 0
            ? count < (data.target ?? 1)
              ? "到達 " +
                count +
                " 機。目標まであと " +
                (data.target! - count) +
                " 機"
              : "出口に " + count + " 機が到達"
            : "壁との接触で隊列が全滅",
      });
    }
  }
  const quality = createRenderQuality((high, ratio) => {
    rich = high;
    host.dataset.quality = high ? "high" : "reduced";
    renderer.setPixelRatio(ratio);
    detailScenery.forEach((o) => (o.visible = high));
    for (const sprite of labelSprites) {
      const img = sprite.userData.overlay as HTMLImageElement;
      if (high) img.remove();
      else if (!img.isConnected) host.append(img);
      sprite.material.opacity = high ? 1 : 0;
    }
    resize();
  });
  function draw(alpha = 1) {
    alpha = T.MathUtils.clamp(alpha, 0, 1);
    const displayTime = T.MathUtils.lerp(prevTime, t, alpha),
      displayX = T.MathUtils.lerp(prevX, x, alpha);
    course.position.z = displayTime * data.speed;
    if (data.target) {
      // Skip distant fork meshes on the long tracks. The next two choices stay visible.
      const horizon = 32 / data.speed;
      portals.forEach((portal, i) => {
        portal.visible = i >= lastGate && data.gates[i].at < t + horizon;
      });
      obs.forEach((e) => {
        e.group.visible =
          (!e.done || (e.o.kind === "wall" && e.o.lane === 0)) &&
          e.o.at < t + horizon &&
          e.o.at > t - 4;
      });
    }
    const cols = Math.ceil(Math.sqrt(count * 1.25));
    const scale = formationScale(count);
    bots.count = shade.count = count;
    for (let i = 0; i < count; i++) {
      const col = i % cols,
        row = Math.floor(i / cols),
        last = Math.min(cols, count - row * cols),
        phase = displayTime * 11 + i * 2.4;
      let dx = (col - (last - 1) / 2) * 0.47 * scale,
        zz = row * 0.49 * scale - 0.2;
      const joining = T.MathUtils.smoothstep(displayTime - spawnTime, 0, 0.36);
      if (joining < 1) {
        const start = previousSlots[i];
        const side = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
        dx = T.MathUtils.lerp(
          start?.x ??
            T.MathUtils.clamp(
              dx + side * 0.9,
              -3.52 - displayX,
              3.52 - displayX,
            ),
          dx,
          joining,
        );
        zz = T.MathUtils.lerp(start?.y ?? zz + 0.48, zz, joining);
      }
      const xx = displayX + dx;
      const s = i >= oldCount ? Math.min(1, 0.35 + (t - spawnTime) * 3) : 1;
      dummy.position.set(xx, 0.14 + Math.abs(Math.sin(phase)) * 0.033, zz);
      dummy.rotation.set(
        0.025 * Math.sin(phase),
        Math.PI,
        0.035 * Math.cos(phase),
      );
      dummy.scale.setScalar(0.88 * s * scale);
      dummy.updateMatrix();
      bots.setMatrixAt(i, dummy.matrix);
      dummy.position.set(xx, 0.135, zz);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(0.96 * scale, 0.78 * scale, 1);
      dummy.updateMatrix();
      shade.setMatrixAt(i, dummy.matrix);
    }
    shots.count = 0;
    for (const v of volleys)
      for (const ray of v.streams) {
        const start = v.launch + ray.delay;
        if (displayTime < start) continue;
        const f = T.MathUtils.clamp(
          (displayTime - start) / (v.arrival - start),
          0,
          1,
        );
        dummy.position.lerpVectors(ray.from, ray.to, f);
        dummy.position.z += course.position.z;
        directionVector.subVectors(ray.to, ray.from).normalize();
        dummy.quaternion.setFromUnitVectors(forward, directionVector);
        dummy.scale.set(0.058, 0.058, 0.34);
        dummy.updateMatrix();
        shots.setMatrixAt(shots.count++, dummy.matrix);
      }
    for (const m of [bots, shade, shots]) m.instanceMatrix.needsUpdate = true;
    guide.position.set(displayX, 0.14, -3);
    guide.visible = lastGate < data.gates.length;
    debris.count = chips.length;
    chips.forEach((c, i) => {
      dummy.position.set(c.x, Math.max(0.1, c.y), c.z);
      dummy.rotation.set(c.life * 6, i, c.life * 3);
      dummy.scale.setScalar(c.size * 5.8);
      dummy.updateMatrix();
      debris.setMatrixAt(i, dummy.matrix);
    });
    debris.instanceMatrix.needsUpdate = true;
    if (!rich) {
      course.updateMatrixWorld(true);
      for (const s of labelSprites) {
        const img = s.userData.overlay as HTMLImageElement;
        if (!s.visible || !s.parent?.visible) {
          img.style.display = "none";
          continue;
        }
        s.getWorldPosition(projected);
        projected.applyMatrix4(camera.matrixWorldInverse);
        const px =
          (host.clientHeight * camera.projectionMatrix.elements[5]) /
          (-2 * projected.z);
        projected.applyMatrix4(camera.projectionMatrix);
        if (
          projected.z < -1 ||
          projected.z > 1 ||
          Math.abs(projected.y) > 1.2
        ) {
          img.style.display = "none";
          continue;
        }
        img.style.display = "block";
        img.style.width = s.scale.x * px + "px";
        img.style.height = s.scale.y * px + "px";
        img.style.left = (projected.x * 0.5 + 0.5) * 100 + "%";
        img.style.top = (-projected.y * 0.5 + 0.5) * 100 + "%";
      }
    }
    const pv = projected.set(displayX, 1.4, 2.2).project(camera);
    badge.style.left = (pv.x * 0.5 + 0.5) * 100 + "%";
    badge.style.top = (-pv.y * 0.5 + 0.5) * 100 + "%";
    renderer.render(scene, camera);
  }
  function dispose() {
    obs.forEach((e) =>
      e.parts.forEach((p) => (p.material as T.Material).dispose()),
    );
    quality.dispose();
    shots.material.dispose();
    labelSprites.forEach((s) => s.userData.overlay.remove());
    ro.disconnect();
    host.removeEventListener("pointerdown", down);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerup", cancel);
    host.removeEventListener("pointercancel", cancel);
    scene.traverse((o) => {
      if (o instanceof T.Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      }
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    cube.dispose();
    shade.geometry.dispose();
    shade.material.map?.dispose();
    shade.material.dispose();
    mats.forEach((m) => m.dispose());
    renderer.dispose();
    renderer.domElement.remove();
    badge.remove();
  }
  return { reset, draw, step, cancel, dispose, quality: quality.sample };
};
