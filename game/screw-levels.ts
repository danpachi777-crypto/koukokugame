import type { Point, ScrewStage } from "./puzzle-data";

/** One row per blueprint. Each string is a depth layer, listed from back to
 * front. A1-C1 denotes a bar with a screw at either end. A single cell is
 * a short plate fixed at its centre. Joined endpoints share a single screw.
 * Letters run left to right. The zero row is reserved for parking. */
interface Blueprint {
  layers: string[];
  parking: string;
}
const board = (parking: string, ...layers: string[]): Blueprint => ({ parking, layers });

const blueprints: Blueprint[] = [
  board("B0 E0", "A3 C3", "A1-C1"),                       // 04 hanging fork
  board("C0", "C1 D3", "B1-D1"),                          // 05 one free socket
  board("B0 E0", "C3 E3", "A1-C2 C2-E1"),                // 06 shared hinge
  board("C0", "C2 B3", "A2-C1 C1-E2"),                   // 07 inverted chevron
  board("B0", "B2 D3", "A2-C2 C2-D1"),                   // 08 hidden left pin
  board("D0", "C2 D2", "B1-B3", "B2-E2"),               // 09 crossed rails
  board("C0 E0", "B2-D2", "A2-C2 D1-D3"),                // 10 offset joint
  board("B0", "B1-C2 D2-E3", "A2-C2 C2-E2"),             // 11 stepped latch
  board("D0", "B2-D2 B3-D3", "B1-B3 D1-D3"),             // 12 square frame
  board("B0", "C2 D3", "A1-C3 C3-E2", "B2-D2"),          // 13 tied V
  board("D0", "B2 D2", "A1-C3 C3-E1", "A2-C2"),          // 14 concealed supports
  board("C0", "B2-B3 D2-D3", "A2-C2 C2-E2"),             // 15 twin shutters
  board("C0", "B2-D2 C3", "A2-C2 C2-E2", "B1-D3"),       // 16 diagonal brace
  board("E0", "B3 D3", "A1-C3 C3-E1", "B2-D2 D2-E3"),    // 17 dovetail
  board("D0", "B2-D2 B3-D3", "A1-C3 C3-E2", "B1-B3"),    // 18 sloping frame
  board("A0", "B2-B3 D2-D3", "A1-C3 C3-E1", "B2-D2 A2"), // 19 double diagonal
  board("B0", "B2-B3 D2-D3", "A1-C3 C3-E1", "B1-D1"),    // 20 pinned roof
  board("C0", "B2-B3 D2-D3", "A2-C2 C2-E2", "B1-D1"),    // 21 double lock
  board("B0", "A3-C3 C3-E3", "B1-B3 D1-D3", "A2-C2"),    // 22 ladder
  board("C0", "A2-B3 D3-E2", "B1-B3 D1-D3", "A1-C1 C1-E1"), // 23 arch
  board("E0", "B2-D2 A3-C3", "A2-C2 C2-E2", "D1-D3 C1"), // 24 bridge deck
  board("E0", "B2-B3 C2-C3 D2-D3", "A2-C2 C2-E2", "A1-C1"), // 25 three shutters
  board("A0", "A3-C3 C3-E3", "B1-B3 C1-C3 D1-D3", "C2-E2"), // 26 gantry
  board("C0", "B2-B3 D2-D3 A3", "A1-C3 C3-E1", "A2-C2 C2-E2"), // 27 double truss
  board("D0", "B2-D2 B3-D3 C1", "A2-C2 C2-E2", "A1-C3 C3-E1"), // 28 keel
  board("B0", "B2-B3 C2-C3 D2-D3", "A3-C3 C3-E3", "A1-C1 C1-E1"), // 29 clamped grate
  board("C0", "B2-B3 C2-C3 D2-D3", "A1-C3 C3-E1", "A2-C2 C2-E2", "B1-D1"), // 30 master lock
];

function cell(name: string): Point {
  return { x: 60 + (name.charCodeAt(0) - 65) * 60, y: 58 + Number(name.slice(1)) * 53 };
}

function makeStage(blueprint: Blueprint): ScrewStage {
  const holes = new Map<string, Point>();
  const plates: ScrewStage["plates"] = [];
  blueprint.layers.forEach((layer, z) => {
    const mounted = new Map<number, Set<string>>();
    for (const segment of layer.split(" ")) {
      const [from, to = from] = segment.split("-");
      const a = cell(from), b = cell(to);
      holes.set(from, a);
      holes.set(to, b);
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      // Two plates sharing a bolt sit on opposite sides of a washer. Giving
      // them the same depth would make the hinge collide with itself.
      let depth = z * 10;
      while (mounted.get(depth)?.has(from) || mounted.get(depth)?.has(to)) depth++;
      const joints = mounted.get(depth) ?? new Set<string>();
      joints.add(from);
      joints.add(to);
      mounted.set(depth, joints);
      plates.push({
        at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        w: span ? span + 31 : 62,
        h: 32,
        holes: span ? [{ x: -span / 2, y: 0 }, { x: span / 2, y: 0 }] : [{ x: 0, y: 0 }],
        z: depth,
        material: (z + plates.length) % 2 ? "wood" : "metal",
      });
    }
  });
  const occupied = Array.from(holes.keys(), (_, i) => i);
  for (const parking of blueprint.parking.split(" ")) holes.set(parking, cell(parking));
  // A pocket beneath a long rail becomes a legal parking spot once that
  // rail swings clear. Omit already occupied centres and crowded neighbours.
  for (const plate of [...plates].reverse()) {
    if (plate.w < 108) continue;
    const { x, y } = plate.at;
    if ([...holes.values()].every((h) => Math.hypot(h.x - x, h.y - y) >= 29))
      holes.set(`pocket-${x}-${y}`, { x, y });
  }
  return { holes: [...holes.values()], occupied, plates };
}

export const advancedScrewStages: Record<string, ScrewStage> = Object.fromEntries(
  blueprints.map((blueprint, i) => ["S" + String(i + 4).padStart(2, "0"), makeStage(blueprint)]),
);
