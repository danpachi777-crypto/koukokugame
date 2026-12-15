import type { Board, Point, Pose, ScrewStage } from "./puzzle-data";
import { world } from "./puzzle-data.ts";

const release = 0.1;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
type Motion = {
  kind: "swing" | "fall";
  pivot?: Point;
  travel: number;
  rebound: number;
  blocked: boolean;
  canOvershoot?: boolean;
};
export type PlateCue = { time: number; kind: string; plate: number };
export type ScrewMotion = {
  before: Board;
  after: Board;
  motions: Array<Motion | null>;
  cues: PlateCue[];
  duration: number;
};
export function trayPose(stage: ScrewStage, board: Board, i: number): Pose {
  const plate = stage.plates[i],
    pose = board.poses[i];
  // Use the released position as the resting footprint so the board enters
  // the tray beneath its own fall. All previous drops keep the same pose.
  const margin = 28 + plate.w / 2;
  const x = Math.max(margin, Math.min(360 - margin, pose.x));
  const horizontal = Math.round(pose.a / Math.PI) * Math.PI;
  return {
    x,
    y: 395 - plate.h / 2 - i * 1.4,
    a: horizontal + 0.021 * Math.sin(i + 2),
    gone: true,
  };
}
export function planScrewMotion(
  stage: ScrewStage,
  before: Board,
  after: Board,
): ScrewMotion {
  const cues: PlateCue[] = [];
  const motions = stage.plates.map((plate, i): Motion | null => {
    const p = before.poses[i],
      q = after.poses[i];
    if (p.gone) return null;
    if (q.gone) {
      const landing = trayPose(stage, after, i);
      const travel = Math.max(
        0.16,
        Math.min(0.61, Math.sqrt((2 * Math.max(4, landing.y - p.y)) / 1650)),
      );
      const rebound = plate.material === "wood" ? 0.21 : 0.135;
      cues.push({ time: release + travel, kind: plate.material, plate: i });
      cues.push({
        time: release + travel + rebound,
        kind: "settle-" + plate.material,
        plate: i,
      });
      return { kind: "fall", travel, rebound, blocked: false };
    }
    if (Math.abs(q.a - p.a) < 0.002) return null;
    const pivot = after.occupied
      .map((index) => stage.holes[index])
      .find((anchor) =>
        plate.holes.some((h) => {
          const source = world(h, p);
          return Math.hypot(source.x - anchor.x, source.y - anchor.y) < 4;
        }),
      );
    if (!pivot) return null;
    const blocked = Math.abs(q.x - pivot.x) > 1.5 || q.y < pivot.y;
    const canOvershoot =
      !blocked &&
      stage.plates.every(
        (other, j) =>
          j === i ||
          after.poses[j].gone ||
          other.z !== plate.z ||
          Math.hypot(q.x - after.poses[j].x, q.y - after.poses[j].y) >
            Math.hypot(plate.w, plate.h) * 0.56 +
              Math.hypot(other.w, other.h) * 0.5,
      );
    const travel = Math.max(
      0.15,
      Math.min(0.55, Math.sqrt(Math.abs(q.a - p.a) / 7.4)),
    );
    const rebound = blocked ? 0.13 : 0.18;
    if (blocked)
      cues.push({
        time: release + travel,
        kind: "knock-" + plate.material,
        plate: i,
      });
    return { kind: "swing", pivot, travel, rebound, blocked, canOvershoot };
  });
  return {
    before,
    after,
    motions,
    cues: cues.sort((a, b) => a.time - b.time),
    duration: Math.max(
      0.3,
      ...motions.map((m) => (m ? release + m.travel + m.rebound + 0.05 : 0)),
    ),
  };
}
export function visualPlatePose(
  stage: ScrewStage,
  plan: ScrewMotion,
  i: number,
  time: number,
): Pose {
  const m = plan.motions[i],
    p = plan.before.poses[i],
    q = plan.after.poses[i];
  if (!m) return q;
  const progress = clamp((time - release) / m.travel);
  const afterContact = clamp((time - release - m.travel) / m.rebound);
  const arc = 4 * afterContact * (1 - afterContact);
  if (m.kind === "fall") {
    const end = trayPose(stage, plan.after, i);
    const eased = progress * progress;
    return {
      x: mix(p.x, end.x, eased),
      y:
        mix(p.y, end.y, eased) -
        arc * (stage.plates[i].material === "wood" ? 9.5 : 3.8),
      a:
        mix(p.a, end.a, eased) +
        arc * (stage.plates[i].material === "wood" ? 0.04 : 0.012),
      gone: false,
    };
  }
  const pivot = m.pivot!;
  const delta = q.a - p.a;
  // Torque accelerates the board into first contact. A blocked plate rebounds
  // backwards along its free arc, so its corner never penetrates the stop.
  const overshoot = m.canOvershoot ? 1 : -1;
  const turn =
    delta * (1 - Math.cos((progress * Math.PI) / 2)) +
    overshoot * Math.sign(delta) * Math.min(Math.abs(delta) * 0.05, 0.06) * arc;
  const dx = p.x - pivot.x,
    dy = p.y - pivot.y;
  return {
    x: pivot.x + dx * Math.cos(turn) - dy * Math.sin(turn),
    y: pivot.y + dx * Math.sin(turn) + dy * Math.cos(turn),
    a: p.a + turn,
    gone: false,
  };
}
