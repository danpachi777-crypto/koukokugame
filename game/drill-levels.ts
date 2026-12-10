// Map rows run from the weighbridge to the back wall. C = copper, X = crystal.
export type Mineral = "copper" | "crystal";
export type Deposit = [number, number, Mineral];
export interface MineLayout {
  target: number;
  deposits: Deposit[];
}
interface Blueprint {
  target: number;
  rows: string[];
}
const plan = (target: number, ...rows: string[]): Blueprint => ({
  target,
  rows,
});
const blueprints = [
  // Read a fork, choose a side, then return with the first valuable load.
  plan(75, ".C.C.", "C...C", "C.C.C", ".X.X.", "....."),
  plan(80, "...C.", "..C.C", ".C..C", ".X.X.", "..X.."),
  plan(85, ".C...", "C..C.", ".X..C", "...X.", ".C..X"),
  plan(95, "C...C", ".C.C.", ".X..C", "...X.", "C.X.."),
  plan(100, "C...C", "C...C", "XC.CX", "..C..", "..X.."),
  // A full copper cart earns 60. Work an outside seam or cross a broken front.
  plan(110, "C.C..", ".C..C", "C...X", "C..X.", ".X..X"),
  plan(120, "..C.C", ".C..C", "XCC.C", "X...C", ".X.X."),
  plan(130, ".CC..", "C...C", ".C..X", "X..X.", "..X.."),
  plan(140, "...C.", "C.C.C", "X.C..", ".X.C.", "...XX"),
  plan(150, "C..C.", ".C..C", "..C..", "XX.CX", "...X."),
  // Separate the initial upgrade from the high-value second trip.
  plan(160, "C..C.", ".CC..", "...X.", "X.X.C", ".X..X"),
  plan(175, "....C", ".C.C.", "..C.X", ".C.X.", "XX..C"),
  plan(190, "C...C", "..C..", "X.C.C", ".X..X", "X..X."),
  plan(205, ".C.C.", "C.C.C", "...C.", "XX.XX", "..X.."),
  plan(220, ".C..C", "C..C.", ".C.X.", "X...X", ".XX.."),
  plan(235, "...CC", "C...C", "X.C.X", "C...C", ".XXX."),
  // A profitable load often includes crystal from more than one branch.
  plan(250, "C..C.", ".C.C.", "C.C..", ".X..X", "XX.X."),
  plan(265, "C....", "C.C.C", "X...C", "X.C.X", ".X.XX"),
  plan(280, "....C", ".C..C", ".CC.X", "XX.C.", ".X.XX"),
  plan(295, ".CC..", "C...C", "X.C.X", "..X..", "XX.XX"),
  plan(310, "C...C", "C.C..", ".C..X", "X..X.", "XX..X"),
  // The back rows pay best. A late unsold load never counts.
  plan(325, ".C.C.", "CC.C.", "X...X", "..C..", "XX.XX"),
  plan(340, "C....", ".C.CC", ".XC..", "X..XX", ".XX.."),
  plan(355, "C.C.C", "...C.", ".C.X.", "X.X.X", "XX.XX"),
  plan(370, "...CC", "C.C..", "C..CX", "X.X.X", "XX.X."),
  plan(385, ".C.C.", "C...C", "X.C.X", ".X.X.", "XX.XX"),
  plan(400, "C...C", ".C.C.", "X.C.C", "X..XX", ".XXX."),
];

export const advancedMines: Record<string, MineLayout> = Object.fromEntries(
  blueprints.map(({ target, rows }, index) => {
    const deposits: Deposit[] = [];
    rows.forEach((row, depth) => {
      for (let column = 0; column < row.length; column++) {
        const cell = row[column];
        if (cell !== ".")
          deposits.push([
            (column - 2) * 1.45,
            1.95 - depth * 1.56,
            cell === "C" ? "copper" : "crystal",
          ]);
      }
    });
    return ["D" + String(index + 4).padStart(2, "0"), { target, deposits }];
  }),
);
