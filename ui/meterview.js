// The damage table, as in the meters players know: one row per player, with
// the class's emblem, the name, damage per second, the last 10 seconds' and
// the total, the bar the share of the group's damage.
(function () {
  const COLORS = { templar: "#3b6fe0", gladiator: "#2fb5e8", cleric: "#e2b23a", chanter: "#f08a24", spiritmaster: "#d84fd8", sorcerer: "#8a5cf0", ranger: "#2ec4a0", assassin: "#4ccf5a", fighter: "#e05050" };
  const NAMES = { templar: "Templar", gladiator: "Gladiador", cleric: "Clérigo", chanter: "Chanter", spiritmaster: "Espiritualista", sorcerer: "Feiticeiro", ranger: "Arqueiro", assassin: "Assassino", fighter: "Lutador" };
  const short = (n) => {
    n = Number(n) || 0;
    const f = (v, u) => `${v.toFixed(v >= 1000 ? 0 : 1).replace(".", ",")}${u}`;
    if (n >= 1e9) return f(n / 1e9, "B");
    if (n >= 1e6) return f(n / 1e6, "M");
    if (n >= 1e3) return f(n / 1e3, "K");
    return String(Math.round(n));
  };
  const clock = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const icon = (cls) => {
    const i = el("span", "mIcon");
    if (cls && cls !== "fighter") {
      const img = el("img");
      img.src = `classes/${cls}.png`;
      img.alt = NAMES[cls] || "";
      i.append(img);
    } else i.textContent = (NAMES[cls] || "?").slice(0, 1);
    return i;
  };
  // "Esconder nomes" (names.js): the name to draw; the data keeps the real one.
  const N = () => window.LudraNames;
  // v: the view the name comes from ("Testar" numbers its made-up players on its own).
  const shown = (name, info, scope, v) => (N() ? N().name(name, info, scope, v) : name);
  // The bottom line: your ping, the key that opens the settings and, once
  // "Esconder nomes" was used, the quick button that flips it (for a live).
  // Locked, a click goes to the game, so the button hides there (meter.css)
  // and only a plain tag says the names are hidden.
  function foot(box, v, opts, neu) {
    const f = el("div", neu ? "mFoot qFoot" : "mFoot");
    // An empty label: the key was turned off (Atalhos de teclado).
    if (window.hotkeyLabel !== "") f.append(el("span", "mKey", `${window.hotkeyLabel || "Alt+E"} opções`));
    const np = N() && N().prefs;
    if (np && np.on && N().active(opts.scope)) f.append(el("span", "mNamesTag", "🙈 nomes ocultos"));
    if (np && N().showButton()) {
      const hidden = N().active(opts.scope);
      const b = el("button", `mNames${np.on ? " on" : ""}`, np.on ? "🙈 Mostrar nomes" : "Esconder nomes");
      b.type = "button";
      b.title = np.on ? "Os nomes estão escondidos. Clique para mostrar." : "Esconde os nomes dos jogadores (para gravar ou fazer live).";
      if (np.on && !hidden) b.title += " Nesta janela eles continuam aparecendo (mude em Início > Esconder nomes).";
      // Not a press on the meter: no drag, no double-click to the settings.
      b.addEventListener("mousedown", (e) => e.stopPropagation());
      b.addEventListener("mouseup", (e) => e.stopPropagation());
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        N().toggle();
      });
      f.append(b);
    }
    // "Mostrar o ping" off: the line keeps the key and the names button only
    // (and goes when nothing is left in it).
    if (opts.ping !== false && neu) f.append(pingTag(v));
    else if (opts.ping !== false) {
      const p = v && v.ping;
      const ping = el("span", `mPing${p == null ? "" : p < 80 ? " good" : p < 150 ? " mid" : " bad"}`, p == null ? "— ms" : `${p} ms`);
      f.append(ping);
    }
    if ((f.children || []).length) box.append(f);
  }
  // opts: { empty, scope, max (rows), cp, now, ping } — the last three are
  // the meter's "O que mostrar" switches, on unless set to false.
  window.renderMeter = function (box, v, opts = {}) {
    // "Visual do medidor": the new one (as the meter players know from
    // QuestLog: solid class bars, the boss's bar on top) unless "classico".
    if (opts.style !== "classico") return renderNew(box, v, opts);
    box.classList?.remove("ql");
    box.replaceChildren();
    box.classList?.toggle("noNow", opts.now === false);
    const rows = (v && v.rows) || [];
    const party = (v && v.party) || [];
    const me = v && v.me;
    const head = el("div", "mHead");
    const top = el("div", "mTop");
    if (!rows.length) {
      // Out of a fight: your group, as the game's party list has it.
      top.append(el("span", "mBrand", "LUDRA BR"));
      if (party.length > 1) top.append(el("span", "mTab", `Grupo · ${party.length}`));
      head.append(top);
      const list = party.length ? party : me && me.name ? [{ ...me, me: true }] : [];
      box.append(head);
      if (!list.length) box.append(el("div", "mEmpty", opts.empty || "Personagem não identificado: dê um TP"));
      else {
        const cols = el("div", "mCols");
        cols.append(el("span", "", ""), el("span", "", ""), el("span", "", "GS"), el("span", "", "CP"));
        box.append(cols);
        for (const m of list) {
          const row = el("div", `mRow mParty${m.me ? " me" : ""}`);
          row.style.setProperty("--c", COLORS[m.class] || "#8892a6");
          row.style.setProperty("--w", "100%");
          const name = el("span", "mName");
          name.append(el("span", "n", shown(m.name, { me: m.me, cls: m.class }, opts.scope, v)));
          if (m.level) name.append(el("span", "cp", `Nv. ${m.level}`));
          row.append(icon(m.class), name, el("span", "mGs", m.gs ? m.gs.toLocaleString("pt-BR") : "—"), el("span", "mCp", m.cp ? short(m.cp) : "—"));
          box.append(row);
        }
      }
      foot(box, v, opts);
      return;
    }
    top.append(el("span", "mBrand", "LUDRA BR"), el("span", "mTime", v && v.time_ms ? clock(v.time_ms) : "0:00"));
    head.append(top);
    const total = el("div", "mTotal");
    total.append(el("b", "", v ? short(v.dps) : "0"), el("span", "", " DPS"));
    head.append(total);
    if (v && v.target) head.append(el("div", "mTarget", v.target));
    box.append(head);
    const top1 = Math.max(...rows.map((r) => r.total)) || 1;
    for (const r of rows.slice(0, opts.max || 12)) {
      const row = el("div", `mRow${r.me ? " me" : ""}`);
      row.dataset.id = String(r.id);
      const color = COLORS[r.class] || "#8892a6";
      row.style.setProperty("--c", color);
      // The bar glides from where it was to where it is now (4 updates a second).
      const w = `${Math.max(2, (r.total / top1) * 100)}%`;
      const widths = (box.__w ||= new Map());
      row.style.setProperty("--w", widths.get(r.id) || w);
      widths.set(r.id, w);
      requestAnimationFrame(() => row.style.setProperty("--w", w));
      const name = el("span", "mName");
      const label = shown(r.name, { me: r.me, cls: r.class, id: r.id }, opts.scope, v);
      name.append(el("span", "n", label));
      if (r.cp > 0 && opts.cp !== false) name.append(el("span", "cp", short(r.cp)));
      if (r.deaths > 0) name.append(el("span", "dead", `☠${r.deaths}`));
      const now = el("span", `mNow${r.now > r.dps * 1.05 ? " up" : ""}`, short(r.now));
      row.append(icon(r.class), name, el("span", "mDps", short(r.dps)), now, el("span", "mSum", short(r.total)));
      row.title = `${label}: ${Math.round(r.share)}% do dano do grupo. Clique para ver o detalhe.`;
      box.append(row);
    }
    // Opened with the game already running, the names come with the next
    // area load: until then a player shows as "#id".
    if (rows.some((r) => r.name.startsWith("#"))) box.append(el("div", "mHint", "Dê um TP para o app ver os nomes"));
    foot(box, v, opts);
  };
  // Two decimals for the big number on top ("511,19K"), as meters show it.
  const short2 = (n) => {
    n = Number(n) || 0;
    const f = (v, u) => `${v.toFixed(2).replace(".", ",")}${u}`;
    if (n >= 1e9) return f(n / 1e9, "B");
    if (n >= 1e6) return f(n / 1e6, "M");
    if (n >= 1e3) return f(n / 1e3, "K");
    return String(Math.round(n));
  };
  // The numbers change once a second (the bars glide in between): 4 a
  // second made them flicker and hard to read.
  const NUM_MS = 1000;
  function steady(box, key, value, fmt) {
    const m = (box.__nums ||= new Map());
    const now = Date.now();
    const old = m.get(key);
    if (old && now - old.at < NUM_MS) return old.text;
    const text = fmt(value);
    m.set(key, { at: now, text });
    return text;
  }
  // The boss's max HP from what the meter has (HP now and % left); 0: not known.
  const maxOf = (v) => (v && v.target_pct > 0 && v.target_hp > 0 ? v.target_hp / (v.target_pct / 100) : 0);
  // The ping as signal bars (green, yellow, red) and the ms.
  function pingTag(v) {
    const p = v && v.ping;
    const lvl = p == null ? 0 : p < 80 ? 3 : p < 150 ? 2 : 1;
    const s = el("span", `mPing qPing${p == null ? "" : lvl === 3 ? " good" : lvl === 2 ? " mid" : " bad"}`);
    const bars = el("span", "qBars");
    const on = p == null ? 0 : p < 80 ? 4 : p < 150 ? 3 : p < 250 ? 2 : 1;
    for (let i = 1; i <= 4; i++) bars.append(el("i", i <= on ? "on" : ""));
    s.append(bars, el("span", "", p == null ? "— ms" : `${p} ms`));
    return s;
  }
  // What the new meter can count: damage done, healing done, damage taken.
  const MODES = {
    dano: { tab: "Dano", unit: "DPS", tip: "Dano causado por cada um", of: "do dano (ou da vida do boss)", empty: "Ninguém causou dano ainda." },
    cura: { tab: "Cura", unit: "HPS", tip: "Cura feita por cada um (Clérigo, Chanter...)", of: "da cura do grupo", empty: "Ninguém curou ainda nesta luta." },
    recebido: { tab: "Recebido", unit: "recebido/s", tip: "Dano que cada um levou", of: "do dano que o grupo levou", empty: "Ninguém levou dano ainda nesta luta." },
  };
  // The rows of a mode: { r, per (per second), total }, biggest first, only who has some.
  function modeRows(rows, mode, secs) {
    const pick = mode === "cura" ? (r) => [r.hps || (r.heal || 0) / secs, r.heal || 0] : mode === "recebido" ? (r) => [(r.taken || 0) / secs, r.taken || 0] : (r) => [r.dps, r.total];
    return rows
      .map((r) => {
        const [per, total] = pick(r);
        return { r, per, total };
      })
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
  }
  // The new look. Fight: header (time, group DPS), the boss's bar (HP left,
  // time to kill, HP), one solid bar per player in the class's colour.
  // Out of a fight: your group with GS and CP, in the same bars.
  function renderNew(box, v, opts) {
    box.replaceChildren();
    box.classList?.add("ql");
    box.classList?.toggle("noNow", opts.now !== true);
    const rows = (v && v.rows) || [];
    const party = (v && v.party) || [];
    const me = v && v.me;
    const head = el("div", "qHead");
    const top = el("div", "qTop");
    top.append(el("span", "qBrand", "LUDRA BR"));
    if (!rows.length) {
      if (party.length > 1) top.append(el("span", "mTab", `Grupo · ${party.length}`));
      head.append(top);
      box.append(head);
      const list = party.length ? party : me && me.name ? [{ ...me, me: true }] : [];
      if (!list.length) box.append(el("div", "mEmpty", opts.empty || "Personagem não identificado: dê um TP"));
      for (const m of list) {
        const row = el("div", `qRow qIdle${m.me ? " me" : ""}`);
        row.style.setProperty("--c", COLORS[m.class] || "#8892a6");
        row.style.setProperty("--w", "100%");
        const name = el("span", "qName");
        if (m.me) name.append(el("span", "qMe", "›"));
        name.append(el("span", "n", shown(m.name, { me: m.me, cls: m.class }, opts.scope, v)));
        if (m.level) name.append(el("span", "qCp", `Nv. ${m.level}`));
        row.append(icon(m.class), name, el("span", "qGs", m.gs ? `GS ${m.gs.toLocaleString("pt-BR")}` : ""), el("span", "qSum", m.cp ? short(m.cp) : "—"));
        box.append(row);
      }
      foot(box, v, opts, true);
      return;
    }
    top.append(el("span", "qTime", v && v.time_ms ? clock(v.time_ms) : "0:00"));
    // "Dano / Cura / Recebido": what the table counts (the buttons on top,
    // or Medidor de dano > O que mostrar). The rows of that mode, sorted by it.
    const mode = MODES[opts.mode] ? opts.mode : "dano";
    if (opts.tabs !== false) {
      const tabs = el("span", "qTabs");
      for (const [k, m] of Object.entries(MODES)) {
        const b = el("button", `qTabBtn${k === mode ? " on" : ""}`, m.tab);
        b.type = "button";
        b.dataset.mode = k;
        b.title = m.tip;
        // Not a press on the meter: no drag, no double-click to the settings.
        b.addEventListener("mousedown", (e) => e.stopPropagation());
        b.addEventListener("mouseup", (e) => e.stopPropagation());
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          window.onMeterMode?.(k);
        });
        tabs.append(b);
      }
      top.append(tabs);
    }
    head.append(top);
    const secs = Math.max(1, ((v && v.time_ms) || 0) / 1000);
    const items = modeRows(rows, mode, secs);
    const total = el("div", "qTotal");
    const sumPer = mode === "dano" ? (v ? v.dps : 0) : items.reduce((a, x) => a + x.per, 0);
    total.append(el("b", `q_${mode}`, steady(box, `${mode}:sum`, sumPer, short2)), el("span", "", ` ${MODES[mode].unit}`));
    head.append(total);
    const max = maxOf(v);
    // The boss's bar: its HP left fills it; on the right, the time it dies
    // in at this DPS and the HP left ("Barra do boss" in O que mostrar).
    if (v && v.target && opts.boss !== false) {
      const bar = el("div", `qBoss${v.target_pct != null ? "" : " noHp"}`);
      bar.style.setProperty("--hp", `${Math.max(0, Math.min(100, v.target_pct != null ? v.target_pct : 100))}%`);
      bar.append(el("span", "qBossName", v.target));
      if (v.target_pct != null && v.target_hp > 0) {
        const right = el("span", "qBossRight");
        const kill = v.dps > 0 ? v.target_hp / v.dps : 0;
        if (kill > 0 && kill < 3600) right.append(el("span", "qKill", `⏱ ${steady(box, "kill", kill * 1000, clock)}`));
        right.append(el("b", "", steady(box, "hp", v.target_hp, short2)));
        bar.append(right);
      }
      head.append(bar);
      const st = v.boss && v.boss.stagger;
      if (st != null) {
        const sg = el("div", "qStagger");
        sg.style.setProperty("--s", `${Math.max(0, Math.min(100, st))}%`);
        sg.title = "Stagger";
        head.append(sg);
      }
    }
    box.append(head);
    const top1 = Math.max(...items.map((x) => x.total)) || 1;
    const groupSum = items.reduce((a, x) => a + x.total, 0) || 1;
    if (!items.length) box.append(el("div", "mEmpty", MODES[mode].empty));
    for (const { r, per, total: tot } of items.slice(0, opts.max || 12)) {
      const row = el("div", `qRow${r.me ? " me" : ""}`);
      row.dataset.id = String(r.id);
      row.style.setProperty("--c", COLORS[r.class] || "#8892a6");
      // The bar glides from where it was to where it is now.
      const w = `${Math.max(1, (tot / top1) * 100)}%`;
      const widths = (box.__w ||= new Map());
      const wk = `${mode}:${r.id}`;
      row.style.setProperty("--w", widths.get(wk) || w);
      widths.set(wk, w);
      requestAnimationFrame(() => row.style.setProperty("--w", w));
      const name = el("span", "qName");
      const label = shown(r.name, { me: r.me, cls: r.class, id: r.id }, opts.scope, v);
      if (r.me) name.append(el("span", "qMe", "›"));
      name.append(el("span", "n", label));
      if (r.cp > 0 && opts.cp !== false) name.append(el("span", "qCp", short(r.cp)));
      if (r.deaths > 0) name.append(el("span", "qDead", `☠${r.deaths}`));
      // %: damage, of the boss's whole HP (as QuestLog) when it is known;
      // else (and for heals and damage taken) of the group's.
      const pct = mode === "dano" && opts.pct !== "grupo" && max > 0 ? (tot / max) * 100 : (tot / groupSum) * 100;
      const k = `${mode}:${r.id}`;
      const now = el("span", `qNow${mode === "dano" && r.now > r.dps * 1.05 ? " up" : ""}`, mode === "dano" ? steady(box, `n${k}`, r.now, short) : "");
      row.append(
        icon(r.class),
        name,
        el("span", "qDps", steady(box, `d${k}`, per, short)),
        now,
        el("span", "qPct", `${steady(box, `p${k}`, pct, (x) => (Number(x) || 0).toFixed(1).replace(".", ","))}%`),
        el("span", "qSum", steady(box, `t${k}`, tot, short))
      );
      row.title = `${label}: ${pct.toFixed(1).replace(".", ",")}% ${MODES[mode].of}. Clique para ver o detalhe.`;
      box.append(row);
    }
    if (rows.some((r) => r.name.startsWith("#"))) box.append(el("div", "mHint", "Dê um TP para o app ver os nomes"));
    foot(box, v, opts, true);
  }
  // How see-through the meter over the game is. In a fight: the player's
  // "Opacidade". Out of one ("Fora da luta"): "fade" at half of it (to see
  // the game behind), "show" as in a fight, "hide" gone, except while the
  // player is placing the boxes (or it could not be found to drag). 0: hidden.
  const idleAlpha = (mode, fight, arranging, alpha = 1) => {
    if (fight || mode === "show") return alpha;
    if (mode === "hide" && !arranging) return 0;
    return alpha * 0.5;
  };
  window.meterKit = { COLORS, NAMES, short, short2, clock, icon, el, shown, idleAlpha, maxOf, MODES, modeRows };
})();
