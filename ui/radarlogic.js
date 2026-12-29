// The Bingo radar's rules, with no window and no Tauri: the board (6 x 6,
// rows A-F, columns 1-6), the group's route for each marker (the "cata-vento"
// with markers 1-10 on the start tiles), and what the game's records say
// during a Bingo: where each explosion landed, where each player is, which
// tile is the safe one once the game shows it.
//
// The game's coordinates are not tied to the board yet (no capture of a Bingo
// has been read): the board is placed from data.js's `bingo.board` when it has
// one, and until then from the records themselves (the players stand on the
// edge tiles at the start; two explosions side by side are one tile apart).
(function (root) {
  const ROWS = "ABCDEF";
  const N = 6;

  // The cata-vento (the group's board, 03/12): four pairs walk 4 tiles each
  // round the edge, the clerics' pair 2 tiles in the middle. Marker = player.
  // PT1: 1 DPS, 2 TANK, 3 DPS, 4 DPS, 5 CLERIC. PT2: 6 DPS, 7 DPS, 8 TANK, 9 DPS, 10 CLERIC.
  const PLAN = {
    1: ["A1", "A2", "A3", "A4"],
    2: ["B1", "B2", "B3", "B4"],
    3: ["A5", "B5", "C5", "D5"],
    4: ["A6", "B6", "C6", "D6"],
    5: ["C3", "C4"],
    6: ["F1", "E1", "D1", "C1"],
    7: ["F2", "E2", "D2", "C2"],
    8: ["E6", "E5", "E4", "E3"],
    9: ["F6", "F5", "F4", "F3"],
    10: ["D3", "D4"],
  };
  const ROLE = { 1: "DPS · PT1", 2: "TANK · PT1", 3: "DPS · PT1", 4: "DPS · PT1", 5: "CLERIC · PT1", 6: "DPS · PT2", 7: "DPS · PT2", 8: "TANK · PT2", 9: "DPS · PT2", 10: "CLERIC · PT2" };

  const tileName = (r, c) => `${ROWS[r]}${c + 1}`;
  const parseTile = (t) => {
    const m = /^([A-F])([1-6])$/.exec(String(t || "").toUpperCase());
    return m ? { r: ROWS.indexOf(m[1]), c: Number(m[2]) - 1 } : null;
  };
  // Every one of the 36 tiles, walked by someone: the plan has no hole.
  const planCovers = () => {
    const all = new Set();
    for (const r of Object.values(PLAN)) for (const t of r) all.add(t);
    return all.size;
  };

  const median = (a) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const quantile = (a, q) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
  };

  // From world (x, y) to the board's (row, column) as numbers (3.0 = the
  // middle line), with `board` = { cx, cy, tile, rot (0/90/180/270), flip }.
  function toBoard(board, x, y) {
    let u = (x - board.cx) / board.tile;
    let v = (y - board.cy) / board.tile;
    if (board.flip) u = -u;
    const rot = ((Number(board.rot) || 0) % 360 + 360) % 360;
    for (let k = 0; k < rot / 90; k++) [u, v] = [-v, u];
    return { r: v + N / 2, c: u + N / 2 };
  }
  function tileAt(board, x, y) {
    if (!board || !(board.tile > 0)) return null;
    const p = toBoard(board, x, y);
    const r = Math.floor(p.r), c = Math.floor(p.c);
    return r >= 0 && r < N && c >= 0 && c < N ? tileName(r, c) : null;
  }

  // The board from the records when data.js has none: the middle of where the
  // players stand at the start (they stand round the edge, on their markers), the
  // tile from the explosions (two side by side are one tile apart), or from
  // how far apart the players stand (the edge tiles span 5 tiles).
  function guessBoard(startPos, booms) {
    const pts = startPos.filter((p) => isFinite(p.x) && isFinite(p.y));
    const all = pts.length >= 3 ? pts : booms;
    if (all.length < 2) return null;
    // The middle of the box round them (the start tiles reach all four edges).
    const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    let tile = 0;
    if (booms.length >= 4) {
      const nn = booms.map((a) => Math.min(...booms.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)).filter((d) => d > 0.5)));
      tile = quantile(nn.filter(isFinite), 0.3);
    }
    if (!(tile > 0) && pts.length >= 3) {
      const span = Math.max(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)));
      tile = span / 5;
    }
    return tile > 0 ? { cx, cy, tile, rot: 0, flip: false, guessed: true } : null;
  }

  // One Bingo, from its cast to the end: `cfg` is data.js's `bingo`.
  function createRadar(cfg) {
    cfg = cfg || {};
    const ROUND_GAP = Number(cfg.roundGapMs) || 1500;
    let s = null;
    const boomIds = () => new Set((cfg.boom || []).map(Number));
    const safeNpc = () => new Set(((cfg.safe && cfg.safe.npc) || []).map(Number));
    const safeEffect = () => new Set(((cfg.safe && cfg.safe.effect) || []).map(Number));

    function start(at, title, skill) {
      s = { at, title: title || "BINGO", skill, booms: [], rounds: 0, lastBoomAt: 0, pos: new Map(), startPos: new Map(), safe: null, safeEntity: 0, ended: 0 };
      return s;
    }
    const active = (now) => !!s && !s.ended && now - s.at <= (Number(cfg.secs) || 45) * 1000;

    function onAim(e, at) {
      if (!s || s.ended) return false;
      const ids = boomIds();
      const skill = Number(e.skill);
      if (ids.size ? !ids.has(skill) : (cfg.skills || []).includes(skill)) return false;
      if (at - s.lastBoomAt > ROUND_GAP) s.rounds++;
      s.lastBoomAt = at;
      s.booms.push({ x: e.x, y: e.y, at, round: s.rounds, skill });
      return true;
    }
    function onPos(e, at) {
      if (!s) return;
      const p = { x: e.x, y: e.y, at, name: e.name || "", me: !!e.me, npc: !!e.npc, entity: e.entity };
      s.pos.set(e.entity, p);
      // The first 3 s: where the players stand before anything blows up.
      if (!p.npc && at - s.at <= 3000 && !s.startPos.has(e.entity)) s.startPos.set(e.entity, p);
      if (s.safeEntity && e.entity === s.safeEntity) s.safe = { x: e.x, y: e.y, at };
    }
    function onNpc(e, at) {
      if (!s) return;
      if (safeNpc().has(Number(e.code))) {
        s.safeEntity = e.entity;
        const p = s.pos.get(e.entity);
        if (p) s.safe = { x: p.x, y: p.y, at };
      }
    }
    function onEffect(e, at) {
      if (!s) return;
      if (safeEffect().has(Number(e.abnormal)) && (e.x || e.y)) s.safe = { x: e.x, y: e.y, at };
    }
    function end(at) {
      if (s && !s.ended) s.ended = at;
    }

    // What the window draws now.
    function view(now, marker) {
      if (!s) return null;
      const board = cfg.board && cfg.board.tile > 0 ? cfg.board : guessBoard([...s.startPos.values()], s.booms);
      const burned = {};
      for (const b of s.booms) {
        const t = tileAt(board, b.x, b.y);
        if (t) burned[t] = Math.max(burned[t] || 0, b.round);
      }
      const players = [...s.pos.values()].filter((p) => !p.npc && now - p.at < 5000).map((p) => {
        const q = board ? toBoard(board, p.x, p.y) : null;
        return { name: p.name, me: p.me, r: q ? q.r : null, c: q ? q.c : null, tile: tileAt(board, p.x, p.y) };
      });
      const route = PLAN[marker] || [];
      const step = Math.min(s.rounds, route.length);
      const safeTile = s.safe ? tileAt(board, s.safe.x, s.safe.y) : null;
      let goTo = "";
      if (safeTile) goTo = `AZUL EM ${safeTile}`;
      else if (route.length && step < route.length) goTo = `VÁ PARA ${route[step]}`;
      else if (route.length) goTo = "ESPERE O AZUL";
      return {
        title: s.title,
        secs: Math.max(0, Math.floor((now - s.at) / 1000)),
        rounds: s.rounds,
        booms: s.booms.length,
        burned,
        players,
        safe: safeTile,
        board: board ? { guessed: !!board.guessed } : null,
        marker: route.length ? Number(marker) : 0,
        role: ROLE[marker] || "",
        route,
        step,
        goTo,
        ended: !!s.ended,
      };
    }
    return { start, active, onAim, onPos, onNpc, onEffect, end, view, state: () => s };
  }

  // A made-up Bingo for "Ver exemplo": the second round done, you on marker 3.
  function demoView(marker) {
    const route = PLAN[marker] || PLAN[3];
    const burned = {};
    for (const r of Object.values(PLAN)) {
      if (r[0]) burned[r[0]] = 1;
      if (r[1]) burned[r[1]] = 2;
    }
    const players = Object.entries(PLAN).map(([m, r]) => {
      const t = parseTile(r[Math.min(2, r.length - 1)]);
      return { name: `P${m}`, me: Number(m) === Number(marker || 3), r: t.r + 0.5, c: t.c + 0.5, tile: r[2] };
    });
    return { title: "BINGO 1", secs: 9, rounds: 2, booms: 20, burned, players, safe: null, board: { guessed: false }, marker: Number(marker) || 3, role: ROLE[marker] || ROLE[3], route, step: 2, goTo: `VÁ PARA ${route[2] || route.at(-1)}`, ended: false, demo: true };
  }

  const api = { ROWS, N, PLAN, ROLE, tileName, parseTile, planCovers, toBoard, tileAt, guessBoard, createRadar, demoView, median };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LudraRadar = api;
})(typeof window !== "undefined" ? window : globalThis);
