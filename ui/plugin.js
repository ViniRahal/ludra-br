// Ludra BR: the page. The rules are in logic.js; this holds the settings, the
// voice, the big text and the log. Nothing leaves the computer: no network,
// only this computer's storage.
const $ = (s) => document.querySelector(s);
const DATA = window.LUDRA_BR;

const DEFAULTS = {
  enabled: true, widget: true, castCalls: true, hpCalls: true, prewarn: "3",
  size: "60", fg: "#ffd84d", bg: "#000000", bgOpacity: 80, showHp: true,
  speak: true, showRecap: true, volume: 100, bellVolume: 50, voiceName: "", rate: "1.15",
  // The general pass's options: a beep before each call, the deaths and the
  // stagger on the big text, how long a call stays.
  beep: true, deathCalls: true, staggerCalls: true, callHold: "normal", callStyle: "novo",
  thresholds: {}, maxHp: {}, sizes: {}, off: {}, enrage: {},
};
let prefs = { ...DEFAULTS };
let gameOpen = false;
let live = null; // the boss now: { name, short, pct, approx, next }
let shown = []; // the calls on screen: { kind, text, sub, end, until }
let liveKey = ""; // what `live` showed last

const save = () => a2.storage.set("prefs", prefs).catch(() => {});
const enginePrefs = () => ({
  prewarn: Number(prefs.prewarn) || 0, hpCalls: prefs.hpCalls, castCalls: prefs.castCalls,
  thresholds: prefs.thresholds, maxHp: prefs.maxHp, sizes: prefs.sizes || {}, off: prefs.off, enrage: prefs.enrage,
});

// ---- The voice ---------------------------------------------------------

const synth = window.speechSynthesis || null;
let voices = [];
const isPt = (v) => /^pt/i.test(v.lang || "");
function pickVoice() {
  if (prefs.voiceName) {
    const v = voices.find((x) => x.voiceURI === prefs.voiceName || x.name === prefs.voiceName);
    if (v) return v;
  }
  return voices.find((v) => /^pt[-_]br/i.test(v.lang)) || voices.find(isPt) || null;
}
function loadVoices() {
  voices = synth?.getVoices?.() || [];
  const sel = $(".voiceName");
  const keep = prefs.voiceName;
  sel.replaceChildren(new Option("Padrão (português)", ""));
  for (const v of [...voices].sort((a, b) => Number(isPt(b)) - Number(isPt(a)))) sel.append(new Option(`${v.name} (${v.lang})`, v.voiceURI));
  sel.value = keep;
  const note = $(".voiceNote");
  if (!synth) note.textContent = "Este computador não tem vozes: só o bip e o texto na tela.";
  else if (voices.length && !voices.some(isPt)) note.textContent = "Nenhuma voz em português instalada. No Windows: Configurações > Hora e idioma > Fala > Adicionar vozes > Português (Brasil).";
  else note.textContent = "";
}
let audio = null;
function beep(high) {
  if (prefs.volume <= 0 || prefs.beep === false) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = high ? 880 : 660;
    g.gain.value = 0.15 * Math.pow(prefs.volume / 100, 2);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.18);
  } catch {}
}
// A bell ("plim"): a few sine partials that ring out, made here, no sound file.
function bell() {
  const bv = prefs.bellVolume ?? 50;
  if (bv <= 0) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
    const t = audio.currentTime;
    const vol = 0.22 * Math.pow(bv / 100, 2);
    for (const [f, a, d] of [[1318, 1, 1.4], [2637, 0.45, 0.9], [3951, 0.2, 0.5]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * a, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + d + 0.05);
    }
  } catch {}
}
window.ludraBell = bell;
document.querySelector(".bellTest")?.addEventListener("click", () => bell());
function say(text, urgent) {
  beep(urgent);
  if (!prefs.speak || !synth || !text || prefs.volume <= 0) return;
  if (urgent) synth.cancel(); // the call that matters now is heard now
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) u.voice = v;
  u.lang = v?.lang || "pt-BR";
  u.rate = Number(prefs.rate) || 1;
  u.volume = Math.pow(prefs.volume / 100, 2);
  synth.speak(u);
}

// ---- The engine --------------------------------------------------------

