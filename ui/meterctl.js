// The damage meter from the settings window: its switch, its tab, and its
// window over the game shown while the game is found.
(function () {
  const T = window.__TAURI__;
  const sw = document.querySelector(".meterOn");
  const op = document.querySelector(".meterOpacity");
  const tab = document.querySelector(".mainMeter");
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
  let on = get("meterOn", true);
  let opacity = get("meterOpacity", 85);
  let game = false;
  let view = null;
  sw.checked = on;
  op.value = String(opacity);
  function place() {
    if (!T) return;
    if (on && game) T.core.invoke("overlay_show", { label: "meter", width: Math.ceil(400 * scale / 100), height: Math.ceil(470 * scale / 100) });
    else T.core.invoke("overlay_hide", { label: "meter" });
  }
  const scaleIn = document.querySelector(".meterScale");
  const alphaIn = document.querySelector(".meterAlpha");
  let scale = get("meterScale", 100);
  let alpha = get("meterAlpha", 100);
  scaleIn.value = String(scale);
  alphaIn.value = String(alpha);
  // "O que mostrar" (each with its saved key and default): how many players,
  // the 10 s column, the CP by the name, the ping, and what it does out of a fight.
  const SHOW = { mode: ["meterMode", "dano", ".meterMode"], tabs: ["meterTabs", true, ".meterTabs"], style: ["meterStyle", "novo", ".meterStyle"], boss: ["meterBoss", true, ".meterBoss"], pct: ["meterPct", "boss", ".meterPct"], max: ["meterRows", "12", ".meterRows"], now: ["meterNow", false, ".meterNow"], cp: ["meterCp", true, ".meterCp"], ping: ["meterPing", true, ".meterPing"], idle: ["meterIdle", "fade", ".meterIdle"] };
  const show = {};
  for (const [k, [key, def, sel]] of Object.entries(SHOW)) {
    show[k] = get(key, def);
    const e = document.querySelector(sel);
    if (!e) continue;
    if (e.type === "checkbox") e.checked = !!show[k];
    else e.value = String(show[k]);
    e.addEventListener("change", () => {
      show[k] = e.type === "checkbox" ? e.checked : e.value;
      set(key, show[k]);
      look();
      redrawTab();
    });
  }
  const showOut = () => ({ mode: show.mode, tabs: !!show.tabs, style: show.style, boss: !!show.boss, pct: show.pct, max: Number(show.max) || 12, now: !!show.now, cp: !!show.cp, ping: !!show.ping, idle: show.idle });
  // "Dano / Cura / Recebido": a click on its buttons (here or over the game) switches both.
  const setMode = (m) => {
    show.mode = m;
    set("meterMode", m);
    const e = document.querySelector(".meterMode");
    if (e) e.value = m;
    look();
    redrawTab();
  };
  window.onMeterMode = setMode;
  T && T.event.listen("meter-mode", (e) => typeof e.payload === "string" && setMode(e.payload));
  // The table in the settings window: the same look and columns as over the game.
  const tabOpts = () => ({ ...showOut(), max: 12, empty: "Nenhuma luta ainda. Bata no boss e os números aparecem aqui.", scope: "app" });
  const redrawTab = () => renderMeter(tab, tab.__demo || view, tabOpts());
  const look = () => T && T.event.emitTo("meter", "meter-look", { opacity: opacity / 100, scale: scale / 100, alpha: alpha / 100, show: showOut() });
  scaleIn.addEventListener("input", () => {
    scale = Number(scaleIn.value);
    set("meterScale", scale);
    place();
    look();
  });
  alphaIn.addEventListener("input", () => {
    alpha = Number(alphaIn.value);
    set("meterAlpha", alpha);
    look();
  });
  sw.addEventListener("change", () => {
    on = sw.checked;
    set("meterOn", on);
    place();
  });
  op.addEventListener("input", () => {
    opacity = Number(op.value);
    set("meterOpacity", opacity);
    look();
  });
  a2.on("game", (d) => {
    game = !!(d && d.running);
    place();
    setTimeout(look, 500);
  });
  T && T.event.listen("meter", (e) => {
    view = e.payload;
    if (tab.__demo) return; // "Testar" is showing its made-up meter
    renderMeter(tab, view, tabOpts());
  });
  // "Detalhe do jogador": a click on a row opens its panel.
  const rowOf = (id) => ((view && view.rows) || []).concat((tab.__demo && tab.__demo.rows) || []).find((r) => r.id === id);
  tab.addEventListener("click", (e) => {
    const row = e.target.closest(".mRow[data-id]");
    if (!row) return;
    const id = Number(row.dataset.id);
    window.meterDetail?.open(id, rowOf(id) || { id, name: `#${id}` }); // the row may show a hidden name: the data has the real one
  });
  // A click on a row of the meter over the game opens it here.
  T && T.event.listen("open-detail", (e) => {
    const id = Number(e.payload && e.payload.id);
    if (!id) return;
    document.querySelector('.tab[data-tab="dano"]')?.click();
    window.meterDetail?.open(id, rowOf(id) || (e.payload && e.payload.row));
  });
  renderMeter(tab, null, tabOpts());
  // "Esconder nomes" turned on or off: the table here again (the made-up one while it shows).
  window.LudraNames?.onChange(() => renderMeter(tab, tab.__demo || view, tabOpts()));
  const DEMO_RECAP = {
    seq: "demo", id: 1, name: "Dark", class: "assassin", me: true, at_ms: 0, killer: "Ludra", skill: "Raio em linha", skill_id: 1803290,
    damage: 85000, window_ms: 2100, taken: 152000,
    hits: [
      { before_ms: 2100, from: "Ludra", skill: "Cone", damage: 41000 },
      { before_ms: 1200, from: "Ludra", skill: "Anel roxo", damage: 26000 },
      { before_ms: 0, from: "Ludra", skill: "Raio em linha", damage: 85000 },
    ],
  };
  // "Testar" shows a made-up meter too.
  document.querySelector(".test").addEventListener("click", () => {
    // demo: numbered on its own by names.js (its players are made up).
    const fake = { demo: true, target: "Ludra da Eternidade (teste)", target_id: 1, target_boss: true, target_pct: 85.6, target_hp: 166e6, ping: 21, boss: { stagger: 35 }, time_ms: 169000, dps: 165100, rows: [
      { id: 1, name: "Dark", class: "assassin", dps: 81100, now: 48500, total: 13.7e6, share: 49, deaths: 1, cp: 193600, me: true },
      { id: 2, name: "IndioBala", class: "chanter", dps: 40000, now: 77900, total: 6.8e6, share: 24, deaths: 0, cp: 196700, me: false },
      { id: 3, name: "JSHOW", class: "assassin", dps: 20600, now: 10800, total: 3.5e6, share: 12, deaths: 0, cp: 133800, me: false },
      { id: 4, name: "Millennium", class: "chanter", dps: 15500, now: 11600, total: 2.6e6, share: 9, deaths: 3, cp: 142300, me: false },
      { id: 5, name: "RickSanchez", class: "cleric", dps: 7900, now: 16400, total: 1.3e6, share: 5, deaths: 0, cp: 131800, me: false },
    ], recaps: [DEMO_RECAP] };
    renderMeter(tab, fake, { ...tabOpts(), empty: undefined });
    tab.__demo = fake;
    window.meterDetailDemo = fake;
    // The made-up meter stays a while here, so its players can be clicked.
    clearTimeout(tab.__demoEnd);
    tab.__demoEnd = setTimeout(() => {
      tab.__demo = null;
      window.meterDetailDemo = false;
      renderMeter(tab, view, tabOpts());
    }, 30000);
    // "O que te matou": the card you get when you die, a moment later.
    setTimeout(() => window.ludraNewRecap?.(DEMO_RECAP), 2500);
    if (on && T) {
      T.core.invoke("overlay_show", { label: "meter", width: Math.ceil(400 * scale / 100), height: Math.ceil(470 * scale / 100) }); // at the player's size
      T.event.emitTo("meter", "meter", fake);
      look();
      setTimeout(() => {
        T.event.emitTo("meter", "meter", view || { rows: [] });
        place();
      }, 9000);
    }
  });
})();
