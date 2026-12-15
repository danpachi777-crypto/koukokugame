import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mount } from "./api";
import { createRenderQuality } from "./render-quality";
import { fitCutter, fitFracture } from "./drill-finish";
import {
  mineSettings as cfg,
  newMine,
  purchase,
  tickMine,
  sampleMinePose,
  upgradeCost,
  type Mineral,
  type Upgrade,
} from "./drill-rules";
import { buildYard } from "./drill-yard";

const assets = ["truck", "copper", "crystal", "depot", "chip"] as const;
let library: Promise<Record<(typeof assets)[number], T.Group>> | undefined;
function loadLibrary() {
  if (!library) {
    const loader = new GLTFLoader();
    library = Promise.all(
      assets.map(async (name) => [
        name,
        (await loader.loadAsync("/models/" + name + ".glb")).scene,
      ]),
    )
      .then(Object.fromEntries)
      .catch((error) => {
        library = undefined;
        throw error;
      });
  }
  return library;
}

type Chip = {
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: number;
};
type Transfer = {
  kind: "mine" | "sale";
  time: number;
  index: number;
  origin: T.Vector3;
  mineral: Mineral;
};

export const mount: Mount = async (host, id, ui) => {
  const lib = await loadLibrary();
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  let fullDetail = true;
  const quality = createRenderQuality((high, ratio) => {
    fullDetail = high;
    renderer.setPixelRatio(ratio);
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.11;
  const canvas = renderer.domElement;
  canvas.style.cssText =
    "display:block;width:100%;height:100%;touch-action:none;background:radial-gradient(ellipse at 55% 47%,#58685e 0%,#334447 57%,#1b2a32 100%);";
  canvas.setAttribute("aria-label", "ドラッグで採掘車を操縦");
  host.append(canvas);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5, 5, 6.8, -6.8, 0.1, 90);
  camera.position.set(0, 16, 11.6);
  camera.lookAt(0, -0.2, 0);
  const sky = new T.HemisphereLight(0xffe9ca, 0x618197, 1.55);
  const key = new T.DirectionalLight(0xffdfb4, 3.0);
  key.position.set(-6, 10, 5);
  const rim = new T.DirectionalLight(0xb4f1ff, 2.25);
  rim.position.set(7, 5, -4);
  scene.add(sky, key, rim);
  const freeYard = buildYard(scene);
  const resize = () => {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight),
      aspect = w / h;
    const viewWidth = Math.max(9.35, 12.7 * aspect);
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewWidth / aspect / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();
  let m = newMine(id);
  // A read-only snapshot lets the touch replay measure actual travel and drill latency.
  const probes = (window as Window & { foundryPerf?: { mine?: () => unknown } })
    .foundryPerf;
  if (probes)
    probes.mine = () => ({
      x: m.x,
      z: m.z,
      time: m.time,
      rocks: m.rocks.map((r) => r.readyAt > m.time),
      bag: m.bag.length,
      sales: m.sales,
      angle: m.angle,
      displayed: {
        x: truck.position.x,
        z: truck.position.z,
        angle: truck.rotation.y,
      },
      contact: contactIndex,
      progress: contactIndex < 0 ? 0 : m.rocks[contactIndex].damage,
      RPM: Math.round((spindleSpeed * 60) / (Math.PI * 2)),
      power: m.power,
      detail: fullDetail,
      fractures: m.rocks.map((r) => r.damage),
    });
  const shadows = document.createElement("canvas");
  shadows.width = 64;
  shadows.height = 64;
  const c = shadows.getContext("2d")!;
  const fade = c.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, "rgba(29,29,35,.54)");
  fade.addColorStop(0.52, "rgba(36,30,34,.37)");
  fade.addColorStop(1, "rgba(36,30,34,0)");
  c.fillStyle = fade;
  c.fillRect(0, 0, 64, 64);
  const shadeTex = new T.CanvasTexture(shadows);
  const shadeMat = new T.MeshBasicMaterial({
    map: shadeTex,
    transparent: true,
    depthWrite: false,
  });
  const shadeGeo = new T.PlaneGeometry(1, 1);
  function shade(w: number, d: number, x: number, z: number) {
    const mesh = new T.Mesh(shadeGeo, shadeMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(w, d, 1);
    mesh.position.set(x, 0.052, z);
    scene.add(mesh);
    return mesh;
  }
  const truck = lib.truck.clone(true);
  scene.add(truck);
  const truckShade = shade(1.68, 2.45, m.x, m.z);
  const depot = lib.depot.clone(true);
  depot.position.set(-2.65, 0.08, 4.32);
  depot.rotation.y = 0.18;
  scene.add(depot);
  shade(2.4, 2.25, -2.65, 4.32);
  const blade = truck.getObjectByName("Drill"),
    bladePlus = truck.getObjectByName("DrillPlus");
  const freeTool = fitCutter(blade, false),
    freeHeavyTool = fitCutter(bladePlus, true);
  const shaftZ = blade?.position.z ?? 0.98,
    heavyShaftZ = bladePlus?.position.z ?? 0.98;
  const wheelNames = ["WheelL", "WheelR", "WheelRearL", "WheelRearR"];
  const wheels = wheelNames.map((n) => truck.getObjectByName(n));
  const wheelsPlus = wheelNames.map((n) => truck.getObjectByName(n + "Plus"));
  // The editable GLB supplies the rock body. Faceted outcrops identify the vein from above.
  const mineralPrism = new T.CylinderGeometry(0.061, 0.16, 0.39, 5, 1, false);
  const mineralTip = new T.ConeGeometry(0.066, 0.13, 5);
  const facets = {
    copper: new T.MeshStandardMaterial({
      color: 0xec8d43,
      flatShading: true,
      metalness: 0.36,
      roughness: 0.39,
    }),
    crystal: new T.MeshStandardMaterial({
      color: 0x96eddf,
      flatShading: true,
      metalness: 0.23,
      roughness: 0.2,
    }),
  };
  const outcrops: T.BufferGeometry[] = [];
  const rocks = m.rocks.map(({ x, z, kind }, i) => {
    const model = lib[kind].clone(true);
    const n = kind === "crystal" ? 5 : 3;
    const pieces: T.BufferGeometry[] = [];
    for (let j = 0; j < n; j++) {
      const a = j * 2.399 + i * 0.55;
      const tuft = new T.Object3D();
      tuft.position.set(Math.cos(a) * 0.26, 0.57, Math.sin(a) * 0.24);
      tuft.rotation.set(Math.sin(a) * 0.28, j * 0.7, Math.cos(a) * 0.28);
      const tall = kind === "crystal" ? 1.28 : 0.72;
      tuft.scale.set(1.1, tall - j * 0.035, 1.1);
      tuft.updateMatrix();
      pieces.push(
        mineralPrism.clone().applyMatrix4(tuft.matrix),
        mineralTip.clone().translate(0, 0.25, 0).applyMatrix4(tuft.matrix),
      );
    }
    const formation = mergeGeometries(pieces)!;
    outcrops.push(formation);
    model.add(new T.Mesh(formation, facets[kind]));
    pieces.forEach((g) => g.dispose());
    model.position.set(x, 0.035, z);
    model.rotation.y = i * 2.11;
    scene.add(model);
    const fracture = fitFracture(model, kind === "crystal");
    const shadow = shade(1.8, 1.55, x, z);
    return { model, shadow, fracture, marked: false };
  });
  const oreBits = {
    copper: new T.MeshStandardMaterial({
      color: 0xf09147,
      metalness: 0.35,
      roughness: 0.42,
    }),
    crystal: new T.MeshStandardMaterial({
      color: 0x71e9e2,
      metalness: 0.26,
      roughness: 0.24,
    }),
    coin: new T.MeshStandardMaterial({
      color: 0xffc74a,
      metalness: 0.48,
      roughness: 0.27,
    }),
  };
  const bitGeo = new T.IcosahedronGeometry(0.18, 0);
  const coinGeo = new T.CylinderGeometry(0.185, 0.185, 0.065, 12);
  const loadModels = Array.from({ length: cfg.capacity }, (_, i) => {
    const bit = new T.Mesh(bitGeo, oreBits.copper);
    bit.position.set(
      ((i % 2) - 0.5) * 0.29,
      0.64 + Math.floor(i / 4) * 0.19,
      -0.55 + Math.floor((i % 4) / 2) * 0.27,
    );
    truck.add(bit);
    return bit;
  });
  const flying = Array.from({ length: 14 }, () => {
    const bit = new T.Mesh<T.BufferGeometry, T.Material>(
      bitGeo,
      oreBits.copper,
    );
    scene.add(bit);
    bit.visible = false;
    return bit;
  });
  let transfers: Transfer[] = [];
  const chips: Chip[] = [];
  const chipGeo = (() => {
    let found: T.BufferGeometry | undefined;
    lib.chip.traverse((n) => {
      if (!found && n instanceof T.Mesh) found = n.geometry;
    });
    const g = found?.clone() ?? new T.IcosahedronGeometry(1, 0);
    g.center();
    g.computeBoundingSphere();
    const r = g.boundingSphere?.radius ?? 1;
    g.scale(1 / r, 1 / r, 1 / r);
    return g;
  })();
  const chipMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.64,
    metalness: 0.18,
  });
  const chipMesh = new T.InstancedMesh(chipGeo, chipMat, 96);
  chipMesh.count = 0;
  chipMesh.frustumCulled = false;
  scene.add(chipMesh);
  const dummy = new T.Object3D(),
    color = new T.Color();
  let seed = 7;
  function debris(
    x: number,
    z: number,
    kind: Mineral,
    num: number,
    normalX: number,
    normalZ: number,
    cut = false,
  ) {
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const n = fullDetail ? num : Math.max(1, Math.ceil(num * 0.5));
    for (let i = 0; i < n; i++) {
      if (chips.length >= (fullDetail ? 96 : 44)) chips.shift();
      const a = rand() * Math.PI * 2,
        v = cut ? 0.7 + rand() * 1.35 : 0.7 + rand() * 2.3;
      const flare = cut && i % 3 === 0;
      chips.push({
        age: 0,
        life: flare ? 0.15 + rand() * 0.09 : 0.33 + rand() * 0.35,
        x,
        y: 0.41,
        z,
        vx: Math.sin(a) * v + normalX * (cut ? 0.85 : 0.35),
        vy: 1.15 + rand() * 2.4,
        vz: Math.cos(a) * v + normalZ * (cut ? 0.85 : 0.35),
        size: flare
          ? 0.043
          : (cut ? 0.027 : 0.052) + rand() * (cut ? 0.04 : 0.095),
        color: flare
          ? kind === "crystal"
            ? 0xc9fff3
            : 0xffe5ad
          : kind === "crystal"
            ? i % 2
              ? 0x77e4ee
              : 0x77b6c4
            : i % 2
              ? 0xf99c51
              : 0xb77148,
      });
    }
  }
  let inputId: number | null = null,
    originX = 0,
    originY = 0,
    axis = { x: 0, z: 0 };
  let lastStatus = "",
    lastActions = "",
    impact = 0,
    wheelAngle = 0,
    drillAngle = 0,
    contactIndex = -1,
    lastParticle = 0,
    lastMotor = 0;
  let spindleSpeed = 14,
    shaftFeed = 0,
    bank = 0,
    wheelSpeed = 0,
    shake = 0,
    soldAt = -10;
  const pose = { x: m.x, z: m.z, angle: m.angle };
  const touchPoint = new T.Vector3(),
    screenPoint = new T.Vector3();
  let touchNX = 0,
    touchNZ = 0;
  function locateCut(index: number) {
    const rock = m.rocks[index];
    const bx = m.x + Math.sin(m.angle) * cfg.drillReach,
      bz = m.z + Math.cos(m.angle) * cfg.drillReach;
    let dx = bx - rock.x,
      dz = bz - rock.z;
    // Near the vein's centre, the incoming shaft determines which face is being cut.
    if (Math.hypot(dx, dz) < 0.32) {
      dx = m.x - rock.x;
      dz = m.z - rock.z;
    }
    const d = Math.max(0.001, Math.hypot(dx, dz));
    touchNX = dx / d;
    touchNZ = dz / d;
    touchPoint.set(rock.x + touchNX * 0.41, 0.4, rock.z + touchNZ * 0.41);
  }
  const receipt = document.createElement("div");
  receipt.style.cssText =
    "position:absolute;inset:0 auto auto 0;pointer-events:none;display:none;color:#ffe47a;font:bold 20px system-ui;text-shadow:0 2px 3px #163334,1px 0 #163334,-1px 0 #163334;white-space:nowrap;z-index:1";
  host.append(receipt);
  const joystick = document.createElement("div"),
    knob = document.createElement("div");
  joystick.style.cssText =
    "display:none;pointer-events:none;position:absolute;width:68px;height:68px;border-radius:50%;background:#273e4345;border:1px solid #f6e7c58f;transform:translate(-50%,-50%);z-index:2;";
  knob.style.cssText =
    "position:absolute;left:21px;top:21px;width:26px;height:26px;border-radius:50%;background:#ffe4ae99;border:1px solid #fff6d6;";
  joystick.append(knob);
  host.append(joystick);
  let messageUntil = 0;
  function say(text: string, seconds: number) {
    messageUntil = m.time + seconds;
    ui.hint(text);
  }
  function refresh() {
    const text =
      "残り " +
      Math.ceil(cfg.duration - m.time) +
      "秒　荷台 " +
      m.bag.length +
      "/" +
      cfg.capacity +
      "　手持ち " +
      m.money +
      "　売上 " +
      m.sales;
    if (text !== lastStatus) {
      ui.stat(text);
      lastStatus = text;
    }
    const availability = [
      m.power,
      m.speed,
      m.money >= upgradeCost(m, "power"),
      m.money >= upgradeCost(m, "speed"),
    ].join("-");
    if (availability === lastActions) return;
    lastActions = availability;
    ui.actions(
      (["power", "speed"] as const).map((kind) => ({
        label:
          (kind === "power" ? "刃を強化" : "速度強化") +
          " · " +
          upgradeCost(m, kind),
        disabled: m.money < upgradeCost(m, kind),
        run: () => {
          if (!purchase(m, kind)) return;
          ui.sound("upgrade");
          say(
            kind === "power"
              ? "強化完了！ 大型刃で硬い結晶へ"
              : "強化完了！ 大径車輪で素早く往復",
            2,
          );
          refresh();
        },
      })),
    );
  }
  function down(e: PointerEvent) {
    if (inputId !== null || e.button !== 0 || m.time >= cfg.duration) return;
    ui.start();
    if (!m.time) say("銅は10、結晶は35。荷台を手前の売却所へ", 3);
    inputId = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    const r = host.getBoundingClientRect();
    joystick.style.display = "block";
    joystick.style.left = originX - r.left + "px";
    joystick.style.top = originY - r.top + "px";
    knob.style.transform = "none";
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== inputId) return;
    const dx = e.clientX - originX,
      dy = e.clientY - originY,
      extent = Math.max(34, Math.hypot(dx, dy));
    axis = { x: dx / extent, z: dy / extent };
    knob.style.transform =
      "translate(" + axis.x * 21 + "px," + axis.z * 21 + "px)";
    e.preventDefault();
  }
  function cancel() {
    const prev = inputId;
    inputId = null;
    axis = { x: 0, z: 0 };
    joystick.style.display = "none";
    if (prev !== null && canvas.hasPointerCapture(prev))
      canvas.releasePointerCapture(prev);
  }
  function up(e: PointerEvent) {
    if (e.pointerId === inputId) cancel();
  }
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);
  function step(dt: number) {
    const x = m.x,
      z = m.z,
      before = m.time,
      previousAngle = m.angle;
    const events = tickMine(m, axis, dt);
    if (m.time === before) return;
    const speed = Math.hypot(x - m.x, z - m.z) / dt;
    wheelSpeed = speed * 4;
    wheelAngle += wheelSpeed * dt;
    bank = T.MathUtils.damp(
      bank,
      T.MathUtils.clamp((m.angle - previousAngle) / dt, -9, 9) *
        Math.min(speed, 1) *
        0.014,
      15,
      dt,
    );
    impact = Math.max(0, impact - dt * 3);
    contactIndex = -1;
    for (const e of events) {
      if (e.kind === "contact") {
        contactIndex = e.index;
        const r = m.rocks[e.index],
          visual = rocks[e.index];
        locateCut(e.index);
        if (!visual.marked) {
          visual.fracture.cut(touchPoint.x, touchPoint.z, r.x, r.z);
          visual.marked = true;
        }
        if (
          m.time - lastMotor >
          (m.power ? 0.29 : r.kind === "crystal" ? 0.6 : 0.45)
        ) {
          ui.sound(
            m.power
              ? "drill-metal"
              : r.kind === "crystal"
                ? "drill-stall"
                : "drill-rock",
          );
          lastMotor = m.time;
        }
        if (m.time - lastParticle > (m.power ? 0.105 : 0.16)) {
          debris(
            touchPoint.x,
            touchPoint.z,
            r.kind,
            m.power ? 5 : 3,
            touchNX,
            touchNZ,
            true,
          );
          lastParticle = m.time;
        }
      } else if (e.kind === "break") {
        const r = m.rocks[e.index];
        ui.sound(r.kind === "copper" ? "break" : "metal-break");
        locateCut(e.index);
        debris(
          touchPoint.x,
          touchPoint.z,
          r.kind,
          r.kind === "copper" ? 15 : 26,
          touchNX,
          touchNZ,
        );
        rocks[e.index].marked = false;
        transfers.push({
          kind: "mine",
          time: m.time,
          index: e.slot,
          origin: new T.Vector3(r.x, 0.36, r.z),
          mineral: r.kind,
        });
        impact = 0.45;
        if (m.bag.length === cfg.capacity)
          say("荷台が満杯！ 手前の売却所へ", 3);
      } else if (e.kind === "sale") {
        ui.sound("sell");
        // The weighbridge may settle on the same tick as a cut. Retire incoming
        // ore flights before sending those slots from the hopper to the till.
        transfers = transfers.filter((t) => t.kind !== "mine");
        soldAt = m.time;
        receipt.textContent = "＋" + e.value;
        receipt.style.display = "block";
        e.load.forEach((mineral, i) =>
          transfers.push({
            kind: "sale",
            time: m.time + i * 0.055,
            index: i,
            origin: loadModels[i].position
              .clone()
              .applyAxisAngle(new T.Vector3(0, 1, 0), m.angle)
              .add(new T.Vector3(m.x, 0.08, m.z)),
            mineral,
          }),
        );
        say(
          "売却 ＋" +
            e.value +
            "　" +
            (m.money >= 30 ? "下のボタンで車両を強化" : "次の鉱脈へ"),
          2.3,
        );
      } else if (e.kind === "end") {
        refresh();
        cancel();
        ui.end({
          win: m.sales >= m.target,
          score: m.sales,
          reason:
            "総売上 " +
            m.sales +
            " / 目標 " +
            m.target +
            "コイン。" +
            (m.bag.length
              ? "荷台の" + m.bag.length + "個は未売却。"
              : "売却所で精算した金額です。"),
        });
      }
    }
    const cutting =
      contactIndex >= 0 && m.rocks[contactIndex].readyAt <= m.time;
    const hard = cutting && m.rocks[contactIndex].kind === "crystal";
    const bite = cutting
      ? Math.pow(Math.max(0, Math.sin(m.time * (m.power ? 31 : 16))), 3)
      : 0;
    const rpmTarget = m.power
      ? cutting
        ? 19 + 4 * bite
        : 28
      : hard
        ? 2.1 + 3.5 * bite
        : cutting
          ? 8.4 + 2 * bite
          : 16;
    spindleSpeed = T.MathUtils.damp(
      spindleSpeed,
      rpmTarget,
      cutting ? 17 : 10,
      dt,
    );
    shaftFeed = T.MathUtils.damp(
      shaftFeed,
      cutting
        ? m.power
          ? 0.085 + 0.055 * bite
          : hard
            ? -0.09 + 0.035 * bite
            : -0.035 + 0.031 * bite
        : 0,
      22,
      dt,
    );
    shake = T.MathUtils.damp(
      shake,
      cutting ? (hard && !m.power ? 1 : 0.52) : 0,
      21,
      dt,
    );
    drillAngle += spindleSpeed * dt;
    for (let i = chips.length - 1; i >= 0; i--) {
      chips[i].age += dt;
      if (chips[i].age > chips[i].life) chips.splice(i, 1);
    }
    transfers = transfers.filter((t) => m.time - t.time < 0.5);
    if (messageUntil > 0 && m.time >= messageUntil) {
      messageUntil = 0;
      ui.hint("目標売上 " + m.target + "　｜　岩を掘って売却所へ");
    }
    refresh();
  }
  function draw(alpha = 0) {
    const sub = Math.min(Math.max(alpha, 0), 1) / 60;
    sampleMinePose(m, axis, sub, pose);
    const time = m.time + sub;
    truck.position.set(
      pose.x,
      0.085 + Math.sin(time * 38) * (impact * 0.048 + shake * 0.012),
      pose.z,
    );
    truck.rotation.set(
      Math.sin(time * 31) * shake * 0.014,
      pose.angle,
      -bank,
      "YXZ",
    );
    truckShade.position.set(pose.x + 0.075, 0.105, pose.z + 0.09);
    truckShade.rotation.z = pose.angle;
    if (blade) {
      blade.visible = !m.power;
      blade.rotation.z = drillAngle + spindleSpeed * sub;
      blade.position.z = shaftZ + shaftFeed;
    }
    if (bladePlus) {
      bladePlus.visible = !!m.power;
      bladePlus.rotation.z = drillAngle + spindleSpeed * sub;
      bladePlus.position.z = heavyShaftZ + shaftFeed;
    }
    wheels.forEach((w) => {
      if (w) {
        w.visible = !m.speed;
        w.rotation.x = wheelAngle + wheelSpeed * sub;
      }
    });
    wheelsPlus.forEach((w) => {
      if (w) {
        w.visible = !!m.speed;
        w.rotation.x = wheelAngle + wheelSpeed * sub;
      }
    });
    m.rocks.forEach((r, i) => {
      const { model, shadow, fracture } = rocks[i],
        available = r.readyAt <= m.time;
      model.visible = shadow.visible = available;
      fracture.show(available ? r.damage : 0);
      model.position.x =
        r.x + (i === contactIndex ? Math.sin(time * 49) * touchNX * 0.024 : 0);
      model.position.z =
        r.z + (i === contactIndex ? Math.sin(time * 49) * touchNZ * 0.024 : 0);
      const grow =
        r.readyAt === 0
          ? 1
          : Math.min(1, 0.48 + Math.max(0, m.time - r.readyAt) * 2.1);
      model.scale.setScalar(grow * (1 - 0.06 * r.damage));
      model.rotation.z = i === contactIndex ? Math.cos(time * 46) * 0.021 : 0;
    });
    loadModels.forEach((bit, i) => {
      bit.visible =
        i < m.bag.length &&
        !transfers.some(
          (t) => t.kind === "mine" && i === t.index && m.time - t.time < 0.4,
        );
      if (m.bag[i]) bit.material = oreBits[m.bag[i]];
    });
    flying.forEach((bit, i) => {
      const t = transfers[i];
      bit.visible = !!t && t.time <= m.time;
      if (!t || !bit.visible) return;
      const p = Math.min(1, (time - t.time) / 0.48);
      const dest = t.kind === "sale" ? depot.position : truck.position;
      const u = T.MathUtils.smootherstep(p, 0, 1),
        sell = t.kind === "sale";
      const local = loadModels[t.index].position,
        c = Math.cos(pose.angle),
        s = Math.sin(pose.angle);
      const dx = sell ? dest.x + 0.21 : dest.x + c * local.x + s * local.z;
      const dz = sell ? dest.z + 0.2 : dest.z - s * local.x + c * local.z;
      bit.position.set(
        T.MathUtils.lerp(t.origin.x, dx, u),
        T.MathUtils.lerp(t.origin.y, sell ? 0.34 : local.y + 0.085, u) +
          (sell ? 1.2 : 0.81) * Math.sin(p * Math.PI),
        T.MathUtils.lerp(t.origin.z, dz, u),
      );
      bit.rotation.set(0.6 + p * 3, p * 5, p * 3);
      const coin = sell && p > 0.45;
      bit.scale.setScalar(
        coin ? 1 + 0.37 * Math.sin((Math.PI * (p - 0.45)) / 0.55) : 1,
      );
      bit.geometry = coin ? coinGeo : bitGeo;
      bit.material = coin ? oreBits.coin : oreBits[t.mineral];
    });
    const receiptAge = time - soldAt;
    if (receiptAge >= 1.05) receipt.style.display = "none";
    else if (receiptAge >= 0) {
      screenPoint
        .set(depot.position.x, 1.9 + receiptAge * 0.48, depot.position.z)
        .project(camera);
      receipt.style.left = (screenPoint.x + 1) * 50 + "%";
      receipt.style.top = (1 - screenPoint.y) * 50 + "%";
      receipt.style.transform =
        "translate(-50%,-50%) scale(" +
        (1 + Math.sin(Math.min(1, receiptAge * 3.4) * Math.PI) * 0.18) +
        ")";
      receipt.style.opacity = String(Math.min(1, (1.05 - receiptAge) * 4));
    }
    chipMesh.count = chips.length;
    chips.forEach((c, i) => {
      dummy.position.set(
        c.x + c.vx * c.age,
        Math.max(0.09, c.y + c.vy * c.age - 5 * c.age * c.age),
        c.z + c.vz * c.age,
      );
      dummy.rotation.set(c.age * 7, c.age * 4, i);
      dummy.scale.setScalar(c.size * (1 - (0.6 * c.age) / c.life));
      dummy.updateMatrix();
      chipMesh.setMatrixAt(i, dummy.matrix);
      chipMesh.setColorAt(i, color.setHex(c.color));
    });
    chipMesh.instanceMatrix.needsUpdate = true;
    if (chipMesh.instanceColor) chipMesh.instanceColor.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return {
    step,
    draw,
    cancel,
    quality: quality.sample,
    reset() {
      cancel();
      m = newMine(id);
      transfers = [];
      chips.length = 0;
      impact = drillAngle = wheelAngle = lastParticle = lastMotor = 0;
      spindleSpeed = 14;
      shaftFeed = bank = wheelSpeed = shake = 0;
      soldAt = -10;
      receipt.style.display = "none";
      rocks.forEach((r) => {
        r.marked = false;
      });
      contactIndex = -1;
      seed = 7;
      messageUntil = 0;
      lastStatus = lastActions = "";
      refresh();
      ui.hint("指を倒して採掘　｜　目標売上 " + m.target);
      draw();
    },
    dispose() {
      cancel();
      resizeObserver.disconnect();
      if (probes) delete probes.mine;
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      freeYard();
      quality.dispose();
      freeTool();
      freeHeavyTool();
      shadeTex.dispose();
      shadeMat.dispose();
      shadeGeo.dispose();
      chipGeo.dispose();
      chipMat.dispose();
      chipMesh.dispose();
      bitGeo.dispose();
      coinGeo.dispose();
      rocks.forEach((r) => r.fracture.dispose());
      Object.values(oreBits).forEach((mat) => mat.dispose());
      mineralPrism.dispose();
      mineralTip.dispose();
      outcrops.forEach((g) => g.dispose());
      Object.values(facets).forEach((mat) => mat.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      joystick.remove();
      receipt.remove();
    },
  };
};