const engineHooks = {
  call(c) {
    if (!prefs.enabled) return;
    const at = Date.now();
    // Deaths ("☠ Fulano morreu") can be left off the big text.
    if (c.death && prefs.deathCalls === false) return;
    const until = window.LudraEngine.callUntil(c, at, prefs.callHold);
    const next = window.LudraEngine.stackCalls(shown, c, at, until);
    // A low notice with no room (a mechanic call is on): left out.
    if (c.low && !next.some((x) => x.low && x.until === until)) return;
    shown = next;
    if (!c.quiet) say(c.say, c.kind !== "pre");
    send();
  },
  state(s) {
    if (live && !s) window.fightEnded?.();
    window.recordState?.(s);
    window.onBossState?.(s);
    live = s;
    // Comes with each of the boss's HP records (many a second): the page and
    // the widget only when what they show changes.
    const k = s ? JSON.stringify([s.key, s.pct == null ? null : Math.round(s.pct * 10), s.approx, s.next?.title, s.next?.pct, s.pullAt, Math.round(s.dps / 50000), s.enrage]) : "";
    if (k === liveKey) return;
    liveKey = k;
    renderLive();
    send();
    window.bossLive?.(s);
  },
  savePrefs(p) {
    prefs.maxHp = p.maxHp;
    prefs.sizes = p.sizes;
    save();
  },
  saveLog(l) {
    a2.storage.set("log", l).catch(() => {});
    renderLog();
  },
  // The boss cast bar: what the boss is casting now (castctl.js shows it).
  bars(list) {
    window.castBarsLive?.(list);
  },
};
const engine = window.LudraEngine.createEngine(DATA, engineHooks);
const engineHooksCall = (c) => engineHooks.call(c);
window.ludraLog = () => engine.getLog();
window.ludraCall = (c) => engineHooksCall(c);

// ---- From the meter: who you are, the stagger, the deaths -----------------
// The stagger: "almost full" when the blue bar passes 85%, "broken" when it
// falls from full. Deaths: each one, with the mechanic that came just before.
let lastStagger = null;
let lastAggro = "", lastBell = 0;
const SWIPE_MS = 4000;
const diedAt = new Map();
let swap = null;
const deathsSeen = new Map(); // id -> deaths counted this fight
let deathFight = 0;
window.ludraDeaths = [];

// "O que te matou": each recap the meter sends (newest last), once. Yours
// goes on the big text while you lie dead; everyone's joins their line in
// the deaths, the Resumo and the Registro.
const R = window.LudraRecap;
const recapSeen = new Set();
const pendingKill = new Map(); // name -> { at, kill }: a recap before the death was counted
const RECAP_MS = 12000;
const RECAP_STORE = "ludra:recaps";
let recapLog = [];
try {
  recapLog = JSON.parse(localStorage.getItem(RECAP_STORE)) || [];
} catch {}
// "Esconder nomes" (names.js): the big text is over the game, so its names
// are hidden as the boxes' are. Only the words drawn: ludraDeaths, the recap
// log and the Registro keep the real names.
const NM = window.LudraNames;
const shownName = (name, info) => (NM ? NM.name(name, info, "game") : name);
const shownKill = (k) => (NM && k ? { ...k, killer: NM.text(k.killer, "game") } : k);
const shownRecap = (r) => (NM && r ? { ...shownKill(r), hits: (r.hits || []).map((h) => ({ ...h, from: NM.text(h.from, "game") })) } : r);
const killOf = (r) => ({ skill: r.skill || "", skill_id: r.skill_id || 0, killer: r.killer || "", damage: r.damage || 0, window_ms: r.window_ms || 0, taken: r.taken || 0 });
function newRecap(r) {
  const at = Date.now();
  recapLog.push({ at, r });
  recapLog = recapLog.slice(-200);
  try {
    localStorage.setItem(RECAP_STORE, JSON.stringify(recapLog));
  } catch {}
  const kill = killOf(r);
  const d = window.ludraDeaths.slice().reverse().find((x) => x.name === r.name && !x.kill && Math.abs(at - x.at) <= 8000);
  if (d) {
    d.kill = kill;
    // The line already on screen gets the killing blow.
    const old = shown.find((x) => x.deathOf === d);
    if (old && (kill.skill || kill.damage > 0)) {
      old.text = `☠ ${shownName(r.name, { me: r.me, cls: r.class, id: r.id })} morreu — ${R.short(kill)}`;
      send();
    }
  } else pendingKill.set(r.name, { at, kill });
  if (r.me && prefs.showRecap !== false) {
    const sr = shownRecap(r);
    const card = { kind: "dead", text: R.headline(sr), sub: R.detail(sr), lines: R.lines(sr), end: 0, at, until: at + RECAP_MS };
    shown = [card, ...shown.filter((x) => x.kind !== "dead" && x.until > at)].slice(0, 2);
    say(R.voice(r), true);
    send();
  }
}
window.ludraNewRecap = (r) => newRecap({ seq: `t${Date.now()}`, ...r });
function onRecaps(list) {
  if (!Array.isArray(list)) return;
  for (const r of list) {
    if (!r || recapSeen.has(r.seq)) continue;
    recapSeen.add(r.seq);
    newRecap(r);
  }
}

