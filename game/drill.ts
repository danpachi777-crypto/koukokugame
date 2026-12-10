import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mount } from "./api";
import {
  mineSettings as cfg,
  newMine,
  purchase,
  tickMine,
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
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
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
  camera.position.set(0, 17, 10.2);
  camera.lookAt(0, -0.2, 0);
  const sky = new T.HemisphereLight(0xffedc7, 0x768ea5, 2.1);
  const key = new T.DirectionalLight(0xffdcaa, 3.0);
  key.position.set(-6, 10, 5);
  const rim = new T.DirectionalLight(0xb4f1ff, 2.25);
  rim.position.set(7, 5, -4);
  scene.add(sky, key, rim);
  const freeYard = buildYard(scene);
  const resize = () => {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight),
      aspect = w / h;
    const viewWidth = Math.max(9.6, 13 * aspect);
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
  const wheelNames = ["WheelL", "WheelR", "WheelRearL", "WheelRearR"];
  const wheels = wheelNames.map((n) => truck.getObjectByName(n));
  const wheelsPlus = wheelNames.map((n) => truck.getObjectByName(n + "Plus"));
  const crackGeo = new T.BufferGeometry().setFromPoints([
    new T.Vector3(-0.34, 0.62, 0.29),
    new T.Vector3(-0.07, 0.69, 0.37),
    new T.Vector3(0.04, 0.51, 0.51),
    new T.Vector3(0.17, 0.39, 0.53),
    new T.Vector3(0.06, 0.19, 0.56),
  ]);
  const crackMat = new T.LineBasicMaterial({ color: 0x231e23 });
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
    const crack = new T.Line(crackGeo, crackMat);
    crack.position.set(x, 0, z);
    scene.add(model, crack);
    const shadow = shade(1.8, 1.55, x, z);
    return { model, shadow, crack };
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
  function debris(x: number, z: number, kind: Mineral, num: number) {
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < num; i++) {
      if (chips.length >= 96) chips.shift();
      const a = rand() * Math.PI * 2,
        v = 0.6 + rand() * 1.9;
      chips.push({
        age: 0,
        life: 0.31 + rand() * 0.36,
        x,
        y: 0.41,
        z,
        vx: Math.sin(a) * v,
        vy: 1.15 + rand() * 2.4,
        vz: Math.cos(a) * v,
        size: 0.032 + rand() * 0.09,
        color:
          kind === "crystal"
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
      before = m.time;
    const events = tickMine(m, axis, dt);
    if (m.time === before) return;
    const speed = Math.hypot(x - m.x, z - m.z) / dt;
    wheelAngle += speed * dt * 4;
    drillAngle += dt * (m.power ? 23 : 15);
    impact = Math.max(0, impact - dt * 3);
    contactIndex = -1;
    for (const e of events) {
      if (e.kind === "contact") {
        contactIndex = e.index;
        if (m.time - lastMotor > (m.power ? 0.31 : 0.51)) {
          ui.sound(m.power ? "drill-metal" : "drill-rock");
          lastMotor = m.time;
        }
        if (m.time - lastParticle > 0.13) {
          const r = m.rocks[e.index];
          debris((r.x + m.x) * 0.5, (r.z + m.z) * 0.5, r.kind, 2);
          lastParticle = m.time;
        }
      } else if (e.kind === "break") {
        const r = m.rocks[e.index];
        ui.sound(r.kind === "copper" ? "break" : "metal-break");
        debris(r.x, r.z, r.kind, r.kind === "copper" ? 14 : 24);
        transfers.push({
          kind: "mine",
          time: m.time,
          index: m.bag.length - 1,
          origin: new T.Vector3(r.x, 0.36, r.z),
          mineral: r.kind,
        });
        impact = 0.45;
        if (m.bag.length === cfg.capacity)
          say("荷台が満杯！ 手前の売却所へ", 3);
      } else if (e.kind === "sale") {
        ui.sound("sell");
        e.load.forEach((mineral, i) =>
          transfers.push({
            kind: "sale",
            time: m.time + i * 0.055,
            index: i,
            origin: new T.Vector3(m.x, 0.7, m.z),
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
  function draw() {
    truck.position.set(
      m.x,
      0.085 + Math.sin(m.time * 40) * impact * 0.047,
      m.z,
    );
    truck.rotation.y = m.angle;
    truckShade.position.set(m.x + 0.06, 0.105, m.z + 0.08);
    truckShade.rotation.z = m.angle;
    if (blade) {
      blade.visible = !m.power;
      blade.rotation.z = drillAngle;
    }
    if (bladePlus) {
      bladePlus.visible = !!m.power;
      bladePlus.rotation.z = drillAngle;
    }
    wheels.forEach((w) => {
      if (w) {
        w.visible = !m.speed;
        w.rotation.x = wheelAngle;
      }
    });
    wheelsPlus.forEach((w) => {
      if (w) {
        w.visible = !!m.speed;
        w.rotation.x = wheelAngle;
      }
    });
    m.rocks.forEach((r, i) => {
      const { model, shadow, crack } = rocks[i],
        available = r.readyAt <= m.time;
      model.visible = shadow.visible = available;
      crack.visible = available && r.damage > 0.35;
      model.position.x =
        r.x + (i === contactIndex ? Math.sin(m.time * 61) * 0.035 : 0);
      const grow =
        r.readyAt === 0
          ? 1
          : Math.min(1, 0.48 + Math.max(0, m.time - r.readyAt) * 2.1);
      model.scale.setScalar(grow * (1 - 0.11 * r.damage));
      model.rotation.z = i === contactIndex ? Math.cos(m.time * 46) * 0.025 : 0;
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
      const p = Math.min(1, (m.time - t.time) / 0.48);
      const dest = t.kind === "sale" ? depot.position : truck.position;
      bit.position.set(
        T.MathUtils.lerp(t.origin.x, dest.x, p),
        0.53 + 0.8 * Math.sin(p * Math.PI),
        T.MathUtils.lerp(t.origin.z, dest.z, p),
      );
      bit.rotation.set(0.6 + p * 3, p * 5, p * 3);
      const coin = t.kind === "sale" && p > 0.4;
      bit.geometry = coin ? coinGeo : bitGeo;
      bit.material = coin ? oreBits.coin : oreBits[t.mineral];
    });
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
    reset() {
      cancel();
      m = newMine(id);
      transfers = [];
      chips.length = 0;
      impact = drillAngle = wheelAngle = lastParticle = lastMotor = 0;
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
      shadeTex.dispose();
      shadeMat.dispose();
      shadeGeo.dispose();
      chipGeo.dispose();
      chipMat.dispose();
      chipMesh.dispose();
      bitGeo.dispose();
      coinGeo.dispose();
      crackGeo.dispose();
      crackMat.dispose();
      Object.values(oreBits).forEach((mat) => mat.dispose());
      mineralPrism.dispose();
      mineralTip.dispose();
      outcrops.forEach((g) => g.dispose());
      Object.values(facets).forEach((mat) => mat.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      joystick.remove();
    },
  };
};
