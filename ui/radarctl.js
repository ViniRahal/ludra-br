// The Bingo radar from the settings window: its options, its window over the
// game (shown during a Bingo of Ludra), fed what the capture reads then: the
// explosions' spots, where each one stands, the safe tile. Also writes what it
// saw into the registro ("radar" lines), so the first runs tell where the
// board sits in the game and which effect marks the safe tile.
(function () {
  const T = window.__TAURI__;
  const R = window.LudraRadar;
  const DATA = window.LUDRA_BR;
  if (!R || !DATA) return;
  const cfg = () => DATA.bingo || {};
  const get = (k, d) => {
    try {
      const v = localStorage.getItem(`ludra:${k}`);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  };
  const set = (k, v) => {
    try {
      localStorage.setItem(`ludra:${k}`, JSON.stringify(v));
    } catch {}
  };
  const $ = (s) => document.querySelector(s);
  const opts = {
    on: { el: $(".radarOn"), key: "radarOn", def: true },
    marker: { el: $(".radarMarker"), key: "radarMarker", def: "0" },
    say: { el: $(".radarSay"), key: "radarSay", def: true },
    scale: { el: $(".radarScale"), key: "radarScale", def: 100 },
    alpha: { el: $(".radarAlpha"), key: "radarAlpha", def: 100 },
  };
  const v = {};
  for (const [name, o] of Object.entries(opts)) {
    v[name] = get(o.key, o.def);
    if (!o.el) continue;
    if (o.el.type === "checkbox") o.el.checked = !!v[name];
    else o.el.value = String(v[name]);
  }

  let bingosThisFight = 0; // a wipe starts the count over
  let game = false, demo = false, demoTimer = 0, lastRounds = 0, ludraOn = false;
  const radar = R.createRadar(cfg());
  const marker = () => Number(v.marker) || 0;

  // ---- The registro's "radar" lines ----------------------------------------
  let lines = get("radarLog", []);
  if (!Array.isArray(lines)) lines = [];
  let perBingo = 0;
  const who = new Map(); // entity -> "P1".. (names stay on this computer)
  const tag = (e) => {
    if (e.me) return "você";
    if (e.npc) return `npc#${e.entity}`;
    if (!who.has(e.entity)) who.set(e.entity, `P${who.size + 1}`);
    return who.get(e.entity);
  };
  const xy = (x, y) => `(${Number(x).toFixed(1)}, ${Number(y).toFixed(1)})`;
  function log(at, text) {
    if (perBingo >= 1500) return;
    perBingo++;
    lines.push([at, `${new Date(at).toISOString()}\tradar\t${text}`]);
    if (lines.length > 4000) lines = lines.slice(-3000);
  }
  let saveTimer = 0;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => set("radarLog", lines), 2000);
  };
  window.radarLogLines = (from) => lines.filter((l) => l[0] > from);

  // ---- The window ------------------------------------------------------------
  const look = () => T && T.event.emitTo("radar", "radar-look", { scale: v.scale / 100, alpha: v.alpha / 100 });
  const size = () => ({ width: Math.ceil(300 * v.scale / 100), height: Math.ceil(372 * v.scale / 100) });
  function place() {
    if (!T) return;
    // Like the cast bar: the window is there while the game is (empty and
    // click-through until a Bingo; with the settings open, a preview to drag).
    if ((v.on && game) || demo) {
      T.core.invoke("overlay_show", { label: "radar", ...size() });
      setTimeout(() => {
        look();
        push();
      }, 300);
    } else T.core.invoke("overlay_hide", { label: "radar" });
  }
  function push() {
    if (!T) return;
    const st = radar.state();
    // The board stays 8 s after the Bingo, then the box empties.
    const fresh = st && (!st.ended || Date.now() - st.ended < 8000);
    const view = demo ? R.demoView(marker() || 3) : fresh ? radar.view(Date.now(), marker()) : null;
    T.event.emitTo("radar", "radar-view", view);
  }
  // Watching costs: the positions of everyone only during Ludra's fight.
  function watch(on) {
    T && T.core.invoke("radar_watch", { on: !!on }).catch(() => {});
  }

  function startBingo(d, at) {
    const c = cfg();
    const st = radar.state();
    if (st && !st.ended && at - st.at < 20_000) return; // the same Bingo's cast again
    const title = Number(d.skill) === 1803040 || bingosThisFight > 0 ? "BINGO 2" : "BINGO 1";
    bingosThisFight++;
    radar.start(at, title, d.skill);
    perBingo = 0;
    lastRounds = 0;
    watch(true);
    log(at, `inicio ${title} skill ${d.skill} (marcador ${marker() || "-"})`);
    if (c.board) log(at, `tabuleiro do data.js ${xy(c.board.cx, c.board.cy)} lado ${c.board.tile}`);
    place();
    push();
  }
  function endBingo(at) {
    const st = radar.state();
    if (!st || st.ended) return;
    radar.end(at);
    const vw = radar.view(at, marker());
    log(at, `fim: ${vw.rounds} rodadas, ${vw.booms} explosões, azul ${vw.safe || "não visto"}`);
    saveSoon();
    if (!ludraOn) watch(false);
    push();
  }

  // ---- The records -------------------------------------------------------------
  const lastPosLog = new Map();
  T && T.event.listen("pkt", (e) => {
    const batch = e.payload || [];
    for (const r of batch) {
      const at = r.at || Date.now();
      if (r.type === "cast" && (cfg().skills || []).includes(Number(r.skill))) {
        startBingo(r, at);
        continue;
      }
      const st = radar.state();
      if (!st || st.ended) continue;
      if (!radar.active(at)) {
        endBingo(at);
        continue;
      }
      if (r.type === "aim") {
        if (radar.onAim(r, at)) log(at, `explosao skill ${r.skill} em ${xy(r.x, r.y)} rodada ${radar.state().rounds}`);
        else log(at, `mira skill ${r.skill} em ${xy(r.x, r.y)}`);
      } else if (r.type === "cast" || r.type === "use") {
        log(at, `${r.type === "cast" ? "cast" : "usa"} skill ${r.skill}${r.target_name || r.target ? ` em ${r.target_me ? "você" : r.target_npc ? "npc" : "alguém"}` : ""}${r.ms ? ` ${r.ms}ms` : ""}`);
      } else if (r.type === "pos") {
        radar.onPos(r, at);
        // Once a second per entity in the registro.
        if (at - (lastPosLog.get(r.entity) || 0) >= 1000) {
          lastPosLog.set(r.entity, at);
          log(at, `pos ${tag(r)} ${xy(r.x, r.y)} z ${Number(r.z).toFixed(1)}`);
        }
      } else if (r.type === "npc") {
        radar.onNpc(r, at);
        log(at, `objeto code ${r.code} vida ${r.max} id ${r.entity}`);
      } else if (r.type === "effect") {
        radar.onEffect(r, at);
        log(at, `efeito ${r.abnormal} em ${tag(r)}${r.x || r.y ? ` de ${r.caster} ${xy(r.x, r.y)}` : ""}`);
      }
    }
    if (radar.state() && !radar.state().ended) {
      const vw = radar.view(Date.now(), marker());
      // A new round of explosions: say where to go now.
      if (vw.rounds > lastRounds) {
        lastRounds = vw.rounds;
        if (v.say && vw.marker && vw.goTo && !vw.ended) {
          window.ludraCall?.({ kind: "cast", text: vw.goTo, sub: `Explosão ${vw.rounds} · marcador ${vw.marker}`, say: vw.goTo.replace(/^VÁ PARA /, "").replace(/([A-F])(\d)/, "$1 $2") });
        }
      }
    }
  });
  // The Bingo's clock and its end, with no new record.
  setInterval(() => {
    const st = radar.state();
    if (st && !st.ended && !radar.active(Date.now())) endBingo(Date.now());
    if (demo || (st && (!st.ended || Date.now() - st.ended < 9000))) push();
  }, 250);

  // Ludra's fight on: watch the positions (the board is learned from where
  // the players stand). The fight over: stop.
  document.addEventListener("DOMContentLoaded", () => {
    const prev = window.onBossState;
    window.onBossState = (s) => {
      prev?.(s);
      const on = !!(v.on && s && s.key === "ludra");
      if (on !== ludraOn) {
        ludraOn = on;
        watch(on || (radar.state() && !radar.state().ended));
      }
      if (!s) {
        endBingo(Date.now());
        bingosThisFight = 0;
      }
    };
  });

  for (const [name, o] of Object.entries(opts)) {
    if (!o.el) continue;
    const ev = o.el.type === "range" ? "input" : "change";
    o.el.addEventListener(ev, () => {
      v[name] = o.el.type === "checkbox" ? o.el.checked : o.el.type === "range" ? Number(o.el.value) : o.el.value;
      set(o.key, v[name]);
      if (name === "on" || name === "scale") place();
      look();
      push();
    });
  }
  window.a2 && a2.on("game", (d) => {
    game = !!(d && d.running);
    place();
  });
  T && T.event.listen("radar-hello", () => {
    look();
    push();
  });

  // "Ver exemplo": a made-up Bingo for a few seconds, the marker chosen.
  $(".radarTest")?.addEventListener("click", () => {
    demo = true;
    clearTimeout(demoTimer);
    place();
    push();
    demoTimer = setTimeout(() => {
      demo = false;
      place();
      push();
    }, 10_000);
  });
  window.radarDemo = (on) => {
    demo = !!on;
    place();
    push();
  };
})();