window.__TAURI__?.event.listen("meter", (e) => {
  const v = e.payload || {};
  onRecaps(v.recaps);
  engine.setMe(v.me_id || 0);
  if (v.target_id) engine.follow({ id: v.target_id, boss: !!v.target_boss, code: v.target_code, name: v.target, hp: v.target_hp, max: v.target_pct > 0 ? Math.round(v.target_hp / (v.target_pct / 100)) : 0 });
  const key = live && live.key;
  const st = v.boss && v.boss.stagger;
  if (key && st != null && live.cur > 0) {
    const stag = prefs.staggerCalls !== false && !prefs.off[`${key}:stagger`];
    if (lastStagger != null && lastStagger < 85 && st >= 85 && st < 100 && stag) {
      engineHooksCall({ kind: "pre", text: "FALTA POUCO PRO STAGGER", sub: "Guardem o burst para a quebra.", say: "Stagger quase. Guardem o burst" });
    }
    if (lastStagger != null && lastStagger >= 80 && st <= lastStagger - 50 && stag) {
      engineHooksCall({ kind: "cast", text: "QUEBROU! BATAM TUDO", sub: "O boss está atordoado: usem tudo agora.", say: "Quebrou. Batam tudo" });
    }
  }
  lastStagger = key ? st ?? null : null;
  // The aggro: the tail swipe comes when the one holding the aggro dies and
  // the boss turns to someone else (Vinicius, 20/11: a plain aggro change,
  // with the tank alive, has no swipe). So the bell rings only for a change
  // of aggro together with the death of who had it, in either order within
  // a few seconds. Only Ludra, and only before the first Bingo.
  const bingoSeen = key === "ludra" && engine.getLog().some((x) => x.boss === "ludra" && x.what && x.what.skill === 1803010 && x.at >= (live.pullAt || 0));
  const swipes = key === "ludra" && !bingoSeen && (live.low ?? live.pct ?? 100) > 50;
  const ag = key && live.cur > 0 && v.boss ? v.boss.aggro || "" : "";
  const ring = () => {
    if (Date.now() - lastBell > 1000 && prefs.enabled && !prefs.off[`${key}:aggro`]) {
      lastBell = Date.now();
      bell();
    }
  };
  if (swipes && ag && lastAggro && ag !== lastAggro) {
    if (Date.now() - (diedAt.get(lastAggro) || 0) <= SWIPE_MS) ring();
    else swap = { from: lastAggro, at: Date.now() };
  }
  lastAggro = key ? ag || lastAggro : "";
  // Deaths, during a Ludra fight.
  const pull = (live && live.pullAt) || 0;
  if (!key || !pull) return;
  if (pull !== deathFight) {
    deathFight = pull;
    deathsSeen.clear();
    for (const r of v.rows || []) deathsSeen.set(r.id, r.deaths || 0);
    return;
  }
  for (const r of v.rows || []) {
    const was = deathsSeen.get(r.id) ?? 0;
    const n = r.deaths || 0;
    deathsSeen.set(r.id, n);
    if (n <= was) continue;
    const at = Date.now();
    diedAt.set(r.name, at);
    if (swap && swap.from === r.name && at - swap.at <= SWIPE_MS && swipes) {
      swap = null;
      ring();
    }
    const mech = engine.getLog().filter((x) => x.boss === key && at - x.at <= 12000 && x.at >= pull && x.what && !/^(skill|efeito) /.test(x.what.title || "")).at(-1);
    const what = mech ? mech.what.title.replace(/!/g, "") : "";
    const pk = pendingKill.get(r.name);
    // A recap with no blow (the meter saw no damage) says nothing: the
    // mechanic is the better guess.
    const kill = pk && at - pk.at <= 8000 && (pk.kill.skill || pk.kill.damage > 0) ? pk.kill : null;
    pendingKill.delete(r.name);
    const death = { pull, at, name: r.name, class: r.class, me: !!r.me, mech: what, kill };
    window.ludraDeaths.push(death);
    window.ludraDeaths = window.ludraDeaths.slice(-60);
    // Yours is on the big card already.
    if (r.me && kill && prefs.showRecap !== false) continue;
    const who = shownName(r.name, { me: r.me, cls: r.class, id: r.id });
    engineHooksCall({ kind: "pre", text: kill ? `☠ ${who} morreu — ${R.short(kill)}` : `☠ ${who} morreu${what ? ` (${what})` : ""}`, sub: "", say: "", quiet: true, death: true });
    const line = shown.find((x) => x.kind === "pre" && x.text.startsWith(`☠ ${who} morreu`));
    if (line) line.deathOf = death;
  }
});

