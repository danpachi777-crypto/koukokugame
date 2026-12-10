import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { newBoard, moveScrew, screwStages, visible, world } from "../game/puzzle-data.ts";
import { screwLevelNames } from "../game/screw-names.ts";

const routes = JSON.parse(await readFile(new URL("./screw-solutions.json", import.meta.url), "utf8"));
assert.equal(screwLevelNames.length, 27);
assert.equal(Object.keys(screwStages).length, 30);
assert.equal(Object.keys(routes).length, 27);
const layouts = new Set();
let previousMinimum = 4; // S03 exhaustive optimum.
for(let level = 4; level <= 30; level++) {
  const id = "S" + String(level).padStart(2,"0");
  const stage = screwStages[id], path = routes[id];
  const fingerprint = JSON.stringify(stage);
  assert.ok(!layouts.has(fingerprint), id+" repeats a board");
  layouts.add(fingerprint);
  // A screw which initially pins a plate must be moved at least once:
  // until that move, the plate always remains attached at the same world point.
  const original = newBoard(stage);
  for (const index of original.occupied) {
    const anchor = stage.holes[index];
    assert.ok(stage.plates.some((plate,i)=>plate.holes.some(h=>{
      const p = world(h,original.poses[i]);
      return Math.hypot(p.x-anchor.x,p.y-anchor.y) < 4;
    })),id+" has an unsupported initial screw");
  }
  assert.equal(path.length, original.occupied.length, id+" route must meet lower bound");
  assert.ok(path.length >= previousMinimum, id+" decreasing minimum length");
  previousMinimum = path.length;
  let board = original;
  for (const [from,to] of path) {
    assert.ok(visible(stage,board,from) && visible(stage,board,to),id+" occluded input");
    const next = moveScrew(stage,board,from,to);
    assert.ok(next,id+" rejected move "+from+"→"+to);
    board = next;
  }
  assert.ok(board.poses.every(p=>p.gone),id+" unfinished");
  assert.deepEqual(original,newBoard(stage),id+" reset");
  console.log(id+": "+stage.plates.length+" plates, "+path.length+" minimum moves");
}

// A realistic wrong parking choice. At move five the apparently reusable
// socket at index 3 refastens the hanging rail. This screw must move again.
const grate = screwStages.S29;
let partlyOpen = newBoard(grate);
for (const [from,to] of routes.S29.slice(0,4))
  partlyOpen = moveScrew(grate,partlyOpen,from,to);
const refastened = moveScrew(grate,partlyOpen,2,3);
assert.ok(refastened);
assert.ok(refastened.poses.some((pose,index) => !pose.gone &&
  grate.plates[index].holes.some(h => {
    const anchor = world(h,pose);
    return Math.hypot(anchor.x-grate.holes[3].x,anchor.y-grate.holes[3].y)<4;
  })));
