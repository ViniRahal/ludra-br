// Draws the Bingo radar (one view from radarlogic.js) into a box: the board,
// the route, the explosions, the players, the safe tile, where to go. Used by
// the window over the game (radar.html) and by the pictures of the tests.
(function (root) {
  const ROWS = "ABCDEF";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  // In the dot: "Jogador 3" / "Outro 2" / "P7" as their number, a nick as its first letter.
  const initial = (n) => {
    const m = /(\d+)\s*$/.exec(String(n || ""));
    return m ? m[1] : String(n || "").slice(0, 1).toUpperCase();
  };
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function renderRadar(box, v, o) {
    o = o || {};
    if (!v) {
      box.innerHTML = o.preview ? `<div class="rHead"><b>RADAR DO BINGO</b><span>aparece no Bingo</span></div>${grid(null)}<div class="rGo idle">Arraste para onde quiser</div>` : "";
      box.classList.toggle("gone", !o.preview);
      return;
    }
    box.classList.remove("gone");
    const mine = {};
    (v.route || []).forEach((t, i) => (mine[t] = i));
    const target = v.route && v.step < v.route.length ? v.route[v.step] : "";
    const head = `<div class="rHead"><b>${esc(v.title)}</b><span>${v.rounds ? `explosão ${v.rounds}` : "posicionem"} · ${clock(v.secs || 0)}</span></div>`;
    const sub = v.marker ? `<div class="rRole">Marcador <b>${v.marker}</b> · ${esc(v.role)}</div>` : `<div class="rRole muted">Escolha seu marcador nas opções para ver sua rota</div>`;
    const go = v.goTo ? `<div class="rGo${v.safe ? " safe" : ""}">${esc(v.goTo)}</div>` : `<div class="rGo idle">${v.board ? "Achem o azul" : "Esperando as posições…"}</div>`;
    const warn = v.board && v.board.guessed && !v.demo ? `<div class="rNote">Tabuleiro calculado pelas posições (em teste)</div>` : "";
    box.innerHTML = head + sub + grid(v, mine, target) + go + warn;
  }
  function grid(v, mine, target) {
    mine = mine || {};
    let cells = "";
    for (let r = 0; r < 6; r++) {
      cells += `<div class="rLab">${ROWS[r]}</div>`;
      for (let c = 0; c < 6; c++) {
        const t = `${ROWS[r]}${c + 1}`;
        const burned = v && v.burned && v.burned[t];
        const cls = ["rCell"];
        if (burned) cls.push("burn");
        if (t in mine) cls.push("route");
        if (t === target) cls.push("next");
        if (v && v.safe === t) cls.push("safe");
        const step = t in mine ? `<i>${mine[t] + 1}</i>` : "";
        cells += `<div class="${cls.join(" ")}">${step}</div>`;
      }
    }
    let top = `<div class="rLab"></div>`;
    for (let c = 1; c <= 6; c++) top += `<div class="rLab">${c}</div>`;
    let dots = "";
    for (const p of (v && v.players) || []) {
      if (p.r == null || p.c == null || p.r < -0.5 || p.r > 6.5 || p.c < -0.5 || p.c > 6.5) continue;
      const x = (Math.max(0, Math.min(6, p.c)) / 6) * 100, y = (Math.max(0, Math.min(6, p.r)) / 6) * 100;
      const N = window.LudraNames;
      const name = N && p.name ? N.name(p.name, { me: p.me }, "overlay") : p.name;
      dots += `<div class="rDot${p.me ? " me" : ""}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%" title="${esc(name)}">${p.me ? "" : esc(initial(name))}</div>`;
    }
    return `<div class="rGrid">${top}${cells}<div class="rDots">${dots}</div></div>`;
  }
  root.renderRadar = renderRadar;
})(typeof window !== "undefined" ? window : globalThis);
