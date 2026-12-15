import {
  advancedMines,
  type MineLayout,
  type Mineral,
} from "./drill-levels.ts";
export type { Mineral } from "./drill-levels.ts";
export type Upgrade = "power" | "speed";

export const mineSettings = {
  duration: 45,
  capacity: 6,
  saleRadius: 1.18,
  drillReach: 0.87,
  collisionRadius: 0.8,
  cutterClearance: 0.63,
  contactRadius: 0.69,
  speed: 1.85,
  respawn: 9,
  station: { x: 0, z: 4.15 },
  bounds: { x: 3.35, z: 5.15 },
  ore: {
    copper: { seconds: 1.3, value: 10 },
    crystal: { seconds: 2.8, value: 35 },
  },
};

export const mineLayouts: Record<string, MineLayout> = {
  ...advancedMines,
  D01: {
    target: 30,
    deposits: [
      [0, 1.8, "copper"],
      [0, 0.35, "copper"],
      [0, -1.1, "copper"],
      [-2.45, -2.6, "crystal"],
      [0.05, -3.75, "crystal"],
      [2.3, -2.65, "crystal"],
    ],
  },
  D02: {
    target: 50,
    deposits: [
      [-0.55, 1.85, "copper"],
      [-1.85, 1.35, "copper"],
      [-2.6, 0.2, "copper"],
      [2.05, 0.95, "copper"],
      [2.55, -0.5, "copper"],
      [2.6, -2, "copper"],
      [-1.5, -3.65, "crystal"],
      [0, -3.4, "crystal"],
      [1.45, -3.85, "crystal"],
    ],
  },
  D03: {
    target: 70,
    deposits: [
      [-1.25, 1.9, "copper"],
      [-2.4, 1.55, "copper"],
      [-2.45, 0.15, "copper"],
      [1.15, 1.55, "copper"],
      [2.45, 1.2, "copper"],
      [2.5, -0.25, "copper"],
      [-1.65, -3.4, "crystal"],
      [-0.3, -4.1, "crystal"],
      [1.15, -3.8, "crystal"],
      [2.4, -3.1, "crystal"],
    ],
  },
};

export function newMine(id: string) {
  const layout = mineLayouts[id];
  return {
    x: mineSettings.station.x,
    z: mineSettings.station.z,
    angle: Math.PI,
    time: 0,
    money: 0,
    sales: 0,
    power: 0,
    speed: 0,
    bag: [] as Mineral[],
    target: layout.target,
    rocks: layout.deposits.map(([x, z, kind]) => ({
      x,
      z,
      kind,
      damage: 0,
      readyAt: 0,
    })),
  };
}
export type Mine = ReturnType<typeof newMine>;
export type MineEvent =
  | { kind: "contact"; index: number }
  | { kind: "break"; index: number; slot: number }
  | { kind: "sale"; value: number; load: Mineral[] }
  | { kind: "end" };

export function upgradeCost(mine: Mine, kind: Upgrade) {
  return 30 * (1 + mine[kind]);
}
export function purchase(mine: Mine, kind: Upgrade) {
  const cost = upgradeCost(mine, kind);
  if (mine.time >= mineSettings.duration || mine.money < cost) return false;
  mine.money -= cost;
  mine[kind]++;
  return true;
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

export type MinePose = Pick<Mine, "x" | "z" | "angle">;

// Both fixed-step motion and subframe rendering follow this collision-tested sweep.
export function sampleMinePose(
  m: Mine,
  axis: { x: number; z: number },
  dt: number,
  pose: MinePose,
  atTime = m.time,
) {
  const s = mineSettings;
  pose.x = m.x;
  pose.z = m.z;
  pose.angle = m.angle;
  const len = Math.hypot(axis.x, axis.z);
  if (len > 0.01) {
    const heading = Math.atan2(axis.x, axis.z);
    const diff = Math.atan2(
      Math.sin(heading - m.angle),
      Math.cos(heading - m.angle),
    );
    pose.angle = m.angle + clamp(diff, -dt * 9, dt * 9);
    const speed = (s.speed * (1 + m.speed * 0.33) * dt) / Math.max(1, len);
    let x = clamp(m.x + speed * axis.x, -s.bounds.x, s.bounds.x);
    let z = clamp(m.z + speed * axis.z, -s.bounds.z, s.bounds.z);
    for (const rock of m.rocks) {
      if (rock.readyAt > atTime) continue;
      const dx = x - rock.x,
        dz = z - rock.z,
        dist = Math.hypot(dx, dz);
      if (dist === 0 || dist >= s.collisionRadius + s.cutterClearance) continue;
      // The nose engages first. The side clearance still allows returning past a vein.
      const facing = Math.max(
        0,
        -(dx * Math.sin(pose.angle) + dz * Math.cos(pose.angle)) / dist,
      );
      const clearance = rock.kind === "crystal" ? s.cutterClearance : 0.25;
      const nose = s.collisionRadius + clearance * facing ** 3;
      const oldDistance = Math.hypot(m.x - rock.x, m.z - rock.z);
      const limit = Math.max(s.collisionRadius, Math.min(nose, oldDistance));
      if (dist < limit) {
        x = rock.x + (dx * limit) / dist;
        z = rock.z + (dz * limit) / dist;
      }
    }
    pose.x = clamp(x, -s.bounds.x, s.bounds.x);
    pose.z = clamp(z, -s.bounds.z, s.bounds.z);
  }
}

export function tickMine(
  m: Mine,
  axis: { x: number; z: number },
  dt: number,
): MineEvent[] {
  const s = mineSettings;
  const events: MineEvent[] = [];
  if (m.time >= s.duration) return events;
  dt = Math.min(dt, s.duration - m.time);
  m.time = Math.min(s.duration, m.time + dt);
  sampleMinePose(m, axis, dt, m);
  const bladeX = m.x + s.drillReach * Math.sin(m.angle);
  const bladeZ = m.z + s.drillReach * Math.cos(m.angle);
  m.rocks.forEach((rock, index) => {
    if (m.bag.length >= s.capacity || rock.readyAt > m.time) return;
    if (Math.hypot(bladeX - rock.x, bladeZ - rock.z) > s.contactRadius) return;
    events.push({ kind: "contact", index });
    rock.damage += (dt * (1 + m.power * 0.8)) / s.ore[rock.kind].seconds;
    if (rock.damage + 1e-9 < 1) return;
    m.bag.push(rock.kind);
    rock.damage = 0;
    rock.readyAt = m.time + s.respawn;
    events.push({ kind: "break", index, slot: m.bag.length - 1 });
  });
  if (
    m.bag.length &&
    Math.hypot(m.x - s.station.x, m.z - s.station.z) <= s.saleRadius
  ) {
    const load = m.bag.splice(0);
    const value = load.reduce((sum, type) => sum + s.ore[type].value, 0);
    m.sales += value;
    m.money += value;
    events.push({ kind: "sale", value, load });
  }
  if (m.time >= s.duration) events.push({ kind: "end" });
  return events;
}
