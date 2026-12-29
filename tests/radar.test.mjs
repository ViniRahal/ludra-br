// node tests/radar.test.mjs: the Bingo radar. The plan covers the 36 tiles,
// the board turns world positions into tiles, the explosions count in rounds,
// and the route says where to go next.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["data.js", "radarlogic.js"]) vm.runInContext(readFileSync(new URL(`../ui/${f}`, import.meta.url), "utf8"), ctx);
const R = ctx.window.LudraRadar;
const cfg = ctx.window.LUDRA_BR.bingo;

// The cata-vento walks every tile, each route along a line.
assert.equal(R.planCovers(), 36);
for (const [m, route] of Object.entries(R.PLAN)) {
  for (let i = 1; i < route.length; i++) {
    const a = R.parseTile(route[i - 1]), b = R.parseTile(route[i]);
    assert.equal(Math.abs(a.r - b.r) + Math.abs(a.c - b.c), 1, `marker ${m} steps one tile`);
  }
}

// A board 6 tiles of 4 units, centered on (1000, 2000).
const board = { cx: 1000, cy: 2000, tile: 4 };
assert.equal(R.tileAt(board, 1000 - 11, 2000 - 11), "A1");
assert.equal(R.tileAt(board, 1000 + 11, 2000 + 11), "F6");
assert.equal(R.tileAt(board, 1001, 1999), "C4");
assert.equal(R.tileAt(board, 1100, 2000), null, "off the board");
assert.equal(R.tileAt({ ...board, rot: 180 }, 1000 - 11, 2000 - 11), "F6", "turned half way");

// A Bingo: players on their start tiles, two rounds of explosions.
const at0 = 1e6;
const centre = (t) => {
  const p = R.parseTile(t);
  return { x: 1000 + (p.c - 2.5) * 4, y: 2000 + (p.r - 2.5) * 4 };
};
const radar = R.createRadar(cfg);
radar.start(at0, "BINGO 1", 1803010);
let id = 100;
for (const [m, route] of Object.entries(R.PLAN)) radar.onPos({ entity: id++, ...centre(route[0]), name: `P${m}`, me: m === "3" }, at0 + 500);
assert.equal(radar.onAim({ skill: 1803010, x: 0, y: 0 }, at0 + 600), false, "the Bingo's own cast is no explosion");
for (const round of [0, 1]) {
  for (const route of Object.values(R.PLAN)) radar.onAim({ skill: 1803999, ...centre(route[round]) }, at0 + 4000 + round * 5000);
}
let v = radar.view(at0 + 10_000, 3);
assert.equal(v.rounds, 2);
assert.equal(v.burned.A5, 1);
assert.equal(v.burned.B5, 2);
assert.equal(v.burned.C4, 2);
assert.equal(v.goTo, "VÁ PARA C5");
assert.equal(v.role, "DPS · PT1");
assert.ok(v.board.guessed, "placed from the records");
assert.equal(radar.view(at0 + 4500, 3).players.find((p) => p.me).tile, "A5");
assert.equal(v.players.length, 0, "a position older than 5 s is gone");

// The safe tile from an effect, once data.js knows its id.
const radar2 = R.createRadar({ ...cfg, board, safe: { npc: [], effect: [777] } });
radar2.start(at0, "BINGO 2");
radar2.onEffect({ abnormal: 777, ...centre("D2") }, at0 + 9000);
v = radar2.view(at0 + 9500, 1);
assert.equal(v.safe, "D2");
assert.equal(v.goTo, "AZUL EM D2");

// No marker chosen: no route, still the board.
v = radar2.view(at0 + 9500, 0);
assert.equal(v.route.length, 0);
assert.equal(R.demoView(3).route[0], "A5");
console.log("radar ok");