// ---- The big text ------------------------------------------------------

let widgetOpen = false;
let lastSize = "";
const widgetSize = () => {
  const s = Number(prefs.size) || 60;
  // The meter holds a widget to 800 x 800. Tall enough for the HP strip and two
  // calls of two lines each; the areas let clicks through the rest.
  return { width: Math.round(Math.min(800, Math.max(560, s * 14))), height: Math.round(Math.min(800, s * 7 + 60)) };
};
async function placeWidget() {
  const want = prefs.enabled && prefs.widget && gameOpen;
  const size = JSON.stringify(widgetSize());
  if (!want) {
    if (widgetOpen) await a2.widgets.close("ludra").catch(() => {});
    widgetOpen = false;
    lastSize = "";
    return;
  }
  if (!widgetOpen || size !== lastSize) {
    await a2.widgets.open("ludra", widgetSize()).catch(() => {});
    widgetOpen = true;
    lastSize = size;
  }
  send();
}
window.refreshWidget = () => send();
function send() {
  if (!widgetOpen) return;
  const look = { size: Number(prefs.size) || 60, fg: prefs.fg, bg: prefs.bg, bgOpacity: prefs.bgOpacity / 100, style: prefs.callStyle || "novo" };
  const now = Date.now();
  shown = shown.filter((x) => x.until > now);
  a2.widgets.send("ludra", { look, items: shown, live: prefs.showHp && !window.bossPanelOn?.() ? live : null }).catch(() => {});
}
setInterval(() => {
  engine.tick();
  renderStats();
  const n = shown.length;
  const pullNow = (live && live.pullAt) || 0;
  shown = shown.filter((x) => x.until > Date.now() && !(x.kind === "dead" && pullNow > x.at));
  if (shown.length !== n) send();
}, 500);

// ---- The page ----------------------------------------------------------

const fmtPct = (p) => (p == null ? "—" : `${p.toFixed(1).replace(".", ",")}%`);
function renderLive() {
  const name = $(".liveName"), fill = $(".fill"), pct = $(".pct"), next = $(".liveNext");
  if (!live) {
    name.textContent = "Esperando o boss";
    fill.style.width = "0%";
    pct.textContent = "—";
    next.textContent = "";
    return;
  }
  name.textContent = live.name;
  fill.style.width = `${Math.max(0, Math.min(100, live.pct ?? 0))}%`;
  pct.textContent = `${live.approx ? "≈ " : ""}${fmtPct(live.pct)}`;
  next.textContent = live.next ? `Próxima: ${live.next.title} em ${String(live.next.pct).replace(".", ",")}%` : "";
  renderStats();
}

