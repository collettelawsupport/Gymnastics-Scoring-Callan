/* Callan · Gymnastics Scores — no build step, no dependencies. */
(function () {
  "use strict";

  const D = window.GYM_DATA;
  const EVENTS = D.events;
  const GOAL = D.goal;
  const STORE_KEY = "callan-gym-scores-v1";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const SECTIONS = [
    { id: "goal", label: "Move-up goal & next meet" },
    { id: "averages", label: "Event averages" },
    { id: "compare", label: "Last year vs this year" },
    { id: "trend", label: "Score trend" },
    { id: "meets", label: "Meets & schedule" },
    { id: "sheet", label: "Scoresheet" }
  ];
  const LATEST = D.seasons[D.seasons.length - 1].id;
  const TEAM = D.team || null;
  const HOME = new Set(((TEAM && TEAM.homeLocations) || []).map((s) => s.trim().toLowerCase()));
  const isHome = (m) => !!m.location && HOME.has(m.location.trim().toLowerCase());
  const HOME_BADGE = `<span class="home-badge" title="Meet at her own gym"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5"/></svg>Home gym</span>`;

  /* ---------------------------------------------------------------- state */

  function defaults() {
    return {
      season: LATEST,
      scores: {},        // meetId -> { beam, floor, vault, bars } (overrides data.js)
      extraMeets: [],    // meets added in the app
      meetPrefs: {},     // meetId -> { counts: true|false } (overrides data.js)
      show: Object.fromEntries(SECTIONS.map((s) => [s.id, true])),
      collapsed: {},
      deltas: true,
      trendMetric: "total",
      meetFilter: "all",
      sheetScope: "season"
    };
  }

  function load() {
    const d = defaults();
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return d;
      const s = JSON.parse(raw);
      const merged = Object.assign(d, s, { show: Object.assign(d.show, s.show || {}) });
      if (!D.seasons.some((x) => x.id === merged.season)) merged.season = LATEST;
      return merged;
    } catch (e) {
      return d;
    }
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      toast("Couldn't save in this browser (private mode?)");
      return false;
    }
  }

  /* -------------------------------------------------------------- helpers */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const isNum = (v) => typeof v === "number" && isFinite(v);
  const round3 = (x) => Math.round(x * 1000) / 1000;
  const f3 = (v) => (isNum(v) ? v.toFixed(3) : "—");
  const pad = (n) => String(n).padStart(2, "0");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseISO(s) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  function daysUntil(iso) {
    return Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000);
  }
  function fmtRange(m) {
    if (!m.start) return "";
    const a = parseISO(m.start);
    const b = parseISO(m.end || m.start);
    const y = b.getFullYear();
    if (+a === +b) return `${MON[a.getMonth()]} ${a.getDate()}, ${y}`;
    if (a.getFullYear() !== b.getFullYear())
      return `${MON[a.getMonth()]} ${a.getDate()}, ${a.getFullYear()} – ${MON[b.getMonth()]} ${b.getDate()}, ${y}`;
    if (a.getMonth() === b.getMonth()) return `${MON[a.getMonth()]} ${a.getDate()}–${b.getDate()}, ${y}`;
    return `${MON[a.getMonth()]} ${a.getDate()} – ${MON[b.getMonth()]} ${b.getDate()}, ${y}`;
  }
  function fmtDelta(d) {
    if (!isNum(d)) return "";
    if (Math.abs(d) < 0.0005) return "±0.000";
    return (d > 0 ? "+" : "−") + Math.abs(d).toFixed(3);
  }
  function deltaHTML(d, suffix) {
    if (!isNum(d)) return "";
    const dir = Math.abs(d) < 0.0005 ? "flat" : d > 0 ? "up" : "down";
    const glyph = dir === "up" ? "▲" : dir === "down" ? "▼" : "■";
    return `<span class="delta delta-${dir}"><span aria-hidden="true">${glyph}</span> ${fmtDelta(d)}${suffix ? ` <span class="delta-suffix">${suffix}</span>` : ""}</span>`;
  }
  function mapsLink(address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  }

  /** Accepts "9.25", "9,25", or shorthand "925" → 9.25, "8725" → 8.725. */
  function parseScore(str) {
    let s = String(str || "").trim().replace(",", ".");
    if (s === "") return { value: null, ok: true };
    if (/^\d+$/.test(s) && Number(s) > 10) s = s[0] + "." + s.slice(1);
    if (!/^\d*\.?\d*$/.test(s) || s === ".") return { ok: false };
    const v = Number(s);
    if (!isFinite(v) || v < 0 || v > 10) return { ok: false };
    return { value: round3(v), ok: true };
  }

  /* ----------------------------------------------------------------- data */

  const seasonById = (id) => D.seasons.find((s) => s.id === id);
  function otherSeason(id) {
    const i = D.seasons.findIndex((s) => s.id === id);
    return D.seasons[i > 0 ? i - 1 : i + 1] || null;
  }

  function meetsFor(seasonId) {
    const s = seasonById(seasonId);
    const base = s.meets.map((m, i) => Object.assign({}, m, { seasonId, custom: false, order: i }));
    const extra = state.extraMeets
      .filter((m) => m.seasonId === seasonId)
      .map((m, i) => Object.assign({}, m, { custom: true, order: 1000 + i }));
    const all = base.concat(extra).map((m) => {
      const override = state.scores[m.id];
      const prefs = state.meetPrefs[m.id] || {};
      return Object.assign(m, {
        seedScores: m.scores || null,
        scores: Object.assign({}, override || m.scores || {}),
        edited: !!override,
        counts: typeof prefs.counts === "boolean" ? prefs.counts : m.countsTowardGoal !== false
      });
    });
    // Undated meets keep their listed order and come first; dated meets sort by date.
    all.sort((a, b) => {
      if (!!a.start !== !!b.start) return a.start ? 1 : -1;
      if (a.start && b.start && a.start !== b.start) return a.start < b.start ? -1 : 1;
      return a.order - b.order;
    });
    return all;
  }
  function allMeets() {
    return D.seasons.flatMap((s) => meetsFor(s.id));
  }
  function findMeet(id) {
    return allMeets().find((m) => m.id === id) || null;
  }

  const evScore = (m, k) => (isNum(m.scores[k]) ? m.scores[k] : null);
  function total(m) {
    let t = 0;
    for (const e of EVENTS) {
      const v = evScore(m, e.key);
      if (v === null) return null;
      t += v;
    }
    return round3(t);
  }
  function partial(m) {
    let sum = 0, n = 0;
    for (const e of EVENTS) {
      const v = evScore(m, e.key);
      if (v !== null) { sum += v; n++; }
    }
    return { sum: round3(sum), n };
  }
  function summarize(vals) {
    if (!vals.length) return { n: 0, avg: null, best: null, low: null };
    return {
      n: vals.length,
      avg: vals.reduce((a, b) => a + b, 0) / vals.length,
      best: Math.max.apply(null, vals),
      low: Math.min.apply(null, vals)
    };
  }
  function stats(seasonId, excludeId) {
    const meets = meetsFor(seasonId).filter((m) => m.id !== excludeId);
    const ev = {};
    for (const e of EVENTS) ev[e.key] = summarize(meets.map((m) => evScore(m, e.key)).filter((v) => v !== null));
    const totals = meets.map(total).filter((v) => v !== null);
    const hits = meets.filter((m) => m.counts && total(m) !== null && total(m) >= GOAL.score);
    return { meets, ev, total: summarize(totals), hits };
  }

  /** Move-up status for a season: base rule (2× 36+) and the optional
   *  handbook rule (1× 36+ with a 35+ all-around average). Only meets that
   *  "count toward the move-up goal" and have a full all-around score are used. */
  function goalStatus(seasonId, excludeId) {
    const alt = seasonById(seasonId).altGoal || null;
    const all = meetsFor(seasonId);
    const counted = all.filter((m) => m.id !== excludeId && m.counts && total(m) !== null);
    const sum = counted.reduce((a, m) => a + total(m), 0);
    const n = counted.length;
    const avg = n ? round3(sum / n) : null;
    const hits = counted.filter((m) => total(m) >= GOAL.score);
    const avgOk = !!alt && avg !== null && avg >= alt.average;
    const pathA = hits.length >= GOAL.count;
    const pathB = !!alt && hits.length >= alt.count && avgOk;
    const remaining = all.some((m) => m.id !== excludeId && m.counts && (status(m) === "upcoming" || status(m) === "live"));
    const needNext = alt ? round3(alt.average * (n + 1) - sum) : null; // all-around needed next meet for a 35 average
    return { alt, hits, n, sum, avg, avgOk, pathA, pathB, reached: pathA || pathB, remaining, needNext };
  }

  function status(m) {
    const p = partial(m);
    const t = todayISO();
    const end = m.end || m.start;
    if (p.n === EVENTS.length) return "complete";
    if (m.start && t >= m.start && t <= end) return "live";
    if (p.n > 0) return "partial";
    if (!m.start) return "empty";
    return end < t ? "past" : "upcoming";
  }
  function nextMeet() {
    const t = todayISO();
    return meetsFor(LATEST).find((m) => m.start && (m.end || m.start) >= t && status(m) !== "complete") || null;
  }
  function suggestedMeet() {
    const t = todayISO();
    const all = allMeets();
    const live = all.find((m) => m.start && t >= m.start && t <= (m.end || m.start));
    if (live) return live;
    const recent = all.find((m) => m.start && (m.end || m.start) < t && daysUntil(m.end || m.start) >= -3 && status(m) !== "complete");
    return recent || nextMeet() || all[all.length - 1];
  }

  /* --------------------------------------------------------------- render */

  const app = $("#app");

  function render() {
    renderSeasonToggle();
    const html = [];
    if (state.show.goal) html.push(renderGoal());
    if (state.show.averages) html.push(renderAverages());
    if (state.show.compare) html.push(renderCompare());
    if (state.show.trend) html.push(renderTrend());
    if (state.show.meets) html.push(renderMeets());
    if (state.show.sheet) html.push(renderSheet());
    if (!html.length)
      html.push(`<div class="empty-all"><p>Everything is hidden.</p><button type="button" class="ghost-btn" data-action="show-all">Show all sections</button></div>`);
    // Keep open meet rows open across re-renders.
    const open = new Set($$("details.meet[open]", app).map((d) => d.dataset.meet));
    app.innerHTML = html.join("");
    open.forEach((id) => { const d = $(`details.meet[data-meet="${CSS.escape(id)}"]`, app); if (d) d.open = true; });
    drawCharts();
  }

  function renderSeasonToggle() {
    const el = $("#seasonToggle");
    const idx = D.seasons.findIndex((s) => s.id === state.season);
    el.style.setProperty("--n", D.seasons.length);
    el.style.setProperty("--i", idx);
    el.innerHTML =
      `<span class="season-thumb" aria-hidden="true"></span>` +
      D.seasons
        .map(
          (s) => `<button type="button" role="radio" aria-checked="${s.id === state.season}" tabindex="${s.id === state.season ? 0 : -1}" data-season="${s.id}">
            <span class="st-main">${esc(s.short)}</span><span class="st-sub">${esc(s.label)}</span></button>`
        )
        .join("");
  }

  function card(id, title, sub, body, tools) {
    const collapsed = !!state.collapsed[id];
    return `<section class="card${collapsed ? " is-collapsed" : ""}" data-section="${id}">
      <div class="card-head">
        <button type="button" class="card-toggle" data-toggle="${id}" aria-expanded="${!collapsed}" aria-controls="body-${id}">
          <span class="card-titles"><span class="card-title">${title}</span>${sub ? `<span class="card-sub">${sub}</span>` : ""}</span>
          <svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>
        </button>
        ${tools ? `<div class="card-tools">${tools}</div>` : ""}
      </div>
      <div class="card-body-wrap"${collapsed ? " inert" : ""}><div class="card-body" id="body-${id}">${body}</div></div>
    </section>`;
  }

  function selectHTML(name, value, options, label) {
    return `<span class="select select-sm"><select data-control="${name}" aria-label="${esc(label)}">${options
      .map((o) => `<option value="${esc(o.value)}"${o.value === value ? " selected" : ""}>${esc(o.label)}</option>`)
      .join("")}</select></span>`;
  }

  /* --- goal */
  function renderGoal() {
    const season = seasonById(state.season);
    const st = stats(state.season);
    const gs = goalStatus(state.season);
    const alt = gs.alt;
    const hits = gs.hits;
    const totals = st.meets.filter((m) => total(m) !== null);

    const hitMedals = (count) => Array.from({ length: count }, (_, i) => {
      const h = hits[i];
      return h
        ? `<div class="medal is-hit"><span class="medal-icon" aria-hidden="true">✓</span><span class="medal-score">${f3(total(h))}</span><span class="medal-meet">${esc(h.name)}</span></div>`
        : `<div class="medal"><span class="medal-icon" aria-hidden="true">${count > 1 ? i + 1 : "1"}</span><span class="medal-score">${GOAL.score}+</span><span class="medal-meet">Still to earn</span></div>`;
    }).join("");
    const extraHits = hits.length > GOAL.count ? `<p class="muted small">${hits.length} scores of ${GOAL.score}+ this season.</p>` : "";

    let paths;
    if (alt) {
      const avgMedal = `<div class="medal${gs.avgOk ? " is-hit" : ""}">
          <span class="medal-icon medal-icon-text" aria-hidden="true">${gs.avgOk ? "✓" : "AVG"}</span>
          <span class="medal-score">${gs.avg !== null ? f3(gs.avg) : `${alt.average}+`}</span>
          <span class="medal-meet">${gs.avg === null ? "Season avg" : gs.avgOk ? "Season avg ✓" : `Avg · needs ${alt.average}+`}</span>
        </div>`;
      const pathCard = (n, met, title, inner) => `<div class="path${met ? " is-met" : ""}">
          <div class="path-head"><span class="path-tag">Option ${n}</span><span class="path-status">${met ? "✓ Met" : "Not yet"}</span></div>
          <div class="path-title">${title}</div>
          <div class="medals">${inner}</div>
        </div>`;
      paths = `<div class="paths">
          ${pathCard(1, gs.pathA, `Two scores of ${GOAL.score}+`, hitMedals(GOAL.count))}
          <div class="path-or" aria-hidden="true"><span>or</span></div>
          ${pathCard(2, gs.pathB, `${alt.count === 1 ? "One" : alt.count} ${GOAL.score}+ and a ${alt.average}+ average`, hitMedals(alt.count) + avgMedal)}
        </div>${extraHits}`;
    } else {
      paths = `<div class="medals">${hitMedals(GOAL.count)}</div>${extraHits}`;
    }

    let meter = "";
    if (totals.length) {
      const vals = totals.map(total);
      const lo = Math.min(30, Math.floor(Math.min.apply(null, vals)));
      const hi = Math.max(GOAL.score + 1, Math.ceil(Math.max.apply(null, vals)));
      const pos = (v) => ((v - lo) / (hi - lo)) * 100;
      const best = st.total.best;
      const gap = GOAL.score - best;
      meter = `<div class="meter" role="img" aria-label="All-around scores this season on a ${lo} to ${hi} scale; goal ${GOAL.score}">
          <div class="meter-track">
            ${gs.n ? `<div class="meter-fill" style="width:${pos(Math.max.apply(null, totals.filter((m) => m.counts).map(total)))}%"></div>` : ""}
            <div class="meter-goal" style="left:${pos(GOAL.score)}%"><span>${GOAL.score}</span></div>
            ${alt && alt.average > lo ? `<div class="meter-goal is-alt" style="left:${pos(alt.average)}%"><span>${alt.average} avg</span></div>` : ""}
            ${totals.map((m) => `<span class="meter-dot${!m.counts ? " is-uncounted" : total(m) >= GOAL.score ? " is-hit" : ""}" style="left:${pos(total(m))}%" title="${esc(m.name)}: ${f3(total(m))}${m.counts ? "" : " (not counted toward moving up)"}"></span>`).join("")}
          </div>
          <div class="meter-scale"><span>${lo}</span><span>${hi}</span></div>
        </div>
        ${totals.some((m) => !m.counts) ? `<p class="muted small meter-note"><span class="meter-key" aria-hidden="true"></span>Not counted toward moving up: ${totals.filter((m) => !m.counts).map((m) => esc(m.name)).join(", ")}</p>` : ""}
        <div class="goal-facts">
          <div><span class="fact-label">Best all-around</span><span class="fact-value">${f3(best)}</span></div>
          <div><span class="fact-label">${gap > 0 ? `To reach ${GOAL.score}` : `Over ${GOAL.score} by`}</span><span class="fact-value">${f3(Math.abs(gap))}</span>${gap > 0 ? `<span class="fact-sub">+${f3(gap / EVENTS.length)} per event</span>` : ""}</div>
          <div><span class="fact-label">Move-up average</span><span class="fact-value">${f3(gs.avg)}</span><span class="fact-sub">${
            !gs.n ? (gs.remaining ? "Starts at the next counted meet" : "No counted meets")
            : alt && gs.remaining ? (gs.needNext <= 40 ? `${f3(gs.needNext)}+ next meet keeps a ${alt.average} avg` : `${alt.average} avg is out of reach next meet`)
            : `${gs.n} counted meet${gs.n === 1 ? "" : "s"}`}</span></div>
        </div>`;
    } else {
      meter = `<p class="muted">No all-around scores yet for ${esc(season.label)}.</p>`;
    }

    // Strongest event / room to grow
    const ranked = EVENTS.filter((e) => st.ev[e.key].n).sort((a, b) => st.ev[b.key].avg - st.ev[a.key].avg);
    const insight = ranked.length >= 2
      ? `<p class="insight"><span><b>Strongest:</b> ${ranked[0].label} (${f3(st.ev[ranked[0].key].avg)} avg)</span><span><b>Most room to grow:</b> ${ranked[ranked.length - 1].label} (${f3(st.ev[ranked[ranked.length - 1].key].avg)} avg)</span></p>`
      : "";

    let next = "";
    const nm = state.season === LATEST ? nextMeet() : null;
    if (nm) {
      const d = daysUntil(nm.start);
      const when = d < 0 || (d === 0) ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days`;
      next = `<div class="next-meet">
        <div class="next-when"><span class="next-count">${esc(when)}</span><span class="muted small">Next meet</span></div>
        <div class="next-info">
          <div class="next-name">${esc(nm.name)}${isHome(nm) ? HOME_BADGE : ""}</div>
          <div class="muted small">${esc(fmtRange(nm))} · ${esc(nm.location || "")}${nm.affiliation ? ` · ${esc(nm.affiliation)}` : ""}</div>
          ${nm.address ? `<a class="link small" href="${mapsLink(nm.address)}" target="_blank" rel="noopener">${esc(nm.address)} ↗</a>` : ""}
        </div>
      </div>`;
    }

    const when = state.season === LATEST ? "so far" : "in " + esc(season.label);
    let headline;
    if (gs.pathA || (gs.pathB && !gs.remaining)) headline = `<p class="goal-headline is-reached">Goal reached — ready for ${esc(GOAL.nextLevel)}!</p>`;
    else if (gs.pathB) headline = `<p class="goal-headline is-reached">Qualifies right now — keep her average at ${alt.average}+ through the season.</p>`;
    else if (alt) headline = `<p class="goal-headline"><b>${hits.length} of ${GOAL.count}</b> scores of ${GOAL.score}+ ${when}${gs.avg !== null ? ` · average <b>${f3(gs.avg)}</b>` : ""}</p>`;
    else headline = `<p class="goal-headline"><b>${hits.length} of ${GOAL.count}</b> scores of ${GOAL.score}+ ${when}</p>`;

    const rule = alt
      ? `${esc(D.level)} moves up to ${esc(GOAL.nextLevel)} with <b>${GOAL.count} all-around scores of ${GOAL.score}+</b>, or <b>${alt.count === 1 ? "one" : alt.count} ${GOAL.score}+ with a ${alt.average}+ all-around average</b> across the season's meets.${alt.source ? ` <span class="rule-src">Source: ${esc(alt.source)}</span>` : ""}`
      : `${esc(D.level)} moves up to ${esc(GOAL.nextLevel)} after <b>${GOAL.count} all-around scores of ${GOAL.score} or higher</b> in a season.${season.goalNote ? ` <span class="rule-src">${esc(season.goalNote)}</span>` : ""}`;

    const pre = st.meets.filter(isPreseason);
    const preBox = pre.length
      ? `<label class="check-row">
          <input type="checkbox" class="check" data-preseason="${esc(state.season)}"${pre.every((m) => m.counts) ? " checked" : ""}>
          <span><b>Pre-season ${pre.length === 1 ? "meet counts" : "meets count"}</b> toward moving up${pre.length === 1 ? ` <span class="muted">(${esc(pre[0].name)}${isNum(total(pre[0])) ? ` · ${f3(total(pre[0]))}` : ""})</span>` : ""}
          <span class="check-hint">Leave unchecked unless the coach or handbook says it counts.</span></span>
        </label>`
      : "";

    const body = `<p class="muted small goal-rule">${rule}</p>
      ${preBox}
      ${headline}
      ${paths}
      ${meter}
      ${insight}
      ${next}`;
    return card("goal", "Move-up goal", esc(season.label), body);
  }

  /* --- averages */
  function renderAverages() {
    const season = seasonById(state.season);
    const other = otherSeason(state.season);
    const st = stats(state.season);
    const os = other ? stats(other.id) : null;
    const vsLabel = other ? `vs ${other.short.toLowerCase()}` : "";

    function tile(label, s, o, color, big) {
      const d = state.deltas && os && isNum(s.avg) && isNum(o.avg) ? s.avg - o.avg : null;
      return `<div class="tile${big ? " tile-aa" : ""}">
        <div class="tile-label">${color ? `<i class="dot" style="--c:var(--ev-${color})"></i>` : ""}${label}</div>
        <div class="tile-value">${f3(s.avg)}</div>
        ${d !== null ? `<div class="tile-delta">${deltaHTML(d, vsLabel)}</div>` : state.deltas && os && isNum(o.avg) ? `<div class="tile-delta muted small">${esc(other.short)}: ${f3(o.avg)}</div>` : ""}
        <div class="tile-meta">${s.n ? `Best ${f3(s.best)} · ${s.n} meet${s.n === 1 ? "" : "s"}` : "No scores yet"}</div>
      </div>`;
    }
    const tiles = EVENTS.map((e) => tile(e.label, st.ev[e.key], os ? os.ev[e.key] : {}, e.key)).join("") +
      tile("All-around", st.total, os ? os.total : {}, null, true);
    return card("averages", "Event averages", `${esc(season.label)} · average per meet`, `<div class="tiles">${tiles}</div>`);
  }

  /* --- compare (dumbbell) */
  function renderCompare() {
    const a = D.seasons[D.seasons.length - 2];
    const b = D.seasons[D.seasons.length - 1];
    if (!a) return "";
    const legend = `<div class="legend">
      <span class="lg"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" class="dd-a"/></svg>${esc(a.short)} <span class="muted">${esc(a.label)}</span></span>
      <span class="lg"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" class="dd-b"/></svg>${esc(b.short)} <span class="muted">${esc(b.label)}</span></span>
    </div>`;
    return card("compare", "Last year vs this year", "Average per event", `${legend}<div class="chart" id="compareChart"></div>`);
  }

  /* --- trend */
  function renderTrend() {
    const opts = [{ value: "total", label: "All-around" }, { value: "all", label: "All events" }].concat(EVENTS.map((e) => ({ value: e.key, label: e.label })));
    const tools = selectHTML("trendMetric", state.trendMetric, opts, "Trend metric");
    return card("trend", "Score trend", "Every scored meet, both seasons", `<div class="chart" id="trendChart"></div>`, tools);
  }

  /* --- meets */
  function renderMeets() {
    const season = seasonById(state.season);
    const st = stats(state.season);
    const tools = selectHTML("meetFilter", state.meetFilter, [
      { value: "all", label: "All meets" },
      { value: "scored", label: "Scored" },
      { value: "upcoming", label: "Upcoming" },
      { value: "home", label: "Home gym" },
      { value: "away", label: "Away" }
    ], "Filter meets");
    const list = st.meets.filter((m) => {
      const s = status(m);
      if (state.meetFilter === "scored") return s === "complete" || s === "partial" || (s === "live" && partial(m).n > 0);
      if (state.meetFilter === "upcoming") return s === "upcoming" || s === "live";
      if (state.meetFilter === "home") return isHome(m);
      if (state.meetFilter === "away") return !isHome(m);
      return true;
    });

    const rows = list.map((m) => meetRow(m, st)).join("") ||
      `<p class="muted empty">No ${{ upcoming: "upcoming ", scored: "scored ", home: "home-gym ", away: "away " }[state.meetFilter] || ""}meets in ${esc(season.label)}.</p>`;

    const body = `<div class="meet-list">${rows}</div>
      <button type="button" class="add-btn" data-action="add-meet">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg> Add a meet
      </button>`;
    return card("meets", "Meets & schedule", esc(season.label), body, tools);
  }

  function meetRow(m, st) {
    const s = status(m);
    const t = total(m);
    const p = partial(m);
    const date = m.start ? parseISO(m.start) : null;
    const dateBlock = date
      ? `<span class="date-block"><span class="db-mon">${MON[date.getMonth()]}</span><span class="db-day">${date.getDate()}</span></span>`
      : `<span class="date-block date-block-empty" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M4 7h12M6 3v3M14 3v3"/><rect x="3.5" y="5" width="13" height="11.5" rx="2"/></svg></span>`;

    let right;
    if (t !== null) {
      right = `<span class="meet-total${t >= GOAL.score ? " is-hit" : ""}">${f3(t)}${t >= GOAL.score ? `<span class="hit-badge">✓ ${GOAL.score}+</span>` : ""}</span>`;
    } else if (p.n > 0) {
      right = `<span class="chip chip-live">${p.n}/${EVENTS.length} events · ${f3(p.sum)}</span>`;
    } else if (s === "live") {
      right = `<span class="chip chip-live">Today</span>`;
    } else if (s === "upcoming") {
      const d = daysUntil(m.start);
      right = `<span class="chip">${d === 1 ? "Tomorrow" : `In ${d} days`}</span>`;
    } else {
      right = `<span class="chip chip-muted">No scores</span>`;
    }

    const scoreCells = EVENTS.map((e) => {
      const v = evScore(m, e.key);
      const avg = st.ev[e.key].avg;
      const d = state.deltas && v !== null && isNum(avg) && st.ev[e.key].n > 1 ? v - avg : null;
      return `<div class="sc"><span class="sc-label"><i class="dot" style="--c:var(--ev-${e.key})"></i>${e.label}</span><span class="sc-value">${f3(v)}</span>${d !== null ? deltaHTML(d, "vs avg") : ""}</div>`;
    }).join("") + `<div class="sc sc-total"><span class="sc-label">All-around</span><span class="sc-value">${f3(t)}</span></div>`;

    const info = [];
    if (m.start) info.push(`<div><dt>Dates</dt><dd>${esc(fmtRange(m))}</dd></div>`);
    if (m.location) info.push(`<div><dt>Location</dt><dd>${esc(m.location)}</dd></div>`);
    if (m.address) info.push(`<div><dt>Address</dt><dd><a class="link" href="${mapsLink(m.address)}" target="_blank" rel="noopener">${esc(m.address)} ↗</a></dd></div>`);
    if (m.affiliation) info.push(`<div><dt>Affiliation</dt><dd>${esc(m.affiliation)}</dd></div>`);
    if (isHome(m)) info.push(`<div><dt>Host</dt><dd>Her gym — ${TEAM.url ? `<a class="link" href="${esc(TEAM.url)}" target="_blank" rel="noopener">${esc(TEAM.name)} ↗</a>` : esc(TEAM.name)}</dd></div>`);
    if (!m.counts) info.push(`<div><dt>Move-up goal</dt><dd>Not counted${m.affiliation === "PRE-SEASON" ? " (pre-season)" : ""}</dd></div>`);

    const actions = [`<button type="button" class="primary-btn btn-sm" data-action="enter" data-meet="${esc(m.id)}">${p.n ? "Edit scores" : "Enter scores"}</button>`];
    if (m.edited && m.seedScores) actions.push(`<button type="button" class="text-btn" data-action="revert" data-meet="${esc(m.id)}">Revert to original</button>`);
    if (m.custom) actions.push(`<button type="button" class="text-btn danger" data-action="delete-meet" data-meet="${esc(m.id)}">Delete meet</button>`);

    return `<details class="meet meet-${s}" data-meet="${esc(m.id)}">
      <summary>
        ${dateBlock}
        <span class="meet-main"><span class="meet-name">${esc(m.name)}</span><span class="meet-sub">${isHome(m) ? HOME_BADGE : ""}${!m.counts ? `<span class="nc-badge" title="Doesn't count toward moving up">Not counted</span>` : ""}<span class="meet-sub-text">${esc([m.start ? fmtRange(m) : "", m.location].filter(Boolean).join(" · "))}</span></span></span>
        ${right}
        <svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg>
      </summary>
      <div class="meet-body">
        ${p.n || s !== "upcoming" ? `<div class="score-cells">${scoreCells}</div>` : ""}
        ${info.length ? `<dl class="meet-info">${info.join("")}</dl>` : ""}
        <label class="check-row check-row-sm">
          <input type="checkbox" class="check" data-counts="${esc(m.id)}"${m.counts ? " checked" : ""}>
          <span>Counts toward the move-up goal${isPreseason(m) ? ` <span class="muted">(pre-season)</span>` : ""}</span>
        </label>
        <div class="meet-actions">${actions.join("")}</div>
      </div>
    </details>`;
  }

  /* --- scoresheet */
  function renderSheet() {
    const tools = selectHTML("sheetScope", state.sheetScope, [
      { value: "season", label: "Selected season" },
      { value: "both", label: "Both seasons" }
    ], "Scoresheet seasons");
    const seasons = state.sheetScope === "both" ? D.seasons.slice() : [seasonById(state.season)];
    const blocks = seasons.map((season) => {
      const st = stats(season.id);
      const scored = st.meets.filter((m) => partial(m).n > 0);
      const best = {};
      EVENTS.forEach((e) => (best[e.key] = st.ev[e.key].best));
      best.total = st.total.best;
      const cell = (v, k) => `<td class="${isNum(v) && v === best[k] && scored.length > 1 ? "is-best" : ""}${k === "total" && v >= GOAL.score ? " is-hit" : ""}">${f3(v)}</td>`;
      const rows = scored.map((m) => `<tr><th scope="row">${esc(m.name)}${m.start ? `<span class="muted small"> ${MON[parseISO(m.start).getMonth()]} ${parseISO(m.start).getDate()}</span>` : ""}</th>${EVENTS.map((e) => cell(evScore(m, e.key), e.key)).join("")}${cell(total(m), "total")}</tr>`).join("");
      const sumRow = (label, fn) => `<tr><th scope="row">${label}</th>${EVENTS.map((e) => `<td>${f3(fn(st.ev[e.key]))}</td>`).join("")}<td>${f3(fn(st.total))}</td></tr>`;
      return `<div class="sheet-block">
        ${seasons.length > 1 ? `<h3 class="sheet-season">${esc(season.short)} <span class="muted">${esc(season.label)}</span></h3>` : ""}
        ${scored.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th scope="col">Meet</th>${EVENTS.map((e) => `<th scope="col">${e.label}</th>`).join("")}<th scope="col">Total</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot>
            ${sumRow("Average", (s) => s.avg)}
            ${sumRow("Best", (s) => s.best)}
            ${sumRow("Season sum", (s) => (s.n ? s.avg * s.n : null))}
          </tfoot>
        </table></div>` : `<p class="muted">No scores yet.</p>`}
      </div>`;
    }).join("");
    return card("sheet", "Scoresheet", "Same layout as the spreadsheet · best in each column highlighted", blocks, tools);
  }

  /* --------------------------------------------------------------- charts */

  const SVGNS = "http://www.w3.org/2000/svg";

  function drawCharts() {
    const c = $("#compareChart");
    if (c) drawCompare(c);
    const t = $("#trendChart");
    if (t) drawTrend(t, state.trendMetric);
  }

  function niceStep(range) {
    if (range <= 2.5) return 0.5;
    if (range <= 6) return 1;
    return 2;
  }

  function tooltipEl(wrap) {
    let tip = $(".tip", wrap);
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "tip";
      tip.hidden = true;
      wrap.appendChild(tip);
    }
    return tip;
  }
  function placeTip(wrap, tip, x, y, html) {
    tip.innerHTML = html;
    tip.hidden = false;
    const w = wrap.clientWidth;
    const tw = tip.offsetWidth;
    let left = x + 14;
    if (left + tw > w - 4) left = Math.max(4, x - tw - 14);
    tip.style.left = left + "px";
    tip.style.top = Math.max(0, y) + "px";
  }

  function drawCompare(el) {
    const A = D.seasons[D.seasons.length - 2];
    const B = D.seasons[D.seasons.length - 1];
    const sa = stats(A.id);
    const sb = stats(B.id);
    const W = Math.max(280, el.clientWidth);
    const rowH = 46, top = 6, axisH = 26;
    const labelW = W < 420 ? 52 : 70;
    const rightW = 62;
    const H = top + EVENTS.length * rowH + axisH;
    const vals = [];
    EVENTS.forEach((e) => [sa.ev[e.key].avg, sb.ev[e.key].avg].forEach((v) => isNum(v) && vals.push(v)));
    if (!vals.length) { el.innerHTML = `<p class="muted">No scores yet.</p>`; return; }
    let lo = Math.floor((Math.min.apply(null, vals) - 0.3) * 2) / 2;
    lo = Math.min(lo, 9);
    const hi = 10;
    const x0 = labelW + 10, x1 = W - rightW - 6;
    const x = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
    const step = niceStep(hi - lo);

    let g = "";
    for (let v = lo; v <= hi + 1e-9; v += step) {
      g += `<line class="grid" x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${H - axisH}"/>`;
      g += `<text class="tick" x="${x(v)}" y="${H - 8}" text-anchor="middle">${v % 1 ? v.toFixed(1) : v}</text>`;
    }
    let rows = "", hits = "";
    EVENTS.forEach((e, i) => {
      const cy = top + i * rowH + rowH / 2;
      const va = sa.ev[e.key].avg, vb = sb.ev[e.key].avg;
      rows += `<text class="row-label" x="0" y="${cy + 4}">${e.label}</text>`;
      if (isNum(va) && isNum(vb)) rows += `<line class="dd-link" x1="${x(va)}" x2="${x(vb)}" y1="${cy}" y2="${cy}"/>`;
      const close = isNum(va) && isNum(vb) && Math.abs(x(va) - x(vb)) < 50;
      const lab = (v, cls, other) => {
        if (!isNum(v)) return "";
        let anchor = "middle", dx = 0;
        if (close) { const left = v < other || (v === other && cls === "a"); anchor = left ? "end" : "start"; dx = left ? 3 : -3; }
        return `<text class="dd-val dd-val-${cls}" x="${x(v) + dx}" y="${cy - 11}" text-anchor="${anchor}">${f3(v)}</text>`;
      };
      rows += lab(va, "a", vb) + lab(vb, "b", va);
      if (isNum(va)) rows += `<circle class="dd-a" cx="${x(va)}" cy="${cy}" r="6"/>`;
      if (isNum(vb)) rows += `<circle class="dd-b" cx="${x(vb)}" cy="${cy}" r="6"/>`;
      if (isNum(va) && isNum(vb)) {
        const d = vb - va;
        const cls = Math.abs(d) < 0.0005 ? "flat" : d > 0 ? "up" : "down";
        rows += `<text class="dd-delta delta-${cls}" x="${W - 2}" y="${cy + 4}" text-anchor="end">${cls === "up" ? "▲" : cls === "down" ? "▼" : ""} ${fmtDelta(d)}</text>`;
      }
      hits += `<rect class="hit" x="0" y="${top + i * rowH}" width="${W}" height="${rowH}" data-i="${i}"/>`;
    });

    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average per event, ${A.short} versus ${B.short}">${g}${rows}<g class="hits">${hits}</g></svg>`;
    const tip = tooltipEl(el);
    $$(".hit", el).forEach((r) => {
      const show = (ev) => {
        const e = EVENTS[+r.dataset.i];
        const a = sa.ev[e.key], b = sb.ev[e.key];
        const rect = el.getBoundingClientRect();
        placeTip(el, tip, ev.clientX - rect.left, +r.getAttribute("y") - 4,
          `<div class="tip-title">${e.label}</div>
           <div class="tip-row"><span>${esc(A.short)}</span><b>${f3(a.avg)}</b></div><div class="tip-sub">${a.n} meet${a.n === 1 ? "" : "s"} · best ${f3(a.best)}</div>
           <div class="tip-row"><span>${esc(B.short)}</span><b>${f3(b.avg)}</b></div><div class="tip-sub">${b.n} meet${b.n === 1 ? "" : "s"} · best ${f3(b.best)}</div>
           ${isNum(a.avg) && isNum(b.avg) ? `<div class="tip-row tip-sep"><span>Change</span>${deltaHTML(b.avg - a.avg)}</div>` : ""}`);
        $$(".hit", el).forEach((o) => o.classList.toggle("is-on", o === r));
      };
      r.addEventListener("pointerenter", show);
      r.addEventListener("pointermove", show);
      r.addEventListener("pointerdown", show);
    });
    el.addEventListener("pointerleave", () => { tip.hidden = true; $$(".hit", el).forEach((o) => o.classList.remove("is-on")); });
  }

  function drawTrend(el, metric) {
    const pts = [];
    D.seasons.forEach((s) => meetsFor(s.id).forEach((m) => { if (partial(m).n > 0) pts.push({ m, season: s }); }));
    if (!pts.length) { el.innerHTML = `<p class="muted">No scores yet.</p>`; return; }

    let series;
    if (metric === "total") series = [{ key: "total", label: "All-around", color: "var(--accent)", val: total }];
    else if (metric === "all") series = EVENTS.map((e) => ({ key: e.key, label: e.label, color: `var(--ev-${e.key})`, val: (m) => evScore(m, e.key) }));
    else {
      const e = EVENTS.find((x) => x.key === metric) || EVENTS[0];
      series = [{ key: e.key, label: e.label, color: `var(--ev-${e.key})`, val: (m) => evScore(m, e.key) }];
    }

    const W = Math.max(280, el.clientWidth);
    const H = metric === "all" ? 280 : 240;
    const multi = series.length > 1;
    const ml = 40, mr = multi ? 58 : 18, mt = 22, mb = 46;
    const vals = [];
    series.forEach((s) => pts.forEach((p) => { const v = s.val(p.m); if (isNum(v)) vals.push(v); }));
    if (!vals.length) { el.innerHTML = `<p class="muted">No complete scores for this view yet.</p>`; return; }
    let lo, hi;
    if (metric === "total") {
      lo = Math.floor(Math.min(Math.min.apply(null, vals), GOAL.score) - 0.5);
      hi = Math.ceil(Math.max(Math.max.apply(null, vals), GOAL.score) + 0.5);
    } else {
      lo = Math.floor((Math.min.apply(null, vals) - 0.25) * 2) / 2;
      hi = 10;
    }
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    const band = (W - ml - mr) / pts.length;
    const xs = pts.map((_, i) => ml + band * (i + 0.5));
    const y = (v) => mt + (1 - (v - lo) / (hi - lo)) * (H - mt - mb);

    let svg = "";
    // season bands
    D.seasons.forEach((s) => {
      const idx = pts.map((p, i) => (p.season.id === s.id ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return;
      const a = ml + band * idx[0], b = ml + band * (idx[idx.length - 1] + 1);
      if (s.id === state.season) svg += `<rect class="season-band" x="${a}" y="${mt - 14}" width="${b - a}" height="${H - mt - mb + 14}" rx="8"/>`;
      if (idx[0] > 0) svg += `<line class="season-div" x1="${a}" x2="${a}" y1="${mt - 14}" y2="${H - mb + 30}"/>`;
      const lbl = b - a > 150 ? `${s.short} · ${s.label}` : s.short;
      svg += `<text class="season-label${s.id === state.season ? " is-on" : ""}" x="${(a + b) / 2}" y="${H - 6}" text-anchor="middle">${esc(lbl)}</text>`;
    });
    // grid
    for (let v = lo; v <= hi + 1e-9; v += step) {
      svg += `<line class="grid" x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}"/>`;
      svg += `<text class="tick" x="${ml - 8}" y="${y(v) + 4}" text-anchor="end">${v % 1 ? v.toFixed(1) : v}</text>`;
    }
    // meet labels
    const maxChars = Math.floor((band - 8) / 7);
    if (maxChars >= 6) {
      pts.forEach((p, i) => {
        const name = p.m.name.length > maxChars ? p.m.name.slice(0, maxChars - 1) + "…" : p.m.name;
        svg += `<text class="xlabel" x="${xs[i]}" y="${H - mb + 18}" text-anchor="middle">${esc(name)}</text>`;
      });
    }
    // goal line
    if (metric === "total") {
      svg += `<line class="goal-line" x1="${ml}" x2="${W - mr}" y1="${y(GOAL.score)}" y2="${y(GOAL.score)}"/>`;
      svg += `<text class="goal-label" x="${ml + 6}" y="${y(GOAL.score) - 6}">${GOAL.score} · move-up</text>`;
      const altAvg = (D.seasons.find((s) => s.altGoal) || {}).altGoal;
      if (altAvg && altAvg.average > lo) {
        svg += `<line class="goal-line goal-line-alt" x1="${ml}" x2="${W - mr}" y1="${y(altAvg.average)}" y2="${y(altAvg.average)}"/>`;
        svg += `<text class="goal-label goal-label-alt" x="${ml + 6}" y="${y(altAvg.average) + 15}">${altAvg.average} · average rule</text>`;
      }
    }
    // lines (break between seasons)
    const ends = [];
    series.forEach((s) => {
      D.seasons.forEach((season) => {
        const seg = pts.map((p, i) => ({ p, i, v: s.val(p.m) })).filter((o) => o.p.season.id === season.id && isNum(o.v));
        if (seg.length > 1) svg += `<path class="line" style="stroke:${s.color}" d="${seg.map((o, k) => `${k ? "L" : "M"}${xs[o.i]},${y(o.v)}`).join("")}"/>`;
      });
      let last = null;
      pts.forEach((p, i) => {
        const v = s.val(p.m);
        if (!isNum(v)) return;
        svg += `<circle class="pt" cx="${xs[i]}" cy="${y(v)}" r="4.5" style="fill:${s.color}"/>`;
        last = { i, v };
      });
      if (last) ends.push({ s, x: xs[last.i], y: y(last.v), v: last.v });
    });
    // direct labels
    if (multi) {
      ends.sort((a, b) => a.y - b.y);
      for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 13) ends[k].y = ends[k - 1].y + 13;
      ends.forEach((e) => { svg += `<text class="end-label" x="${W - mr + 8}" y="${e.y + 4}">${e.s.label}</text>`; });
    } else if (ends.length) {
      const e = ends[0];
      svg += `<text class="pt-label" x="${e.x}" y="${e.y - 11}" text-anchor="middle">${f3(e.v)}</text>`;
    }
    // crosshair + hit areas
    svg += `<line class="crosshair" x1="0" x2="0" y1="${mt - 14}" y2="${H - mb}" visibility="hidden"/>`;
    pts.forEach((_, i) => { svg += `<rect class="hit" x="${ml + band * i}" y="0" width="${band}" height="${H - mb + 24}" data-i="${i}"/>`; });

    const legend = multi
      ? `<div class="legend">${series.map((s) => `<span class="lg"><i class="dot" style="--c:${s.color}"></i>${s.label}</span>`).join("")}</div>`
      : "";
    el.innerHTML = `${legend}<div class="chart-svg"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.label).join(", "))} by meet">${svg}</svg></div>`;
    const wrap = $(".chart-svg", el);
    const tip = tooltipEl(wrap);
    const cross = $(".crosshair", el);
    $$(".hit", el).forEach((r) => {
      const show = () => {
        const i = +r.dataset.i;
        const p = pts[i];
        cross.setAttribute("x1", xs[i]); cross.setAttribute("x2", xs[i]); cross.setAttribute("visibility", "visible");
        const rowsHTML = series.map((s) => `<div class="tip-row"><span>${multi ? `<i class="dot" style="--c:${s.color}"></i>` : ""}${s.label}</span><b>${f3(s.val(p.m))}</b></div>`).join("");
        const tot = total(p.m);
        placeTip(wrap, tip, xs[i], 6,
          `<div class="tip-title">${esc(p.m.name)}</div><div class="tip-sub">${esc(p.season.label)}${p.m.start ? " · " + esc(fmtRange(p.m)) : ""}</div>${rowsHTML}
          ${metric !== "total" && isNum(tot) ? `<div class="tip-row tip-sep"><span>All-around</span><b>${f3(tot)}</b></div>` : ""}`);
      };
      r.addEventListener("pointerenter", show);
      r.addEventListener("pointerdown", show);
    });
    wrap.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
  }

  /* ---------------------------------------------------------- score entry */

  const entryDialog = $("#entryDialog");
  let entryMeetId = null;

  function openEntry(meetId) {
    const meets = allMeets();
    entryMeetId = meetId || (suggestedMeet() || meets[0]).id;
    $("#entryMeet").innerHTML = D.seasons.map((s) => `<optgroup label="${esc(s.short)} · ${esc(s.label)}">${meetsFor(s.id)
      .map((m) => `<option value="${esc(m.id)}"${m.id === entryMeetId ? " selected" : ""}>${esc(m.name)}${m.start ? " — " + esc(fmtRange(m)) : ""}</option>`)
      .join("")}</optgroup>`).join("");
    fillEntry();
    $("#saveState").textContent = "";
    if (!entryDialog.open) entryDialog.showModal();
    const first = $$("#entryGrid input").find((i) => !i.value) || $("#entryGrid input");
    if (first && window.matchMedia("(pointer: fine)").matches) first.focus();
  }

  function fillEntry() {
    const m = findMeet(entryMeetId);
    if (!m) return;
    const ref = entryReference(m);
    $("#entryGrid").innerHTML = EVENTS.map((e, i) => `
      <label class="score-input">
        <span class="si-label"><i class="dot" style="--c:var(--ev-${e.key})"></i>${e.label}</span>
        <input type="text" inputmode="decimal" autocomplete="off" enterkeyhint="${i === EVENTS.length - 1 ? "done" : "next"}"
          data-ev="${e.key}" placeholder="0.000" value="${isNum(m.scores[e.key]) ? m.scores[e.key].toFixed(3) : ""}" aria-describedby="hint-${e.key}">
        <span class="si-hint" id="hint-${e.key}" data-hint="${e.key}"></span>
      </label>`).join("");
    $("#entryCounts").checked = m.counts;
    updateEntryLive(m, ref);
  }

  // What to compare a new score to: this season's other meets, else last season.
  function entryReference(m) {
    const st = stats(m.seasonId, m.id);
    const hasOwn = EVENTS.some((e) => st.ev[e.key].n);
    if (hasOwn) return { st, label: "season avg" };
    const o = otherSeason(m.seasonId);
    return o ? { st: stats(o.id), label: `${o.short.toLowerCase()} avg` } : { st, label: "avg" };
  }

  function updateEntryLive(m, ref) {
    m = m || findMeet(entryMeetId);
    ref = ref || entryReference(m);
    EVENTS.forEach((e) => {
      const hint = $(`[data-hint="${e.key}"]`);
      const avg = ref.st.ev[e.key].avg;
      const v = evScore(m, e.key);
      hint.innerHTML = v !== null && isNum(avg) ? deltaHTML(v - avg, ref.label) : isNum(avg) ? `<span class="muted">${ref.label} ${f3(avg)}</span>` : "";
    });

    const p = partial(m);
    const t = total(m);
    const live = $("#entryLive");
    if (t !== null) {
      const hit = t >= GOAL.score;
      const gs = goalStatus(m.seasonId);
      const avgT = ref.st.total.avg;
      let msg;
      if (!m.counts) msg = hit ? `<b>✓ ${GOAL.score}+</b> (this meet isn't counted toward the goal).` : `<b>${f3(GOAL.score - t)}</b> short of ${GOAL.score}.`;
      else if (hit && gs.pathA) msg = `<b>✓ Move-up score!</b> That's ${gs.hits.length} of ${GOAL.count} — she's met the move-up rule.`;
      else if (hit && gs.pathB) msg = `<b>✓ Move-up score!</b> With a ${f3(gs.avg)} average, that meets the handbook rule${gs.remaining ? ` — keep the average at ${gs.alt.average}+` : ""}.`;
      else if (hit) msg = `<b>✓ Move-up score!</b> ${gs.hits.length} of ${GOAL.count} this season${gs.alt ? ` — or one more ${gs.alt.average}+ average (now ${f3(gs.avg)})` : ""}.`;
      else msg = `<b>${f3(GOAL.score - t)}</b> short of ${GOAL.score}.`;
      const avgLine = m.counts && gs.alt && gs.avg !== null ? `<span class="live-sub muted">Season average now <b>${f3(gs.avg)}</b>${gs.avgOk ? " ✓" : ` (${gs.alt.average} needed)`}</span>` : "";
      live.innerHTML = `<div class="live-total${hit ? " is-hit" : ""}"><span class="lt-label">All-around</span><span class="lt-value">${f3(t)}</span></div>
        <div class="live-msg">${msg}
          ${isNum(avgT) ? `<span class="live-sub">${deltaHTML(t - avgT, "vs " + ref.label)}</span>` : ""}${avgLine}</div>`;
    } else if (p.n > 0) {
      const left = EVENTS.filter((e) => evScore(m, e.key) === null);
      const need = round3(GOAL.score - p.sum);
      const per = need / left.length;
      let msg;
      if (need <= 0) msg = `<b>Already at ${GOAL.score}!</b>`;
      else if (per > 10) msg = `${GOAL.score} is out of reach this meet (would need ${f3(per)} per event).`;
      else msg = left.length === 1
        ? `Needs <b>${f3(need)}</b> on ${left[0].label} for ${GOAL.score}.`
        : `Needs <b>${f3(need)}</b> across ${left.map((e) => e.label).join(" + ")} — <b>${f3(per)}</b> each — for ${GOAL.score}.`;
      const ex = m.counts ? goalStatus(m.seasonId, m.id) : null;
      let avgLine = "";
      if (ex && ex.alt) {
        const more = round3(ex.needNext - p.sum);
        avgLine = more <= 0
          ? `<span class="live-sub muted">✓ Already enough to keep a ${ex.alt.average}+ season average.</span>`
          : more / left.length <= 10
            ? `<span class="live-sub muted">For a ${ex.alt.average} season average: <b>${f3(more)}</b> more here (${f3(ex.needNext)} all-around).</span>`
            : "";
      }
      live.innerHTML = `<div class="live-total"><span class="lt-label">After ${p.n} of ${EVENTS.length}</span><span class="lt-value">${f3(p.sum)}</span></div><div class="live-msg">${msg}${avgLine}</div>`;
    } else {
      live.innerHTML = `<div class="live-msg muted">Type each score as it posts. The running total and what she needs for ${GOAL.score} update as you go.</div>`;
    }
  }

  let saveTimer;
  function onEntryInput(input, commit) {
    const m = findMeet(entryMeetId);
    const r = parseScore(input.value);
    input.classList.toggle("is-invalid", !r.ok);
    input.setAttribute("aria-invalid", String(!r.ok));
    if (!r.ok) { $("#saveState").textContent = "Scores are 0–10"; return; }
    const next = Object.assign({}, m.scores, { [input.dataset.ev]: r.value });
    Object.keys(next).forEach((k) => { if (next[k] === null) delete next[k]; });
    const seed = m.seedScores || {};
    const same = EVENTS.every((e) => (isNum(seed[e.key]) ? seed[e.key] : null) === (isNum(next[e.key]) ? next[e.key] : null));
    if (same && m.seedScores) delete state.scores[m.id];
    else if (same && !Object.keys(next).length) delete state.scores[m.id];
    else state.scores[m.id] = next;
    if (save()) flashSaved();
    if (commit && r.value !== null) input.value = r.value.toFixed(3);
    updateEntryLive();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(render, 120);
  }

  function flashSaved() {
    const el = $("#saveState");
    el.textContent = "Saved ✓";
    el.classList.add("is-on");
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(() => el.classList.remove("is-on"), 1400);
  }

  $("#entryGrid").addEventListener("input", (e) => { if (e.target.matches("input")) onEntryInput(e.target, false); });
  $("#entryGrid").addEventListener("change", (e) => { if (e.target.matches("input")) onEntryInput(e.target, true); });
  $("#entryGrid").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.matches("input")) return;
    e.preventDefault();
    onEntryInput(e.target, true);
    const inputs = $$("#entryGrid input");
    const i = inputs.indexOf(e.target);
    if (i < inputs.length - 1) inputs[i + 1].focus();
    else e.target.blur();
  });
  $("#entryMeet").addEventListener("change", (e) => { entryMeetId = e.target.value; fillEntry(); });
  $("#entryCounts").addEventListener("change", (e) => {
    setCounts(entryMeetId, e.target.checked);
    if (save()) flashSaved();
    updateEntryLive();
    render();
  });
  $("#entryClear").addEventListener("click", () => {
    const m = findMeet(entryMeetId);
    if (!partial(m).n) return;
    if (!confirm(`Clear all scores for ${m.name}?`)) return;
    state.scores[m.id] = {};
    save();
    fillEntry();
    render();
    toast(m.seedScores ? "Cleared — use “Revert to original” to bring them back" : "Scores cleared");
  });
  entryDialog.addEventListener("close", render);

  /** Choose whether a meet counts toward the move-up goal (saved in this browser). */
  function setCounts(meetId, counts) {
    const m = findMeet(meetId);
    if (!m) return;
    const prefs = state.meetPrefs[meetId] || {};
    if (counts === (m.countsTowardGoal !== false)) delete prefs.counts; else prefs.counts = counts;
    if (Object.keys(prefs).length) state.meetPrefs[meetId] = prefs; else delete state.meetPrefs[meetId];
  }
  const isPreseason = (m) => String(m.affiliation || "").toUpperCase() === "PRE-SEASON";

  /* ------------------------------------------------------------ add meet */

  const meetDialog = $("#meetDialog");
  function openAddMeet() {
    const form = $("#meetForm");
    form.reset();
    $("#meetSeason").innerHTML = D.seasons.map((s) => `<option value="${s.id}"${s.id === state.season ? " selected" : ""}>${esc(s.short)} · ${esc(s.label)}</option>`).join("");
    meetDialog.showModal();
  }
  $("#meetForm").addEventListener("submit", (e) => {
    if (e.submitter && e.submitter.value === "close") return;
    const fd = new FormData(e.target);
    const name = String(fd.get("name") || "").trim();
    if (!name) { e.preventDefault(); return; }
    const start = String(fd.get("start") || "");
    let end = String(fd.get("end") || "");
    if (end && start && end < start) end = start;
    const meet = {
      id: "custom-" + Date.now().toString(36),
      seasonId: String(fd.get("seasonId")),
      name,
      location: String(fd.get("location") || "").trim() || undefined,
      address: String(fd.get("address") || "").trim() || undefined,
      affiliation: String(fd.get("affiliation") || "").trim() || undefined,
      start: start || undefined,
      end: end || start || undefined
    };
    state.extraMeets.push(meet);
    save();
    render();
    setTimeout(() => openEntry(meet.id), 50);
  });

  /* ---------------------------------------------------------- view menu */

  const viewBtn = $("#viewBtn");
  const viewMenu = $("#viewMenu");

  function renderMenu() {
    viewMenu.innerHTML = `
      <div class="menu-group">
        <div class="menu-title">Show sections</div>
        ${SECTIONS.map((s) => `<label class="switch-row"><span>${s.label}</span><input type="checkbox" class="switch" data-show="${s.id}"${state.show[s.id] ? " checked" : ""}></label>`).join("")}
      </div>
      <div class="menu-group">
        <label class="switch-row"><span>Compare with the other season</span><input type="checkbox" class="switch" data-pref="deltas"${state.deltas ? " checked" : ""}></label>
        <div class="menu-btns">
          <button type="button" class="chip-btn" data-action="expand-all">Expand all</button>
          <button type="button" class="chip-btn" data-action="collapse-all">Collapse all</button>
        </div>
      </div>
      <div class="menu-group">
        <div class="menu-title">Your data</div>
        <p class="menu-note">Scores you type are saved in this browser. Export a backup to move them to another phone or computer.</p>
        <button type="button" class="menu-item" data-action="export-json">Export backup (.json)</button>
        <button type="button" class="menu-item" data-action="export-csv">Export spreadsheet (.csv)</button>
        <button type="button" class="menu-item" data-action="import">Import backup…</button>
        <button type="button" class="menu-item danger" data-action="reset">Reset to original data</button>
      </div>`;
  }
  function setMenu(open) {
    if (open) renderMenu();
    viewMenu.hidden = !open;
    viewBtn.setAttribute("aria-expanded", String(open));
  }
  viewBtn.addEventListener("click", (e) => { e.stopPropagation(); setMenu(viewMenu.hidden); });
  document.addEventListener("click", (e) => { if (!viewMenu.hidden && !viewMenu.contains(e.target) && e.target !== viewBtn) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !viewMenu.hidden) { setMenu(false); viewBtn.focus(); } });
  viewMenu.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.show) state.show[t.dataset.show] = t.checked;
    if (t.dataset.pref) state[t.dataset.pref] = t.checked;
    save();
    render();
  });

  /* ------------------------------------------------------------- export */

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportJSON() {
    const payload = { app: "callan-gym-scores", version: 1, exportedAt: new Date().toISOString(), state };
    download(`callan-scores-backup-${todayISO()}.json`, JSON.stringify(payload, null, 2), "application/json");
  }
  function exportCSV() {
    const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
    const lines = [["Season", "Meet", "Location", "Start", "End"].concat(EVENTS.map((e) => e.label), ["Total"]).map(q).join(",")];
    allMeets().forEach((m) => {
      if (!partial(m).n) return;
      lines.push([seasonById(m.seasonId).label, m.name, m.location, m.start, m.end].map(q).concat(EVENTS.map((e) => (isNum(m.scores[e.key]) ? m.scores[e.key] : "")), [isNum(total(m)) ? total(m) : ""]).join(","));
    });
    download(`callan-scores-${todayISO()}.csv`, lines.join("\r\n"), "text/csv");
  }
  $("#importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const s = data && data.state;
      if (!s || typeof s.scores !== "object" || !Array.isArray(s.extraMeets)) throw new Error("bad file");
      if (!confirm("Replace the scores in this browser with the ones in this backup?")) return;
      state = Object.assign(defaults(), s);
      save();
      render();
      toast("Backup imported");
    } catch (err) {
      toast("That file isn't a backup from this app");
    }
  });

  /* ------------------------------------------------------------- actions */

  function doAction(action, el) {
    const id = el.dataset.meet;
    switch (action) {
      case "enter": openEntry(id); break;
      case "add-meet": openAddMeet(); break;
      case "revert":
        delete state.scores[id];
        save(); render(); toast("Original scores restored");
        break;
      case "delete-meet": {
        const m = findMeet(id);
        if (!m || !confirm(`Delete ${m.name} and its scores?`)) return;
        state.extraMeets = state.extraMeets.filter((x) => x.id !== id);
        delete state.scores[id];
        delete state.meetPrefs[id];
        save(); render();
        break;
      }
      case "show-all":
        SECTIONS.forEach((s) => (state.show[s.id] = true));
        save(); render();
        break;
      case "expand-all": state.collapsed = {}; save(); render(); break;
      case "collapse-all": SECTIONS.forEach((s) => (state.collapsed[s.id] = true)); save(); render(); break;
      case "export-json": exportJSON(); setMenu(false); break;
      case "export-csv": exportCSV(); setMenu(false); break;
      case "import": $("#importFile").click(); setMenu(false); break;
      case "reset":
        if (!confirm("Remove every score and meet you've typed in this browser and go back to the original data? (Export a backup first if you want to keep them.)")) return;
        state = Object.assign(defaults(), { season: state.season, show: state.show, collapsed: state.collapsed });
        save(); setMenu(false); render(); toast("Back to the original data");
        break;
    }
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-action]");
    if (a) { doAction(a.dataset.action, a); return; }
    const tg = e.target.closest("[data-toggle]");
    if (tg) {
      const id = tg.dataset.toggle;
      state.collapsed[id] = !state.collapsed[id];
      save();
      const sec = tg.closest(".card");
      sec.classList.toggle("is-collapsed", !!state.collapsed[id]);
      tg.setAttribute("aria-expanded", String(!state.collapsed[id]));
      $(".card-body-wrap", sec).inert = !!state.collapsed[id];
    }
  });

  app.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.preseason || t.dataset.counts) {
      if (t.dataset.counts) setCounts(t.dataset.counts, t.checked);
      else meetsFor(t.dataset.preseason).filter(isPreseason).forEach((m) => setCounts(m.id, t.checked));
      save();
      render();
      toast(t.checked ? "Now counted toward moving up" : "No longer counted toward moving up");
      return;
    }
    const c = e.target.dataset.control;
    if (!c) return;
    state[c] = e.target.value;
    save();
    render();
  });

  // Season toggle: click + arrow keys
  const seasonToggle = $("#seasonToggle");
  function setSeason(id) {
    if (id === state.season) return;
    state.season = id;
    save();
    render();
    const b = $(`[data-season="${id}"]`, seasonToggle);
    if (b) b.focus({ preventScroll: true });
  }
  seasonToggle.addEventListener("click", (e) => { const b = e.target.closest("[data-season]"); if (b) setSeason(b.dataset.season); });
  seasonToggle.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const i = D.seasons.findIndex((s) => s.id === state.season);
    const n = clamp(i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1), 0, D.seasons.length - 1);
    setSeason(D.seasons[n].id);
  });

  $("#enterBtn").addEventListener("click", () => openEntry());

  // Close a sheet dialog by tapping the backdrop.
  [entryDialog, meetDialog].forEach((dlg) => dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }));

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    requestAnimationFrame(() => t.classList.add("is-on"));
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.classList.remove("is-on"); setTimeout(() => (t.hidden = true), 250); }, 2600);
  }

  let rz;
  let lastW = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(rz);
    rz = setTimeout(drawCharts, 150);
  });

  // Keep other open tabs in sync.
  window.addEventListener("storage", (e) => { if (e.key === STORE_KEY) { state = load(); render(); } });

  if (TEAM) {
    const tl = $("#teamLink");
    tl.textContent = TEAM.name;
    if (TEAM.url) tl.href = TEAM.url; else tl.removeAttribute("href");
  }

  render();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Exposed for quick checks in the browser console.
  window.CallanScores = { stats, total, parseScore, allMeets };
})();
