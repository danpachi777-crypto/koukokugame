import * as T from "three";

// Fixed quarry scenery uses one draw call per material. X and Z follow the joystick axes.
export function buildYard(scene: T.Scene) {
  const batches = new Map<string, T.Matrix4[]>();
  const stamp = new T.Object3D();
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rotation = 0,
  ) {
    stamp.position.set(x, y, z);
    stamp.scale.set(w, h, d);
    stamp.rotation.set(0, rotation, 0);
    stamp.updateMatrix();
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color)!.push(stamp.matrix.clone());
  }
  // Cutaway through the shale, the copper seam and the reinforced base.
  block(0, -0.84, 0, 8.8, 0.32, 12.95, "#233a45");
  block(0, -0.61, 0, 8.67, 0.27, 12.83, "#6a4c43");
  block(0, -0.46, 0, 8.68, 0.065, 12.84, "#d99857");
  block(0, -0.25, 0, 8.62, 0.42, 12.78, "#826952");
  block(0, -0.035, 0, 8.53, 0.075, 12.7, "#ad9071");
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // A baked survey of the cut rock keeps the strata continuous across a single floor draw.
  const earth = document.createElement("canvas");
  earth.width = 512;
  earth.height = 768;
  const ec = earth.getContext("2d")!;
  const soil = ec.createLinearGradient(0, 0, 440, 740);
  soil.addColorStop(0, "#716153");
  soil.addColorStop(0.57, "#947959");
  soil.addColorStop(1, "#746956");
  ec.fillStyle = soil;
  ec.fillRect(0, 0, 512, 768);
  for (let j = 0; j < 6; j++) {
    const x = j % 2 ? 510 : 2,
      y = j * 172 - 66;
    const stain = ec.createRadialGradient(x, y, 10, x, y, 150);
    stain.addColorStop(0, "#4f555651");
    stain.addColorStop(1, "#9e907a00");
    ec.fillStyle = stain;
    ec.fillRect(x - 150, y - 150, 300, 300);
    for (let k = 0; k < 5; k++) {
      ec.beginPath();
      for (let t = -32; t <= 550; t += 5) {
        const yy =
          y +
          k * 6 +
          Math.sin(t / 90 + j) * 22 +
          Math.sin(t / 39 + j + k * 0.11) * 9 +
          t * (j % 2 ? 0.05 : -0.12);
        if (t === -32) ec.moveTo(t, yy);
        else ec.lineTo(t, yy);
      }
      ec.lineWidth = k === 2 ? 3 : 1;
      ec.strokeStyle = k % 2 ? "#dfbd8730" : "#493d342b";
      ec.stroke();
    }
  }
  for (let i = 0; i < 8500; i++) {
    ec.fillStyle = i % 3 ? "rgba(39,34,31,.09)" : "rgba(230,211,164,.15)";
    ec.fillRect(rand() * 512, rand() * 768, 1 + rand() * 2, 1 + rand() * 1.3);
  }
  const dirtTex = new T.CanvasTexture(earth);
  dirtTex.colorSpace = T.SRGBColorSpace;
  const dirtMat = new T.MeshStandardMaterial({ map: dirtTex, roughness: 0.95 });
  const dirtGeo = new T.PlaneGeometry(8.52, 12.69);
  const dirt = new T.Mesh(dirtGeo, dirtMat);
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.y = 0.009;
  scene.add(dirt);
  const grit = ["#8b7562", "#a98d71", "#7a6d5e"];
  for (let i = 0; i < 155; i++) {
    const x = (rand() - 0.5) * 8.15,
      z = (rand() - 0.5) * 12.25;
    block(
      x,
      0.008,
      z,
      0.045 + rand() * 0.12,
      0.016,
      0.027 + rand() * 0.045,
      grit[i % grit.length],
      rand() * 3,
    );
  }
  for (const edge of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const z = -5.79 + j * 1.59;
      block(edge * 4.15, 0.08, z, 0.18, 0.16, 1.47, "#49545a");
      block(edge * 4.15, 0.18, z, 0.22, 0.055, 0.55, "#d2a255");
    }
    for (let j = 0; j < 5; j++) {
      const x = edge * (2 + j * 0.45),
        z = -5.87 + rand() * 0.29;
      const h = 0.26 + rand() * 0.35;
      block(x, h / 2, z, 0.49, h, 0.42, "#7b6e63", rand() * 0.2);
      block(x, h + 0.025, z, 0.45, 0.07, 0.39, "#9b8e7a", rand() * 0.2);
    }
  }
  // Return pad, runway lamps, striped threshold and raised edge.
  block(0, 0.012, 4.15, 2.58, 0.076, 2.2, "#475e63");
  block(0, 0.064, 4.15, 2.2, 0.03, 1.89, "#718885");
  for (const sign of [-1, 1]) {
    block(sign * 1.2, 0.08, 4.15, 0.09, 0.035, 2.0, "#baf7d8");
    block(sign * 0.49, 0.092, 4.48, 0.57, 0.014, 0.115, "#d5e7ca", sign * -0.5);
    block(sign * 0.49, 0.092, 4.07, 0.57, 0.014, 0.115, "#d5e7ca", sign * -0.5);
  }
  for (let j = 0; j < 9; j++)
    block(
      -0.99 + j * 0.249,
      0.069,
      3.09,
      0.135,
      0.018,
      0.1,
      j % 2 ? "#263d46" : "#edb75f",
    );
  // Mine rail on the far face.
  for (let j = 0; j < 8; j++)
    block(-3.4 + j * 0.98, 0.05, -5.92, 0.13, 0.09, 0.53, "#675043");
  for (const z of [-6.08, -5.78])
    block(0, 0.124, z, 7.35, 0.08, 0.07, "#809296");
  for (const side of [-1, 1]) {
    // Exposed strata run along the back of the quarry, leaving a gap for the tracks.
    for (let j = 0; j < 5; j++) {
      const x = side * (1.0 + j * 0.62),
        h = 0.34 + 0.33 * Math.sin(j * 0.75);
      block(x, h / 2, -6.04, 0.72, h, 0.55, "#6c615c");
      block(x, h + 0.05, -6.06, 0.69, 0.1, 0.51, "#bd956b");
      block(x, h + 0.18, -6.1, 0.65, 0.2, 0.42, "#917b68");
    }
    block(side * 0.69, 0.52, -6.04, 0.16, 1.08, 0.22, "#4b5352");
    block(side * 0.69, 0.55, -5.9, 0.07, 0.87, 0.035, "#c6a178");
    block(side * 0.69, 1.01, -5.89, 0.18, 0.17, 0.08, "#ffd386");
  }
  block(0, 1.13, -6.05, 1.71, 0.2, 0.26, "#505856");
  for (let j = 0; j < 8; j++)
    block(
      -0.71 + j * 0.2,
      1.13,
      -5.9,
      0.1,
      0.12,
      0.02,
      j % 2 ? "#e5b771" : "#5d5545",
    );
  const geometry = new T.BoxGeometry(1, 1, 1);
  const materials: T.Material[] = [];
  const instanced: T.InstancedMesh[] = [];
  for (const [color, matrices] of batches) {
    const material = new T.MeshStandardMaterial({
      color,
      roughness: 0.78,
      metalness: 0.09,
    });
    materials.push(material);
    const mesh = new T.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    scene.add(mesh);
    instanced.push(mesh);
  }
  // Canvas lettering stays an actual sign in the scene.
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 150;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#254548";
  ctx.fillRect(0, 0, 640, 150);
  ctx.strokeStyle = "#dbad65";
  ctx.lineWidth = 9;
  ctx.strokeRect(8, 8, 624, 134);
  ctx.fillStyle = "#fff0bb";
  ctx.font = "bold 78px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("売 却 所", 320, 103);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const signGeo = new T.PlaneGeometry(1.9, 0.49);
  const signMat = new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide });
  const sign = new T.Mesh(signGeo, signMat);
  sign.position.set(-2.58, 1.35, 4.63);
  sign.rotation.x = -0.3;
  scene.add(sign);
  return () => {
    dirtMat.dispose();
    dirtTex.dispose();
    dirtGeo.dispose();
    instanced.forEach((mesh) => mesh.dispose());
    geometry.dispose();
    materials.forEach((m) => m.dispose());
    signGeo.dispose();
    signMat.dispose();
    texture.dispose();
  };
}