// The fight's clock, the group's damage, when it dies at that pace, the enrage.
const clock = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const big = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(".", ",")} mi` : `${Math.round(n / 1000)} mil`);
function fightStats(l, t = Date.now()) {
  if (!l || !l.pullAt) return [];
  const el = (t - l.pullAt) / 1000;
  const out = [`⏱ ${clock(el)}`];
  if (l.dps > 0) out.push(`${big(l.dps)}/s`, `mata em ${clock(l.cur / l.dps)}`);
  if (l.enrage > 0) out.push(el < l.enrage ? `enrage em ${clock(l.enrage - el)}` : "ENRAGE");
  return out;
}
window.fightStats = fightStats;
function renderStats() {
  const el = $(".liveStats");
  if (el) el.textContent = fightStats(live).join(" · ");
}

function renderBosses() {
  const box = $(".bosses");
  box.replaceChildren();
  for (const [key, b] of Object.entries(DATA.bosses)) {
    const det = document.createElement("details");
    det.open = key === "ludra";
    const sum = document.createElement("summary");
    sum.textContent = b.name;
    det.append(sum);
    const h = document.createElement("p");
    h.className = "note small";
    h.textContent = "Pela % de vida:";
    det.append(h);
    for (const t of b.hp) {
      const row = document.createElement("div");
      row.className = "mrow";
      const on = document.createElement("input");
      on.type = "checkbox";
      on.checked = !prefs.off[`${key}:${t.id}`];
      on.addEventListener("change", () => {
        prefs.off = { ...prefs.off, [`${key}:${t.id}`]: !on.checked };
        save();
        engine.setPrefs(enginePrefs());
      });
      const lab = document.createElement("span");
      lab.className = "mtitle";
      lab.textContent = t.title;
      lab.title = t.sub;
      const num = document.createElement("input");
      num.type = "number";
      num.min = "1";
      num.max = "99";
      num.step = "0.5";
      const own = prefs.thresholds[key]?.[t.id];
      num.value = String(own ?? t.pct);
      num.addEventListener("change", () => {
        const v = Math.min(99, Math.max(1, Number(num.value) || t.pct));
        num.value = String(v);
        prefs.thresholds = { ...prefs.thresholds, [key]: { ...(prefs.thresholds[key] || {}), [t.id]: v } };
        save();
        engine.setPrefs(enginePrefs());
      });
      const pc = document.createElement("span");
      pc.textContent = "%";
      row.append(on, lab, num, pc);
      det.append(row);
    }
    {
      const row = document.createElement("div");
      row.className = "mrow";
      const on = document.createElement("input");
      on.type = "checkbox";
      on.checked = !prefs.off[`${key}:enrage`];
      on.addEventListener("change", () => {
        prefs.off = { ...prefs.off, [`${key}:enrage`]: !on.checked };
        save();
        engine.setPrefs(enginePrefs());
      });
      const lab = document.createElement("span");
      lab.className = "mtitle";
      lab.textContent = "ENRAGE (min)";
      lab.title = "Avisa 1 minuto antes e na hora. 0 = sem enrage. O tempo dos guias não foi confirmado no global.";
      const num = document.createElement("input");
      num.type = "number";
      num.min = "0";
      num.max = "30";
      num.step = "0.5";
      num.value = String(engine.enrageSecs(key) / 60);
      num.addEventListener("change", () => {
        const v = Math.min(30, Math.max(0, Number(String(num.value).replace(",", ".")) || 0));
        num.value = String(v);
        prefs.enrage = { ...prefs.enrage, [key]: Math.round(v * 60) };
        save();
        engine.setPrefs(enginePrefs());
      });
      const pc = document.createElement("span");
      pc.textContent = "min";
      row.append(on, lab, num, pc);
      det.append(row);
    }
    const h2 = document.createElement("p");
    h2.className = "note small";
    h2.textContent = "Quando o boss usa:";
    det.append(h2);
    for (const c of [...b.casts, ...(b.buffCalls || [])]) {
      const k = c.skill ? `${key}:cast:${c.skill}` : `${key}:buff:${c.abnormal}`;
      if (det.querySelector(`[data-k="${k}"]`) || [...det.querySelectorAll(".mtitle")].some((x) => x.textContent === c.title && x.dataset.cast)) continue;
      const row = document.createElement("div");
      row.className = "mrow";
      const on = document.createElement("input");
      on.type = "checkbox";
      on.dataset.k = k;
      on.checked = !prefs.off[k];
      // Two skill ids with the same call (the orbs) are one switch.
      const same = [...b.casts, ...(b.buffCalls || [])].filter((x) => x.title === c.title).map((x) => (x.skill ? `${key}:cast:${x.skill}` : `${key}:buff:${x.abnormal}`));
      on.addEventListener("change", () => {
        const off = { ...prefs.off };
        for (const s of same) off[s] = !on.checked;
        prefs.off = off;
        save();
        engine.setPrefs(enginePrefs());
      });
      const lab = document.createElement("span");
      lab.className = "mtitle";
      lab.dataset.cast = "1";
      lab.textContent = c.title;
      const sub = document.createElement("span");
      sub.className = "msub";
      sub.textContent = c.sub;
      row.append(on, lab, sub);
      det.append(row);
    }
    box.append(det);
  }
}

const BOSS_NAME = (k) => DATA.bosses[k]?.short || "?";
function renderLog() {
  const body = $(".logTable tbody");
  const log = engine.getLog().slice().reverse().slice(0, 60);
  body.replaceChildren(
    ...log.map((e) => {
      const tr = document.createElement("tr");
      const d = new Date(e.at);
      const when = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      const what = `${e.what?.title || "?"}${e.what?.n > 1 ? ` (${e.what.n}ª)` : ""}`;
      for (const v of [when, BOSS_NAME(e.boss), what, fmtPct(e.pct)]) {
        const td = document.createElement("td");
        td.textContent = v;
        tr.append(td);
      }
      return tr;
    }),
  );
}

// ---- Controls ----------------------------------------------------------

const keys = ["enabled", "widget", "castCalls", "hpCalls", "prewarn", "size", "fg", "bg", "bgOpacity", "showHp", "speak", "showRecap", "volume", "bellVolume", "voiceName", "rate", "beep", "deathCalls", "staggerCalls", "callHold", "callStyle"];
function showPrefs() {
  for (const k of keys) {
    const el = $(`.${k}`);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = !!prefs[k];
    else el.value = String(prefs[k]);
  }
  $(".speakTop").checked = !!prefs.speak;
}
for (const k of keys) {
  const el = $(`.${k}`);
  if (!el) continue;
  el.addEventListener(el.type === "range" || el.type === "color" ? "input" : "change", () => {
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (k === "volume" || k === "bellVolume" || k === "bgOpacity") v = Number(v);
    prefs[k] = v;
    save();
    engine.setPrefs(enginePrefs());
    if (k === "enabled" || k === "widget" || k === "size") placeWidget();
    else send();
    if (k === "voiceName" || k === "rate") say("Bingo. Achem o quadrado azul.", true);
  });
}
$(".volume").addEventListener("change", () => say("Volume.", true));
$(".beep").addEventListener("change", () => prefs.beep && beep(true));
// "Cores padrão": the big text's colors as they came.
$(".lookReset").addEventListener("click", () => {
  for (const k of ["fg", "bg"]) {
    prefs[k] = DEFAULTS[k];
    $(`.${k}`).value = DEFAULTS[k];
  }
  save();
  send();
});
$(".bellVolume").addEventListener("change", () => bell());
// The voice switch at the top is the same as the one in "Aparência e voz".
$(".speakTop").addEventListener("change", (e) => {
  prefs.speak = e.target.checked;
  $(".speak").checked = prefs.speak;
  save();
  if (prefs.speak) say("Voz ligada.", true);
  else synth?.cancel();
});
$(".speak").addEventListener("change", () => ($(".speakTop").checked = !!prefs.speak));
$(".lock").addEventListener("change", (e) => a2.widgets.lock(e.target.checked).catch(() => {}));

for (const tab of document.querySelectorAll(".tab")) {
  tab.addEventListener("click", () => {
    for (const t of document.querySelectorAll(".tab")) t.classList.toggle("isActive", t === tab);
    for (const p of document.querySelectorAll(".pane")) p.hidden = p.dataset.pane !== tab.dataset.tab;
  });
}

$(".test").addEventListener("click", async () => {
  const was = gameOpen;
  gameOpen = true; // so the big text shows even with the game shut
  await placeWidget();
  live = { name: "Ludra da Eternidade (teste)", short: "LUDRA", pct: 62.4, approx: false, next: { pct: 60, title: "BINGO 1" }, marks: [60, 45, 33, 25, 10], cur: 121_400_000, pullAt: Date.now() - 214_000, dps: 520_000, enrage: 600 };
  renderLive();
  window.bossLive?.(live, { stagger: 64, aggro: "Maximus", aggro_class: "templar", aggro_me: false });
  engine_call_test();
  setTimeout(() => {
    gameOpen = was;
    live = null;
    liveKey = "";
    renderLive();
    window.bossLive?.(null, null);
    placeWidget();
  }, 9000);
});
// The "Testar aviso" key: only the big text (no fake boss, meter or death
// card), and not during a fight, where it would cover a real call. Says
// whether it was shown.
window.ludraTestCall = async () => {
  if (live) return false;
  const was = gameOpen;
  gameOpen = true; // so the big text shows even with the game shut
  await placeWidget();
  engine_call_test();
  setTimeout(() => {
    gameOpen = was;
    placeWidget();
  }, 8000);
  return true;
};
function engine_call_test() {
  const at = Date.now();
  shown = [{ kind: "cast", text: "BINGO!", sub: "Raio revela o quadrado. Todos no azul. Depois, batam tudo.", end: at + 6000, until: at + 7500 }];
  say("BINGO! Raio revela o quadrado. Todos no azul. Depois, batam tudo.", true);
  send();
}

$(".learn").addEventListener("click", () => {
  const learnt = engine.learnThresholds();
  const parts = [];
  const next = { ...prefs.thresholds };
  for (const [key, m] of Object.entries(learnt)) {
    next[key] = { ...(next[key] || {}), ...m };
    for (const [id, pct] of Object.entries(m)) {
      const t = DATA.bosses[key].hp.find((x) => x.id === id);
      parts.push(`${t ? t.title : id}: ${String(pct).replace(".", ",")}%`);
    }
  }
  $(".learnNote").textContent = parts.length ? `Ajustado: ${parts.join(" · ")}` : "Ainda não há lutas no registro para ajustar.";
  prefs.thresholds = next;
  save();
  engine.setPrefs(enginePrefs());
  renderBosses();
});
$(".copy").addEventListener("click", async () => {
  const text = logLines(0).join("\n");
  const ta = $(".logText");
  try {
    await navigator.clipboard.writeText(text);
    $(".learnNote").textContent = "Copiado. Cole no Discord.";
    ta.hidden = true;
  } catch {
    // The sandbox may block the clipboard: show the text to copy by hand.
    ta.hidden = false;
    ta.value = text;
    ta.select();
    $(".learnNote").textContent = "Selecione o texto abaixo e copie (Ctrl+C).";
  }
});
$(".clearLog").addEventListener("click", () => {
  engine.setLog([]);
  a2.storage.set("log", []).catch(() => {});
  renderLog();
});

// ---- The meter ---------------------------------------------------------

const atOf = (meta) => (meta && typeof meta.at === "number" ? meta.at : Date.now());
a2.on("decoded:npc-hp", (d, meta) => engine.hp(d, atOf(meta)));
a2.on("decoded:spawn", (d) => engine.spawn(d));
a2.on("decoded:boss-cast", (d, meta) => engine.cast(d, atOf(meta), "cast"));
a2.on("decoded:boss-skill", (d, meta) => engine.cast(d, atOf(meta), "use"));
a2.on("decoded:boss-buff", (d, meta) => engine.buff(d, atOf(meta)));
a2.on("game", (d) => {
  const open = !!(d && d.running);
  if (open === gameOpen) return;
  gameOpen = open;
  if (!open) {
    engine.clear();
    shown = [];
  }
  placeWidget();
});
a2.on("locked", (on) => {
  $(".lock").checked = !!on;
});
a2.on("widget-message", ({ data }) => {
  if (data && data.open) a2.window?.show?.();
  if (data && data.hello) send(); // a widget just loaded: what was sent before it was lost
});

if (synth) {
  loadVoices();
  if (typeof synth.addEventListener === "function") synth.addEventListener("voiceschanged", loadVoices);
  else synth.onvoiceschanged = loadVoices;
} else loadVoices();

(async () => {
  const stored = await a2.storage.get("prefs").catch(() => null);
  if (stored && typeof stored === "object") prefs = { ...DEFAULTS, ...stored };
  // The mechanics come set up: the same calls, at the same %, for everyone.
  for (const k of ["castCalls", "hpCalls", "prewarn", "thresholds", "off", "enrage"]) prefs[k] = DEFAULTS[k];
  const log = await a2.storage.get("log").catch(() => null);
  engine.setLog(log);
  engine.setPrefs(enginePrefs());
  $(".lock").checked = await a2.widgets.locked().catch(() => false);
  showPrefs();
  loadVoices();
  renderBosses();
  for (const el of document.querySelectorAll('[data-pane="mec"] input, [data-pane="mec"] select')) el.disabled = true;
  renderLive();
  renderLog();
  placeWidget();
  a2.ready();
})();

// ---- Sending the log to the people who tune the calls -------------------

const logLines = (from) =>
  engine
    .getLog()
    .filter((e) => e.at > from)
    .map((e) => `${new Date(e.at).toISOString()}\t${BOSS_NAME(e.boss)}\t${e.what?.title || "?"}${e.what?.n > 1 ? ` #${e.what.n}` : ""}\t${e.pct ?? ""}\t${e.since != null ? (e.since / 1000).toFixed(1) + "s" : ""}\t${e.diff || ""}\t${e.code || ""}`);
// The mechanics' lines and the deaths' ("MORTE"), in time order.
const allLines = (from) => {
  const ats = engine.getLog().filter((e) => e.at > from).map((e) => e.at);
  const mech = logLines(from).map((l, i) => [ats[i], l]);
  // For each death: the mechanic just before it, and how many of the party
  // died with it (3 or more in 2 s: a mechanic that wiped them).
  const log = engine.getLog();
  const ctxOf = (x) => {
    const m = log.filter((e) => e.at <= x.at + 500 && x.at - e.at <= 12000 && e.what && !/^(skill|efeito) /.test(e.what.title || "")).at(-1);
    const group = recapLog.filter((y) => Math.abs(y.at - x.at) <= 2000).length;
    return { mech: m ? String(m.what.title || "").replace(/!/g, "") : "", group };
  };
  const dead = recapLog.filter((x) => x.at > from).map((x) => [x.at, R.logLine(x.r, x.at, ctxOf(x))]);
  // The Bingo radar's lines (radarctl.js): positions, explosions, effects.
  const radar = window.radarLogLines?.(from) || [];
  return [...mech, ...dead, ...radar].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
};
window.ludraLogLines = (from) => allLines(from);
let sentUpTo = Number(localStorage.getItem("ludra:sentUpTo")) || 0;
async function sendLog(auto) {
  const lines = allLines(auto ? sentUpTo : 0);
  if (!lines.length) {
    if (!auto) $(".learnNote").textContent = "Ainda não há luta no registro. Depois de uma luta no Ludra (Rahu, Ketu ou Ludra), é só enviar.";
    return;
  }
  const btn = $(".sendLog");
  btn.disabled = true;
  $(".learnNote").textContent = "Enviando…";
  try {
    await window.__TAURI__.core.invoke("send_log", { text: lines.join("\n"), note: `${lines.length} linhas${auto ? " (automático)" : ""}` });
    sentUpTo = Math.max(...engine.getLog().map((e) => e.at), ...recapLog.map((x) => x.at), ...(window.radarLogLines?.(sentUpTo) || []).map((x) => x[0]), sentUpTo);
    try {
      localStorage.setItem("ludra:sentUpTo", String(sentUpTo));
    } catch {}
    $(".learnNote").textContent = "Enviado. Valeu por ajudar!";
  } catch (err) {
    $(".learnNote").textContent = String(err);
  }
  btn.disabled = false;
}
$(".sendLog").addEventListener("click", () => sendLog(false));
{
  const sw = $(".autoSend");
  sw.checked = localStorage.getItem("ludra:autoSend") === "1";
  sw.addEventListener("change", () => {
    try {
      localStorage.setItem("ludra:autoSend", sw.checked ? "1" : "0");
    } catch {}
  });
}
// The boss gone (dead, or the group wiped): a few seconds on, the new lines go.
window.fightEnded = () => {
  if ($(".autoSend").checked) setTimeout(() => sendLog(true), 5000);
};
