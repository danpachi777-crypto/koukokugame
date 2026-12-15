import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Dress the two Blender tool heads in their own pivot spaces (+Z points into the seam). */
export function fitCutter(head: T.Object3D | undefined, heavy: boolean) {
  if (!head) return () => {};
  const pieces: T.BufferGeometry[] = [];
  const positions: number[] = [];
  const panels = heavy ? 36 : 28,
    flutes = heavy ? 3 : 2;
  for (let f = 0; f < flutes; f++) {
    const vertex = (t: number, outer: boolean, offset: number) => {
      const a =
        t * Math.PI * (heavy ? 2.7 : 3.1) + (2 * Math.PI * f) / flutes + offset;
      const r = (0.05 + (1 - t) * (heavy ? 0.26 : 0.18)) * (outer ? 1 : 0.72);
      return [Math.cos(a) * r, Math.sin(a) * r, -0.225 + t * 0.56];
    };
    for (let j = 0; j < panels; j++) {
      const t = j / panels,
        u = (j + 1) / panels;
      const outer = vertex(t, true, 0),
        inner = vertex(t, false, 0.29),
        next = vertex(u, true, 0),
        nextInner = vertex(u, false, 0.29);
      positions.push(
        ...outer,
        ...next,
        ...inner,
        ...inner,
        ...next,
        ...nextInner,
      );
    }
  }
  const flights = new T.BufferGeometry();
  flights.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  flights.computeVertexNormals();
  pieces.push(flights);
  // A narrow shoulder and a ring of carbide teeth are readable against the dark coupler.
  pieces.push(
    new T.TorusGeometry(heavy ? 0.255 : 0.19, 0.025, 5, 18)
      .toNonIndexed()
      .translate(0, 0, -0.2),
  );
  for (let i = 0; i < (heavy ? 8 : 5); i++) {
    const a = (i * Math.PI * 2) / (heavy ? 8 : 5),
      r = heavy ? 0.265 : 0.18;
    pieces.push(
      new T.BoxGeometry(0.087, heavy ? 0.091 : 0.065, 0.122)
        .toNonIndexed()
        .rotateZ(a)
        .translate(Math.cos(a) * r, Math.sin(a) * r, -0.163),
    );
  }
  for (const p of pieces) p.deleteAttribute("uv");
  const geo = mergeGeometries(pieces)!;
  pieces.forEach((p) => p.dispose());
  const mat = new T.MeshStandardMaterial({
    color: heavy ? 0xffb63b : 0xa9c4c4,
    metalness: 0.68,
    roughness: heavy ? 0.26 : 0.37,
    side: T.DoubleSide,
  });
  head.add(new T.Mesh(geo, mat));
  return () => {
    geo.dispose();
    mat.dispose();
  };
}

/** Build the actual cut on the surface touched by the blade. Geometry uploads only on first contact. */
export function fitFracture(model: T.Group, hard: boolean) {
  const solids: T.Mesh[] = [];
  model.traverse((node) => {
    if (node instanceof T.Mesh) solids.push(node);
  });
  const geo = new T.BufferGeometry();
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const seam = new T.Mesh(geo, mat);
  seam.frustumCulled = false;
  seam.visible = false;
  model.add(seam);
  const ray = new T.Raycaster(),
    above = new T.Vector3(),
    down = new T.Vector3(0, -1, 0);
  const edge = new T.Color(hard ? 0x8ed7c7 : 0xe0a46b),
    dark = new T.Color(0x302e32);
  let count = 0;
  function cut(x: number, z: number, rockX: number, rockZ: number) {
    const dx = x - rockX,
      dz = z - rockZ,
      len = Math.max(0.001, Math.hypot(dx, dz)),
      nx = dx / len,
      nz = dz / len;
    const positions: number[] = [],
      colors: number[] = [];
    model.updateWorldMatrix(true, true);
    function surface(depth: number, side: number) {
      above.set(
        rockX + nx * depth - nz * side,
        2.2,
        rockZ + nz * depth + nx * side,
      );
      ray.set(above, down);
      const hit = ray.intersectObjects(solids, false)[0];
      above.y = (hit?.point.y ?? 0.3) + 0.012;
      return model.worldToLocal(above.clone());
    }
    // Each branch is ordered from the point of entry. Its two lips catch different light.
    const nodes = [
      [0.43, 0.02],
      [0.33, -0.06],
      [0.22, 0.015],
      [0.11, -0.12],
      [-0.035, -0.06],
      [-0.18, -0.19],
      [-0.33, -0.12],
      [0.17, 0.15],
      [0.02, 0.22],
      [-0.12, 0.29],
      [-0.06, -0.27],
      [-0.14, -0.34],
    ];
    const edges = [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 7],
      [3, 4],
      [7, 8],
      [4, 5],
      [3, 10],
      [5, 6],
      [8, 9],
      [10, 11],
    ];
    const points = nodes.map(([depth, side]) => surface(depth, side));
    for (const [a, b] of edges) {
      const start = points[a],
        end = points[b];
      const tangent = new T.Vector3().subVectors(end, start);
      const width = (hard ? 0.034 : 0.028) * (1 - a * 0.018);
      const right = new T.Vector3(-tangent.z, 0, tangent.x)
        .normalize()
        .multiplyScalar(width);
      const at = (p: T.Vector3, amount: number) =>
        p.clone().addScaledVector(right, amount);
      const emit = (p: T.Vector3, c: T.Color) => {
        positions.push(p.x, p.y, p.z);
        colors.push(c.r, c.g, c.b);
      };
      const quad = (lo: number, hi: number, l: T.Color, h: T.Color) => {
        emit(at(start, lo), l);
        emit(at(end, lo), l);
        emit(at(start, hi), h);
        emit(at(start, hi), h);
        emit(at(end, lo), l);
        emit(at(end, hi), h);
      };
      quad(-1, 0.36, dark, dark);
      quad(0.36, 1, dark, edge);
    }
    const existing = geo.getAttribute("position");
    if (existing) {
      existing.array.set(positions);
      existing.needsUpdate = true;
    } else {
      geo.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage),
      );
      geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    }
    count = positions.length / 3;
  }
  return {
    cut,
    show(damage: number) {
      seam.visible = damage > 0.035;
      const progress = Math.min(1, damage * 1.13);
      geo.setDrawRange(
        0,
        Math.min(count, Math.ceil((progress * count) / 12) * 12),
      );
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
