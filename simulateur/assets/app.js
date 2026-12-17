/* =============================================================================
   Interface du simulateur : état, éditeurs, lecture, survol synchronisé, tableaux, exports.
   ============================================================================= */
"use strict";

/* ---------- Qui suis-je : à modifier ici ---------- */
const ABOUT = {
  name: "Lucas Noirot",
  role: { fr: "Doctorant", en: "PhD student" },          // ex. « Doctorant, équipe X, Inria »
  links: [
    { icon: "globe", key: "about_site", url: "https://enpeluche.github.io" },
    { icon: "github", label: "GitHub", url: "https://github.com/enpeluche" },
    { icon: "linkedin", label: "LinkedIn", url: "https://linkedin.com/in/enpeluche" },
    { icon: "email", label: "Email", url: "mailto:lucas.noirot-petit@proton.me" },
  ],
};

const ICONS = {
  github: "M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z",
  linkedin: "M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z",
  email: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
  globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 0 1 5.07 16zm2.95-8H5.07a7.99 7.99 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.02 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38z",
  download: "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z",
  play: "M8 5v14l11-7z",
  pause: "M6 19h4V5H6v14zm8-14v14h4V5h-4z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  link: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z",
};

/* ---------- Scénarios : [u(0), λ, σ] par agent ---------- */
const PRESETS = {
  eq5:   { agents: [[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]] },
  fam5:  { agents: [[0, 1, 10], [0, 3, 20], [0, 1, 4], [0, 3, 10], [0, 2, 5]] },
  abo5:  { agents: [[0, 1, 20], [0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4]] },
  trois: { agents: [[0, 1, 3], [1, 1, 3], [2, 1, 3]] },
  ties:  { agents: [[0, 1, 4], [0, 1, 4], [0, 1, 4], [0, 1, 4]] },
  deux:  { agents: [[0, 1, 3], [0, 2, 4]] },
  deuxf: { agents: [[0, 2, 3], [0, 3, 5]] },
  // deux agents déphasés (2,0) ↔ (1,1) ; un apport ponctuel à A en t = 6 casse ce régime
  phase: { agents: [[2, 1, 2], [0, 1, 2]], chi: "prio", prio: [1, 0], boosts: [{ agent: 0, t: 6, q: 1 }] },
  // tourniquet simple en abondance : la part 1/3 ne couvre pas le besoin x_A = 1/2
  rr3:   { agents: [[0, 1, 2], [0, 1, 5], [0, 1, 10]], policy: "rr" },
  // l'équilibre eq5, avec une puissance ×0,8 (X = 5/4) de t = 40 à 100
  pfam:  { agents: [[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]], powers: [{ f: 0.8, t0: 40, t1: 100 }] },
  // les actes de la présentation : un GPU partagé, λ = 2, 3, 1 et σ = 10, 6, 4 (σ = 8, 5, 3 quand il chauffe)
  acte1:    { agents: [[0, 2, 10], [0, 3, 6], [0, 1, 4]], policy: "rr" },
  acte2:    { agents: [[0, 2, 10], [0, 3, 6], [0, 1, 4]], policy: "argmax", chi: "prio" },
  acte3:    { agents: [[0, 2, 8], [0, 3, 5], [0, 1, 3]], policy: "argmax", chi: "prio" },
};
/* ---------- À vous de jouer : un GPU partagé par trois personnes ; u en images, λ et σ en images par heure ---------- */
const GAME = {
  names: ["Alice", "Bob", "Charlie", "Diane", "Émile", "Fanny", "Gaston", "Hélène"],   // noms par défaut : initiales = touches A … H
  keys: "abcdefgh",
  avatars: { alice: "assets/avatars/alice.png", bob: "assets/avatars/bob.png", charlie: "assets/avatars/charlie.png" },   // par nom ; sinon l'initiale
  gpus: { normal: { lam: [2, 3, 1], sig: [10, 6, 4] }, hot: { lam: [2, 3, 1], sig: [8, 5, 3] } },
  policies: ["manuel", "tourniquet", "regle"],
  hours: 12, maxHours: 2000, maxAgents: 8, maxWord: 2000,
};
/* Couleurs du jeu (style.css) : --gK fond, --gK-ink courbes et chiffres, --gK-on texte posé sur le fond */
const gvar = i => `--c:var(--g${i});--ci:var(--g${i}-ink);--co:var(--g${i}-on)`;
const gfill = i => Charts.css(`--g${i}`), gink = i => Charts.css(`--g${i}-ink`), gon = i => Charts.css(`--g${i}-on`);
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128];
const MAX_T = 200000;
const STORE = "convivium-simulateur-v1";

const $ = id => document.getElementById(id);
const NAMES = Model.NAMES;
const acol = i => Charts.css("--a" + (i % 8));      // pour le canvas
const avar = i => `var(--a${i % 8})`;                // pour le HTML

/* ---------- État ---------- */
const state = {
  lang: "fr", tab: "sim", preset: "eq5",
  cfg: { agents: [], policy: "argmax", order: [], chi: "prio", prio: [], seed: 1, boosts: [], powers: [], names: null },
  norm: false, mean: false, speedIdx: 3, win: 60, whole: false,
  histsrc: "all", glob: "range", per: "y",
  mesure: "u",                       // grandeur des courbes et tableaux : "u" (absolue), "R" (relative), "U" (totale)
  game: null,                       // à vous de jouer : { agents, policy, hours, word, t, rule }, voir sceneGame
};
const hidden = new Set();          // agents masqués dans les tracés
let sim, info, asym = null;
let tc = 0, playing = false, lastTs = 0, dirty = true, lastT = -1, hover = null;
let tablesStale = true, lastTables = 0;
let step = null;                   // pas animé en cours : { from, to, t0 }
let stopAt = null;                 // la lecture s'arrête en passant cet instant (paramètre « heures » d'un lien)
const STEP_MS = 350;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Langue et nombres ---------- */
function tr(key, vars) {
  let s = I18N[state.lang][key] ?? I18N.fr[key] ?? key;
  if (vars && typeof s === "string") s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  return s;
}
let nf3, nf1;
function setFormats() {
  nf3 = new Intl.NumberFormat(state.lang === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 3 });
  nf1 = new Intl.NumberFormat(state.lang === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 2 });
}
const fmt = v => (v === null || v === undefined || !isFinite(v) ? "—" : nf3.format(Math.abs(v) < 5e-10 ? 0 : v));
const fracStr = (p, q) => { const f = Model.frac(p, q); return f.q === 1 ? String(f.p) : `${f.p}/${f.q}`; };
const xStr = Xf => (Xf.q === 1 ? String(Xf.p) : `${Xf.p}/${Xf.q}`);
/* Puissance de la ressource à l'instant t : segment { p, q } du facteur F(t), besoins et charge sous F(t) */
const infoAt = t => sim.seg(Math.max(0, t)).info;
const fLabel = g => "×" + fmt(g.p / g.q);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Nom d'un agent de la simulation : celui donné (lien ?noms=…), sinon sa lettre. À échapper avant tout innerHTML. */
const aname = i => (state.cfg.names && state.cfg.names[i]) || NAMES[i];
const chipName = i => `<span class="chip" style="background:${avar(i)}">${NAMES[i]}</span>` + (state.cfg.names && state.cfg.names[i] ? ` <span class="nm">${esc(state.cfg.names[i])}</span>` : "");

/* ---------- Frustration relative (state.cfg.rel, absent par défaut) et mesure affichée ---------- */
const REL_DEF = { beta: 1, agregat: "moyenne", comparaison_si_attente: false, decision: "u" };
const relOn = c => Model.relOptions(c.rel, c.agents.length).on;
/** Mesure des courbes, indicateurs et tableaux : celle choisie si un μ_i est positif, sinon u (R ≡ 0, U ≡ u) */
const mes = () => (sim && sim.rel.on ? state.mesure : "u");
const V = (t, i) => sim.val(t, i, mes());
/** Libellé écrit pour u, réécrit pour R ou U (« max de u » → « max de R », « ⟨u⟩ » → « ⟨R⟩ ») */
const withMes = s => (mes() === "u" ? s : s.replace(/\bu(?=$|[(/ ⟩])/g, mes()));

/* ---------- Formules (KaTeX, embarqué dans assets/vendor) ---------- */
const TEX_MACROS = { "\\A": "\\mathcal{A}", "\\T": "\\mathcal{T}", "\\indic": "\\mathbf{1}", "\\argmax": "\\operatorname*{arg\\,max}", "\\argmin": "\\operatorname*{arg\\,min}" };
function renderMath() {
  if (!window.katex) return;                       // sans KaTeX, le LaTeX brut reste lisible
  const opts = { throwOnError: false, macros: { ...TEX_MACROS } };
  document.querySelectorAll("[data-tex]").forEach(el => katex.render(el.dataset.tex, el, opts));
  if (window.renderMathInElement) renderMathInElement($("modeltext"), { ...opts,
    delimiters: [{ left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }] });
  renderRegMark();
}
/* Repère « scénario courant » sur la barre des régimes de l'onglet Modèle (X de 0 à 2). */
function renderRegMark() {
  const m = $("regmark"); if (!m || !sim) return;
  const I = infoAt(Math.floor(tc)), Xs = xStr(I.Xf);
  m.style.left = (Math.max(0, Math.min(2, I.X)) / 2 * 100) + "%";
  m.className = "here " + I.regime;
  $("regmarklab").textContent = `${state.lang === "fr" ? "scénario courant" : "current scenario"} : X = ${Xs}`.replace(" :", state.lang === "fr" ? " :" : ":");
}

/* =============================================================================
   Simulation
   ============================================================================= */
function rebuild() {
  sim = new Model.Sim(state.cfg);
  info = Model.load(state.cfg.agents);
  asym = null;
  for (const i of [...hidden]) if (i >= sim.n) hidden.delete(i);
  sim.ensure(Math.ceil(tc) + 2);
  for (const c of Object.values(charts)) c.resetScale && c.resetScale();
  lastT = -1; dirty = true;
  renderRegMark();
  renderPowerX();
  if (mes() !== selMes) renderSelects();                   // libellés des menus : u, R ou U
  save();
  syncURL();
}
function getAsym() {
  if (!asym) asym = Model.asymptotic(state.cfg);
  return asym;
}
function windowRange() {
  if (state.whole) return [0, Math.max(state.win, tc)];
  const x1 = Math.max(state.win, tc); return [x1 - state.win, x1];
}

/* =============================================================================
   Tracés
   ============================================================================= */
const charts = {};
function onHover(id) { if (id !== hover) { hover = id; syncHover(); } }
function syncHover() {
  for (const c of Object.values(charts)) c.setHover(hover);
  document.querySelectorAll("[data-agent]").forEach(el => el.classList.toggle("hl", hover === "a" + el.dataset.agent));
  document.querySelectorAll(".legend button[data-id]").forEach(el => el.classList.toggle("on", el.dataset.id === hover));
  dirty = true;
}

function ribbon() {
  return { served: t => sim.served(t), color: acol, name: k => NAMES[k],
    servedLabel: tr("tip_served"), ties: t => sim.ties(t), tieLabel: k => tr("tip_tie", { k }),
    boost: t => { const B = sim.boostAt(t); if (!B) return null; const L = []; B.forEach((q, i) => { if (q > 0) L.push({ i, q }); }); return L; },
    boostLabel: tr("tip_boost"), boostTimes: [...sim.boost.keys()].sort((a, b) => a - b),
    powers: sim.segs.filter(g => g.p !== g.q).map(g => ({ a: g.a, b: g.b, up: g.p > g.q, label: fLabel(g) })),
    power: t => { const g = sim.seg(t); return g.p !== g.q ? fLabel(g) : null; }, powerLabel: tr("tip_power") };
}
function meanAt(t, norm) {
  if (!sim.has(t)) return null;
  let s = 0; for (let i = 0; i < sim.n; i++) s += norm ? V(t, i) / sim.lam[i] : V(t, i);
  return s / sim.n;
}
function mainSeries() {
  const S = [], norm = state.norm;
  for (let i = 0; i < sim.n; i++) S.push({ id: "a" + i, color: acol(i), label: esc(aname(i)), hidden: hidden.has(i), width: 2,
    value: t => (sim.has(t) ? (norm ? V(t, i) / sim.lam[i] : V(t, i)) : null) });
  if (state.mean) S.push({ id: "mean", color: Charts.css("--muted"), label: withMes(tr("mean_label")), dash: [4, 4], width: 1.4, endLabel: false, value: t => meanAt(t, norm) });
  return S;
}
function globSeries() {
  const ext = (t, f) => { if (!sim.has(t)) return null; let m = f === "max" ? -Infinity : Infinity; for (let i = 0; i < sim.n; i++) { const v = V(t, i); m = f === "max" ? Math.max(m, v) : Math.min(m, v); } return m; };
  const sum = t => { if (!sim.has(t)) return null; let s = 0; for (let i = 0; i < sim.n; i++) s += V(t, i); return s; };
  switch (state.glob) {
    case "range": return [
      { id: "g-max", color: Charts.css("--minus"), label: tr("ser_max"), value: t => ext(t, "max") },
      { id: "g-mean", color: Charts.css("--accent"), label: tr("ser_mean"), value: t => meanAt(t, false) },
      { id: "g-min", color: Charts.css("--plus"), label: tr("ser_min"), value: t => ext(t, "min") }];
    case "e": return [{ id: "g-e", color: Charts.css("--accent"), label: tr("ser_e"), value: t => (sim.has(t) ? ext(t, "max") - ext(t, "min") : null) }];
    case "sum": return [{ id: "g-sum", color: Charts.css("--accent"), label: withMes(tr("ser_sum")), value: sum }];
    default: return [{ id: "g-gamma", color: Charts.css("--warn"), label: tr("ser_gamma"), value: t => (sim.has(t) ? sim.gamma(t) : null) }];
  }
}
function perSeries() {
  const S = [], refs = [], k = state.per, now = infoAt(Math.floor(tc));
  for (let i = 0; i < sim.n; i++) {
    const x = now.x[i], lam = sim.lam[i];
    const f = {
      u: t => (sim.has(t) ? V(t, i) : null),
      un: t => (sim.has(t) ? V(t, i) / lam : null),
      y: t => sim.y(t, i),
      r: t => { const y = sim.y(t, i); return y === null ? null : infoAt(t).x[i] - y; },   // besoin à l'instant t
      d: t => (sim.has(t) ? V(t, i) - meanAt(t, false) : null),
      m: t => sim.meanVal(t, i, mes()),
      g: t => (sim.has(t) ? sim.GAc(t, i) : null),
    }[k];
    S.push({ id: "a" + i, color: acol(i), label: esc(aname(i)), hidden: hidden.has(i), value: f });
    if (k === "y" && !hidden.has(i)) refs.push({ id: "a" + i, y: x, color: acol(i), dash: [2, 4] });
  }
  return { S, refs, integer: (k === "u" || k === "d") && mes() === "u" };
}

function drawMain(exporting) {
  const [x0, x1] = windowRange();
  return charts.main.draw({ series: mainSeries(), x0, x1, tEnd: tc, ribbon: ribbon(), endLabels: true,
    integerY: !state.norm && mes() === "u", yLabel: state.norm ? mes() + " / λ" : mes(), exporting });
}
function drawGlob() {
  const [x0, x1] = windowRange(), S = globSeries();
  return charts.glob.draw({ series: S, x0, x1, tEnd: tc, integerY: state.glob !== "gamma" && mes() === "u", endLabels: false });
}
function drawPer() {
  const [x0, x1] = windowRange(), { S, refs, integer } = perSeries();
  return charts.per.draw({ series: S, refs, x0, x1, tEnd: tc, integerY: integer, endLabels: true });
}
function histData() {
  const T = Math.floor(tc), n = sim.n, [x0] = windowRange();
  let y = null, msg = "", I = infoAt(T);                 // besoins à l'instant t, ou du régime final sur une période
  if (state.histsrc === "per") {
    const A = getAsym();
    if (A.status === "ok") { y = A.agents.map(a => a.y); I = A.load; }
    else msg = tr("hist_no_period");
  }
  if (!y && state.histsrc === "win") {
    const tA = Math.max(0, Math.floor(x0));
    if (T - tA >= 1) y = Array.from({ length: n }, (_, i) => (sim.Nc(T, i) - sim.Nc(tA, i)) / (T - tA));
  }
  if (!y && T >= 1) y = Array.from({ length: n }, (_, i) => sim.Nc(T, i) / T);
  if (!y) msg = tr("hist_none");
  const R = Model.reference(I.x, I.X);
  const showRef = I.regime !== "equilibre";
  return { x: I.x, y, names: [...NAMES.slice(0, n)], colors: Array.from({ length: n }, (_, i) => acol(i)),
    ref: showRef ? R.y : null, theta: I.regime === "abondance" ? R.theta : null, msg, regime: I.regime };
}
let histRef = null;                // libellé de la référence affiché sous l'histogramme (dépend du régime à l'instant t)
function drawHist() {
  const D = histData();
  charts.hist.draw(D);
  const ref = D.regime === "abondance" ? tr("hist_ref_theta") : D.regime === "famine" ? tr("hist_ref_famine") : "";
  if (ref !== histRef) { histRef = ref; $("histref").hidden = !ref; $("histreflab").innerHTML = ref; }
  $("histmsg").textContent = D.msg;
  $("histmsg").hidden = !D.msg;
}

/* =============================================================================
   Lecture
   ============================================================================= */
function frame(ts) {
  if (step) {
    const p = Math.min(1, (ts - step.t0) / STEP_MS), e = 1 - Math.pow(1 - p, 3);   // ease-out
    tc = step.from + (step.to - step.from) * e;
    if (p >= 1) { tc = step.to; step = null; }
    dirty = true;
  } else if (playing) {
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0, before = tc;
    tc = Math.min(MAX_T, tc + dt * SPEEDS[state.speedIdx]);
    if (tc >= MAX_T) setPlaying(false);
    if (stopAt !== null && before < stopAt && tc >= stopAt) { tc = stopAt; setPlaying(false); }   // fin de la démonstration
  }
  gameTick(ts);
  lastTs = ts;
  if (playing || dirty) render();
  requestAnimationFrame(frame);
}
function render() {
  dirty = false;
  sim.ensure(Math.ceil(tc) + 2);
  let anim = false;
  if (state.tab === "sim") anim = drawMain() || anim;
  if (state.tab === "ana") { anim = drawGlob() || anim; anim = drawPer() || anim; drawHist(); }
  if (state.tab === "play") anim = drawPlay() || anim;
  if (state.tab === "eq") anim = EqUI.frame(tc, playing) || anim;   // l'équité suit la lecture
  if (anim) dirty = true;
  const T = Math.floor(tc);
  if (T !== lastT) { lastT = T; renderReadout(); tablesStale = true; }
  // tableaux : au plus 4 fois par seconde pendant la lecture, tout de suite à l'arrêt
  const now = performance.now();
  if (tablesStale && state.tab === "ana" && (!playing || now - lastTables > 250)) { renderTables(); tablesStale = false; lastTables = now; }
  else if (tablesStale && state.tab === "ana") dirty = true;
}
function setPlaying(p) {
  playing = p; step = null;
  $("playtxt").textContent = tr(p ? "pause" : "play");
  $("playico").setAttribute("d", ICONS[p ? "pause" : "play"]);
  lastTs = 0; dirty = true;
}
function jump(t) { setPlaying(false); tc = Math.max(0, Math.min(MAX_T, t)); dirty = true; lastT = -1; }
// pas de ±1 : glisse en douceur vers l'instant entier voisin (les appuis rapides s'enchaînent)
function stepBy(d) {
  const base = step ? step.to : (d > 0 ? Math.floor(tc) : Math.ceil(tc));
  const to = Math.max(0, Math.min(MAX_T, base + d));
  if (reduceMotion.matches) { jump(to); return; }
  setPlaying(false);
  step = { from: tc, to, t0: performance.now() };
  dirty = true; lastT = -1;
}

/* =============================================================================
   Affichages textuels
   ============================================================================= */
function renderReadout() {
  const T = Math.floor(tc), L = $("load");
  $("tnow").textContent = T;
  // largeurs fixes (lettre, mention des ex æquo toujours réservée) : rien ne bouge pendant la lecture
  const k = sim.served(T), nt = sim.ties(T);
  $("servsw").style.background = avar(k); $("servname").textContent = aname(k);
  $("servtie").textContent = nt > 1 ? `(${tr("tip_tie", { k: nt })})` : "";
  // charge à l'instant t, sous la puissance F(t) ; le tableau des agents garde la charge de base
  const g = sim.seg(T), I = g.info, pw = g.p !== g.q;
  L.textContent = `X = ${xStr(I.Xf)} · ${tr("regime_" + I.regime)}` + (pw ? ` · ${fLabel(g)}` : "");
  L.className = "pill regime " + I.regime;
  L.title = tr("regime_tip_" + I.regime) + (pw ? " " + tr("power_tip", { f: fLabel(g), X: xStr(info.Xf) }) : "");
  $("xtotal").textContent = xStr(info.Xf); $("xtotal").title = fmt(info.X);
  renderRegMark();
}

function renderTables() {
  const T = Math.floor(tc), n = sim.n, [x0] = windowRange(), tA = Math.max(0, Math.floor(x0));
  // à l'instant t
  $("nowtitle").textContent = tr("now_title", { t: T });
  const C = tr("now_cols").map(withMes);
  let h = `<thead><tr>${C.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>`;
  let su = 0, sm = 0, sg = 0;
  const g = sim.seg(T), I = g.info;
  for (let i = 0; i < n; i++) {
    let lo = Infinity, hi = -Infinity;
    for (let t = tA; t <= T; t++) { const v = V(t, i); if (v < lo) lo = v; if (v > hi) hi = v; }
    const y = sim.y(T, i), r = y === null ? null : I.x[i] - y, m = sim.meanVal(T, i, mes()), ga = sim.GAc(T, i);
    su += V(T, i); sm += m; sg += ga;
    h += `<tr data-agent="${i}"><td>${chipName(i)}</td><td>${sim.lam[i]}</td><td>${fmt(sim.sigAt(T, i))}</td>` +
      `<td title="${fmt(I.x[i])}">${fracStr(sim.lam[i] * g.q, sim.sig[i] * g.p)}</td><td>${fmt(V(T, i))}</td><td>${sim.Nc(T, i)}</td><td>${fmt(y)}</td>` +
      `<td class="${r > 1e-9 ? "pos" : r < -1e-9 ? "neg" : ""}">${fmt(r)}</td><td>${fmt(m)}</td><td>${fmt(lo)} / ${fmt(hi)}</td><td>${fmt(ga)}</td></tr>`;
  }
  h += `</tbody><tfoot><tr><td>${tr("now_total")}</td><td></td><td></td><td>${xStr(I.Xf)}</td><td>${fmt(su)}</td><td>${T}</td><td>${T ? 1 : "—"}</td>` +
    `<td>${T ? fmt(I.X - 1) : "—"}</td><td>${fmt(sm)}</td><td></td><td>${fmt(sg)}</td></tr></tfoot>`;
  $("nowtab").innerHTML = h;
  renderAsym();
  bindRowHover();
}
function renderAsym() {
  const A = getAsym(), W = $("asymword"), tab = $("asymtab");
  if (A.status !== "ok") {
    $("asymmsg").innerHTML = A.status === "famine" ? tr("asym_famine") : A.status === "random" ? tr("asym_random") : A.status === "relatif" ? tr("asym_relatif")
      : A.status === "diverge" ? (A.tij ? tijOverMsg(A.over) : overMsg("asym_diverge", A.over)) : tr("asym_limit", { n: A.limit });
    W.hidden = true; tab.innerHTML = ""; return;
  }
  $("asymmsg").innerHTML = tr("asym_ok", { tau: A.tau, tau0: A.tau0 }) + (mes() === "u" ? "" : " " + tr("asym_mes_note"));
  const max = 96, w = A.word;
  W.innerHTML = `<span class="wl">${tr("asym_word")}</span>` +
    [...w.slice(0, max)].map(c => `<b style="background:${avar(NAMES.indexOf(c))}">${c}</b>`).join("") +
    (w.length > max ? ` <span class="muted">… (${w.length})</span>` : "");
  W.hidden = false;
  const C = tr("asym_cols");
  let h = `<thead><tr>${C.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>`;
  A.agents.forEach((a, i) => {
    const r = A.load.x[i] - a.y;
    h += `<tr data-agent="${i}"><td>${chipName(i)}</td><td>${fmt(a.hi)}</td><td>${fmt(a.lo)}</td><td>${fmt(a.mean)}</td>` +
      `<td>${fmt(a.y)}</td><td class="${r > 1e-9 ? "pos" : r < -1e-9 ? "neg" : ""}">${fmt(r)}</td><td>${fmt(a.gamma)}</td></tr>`;
  });
  tab.innerHTML = h + "</tbody>";
}
function bindRowHover() {
  document.querySelectorAll("table.res tr[data-agent]").forEach(tr_ => {
    tr_.onmouseenter = () => onHover("a" + tr_.dataset.agent);
    tr_.onmouseleave = () => onHover(null);
  });
  syncHover();
}

/* légendes cliquables */
function legend(el, items, toggle) {
  el.innerHTML = items.map(it => `<button type="button" data-id="${it.id}" class="${it.off ? "off" : ""}" ${toggle && it.agent !== undefined ? `aria-pressed="${!it.off}"` : ""}>` +
    (it.dash ? `<i class="dash"></i>` : `<i style="background:${it.color}"></i>`) + `${it.label}</button>`).join("");
  el.querySelectorAll("button").forEach(b => {
    b.onmouseenter = () => onHover(b.dataset.id);
    b.onmouseleave = () => onHover(null);
    b.onfocus = () => onHover(b.dataset.id);
    b.onblur = () => onHover(null);
    if (toggle) b.onclick = () => {
      if (!b.dataset.id.startsWith("a")) { state.mean = !state.mean; $("mean").checked = state.mean; renderLegends(); save(); dirty = true; return; }
      const i = +b.dataset.id.slice(1); hidden.has(i) ? hidden.delete(i) : hidden.add(i);
      renderLegends(); dirty = true;
    };
  });
}
function renderLegends() {
  const ag = Array.from({ length: sim.n }, (_, i) => ({ id: "a" + i, agent: i, color: avar(i), label: `${esc(aname(i))} <span class="muted">λ=${sim.lam[i]} σ=${sim.sig[i]}</span>`, off: hidden.has(i) }));
  legend($("legend"), state.mean ? [...ag, { id: "mean", color: "var(--muted)", label: tr("mean_label"), dash: true }] : ag, true);
  legend($("perlegend"), ag.map(a => ({ ...a, label: esc(aname(a.agent)) })), true);
  legend($("globlegend"), globSeries().map(s => ({ id: s.id, color: s.color, label: s.label })), false);
  $("maintitle").innerHTML = tr((state.norm ? "main_title_norm" : "main_title") + (mes() === "u" ? "" : "_" + mes()));
  $("norm").nextElementSibling.innerHTML = withMes(tr("opt_norm")); $("mean").nextElementSibling.innerHTML = withMes(tr("opt_mean"));
  histRef = null;                                          // libellé de la référence : remis par drawHist
  syncHover();
}

/* =============================================================================
   Éditeur des agents
   ============================================================================= */
function flash(html, id = "agentmsg") {
  const m = $(id); m.innerHTML = html; m.hidden = false;
  clearTimeout(m._t); m._t = setTimeout(() => { m.hidden = true; }, 6000);
}
function renderAgents() {
  const tb = $("agents"), A = state.cfg.agents;
  tb.innerHTML = A.map((a, i) => `<tr data-agent="${i}">` +
    `<td><span class="chip" style="background:${avar(i)}" title="${esc(aname(i))}">${NAMES[i]}</span></td>` +
    `<td><input type="number" id="ag-${i}-u0" min="0" step="1" value="${a.u0}" aria-label="u(0) ${NAMES[i]}"></td>` +
    `<td><input type="number" id="ag-${i}-lam" min="1" step="1" value="${a.lam}" aria-label="λ ${NAMES[i]}"></td>` +
    `<td><input type="number" id="ag-${i}-sig" min="${a.lam + 1}" step="1" value="${a.sig}" aria-label="σ ${NAMES[i]}"></td>` +
    `<td class="x" title="${fmt(a.lam / a.sig)}">${fracStr(a.lam, a.sig)}</td>` +
    `<td>${A.length > 1 ? `<button class="del" type="button" data-del="${i}" title="${tr("remove_agent", { a: NAMES[i] })}" aria-label="${tr("remove_agent", { a: NAMES[i] })}">×</button>` : ""}</td></tr>`).join("");
  tb.querySelectorAll("input").forEach(inp => {
    inp.addEventListener("change", () => commitAgent(inp));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
  tb.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
    const d = +b.dataset.del, drop = L => L.filter(i => i !== d).map(i => (i > d ? i - 1 : i));
    state.cfg.agents.splice(d, 1); state.cfg.prio = drop(state.cfg.prio); state.cfg.order = drop(state.cfg.order);
    if (state.cfg.names) { state.cfg.names.splice(d, 1); if (state.cfg.names.every(v => v === null)) state.cfg.names = null; }
    state.cfg.boosts = state.cfg.boosts.filter(x => x.agent !== d).map(x => ({ ...x, agent: x.agent > d ? x.agent - 1 : x.agent }));
    if (state.cfg.rel) { state.cfg.rel.mu.splice(d, 1); relTidy(); }
    if (state.cfg.tij && state.cfg.tij.contrat) state.cfg.tij.contrat.splice(d, 1);
    hidden.clear(); renderPolicy(); custom(); renderAgents(); renderBoosts(); rebuild(); renderLegends();
  }));
  tb.querySelectorAll("tr").forEach(r => { r.onmouseenter = () => onHover("a" + r.dataset.agent); r.onmouseleave = () => onHover(null); });
  $("addagent").disabled = A.length >= Model.MAX_AGENTS;
  $("addagent").title = tr(A.length >= Model.MAX_AGENTS ? "agent_full" : "add_agent");
  renderRel();                                             // un μ par agent
}
function commitAgent(inp) {
  const [, si, key] = inp.id.split("-"), i = +si, a = state.cfg.agents[i];
  const v = Number(inp.value);
  if (key === "u0") {
    if (!Number.isInteger(v) || v < 0) { flash(tr("err_u0")); inp.value = a.u0; return; }
    a.u0 = v;
  } else if (key === "lam") {
    if (!Number.isInteger(v) || v < 1) { flash(tr("err_lam")); inp.value = a.lam; return; }
    a.lam = v;
    if (a.sig <= a.lam) { a.sig = a.lam + 1; flash(tr("err_sigma", { a: NAMES[i], v: a.sig })); }
  } else {
    if (!Number.isInteger(v) || v <= a.lam) { a.sig = Math.max(a.lam + 1, Number.isInteger(v) ? v : a.sig); flash(tr("err_sigma", { a: NAMES[i], v: a.sig })); }
    else a.sig = v;
  }
  // mise à jour de la ligne sur place : le focus reste où l'utilisateur l'a mis (Tab vers la case suivante)
  $(`ag-${i}-u0`).value = a.u0; $(`ag-${i}-lam`).value = a.lam;
  const s = $(`ag-${i}-sig`); s.value = a.sig; s.min = a.lam + 1;
  const xc = inp.closest("tr").querySelector("td.x"); xc.textContent = fracStr(a.lam, a.sig); xc.title = fmt(a.lam / a.sig);
  custom(); rebuild(); renderLegends();
}
function custom() {
  state.preset = "custom"; $("preset").value = "custom";
}

/* ---------- Apports ponctuels de ressource : σ_i := σ_i + q, une seule fois, à l'instant t ---------- */
function renderBoosts() {
  const tb = $("boosts"), Bs = state.cfg.boosts, n = state.cfg.agents.length;
  $("boosttab").hidden = !Bs.length;
  tb.innerHTML = Bs.map((b, j) => `<tr data-agent="${b.agent}">` +
    `<td><select id="bo-${j}-agent" aria-label="${tr("col_boost_agent")}">${Array.from({ length: n }, (_, i) => `<option value="${i}"${i === b.agent ? " selected" : ""}>${NAMES[i]}</option>`).join("")}</select></td>` +
    `<td><input type="number" id="bo-${j}-t" min="0" step="1" value="${b.t}" aria-label="t"></td>` +
    `<td><input type="number" id="bo-${j}-q" min="1" step="1" value="${b.q}" aria-label="${tr("col_boost_q")}"></td>` +
    `<td><button class="del" type="button" data-bdel="${j}" title="${tr("remove_boost")}" aria-label="${tr("remove_boost")}">×</button></td></tr>`).join("");
  tb.querySelectorAll("select").forEach(sel => { sel.style.boxShadow = `inset 4px 0 0 ${avar(+sel.value)}`; });
  tb.querySelectorAll("input, select").forEach(inp => {
    inp.addEventListener("change", () => commitBoost(inp));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
  tb.querySelectorAll("[data-bdel]").forEach(b => b.addEventListener("click", () => {
    state.cfg.boosts.splice(+b.dataset.bdel, 1); custom(); renderBoosts(); rebuild();
  }));
  tb.querySelectorAll("tr").forEach(r => { r.onmouseenter = () => onHover("a" + r.dataset.agent); r.onmouseleave = () => onHover(null); });
}
function commitBoost(inp) {
  const [, sj, key] = inp.id.split("-"), b = state.cfg.boosts[+sj], v = Number(inp.value);
  if (key === "agent") b.agent = v;
  else if (key === "t") { if (!Number.isInteger(v) || v < 0 || v > MAX_T) { flash(tr("err_boost_t"), "boostmsg"); inp.value = b.t; return; } b.t = v; }
  else { if (!Number.isInteger(v) || v < 1) { flash(tr("err_boost_q"), "boostmsg"); inp.value = b.q; return; } b.q = v; }
  if (key === "agent") { inp.style.boxShadow = `inset 4px 0 0 ${avar(v)}`; inp.closest("tr").dataset.agent = v; }
  custom(); rebuild();
}

/* ---------- Puissance de la ressource : tous les σ_i multipliés par f, de t0 à t1 exclu (t1 vide : jamais fini) ---------- */
function renderPowers() {
  const box = $("powers"), W = state.cfg.powers, P = Model.POWER;
  box.hidden = !W.length;
  const ticks = [5, 10, 15, 20].map(k => `<span style="--p:${(k - P.min) / (P.max - P.min)}">${nf1.format(k / P.den)}</span>`).join("");
  box.innerHTML = W.map((w, j) => `<div class="pw">` +
    `<div class="pw-top"><b class="pw-f" id="pw-${j}-lab"></b>` +
    `<div class="pw-scale"><input type="range" id="pw-${j}-f" min="${P.min}" max="${P.max}" step="1" value="${Model.powerK(w.f)}" list="pwticks" aria-label="${tr("power_f")}">` +
    `<div class="pw-ticks" aria-hidden="true">${ticks}</div></div>` +
    `<button class="del" type="button" data-pdel="${j}" title="${tr("remove_power")}" aria-label="${tr("remove_power")}">×</button></div>` +
    `<div class="pw-bot"><label>${tr("power_from")} <input type="number" id="pw-${j}-t0" min="0" step="1" value="${w.t0}" aria-label="t0"></label>` +
    `<label>${tr("power_to")} <input type="number" id="pw-${j}-t1" min="1" step="1" value="${w.t1 ?? ""}" placeholder="∞" aria-label="t1" title="${tr("power_never")}"></label>` +
    `<span class="pw-x" id="pw-${j}-x" title="${tr("power_x_tip")}"></span></div></div>`).join("");
  renderPowerX();
  box.querySelectorAll("input[type=range]").forEach(inp => inp.addEventListener("input", () => {
    const j = +inp.id.split("-")[1]; state.cfg.powers[j].f = +inp.value / P.den; renderPowerX(); custom(); rebuild();
  }));
  box.querySelectorAll("input[type=number]").forEach(inp => {
    inp.addEventListener("change", () => commitPower(inp));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
  box.querySelectorAll("[data-pdel]").forEach(b => b.addEventListener("click", () => {
    state.cfg.powers.splice(+b.dataset.pdel, 1); custom(); renderPowers(); rebuild();
  }));
  $("addpower").disabled = W.length >= P.maxPeriods;
  $("addpower").title = W.length >= P.maxPeriods ? tr("power_full") : "";
}
/* Facteur affiché, et charge X/f pendant la période (seule) : mis à jour sur place */
function renderPowerX() {
  state.cfg.powers.forEach((w, j) => {
    const lab = $(`pw-${j}-lab`), xs = $(`pw-${j}-x`); if (!lab) return;
    const k = Model.powerK(w.f), F = Model.frac(k, Model.POWER.den), L = Model.load(state.cfg.agents, { p: F.p, q: F.q });
    lab.textContent = "×" + nf1.format(k / Model.POWER.den); lab.className = "pw-f" + (k > Model.POWER.den ? " up" : k < Model.POWER.den ? " down" : "");
    xs.textContent = `X → ${xStr(L.Xf)}`; xs.className = "pw-x " + L.regime;
  });
}
function commitPower(inp) {
  const [, sj, key] = inp.id.split("-"), w = state.cfg.powers[+sj], raw = inp.value.trim(), v = Number(raw);
  if (key === "t0") {
    if (raw === "" || !Number.isInteger(v) || v < 0 || v > MAX_T || (w.t1 !== null && v >= w.t1)) { flash(tr("err_power_t0"), "powermsg"); inp.value = w.t0; return; }
    w.t0 = v;
  } else if (raw === "") w.t1 = null;
  else if (!Number.isInteger(v) || v <= w.t0 || v > MAX_T) { flash(tr("err_power_t1"), "powermsg"); inp.value = w.t1 ?? ""; return; }
  else w.t1 = v;
  custom(); rebuild();
}

/* ---------- Frustration relative : μ par agent, oubli β, agrégat, comparaison si attente, grandeur de la règle ----------
   state.cfg.rel n'existe que si un réglage s'écarte des valeurs par défaut (tous les μ à 0 : la simulation d'avant). */
function relCfg() {
  const c = state.cfg;
  if (!c.rel) c.rel = { mu: c.agents.map(() => 0), ...REL_DEF };
  while (c.rel.mu.length < c.agents.length) c.rel.mu.push(0);
  c.rel.mu.length = c.agents.length;
  return c.rel;
}
/** Retire state.cfg.rel s'il ne contient que les valeurs par défaut */
function relTidy() {
  const r = state.cfg.rel;
  if (r && r.mu.every(v => v === 0) && Object.keys(REL_DEF).every(k => r[k] === REL_DEF[k])) delete state.cfg.rel;
}
function renderRel() {
  const c = state.cfg, R = Model.relOptions(c.rel, c.agents.length);
  $("relmu").innerHTML = c.agents.map((_, i) => `<label data-agent="${i}"><span class="chip" style="background:${avar(i)}">${NAMES[i]}</span>` +
    `<input type="number" id="mu-${i}" min="0" step="0.5" value="${R.mu[i]}" aria-label="${tr("rel_mu_aria", { a: NAMES[i] })}"></label>`).join("");
  $("relmu").querySelectorAll("input").forEach(inp => {
    inp.addEventListener("change", () => commitMu(inp));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
  $("relmu").querySelectorAll("label").forEach(l => { l.onmouseenter = () => onHover("a" + l.dataset.agent); l.onmouseleave = () => onHover(null); });
  $("relbeta").value = R.beta;
  $("relagg").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === R.agregat));
  $("relwait").checked = R.comparaison_si_attente;
  $("reldec").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === R.decision));
  const rr = (c.policy === "rr" || c.policy === "tijdeman") && !c.word;   // le tourniquet et Tijdeman ne regardent aucun état
  $("reldec").hidden = rr; $("reldeclab").hidden = rr;
  const w = POL_W[c.policy] && POL_W[c.policy][0];       // u/λ, u/σ, ou u seul
  $("reldec-u").textContent = w ? `u / ${w}` : "u";
  $("reldec-U").textContent = w ? `U / ${w} = (u + R) / ${w}` : "U = u + R";
  renderPolTex();
  $("relzero").hidden = !R.on;
  renderMes();
}
/** Choix de la mesure, dans la barre de lecture : seulement si un μ_i est positif */
function renderMes() {
  const on = relOn(state.cfg);
  $("mesbox").hidden = !on; $("mes").value = state.mesure;
}
function commitMu(inp) {
  const i = +inp.id.split("-")[1], v = Number(inp.value.trim() === "" ? NaN : inp.value), r = relCfg();
  if (!Number.isFinite(v) || v < 0) { flash(tr("err_mu"), "relmsg"); inp.value = r.mu[i]; relTidy(); return; }
  r.mu[i] = v; relChanged();
}
/** Après un changement de réglage relatif : nouvelle simulation, libellés (u, R ou U) et lien */
function relChanged() {
  relTidy(); custom(); rebuild();
  for (const c of [charts.main, charts.glob, charts.per]) c.resetScale();
  renderRel(); renderSelects(); renderLegends(); lastT = -1; dirty = true;
}

/* =============================================================================
   À vous de jouer : un GPU partagé, une scène lisible au fond d'une salle. Trois politiques : « manuel » (un clic,
   ou A, B, C…, sert une personne pendant une heure), « tourniquet » et « regle » (servir le plus grand u/λ).
   Retard = u/λ, en heures. « Et la règle ? » superpose la règle depuis le même départ.
   Un lien ?politique=manuel (ou ?scenario=jeu) ouvre directement cet onglet (readURL).
   ============================================================================= */
let gsim = null, grule = null;
/* Transition : l'instant affiché gtc glisse vers le nombre de pas (ease-out). gdraw est la trajectoire tracée :
   pendant un retour en arrière en mode manuel (annuler, remise à zéro), c'est l'ancienne, plus longue, que l'on « rembobine ». */
let gdraw = null, gtc = 0, gstep = null, gaction = "jump";
let gplay = false, gnext = 0;                          // lecture automatique (tourniquet, règle)
const GSTEP_MS = 450, MARK = 40;                     // durée d'un pas animé ; diamètre des avatars sur le tracé
const marks = Array.from({ length: 8 }, () => ({ dx: 0 }));   // décalage horizontal (lissé) de chaque avatar
const gIds = n => Array.from({ length: n }, (_, i) => i);
const noAccent = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Scène par défaut : manuel, GPU normal, Alice, Bob et Charlie */
function sceneGame() {
  const P = GAME.gpus.normal;
  return { agents: P.lam.map((lam, i) => ({ name: GAME.names[i], lam, sig: P.sig[i], u0: 0 })), policy: "manuel", hours: GAME.hours, word: [], t: 0, rule: false };
}
const gAgents = () => state.game.agents;
/** Superposition « Et la règle ? » : en manuel et avec le tourniquet (avec la règle, elle serait identique) */
const overlayKind = () => (state.game.policy !== "regle" ? "rule" : null);
const gameT = () => (state.game.policy === "manuel" ? state.game.word.length : state.game.t);
const simAgents = () => gAgents().map(a => ({ u0: a.u0, lam: a.lam, sig: a.sig }));
const ruleCfg = () => ({ agents: simAgents(), policy: "argmax", chi: "prio", prio: gIds(gAgents().length) });

/** Recalcule les trajectoires après un changement (réglage, mot) ; how = "fwd", "back" ou "jump" (sans animation). */
function gameBuild(how) {
  const G = state.game, auto = G.policy !== "manuel", T = gameT();
  const old = gdraw && gsim && gdraw.len >= gsim.len ? gdraw : gsim;
  gsim = new Model.Sim(G.policy === "tourniquet" ? { agents: simAgents(), policy: "rr" } : G.policy === "regle" ? ruleCfg()
    : { agents: simAgents(), word: G.word.slice() });
  gsim.ensure(auto ? G.hours : T);
  const ov = overlayKind();
  grule = ov ? new Model.Sim(ruleCfg()) : null;
  if (grule) grule.ensure(auto ? G.hours : T);
  gameShow(T, how, how === "back" && !auto ? old : gsim);
}
/** Anime l'instant affiché jusqu'à T */
function gameShow(T, how, drawSim, dur) {
  gaction = how;
  if (how === "jump" || reduceMotion.matches) { gtc = T; gstep = null; gdraw = gsim; }
  else { gdraw = drawSim || gsim; gstep = { from: gtc, to: T, t0: performance.now(), dur: dur || GSTEP_MS }; }
  renderGame(); dirty = true; save();
}
/* Manuel : servir, annuler, tout effacer */
function gameServe(i) {
  const G = state.game;
  if (G.policy !== "manuel" || i >= G.agents.length || G.word.length >= GAME.maxWord) return;
  G.word.push(i); gameBuild("fwd");
  const b = document.querySelector(`.player[data-agent="${i}"]`);
  if (b) { b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit"); }   // relance l'éclair du bouton
}
function gameUndo() { if (state.game.word.length) { state.game.word.pop(); gameBuild("back"); } }
function gameReset() {
  const G = state.game; setGplay(false);
  if (G.policy === "manuel") { if (G.word.length) { G.word = []; gameBuild("back"); } }
  else if (G.t) gameGo(0, "back");
}
/* Tourniquet, règle : la trajectoire est calculée sur G.hours heures, on se déplace dedans */
function gameGo(T, how, dur) {
  const G = state.game; G.t = Math.max(0, Math.min(G.hours, T)); gameShow(G.t, how, gsim, dur);
}
function gameStepBy(d) {
  const G = state.game; setGplay(false);
  const to = Math.max(0, Math.min(G.hours, G.t + d)); if (to !== G.t) gameGo(to, d > 0 ? "fwd" : "back");
}
const gStepDur = () => Math.max(250, Math.min(700, 10000 / state.game.hours));   // durée d'une heure en lecture
function setGplay(p) {
  const G = state.game;
  gplay = !!p && G.policy !== "manuel";
  if (gplay && G.t >= G.hours) gameGo(0, "jump");          // relancer depuis le début
  gnext = 0; renderGameButtons();
}
/** Pas animé du jeu et lecture automatique, appelés à chaque image */
function gameTick(ts) {
  if (gstep) {
    const p = Math.min(1, (ts - gstep.t0) / gstep.dur), e = 1 - Math.pow(1 - p, 3);
    gtc = gstep.from + (gstep.to - gstep.from) * e;
    if (p >= 1) { gtc = gstep.to; gstep = null; gdraw = gsim; gnext = ts + gStepDur() * 0.35; }
    dirty = true;
  } else if (gplay && ts >= gnext) {
    if (state.game.t >= state.game.hours) setGplay(false);
    else gameGo(state.game.t + 1, "fwd", gStepDur() * 0.65);
  }
}

/* Avatars : une image si le nom en a une (assets/avatars), sinon l'initiale */
function avatarInner(i) {
  const nm = gAgents()[i].name, src = GAME.avatars[noAccent(nm).trim().toLowerCase()];
  return src ? `<img src="${src}" alt="" draggable="false">` : `<span class="avl">${esc((Array.from(nm.trim())[0] || NAMES[i]).toUpperCase())}</span>`;
}
const avatar = i => `<span class="avatar" aria-hidden="true">${avatarInner(i)}</span>`;
/* Les gros boutons (des cartes simples hors du mode manuel) et les avatars posés sur le tracé ;
   les chiffres sont mis à jour sur place par renderGame */
function renderPlayers() {
  const A = gAgents(), manual = state.game.policy === "manuel", box = $("players");
  box.classList.toggle("auto", !manual);
  box.innerHTML = A.map((a, i) => {
    const K = NAMES[i], nm = esc(a.name), tag = manual ? "button" : "div";
    const attrs = manual ? `type="button" aria-keyshortcuts="${K}" title="${tr("g_serve_title", { a: nm, k: K })}"` : "";
    return `<${tag} ${attrs} class="player" data-agent="${i}" style="${gvar(i)}">` +
      `<span class="phead">${avatar(i)}<span class="pname">${nm}</span>${manual ? `<kbd>${K}</kbd>` : ""}</span>` +
      `<span class="pbody"><span class="plab">${tr("g_delay")}</span><span class="pret"><b id="g-ret-${i}">0</b><small>h</small></span>` +
      `<span class="psub" id="g-q-${i}"></span><span class="psub" id="g-par-${i}"></span></span></${tag}>`;
  }).join("");
  if (manual) box.querySelectorAll(".player").forEach(b => b.addEventListener("click", () => gameServe(+b.dataset.agent)));
  $("gmarks").innerHTML = A.map((a, i) => `<span class="gmark" id="gmark-${i}" style="${gvar(i)}">${avatarInner(i)}</span>`).join("");
  renderGame();
}
/* Mot en cases colorées, sur une ligne : les n derniers pas (« … » devant s'il en manque) ; la dernière case « éclot »
   quand on vient de l'ajouter. Les deux lignes montrent la même fenêtre, alignée lettre à lettre. */
function wordHtml(W, n, pop) {
  const cut = W.length > n, V = cut ? W.slice(-(n - 1)) : W;
  return (cut ? `<span class="muted">…</span>` : "") +
    V.map((k, j) => `<b style="${gvar(k)}"${pop && j === V.length - 1 ? ` class="pop"` : ""}>${NAMES[k]}</b>`).join("");
}
const servedWord = (M, T) => Array.from({ length: T }, (_, t) => M.served(t));
const keyList = n => { const K = NAMES.slice(0, n).split(""); return K.length < 2 ? K.join("") : K.slice(0, -1).join(", ") + tr("or") + K[K.length - 1]; };
function renderWords(pop) {
  const G = state.game, T = gameT(), A = $("gword"), R = $("gruleword"), ov = overlayKind();
  $("gwl").textContent = T ? tr(G.policy === "manuel" ? "g_word" : "g_word_" + G.policy) : "";
  $("grl").hidden = R.hidden = !(G.rule && ov && T);
  if (!T) {
    const msg = G.policy === "manuel" ? tr("g_empty", { keys: keyList(G.agents.length) }) : tr("g_empty_" + G.policy, { h: G.hours });
    A.innerHTML = `<span class="gempty">${esc(msg)}</span>`; R.innerHTML = ""; return;
  }
  const fs = parseFloat(getComputedStyle(A).fontSize) || 21.6, n = Math.max(2, Math.floor((A.clientWidth + 4) / (1.65 * fs + 4)));
  A.innerHTML = wordHtml(G.policy === "manuel" ? G.word : servedWord(gsim, T), n, pop);
  $("grl").textContent = tr("g_rule_word");
  R.innerHTML = R.hidden ? "" : wordHtml(servedWord(grule, T), n, pop);
}
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
/* Boutons de la barre (qui dépendent de la politique et de la lecture) */
function renderGameButtons() {
  const G = state.game, T = gameT(), manual = G.policy === "manuel", ov = overlayKind();
  $("gpolicy").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === G.policy));
  const A = G.agents, gpu = Object.keys(GAME.gpus).find(k => A.length === 3 && A.every((a, i) => a.lam === GAME.gpus[k].lam[i] && a.sig === GAME.gpus[k].sig[i]));
  $("gpreset").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === gpu));
  $("gctl-manual").hidden = !manual; $("gctl-auto").hidden = manual;
  $("gundo").disabled = $("greset").disabled = !T;
  $("gfirst").disabled = $("gprev").disabled = !T; $("gnext").disabled = T >= G.hours;
  $("gplaytxt").textContent = tr(gplay ? "pause" : "play"); $("gplayico").setAttribute("d", ICONS[gplay ? "pause" : "play"]);
  const R = $("grule"); R.hidden = !ov;
  R.textContent = tr("g_rule"); R.title = tr("g_rule_title");
  R.setAttribute("aria-pressed", !!(G.rule && ov));
}
function renderGame() {
  if (!gsim || !$("g-ret-0")) return;
  const G = state.game, A = G.agents, T = gameT(), manual = G.policy === "manuel", fwd = gaction === "fwd", I = Model.load(A), ov = overlayKind();
  renderGameButtons();
  const L = $("gload");
  L.textContent = `X = ${xStr(I.Xf)} · ${tr("regime_" + I.regime)}`; L.className = "pill regime " + I.regime; L.title = tr("regime_tip_" + I.regime);
  $("gintro").textContent = tr("g_intro") + " " + tr("g_intro_" + G.policy);
  $("gt").textContent = T;
  A.forEach((a, i) => {
    const u = gsim.U(T, i), el = $(`g-ret-${i}`), v = nf1.format(u / a.lam);
    if (el.textContent !== v) { el.textContent = v; if (gaction !== "jump") restart(el, "bump"); }
    $(`g-q-${i}`).textContent = tr(u === 0 ? "g_queue_0" : u === 1 ? "g_queue_1" : "g_queue_n", { u });
    $(`g-par-${i}`).textContent = tr("g_params", { l: a.lam, s: a.sig });
  });
  // gaspillage du dernier pas : capacité du GPU que la file de la personne servie n'a pas pu remplir (avant les mots : il prend sa place)
  const g = T ? gsim.waste(T - 1) : 0, Wm = $("gwaste"), msg = g > 0 ? tr(g === 1 ? "g_waste_1" : "g_waste_n", { g: fmt(g), a: A[gsim.served(T - 1)].name }) : "";
  if (Wm.textContent !== msg || (msg && fwd)) { Wm.textContent = msg; if (msg) restart(Wm, "show"); }
  renderWords(fwd);
  $("glegend").textContent = G.rule && ov ? tr(manual ? "g_legend" : "g_legend_rr") : "";
  $("ghint").textContent = manual ? tr("g_hint", { keys: NAMES.slice(0, A.length).split("").join(", "), names: A.map(a => a.name).join(", ") }) : tr("g_hint_auto", { h: G.hours });
}
function drawPlay() {
  if (!gdraw) return false;
  const G = state.game, A = G.agents, ov = overlayKind(), S = [], val = (M, i) => t => (M.has(t) ? M.U(t, i) / M.lam[i] : null);
  A.forEach((a, i) => S.push({ id: "a" + i, color: gink(i), label: esc(a.name), width: 3.5, value: val(gdraw, i) }));
  if (G.rule && grule) A.forEach((a, i) =>
    S.push({ id: "r" + i, color: gink(i), label: tr("g_rule_series", { a: esc(a.name) }), width: 2.4, dash: [8, 7], value: val(grule, i) }));
  // les avatars font office d'étiquettes : pas de noms en bout de courbe, mais de la place à droite pour eux
  const moving = charts.play.draw({ series: S, x0: 0, x1: Math.max(G.hours, gtc + 1), tEnd: gtc, endLabels: false, integerY: true, yLabel: tr("g_ylabel"),
    ribbon: { served: t => gdraw.served(t), color: gfill, textColor: gon, name: k => NAMES[k], servedLabel: tr("tip_served") } });
  return placeMarks(S, A.length) || moving;
}
/* Avatars en tête de courbe, à l'instant affiché ; ceux qui se chevauchent se rangent côte à côte (A, B, C…),
   comme au départ où tous valent 0. Le décalage horizontal est lissé pour que les regroupements ne sautent pas. */
function placeMarks(S, n) {
  const G = charts.play.geom; if (!G || !$("gmark-0")) return false;
  const t0 = Math.floor(gtc), fr = gtc - t0, hov = charts.play.hoverId;
  const pts = gIds(n).map(i => {
    const v0 = S[i].value(t0), v1 = S[i].value(t0 + 1), v = v1 === null || fr === 0 ? v0 : v0 + (v1 - v0) * fr;
    return { i, x: G.X(gtc), y: Math.max(G.T, Math.min(G.T + G.ph, G.Y(v ?? 0))) };
  }).sort((a, b) => a.y - b.y || a.i - b.i);
  const groups = [];
  for (const p of pts) { const g = groups[groups.length - 1]; if (g && p.y - g[g.length - 1].y < MARK * 0.85) g.push(p); else groups.push([p]); }
  let moving = false;
  for (const g of groups) {
    g.sort((a, b) => a.i - b.i);
    const step = MARK + 4, half = (g.length - 1) / 2, x = g[0].x;
    let shift = Math.max(0, G.L + 2 - (x - half * step - MARK / 2));                       // ne pas sortir à gauche…
    shift = Math.min(shift, G.L + G.pw + MARK / 2 - (x + half * step + MARK / 2));           // …ni trop à droite
    g.forEach((p, j) => {
      const m = marks[p.i], target = (j - half) * step + shift;
      m.dx += (target - m.dx) * (reduceMotion.matches ? 1 : 0.3);
      if (Math.abs(target - m.dx) < 0.3) m.dx = target; else moving = true;
      const el = $(`gmark-${p.i}`); if (!el) return;
      el.style.transform = `translate(${(p.x + m.dx - MARK / 2).toFixed(1)}px, ${(p.y - MARK / 2).toFixed(1)}px)`;
      el.classList.toggle("dim", !!hov && hov !== "a" + p.i && hov !== "r" + p.i);
    });
  }
  return moving;
}

/* ---------- Réglages de la scène (politique, GPU, personnes, heures) ---------- */
function setGamePolicy(p) {
  const G = state.game; if (p === G.policy) return;
  setGplay(false); G.policy = p; G.word = []; G.t = 0;
  renderPlayers(); gameBuild("jump");
}
function setGameGpu(k) {
  const G = state.game, P = GAME.gpus[k]; setGplay(false);
  const keep = G.agents.length === 3;
  G.agents = P.lam.map((lam, i) => ({ name: keep ? G.agents[i].name : GAME.names[i], lam, sig: P.sig[i], u0: keep ? G.agents[i].u0 : 0 }));
  G.word = []; G.t = 0;                                    // nouveau GPU : on repart de zéro
  renderPlayers(); renderGSettings(); gameBuild("jump");
}
function renderGSettings() {
  const A = gAgents();
  $("gagents").innerHTML = A.map((a, i) => `<tr data-agent="${i}">` +
    `<td><span class="chip gchip" style="${gvar(i)}">${NAMES[i]}</span></td>` +
    `<td><input type="text" id="ga-${i}-name" value="${esc(a.name)}" maxlength="24" aria-label="${tr("g_col_name")} ${NAMES[i]}"></td>` +
    `<td><input type="number" id="ga-${i}-lam" min="1" step="1" value="${a.lam}" aria-label="λ ${NAMES[i]}"></td>` +
    `<td><input type="number" id="ga-${i}-sig" min="${a.lam + 1}" step="1" value="${a.sig}" aria-label="σ ${NAMES[i]}"></td>` +
    `<td><input type="number" id="ga-${i}-u0" min="0" step="1" value="${a.u0}" aria-label="u(0) ${NAMES[i]}"></td>` +
    `<td>${A.length > 1 ? `<button class="del" type="button" data-gdel="${i}" title="${tr("g_remove", { a: esc(a.name) })}" aria-label="${tr("g_remove", { a: esc(a.name) })}">×</button>` : ""}</td></tr>`).join("");
  $("gagents").querySelectorAll("input").forEach(inp => {
    inp.addEventListener("change", () => commitGAgent(inp));
    inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
  });
  $("gagents").querySelectorAll("[data-gdel]").forEach(b => b.addEventListener("click", () => {
    setGplay(false); const G = state.game; G.agents.splice(+b.dataset.gdel, 1); G.word = []; G.t = 0;
    renderPlayers(); renderGSettings(); gameBuild("jump");
  }));
  $("gaddagent").disabled = A.length >= GAME.maxAgents;
  $("gaddagent").title = A.length >= GAME.maxAgents ? tr("g_full") : "";
  $("ghours").value = state.game.hours;
}
function commitGAgent(inp) {
  const [, si, key] = inp.id.split("-"), i = +si, a = gAgents()[i], raw = inp.value.trim(), v = Number(raw);
  const bad = (msg, val) => { flash(msg, "gsetmsg"); inp.value = val; };
  if (key === "name") {
    const nm = raw.replace(/,/g, " ").trim().slice(0, 24);
    if (!nm) return bad(tr("g_err_name"), a.name);
    a.name = nm; inp.value = nm; renderPlayers();
  } else if (key === "lam") {
    if (!Number.isInteger(v) || v < 1) return bad(tr("err_lam"), a.lam);
    a.lam = v; if (a.sig <= v) { a.sig = v + 1; flash(tr("err_sigma", { a: NAMES[i], v: a.sig }), "gsetmsg"); }
  } else if (key === "sig") {
    if (!Number.isInteger(v) || v <= a.lam) return bad(tr("err_sigma", { a: NAMES[i], v: a.sig }), a.sig);
    a.sig = v;
  } else {
    if (!Number.isInteger(v) || v < 0) return bad(tr("err_u0"), a.u0);
    a.u0 = v;
  }
  // ligne mise à jour sur place : le focus reste où il est (Tab vers la case suivante)
  $(`ga-${i}-sig`).value = a.sig; $(`ga-${i}-sig`).min = a.lam + 1;
  if (key === "lam" || key === "sig") renderGameButtons();
  gameBuild("jump");
}

/* =============================================================================
   Liens de scénario pour la simulation : ?scenario=…&lambda=…&sigma=…&noms=…&u0=…&politique=…&heures=…
   (aussi après un « # », si une diapo perd la partie « ? »). « politique=manuel » (ou scenario=jeu) ouvre
   « À vous de jouer » avec ces agents. Voir le README.
   ============================================================================= */
const URL_KEYS = ["scenario", "lambda", "sigma", "noms", "u0", "politique", "heures"];
/** Liste d'entiers ≥ min séparés par des virgules, ou null */
function intList(s, min) {
  const L = s.split(/[,;]/).map(x => x.trim());
  return L.every(x => /^\d{1,6}$/.test(x) && +x >= min) ? L.map(Number) : null;
}
/** Réglage complet d'un scénario du menu, tel que l'ouvre un lien ?scenario=… (politique par défaut : la règle) */
function presetCfg(key) {
  const P = PRESETS[key], id = gIds(P.agents.length);
  return { agents: P.agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: P.policy || "argmax", order: P.order ? P.order.slice() : id.slice(),
    chi: P.chi || "prio", prio: P.prio ? P.prio.slice() : id.slice(), seed: 1, boosts: (P.boosts || []).map(b => ({ ...b })),
    powers: (P.powers || []).map(w => ({ f: w.f, t0: w.t0, t1: w.t1 ?? null })), names: P.names ? P.names.slice() : null };
}
function urlParams() {
  const P = new URLSearchParams(location.search), h = location.hash.slice(1);
  if (h && !h.startsWith("s=")) new URLSearchParams(h).forEach((v, k) => { if (!P.has(k)) P.set(k, v); });
  return P;
}
/**
 * Réglage décrit par l'URL, ou null : { kind: "sim", cfg, stopAt, warnings } ou { kind: "game", game, warnings }.
 * Ordre : valeurs par défaut (eq5 pour la simulation, GPU normal pour le jeu), puis le scénario nommé, puis
 * les paramètres explicites. Un paramètre invalide garde sa valeur par défaut et ajoute un avertissement.
 */
function readURL() {
  const P = urlParams();
  if (!URL_KEYS.some(k => P.has(k))) return null;
  const W = [], get = k => P.get(k).trim();
  P.forEach((_, k) => { if (!URL_KEYS.includes(k) && k !== "lang") W.push(tr("url_unknown", { p: k })); });
  let key = null, pol = null;
  if (P.has("scenario")) { const v = get("scenario"); key = v.toLowerCase(); if (key !== "jeu" && !(key in PRESETS)) { W.push(tr("url_scenario", { v })); key = null; } }
  if (P.has("politique")) { const v = noAccent(get("politique").toLowerCase()); if (GAME.policies.includes(v)) pol = v; else W.push(tr("url_policy", { v: get("politique") })); }
  const manual = pol === "manuel" || (pol === null && key === "jeu");
  const gpu = GAME.gpus.normal, base = key && key !== "jeu" ? presetCfg(key)
    : manual || key === "jeu" ? { ...presetCfg("acte2"), agents: gpu.lam.map((lam, i) => ({ u0: 0, lam, sig: gpu.sig[i] })) } : presetCfg("eq5");
  const A0 = base.agents, n0 = A0.length;
  let lam = A0.map(a => a.lam);
  if (P.has("lambda")) { const L = intList(get("lambda"), 1); if (L && L.length <= Model.MAX_AGENTS) lam = L; else W.push(tr("url_lambda")); }
  const n = lam.length, same = n === n0, id = gIds(n), count = (p, k) => W.push(tr("url_count", { p, k, n }));
  let sig = same && A0.every((a, i) => a.sig > lam[i]) ? A0.map(a => a.sig) : lam.map(l => (n + 1) * l);
  if (P.has("sigma")) {
    const L = intList(get("sigma"), 1);
    if (!L) W.push(tr("url_int", { p: "sigma" })); else if (L.length !== n) count("sigma", L.length);
    else if (L.some((v, i) => v <= lam[i])) W.push(tr("url_sigma")); else sig = L;
  }
  let names = manual ? GAME.names.slice(0, n) : same ? base.names : null;
  if (P.has("noms")) { const L = get("noms").split(",").map(x => x.trim()); if (L.length === n && L.every(x => x && x.length <= 24)) names = L; else W.push(tr("url_names", { n })); }
  let u0 = same ? A0.map(a => a.u0) : lam.map(() => 0);
  if (P.has("u0")) { const L = intList(get("u0"), 0); if (!L) W.push(tr("url_int0", { p: "u0" })); else if (L.length !== n) count("u0", L.length); else u0 = L; }
  let hours = null;
  if (P.has("heures")) { const v = get("heures"); if (/^\d{1,6}$/.test(v) && +v >= 1 && +v <= (manual ? GAME.maxHours : MAX_T)) hours = +v; else W.push(tr("url_hours")); }
  if (manual) {
    const agents = lam.map((l, i) => ({ name: names[i], lam: l, sig: sig[i], u0: u0[i] }));
    return { kind: "game", game: { agents, policy: "manuel", hours: hours || GAME.hours, word: [], t: 0, rule: false }, warnings: W };
  }
  const cfg = { agents: lam.map((l, i) => ({ u0: u0[i], lam: l, sig: sig[i] })),
    policy: pol === "tourniquet" ? "rr" : pol === "regle" ? "argmax" : base.policy,
    order: same ? base.order : id.slice(), chi: same ? base.chi : "prio", prio: same ? base.prio : id.slice(), seed: 1,
    boosts: base.boosts.filter(b => b.agent < n), powers: base.powers,
    names: names && names.some((v, i) => v && v !== NAMES[i]) ? names : null };
  return { kind: "sim", cfg, stopAt: hours, warnings: W };
}
/* Comparaisons pour retrouver un scénario du menu : noms ramenés à une forme canonique */
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const canonNames = c => (c.names && c.names.some((v, i) => v && v !== NAMES[i]) ? c.names.map((v, i) => v || NAMES[i]) : null);
const cfgShape = c => ({ agents: c.agents, boosts: c.boosts, powers: c.powers, names: canonNames(c), rel: relOn(c) ? c.rel : null });
/** Scénario du menu ayant les mêmes agents, apports, puissances et noms ; d'abord avec la même politique
    (acte1 et acte2 ne diffèrent que par elle), sinon une autre, que le lien précisera */
function matchPreset(c) {
  const fits = (k, samePolicy) => { const p = presetCfg(k); return (!samePolicy || p.policy === c.policy) && sameJSON(cfgShape(p), cfgShape(c)) &&
    (c.policy === "rr" ? sameJSON(c.order, p.order) : c.chi === "prio" && sameJSON(c.prio, p.prio)); };
  const K = Object.keys(PRESETS);
  return K.find(k => fits(k, true)) || K.find(k => fits(k, false)) || null;
}
/**
 * Lien vers le réglage de la simulation : ?scenario=… s'il correspond à un scénario du menu, sinon les paramètres
 * qui le décrivent. Si le réglage a des options que les paramètres ne décrivent pas (apports, puissance, ex æquo
 * autres que A, B, C…, politique u/σ ou u), c'est le lien complet #s=… (full = true).
 */
const URL_POL = { argmax: "regle", rr: "tourniquet" };   // valeurs de ?politique= ; les autres politiques passent par #s=…
function simLink() {
  const c = state.cfg, n = c.agents.length, id = gIds(n), q = [];
  const key = matchPreset(c);
  if (key) {
    q.push(["scenario", key]);
    if (c.policy !== presetCfg(key).policy) {
      if (!URL_POL[c.policy]) return { url: shareLink(), full: true };
      q.push(["politique", URL_POL[c.policy]]);
    }
  } else {
    const simple = !c.boosts.length && !c.powers.length && !relOn(c) && URL_POL[c.policy] &&
      (c.policy === "rr" ? sameJSON(c.order, id) : c.chi === "prio" && sameJSON(c.prio, id));
    if (!simple) return { url: shareLink(), full: true };
    if (c.policy === "rr") q.push(["politique", "tourniquet"]);
    q.push(["lambda", c.agents.map(a => a.lam).join(",")], ["sigma", c.agents.map(a => a.sig).join(",")]);
    const N = canonNames(c);
    if (N) q.push(["noms", N.join(",")]);
    if (c.agents.some(a => a.u0)) q.push(["u0", c.agents.map(a => a.u0).join(",")]);
  }
  if (stopAt !== null) q.push(["heures", stopAt]);
  if (state.lang === "en") q.push(["lang", "en"]);
  const enc = v => encodeURIComponent(String(v)).replace(/%2C/gi, ",");
  return { url: location.href.split(/[?#]/)[0] + (q.length ? "?" + q.map(([k, v]) => `${k}=${enc(v)}`).join("&") : ""), full: false };
}
/* La barre d'adresse suit le réglage : en Simulation, Analyse et Équité, le lien du scénario (un rechargement ou un
   copier-coller de l'adresse le rouvre) ; ailleurs, l'adresse nue, et un rechargement revient à l'onglet par la
   sauvegarde locale. Regroupé (les navigateurs limitent le nombre de replaceState, et le curseur de puissance en
   déclencherait des dizaines). */
let urlTimer = 0;
function syncURL() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const url = SIM_TABS.includes(state.tab) ? simLink().url : location.href.split(/[?#]/)[0] + (state.lang === "en" ? "?lang=en" : "");
    if (url !== location.href) try { history.replaceState(null, "", url); } catch (e) { /* adresse inchangée (file:// dans certains navigateurs) */ }
  }, 400);
}
async function copySimLink() {
  const { url, full } = simLink();
  try { await navigator.clipboard.writeText(url); toast(tr(full ? "toast_copied_full" : "toast_copied")); }
  catch (e) { window.prompt("URL", url); }
}
function showUrlWarn(W) {
  $("urlwarn").hidden = !W.length;
  $("urlwarntxt").textContent = W.length ? `${tr("url_head")} ${W.join(" · ")} — ${tr("url_tail")}` : "";
  if (W.length) console.warn("[convivium] " + W.join(" ; "));
}
/** Scène sauvegardée (localStorage, lien #s=) : vérifiée, ou convertie depuis l'ancien format { preset, word, rule } */
function validGame(G) {
  if (!G || typeof G !== "object") return null;
  if (!Array.isArray(G.agents)) {                                    // ancien format : GPU normal / qui chauffe, mode manuel
    const g = sceneGame(), P = GAME.gpus[G.preset in GAME.gpus ? G.preset : "normal"];
    g.agents.forEach((a, i) => { a.sig = P.sig[i]; });
    if (Array.isArray(G.word) && G.word.length <= GAME.maxWord && G.word.every(k => k === 0 || k === 1 || k === 2)) g.word = G.word.slice();
    g.rule = G.rule === true; return g;
  }
  const n = G.agents.length;
  if (n < 1 || n > GAME.maxAgents) return null;
  const agents = G.agents.map(a => ({ name: String(a.name ?? "").replace(/,/g, " ").trim().slice(0, 24), lam: Number(a.lam), sig: Number(a.sig), u0: Number(a.u0) }));
  if (!agents.every(a => a.name && Number.isInteger(a.lam) && a.lam >= 1 && Number.isInteger(a.sig) && a.sig > a.lam && Number.isInteger(a.u0) && a.u0 >= 0)) return null;
  const policy = GAME.policies.includes(G.policy) ? G.policy : "manuel";
  const hours = Number.isInteger(G.hours) && G.hours >= 1 && G.hours <= GAME.maxHours ? G.hours : GAME.hours;
  const word = Array.isArray(G.word) && G.word.length <= GAME.maxWord && G.word.every(k => Number.isInteger(k) && k >= 0 && k < n) ? G.word.slice() : [];
  const t = Number.isInteger(G.t) && G.t >= 0 && G.t <= hours ? G.t : 0;
  return { agents, policy, hours, word, t, rule: G.rule === true };
}

/* =============================================================================
   Scénarios, politique, options
   ============================================================================= */
function loadPreset(key) {
  const P = PRESETS[key]; if (!P) return;
  state.preset = key;
  const id = Array.from({ length: P.agents.length }, (_, i) => i);
  state.cfg = { agents: P.agents.map(([u0, lam, sig]) => ({ u0, lam, sig })),
    policy: P.policy || state.cfg.policy || "argmax", order: P.order ? P.order.slice() : id.slice(),
    chi: P.chi || state.cfg.chi || "prio", prio: P.prio ? P.prio.slice() : id.slice(), seed: 1, boosts: (P.boosts || []).map(b => ({ ...b })),
    powers: (P.powers || []).map(w => ({ f: w.f, t0: w.t0, t1: w.t1 ?? null })),
    names: P.names ? P.names.slice() : null };
  hidden.clear();
  step = null; tc = 0; renderAll(); rebuild(); renderLegends();
}
/* Titre d'un scénario du menu : « titre court · n = K · X = … », n et X (exacte) tirés de PRESETS ;
   avec des périodes de puissance, les charges qu'elles donnent suivent : « X = 1 puis 5/4 » */
function presetTitle(key) {
  const P = PRESETS[key], A = P.agents.map(([u0, lam, sig]) => ({ u0, lam, sig }));
  const X = [xStr(Model.load(A).Xf)];
  for (const w of P.powers || []) {
    const F = Model.frac(Model.powerK(w.f), Model.POWER.den), v = xStr(Model.load(A, F).Xf);
    if (v !== X[X.length - 1]) X.push(v);
  }
  return `${tr("presets")[key]} · n = ${A.length} · X = ${X.join(` ${tr("then")} `)}`;
}
function renderPresets() {
  $("preset").innerHTML = Object.keys(PRESETS).map(k => `<option value="${k}">${esc(presetTitle(k))}</option>`).join("") +
    `<option value="custom">${tr("scenario_custom")}</option>`;
  $("preset").value = state.preset;
}
/* Formules sous les menus Politique et χ (KaTeX ; sans KaTeX, le LaTeX brut) */
function texInto(el, s) {
  if (window.katex) katex.render(s, el, { throwOnError: false, macros: { ...TEX_MACROS } }); else el.textContent = s;
}
/* Poids w_i de la règle argmax u_i/w_i : [écrit, LaTeX], ou null pour u seul */
const POL_W = { argmax: ["λ", "\\lambda_i"], argmax_sigma: ["σ", "\\sigma_i"], argmax_u: null };
function renderPolTex() {
  const c = state.cfg;
  if (c.policy === "rr") { texInto($("poltex"), "s(t) = o_{\\,t \\bmod n}"); return; }
  if (c.policy === "tijdeman") { texInto($("poltex"), "s(t) = \\argmin\\limits_{i \\in E(t)} d_i(t)"); return; }
  const v = relOn(c) && Model.relOptions(c.rel, c.agents.length).decision === "U" ? "U_i(t)" : "u_i(t)", w = POL_W[c.policy];
  texInto($("poltex"), `s(t) = \\chi\\Bigl(\\,\\argmax\\limits_{i \\in \\A} ${w ? `\\frac{${v}}{${w[1]}}` : v}\\Bigr)`);
}
/* χ(S), S l'ensemble des ex æquo ; π l'ordre de priorité */
function chiTex(chi) {
  if (chi === "rot") return tr("chi_tex_rot");
  if (chi === "random") return "\\chi(S) \\sim \\mathcal{U}(S)";
  if (chi === "xmin" || chi === "xmax")
    return `\\chi(S) = \\argmin\\limits_{i \\in S'} \\pi(i), \\quad S' = \\${chi === "xmin" ? "argmin" : "argmax"}\\limits_{i \\in S} x_i`;
  return "\\chi(S) = \\argmin\\limits_{i \\in S} \\pi(i)";
}
const byNeed = chi => chi === "xmin" || chi === "xmax";
/* Règle de Tijdeman : droits w exacts (p/Q en BigInt), écrits en fraction si elle reste courte, sinon en décimal */
const fracBig = (p, Q) => (Q === 1n ? String(p) : Q <= 9999n ? `${p}/${Q}` : fmt(Number(p * 1000000n / Q) / 1e6));
const plainText = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };
function tijCfg() {
  const c = state.cfg;
  if (!c.tij) c.tij = { droits: "egaux", contrat: null };
  return c.tij;
}
const TIJ_TEX = { egaux: "w_i = 1/n", besoin: "w_i = x_i / X", rationne: "w_i \\propto x_i \\min(1, 1/X)", contrat: "w_i = c_i \\,/ \\textstyle\\sum_j c_j" };
function renderTij() {
  const c = state.cfg, T = tijCfg(), n = c.agents.length, o = tr("tij_droits_opts");
  if (T.contrat && T.contrat.length !== n) T.contrat = null;
  if (T.droits === "contrat" && !T.contrat) T.contrat = c.agents.map(() => 1);
  $("tijdroits").innerHTML = Model.TIJ_DROITS.map(k => `<option value="${k}">${o[k]}</option>`).join("");
  $("tijdroits").value = T.droits;
  texInto($("tijwtex"), TIJ_TEX[T.droits]);
  $("tijdroits").title = plainText(tr("tij_hint_" + T.droits));
  $("tijdef").innerHTML = tr("tij_def", { n, d: n > 1 ? `1/${2 * n - 2}` : "—" });
  const C = $("tijc"), con = T.droits === "contrat";
  C.hidden = !con;
  if (con) {
    C.innerHTML = c.agents.map((_, i) => `<label data-agent="${i}"><span class="chip" style="background:${avar(i)}">${NAMES[i]}</span>` +
      `<input type="number" id="tijc-${i}" min="0" step="any" value="${T.contrat[i]}" aria-label="${tr("tij_c_aria", { a: NAMES[i] })}"></label>`).join("");
    C.querySelectorAll("input").forEach(inp => {
      inp.addEventListener("change", () => {
        const i = +inp.id.split("-")[1], v = Number(inp.value.trim() === "" ? NaN : inp.value);
        if (!Number.isFinite(v) || v <= 0) { flash(tr("tij_err_c"), "tijmsg"); inp.value = T.contrat[i]; return; }
        T.contrat = T.contrat.slice(); T.contrat[i] = v; renderTijW(); rebuild();
      });
      inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
    });
  }
  renderTijW();
}
/** Droits w effectivement utilisés, exacts */
function renderTijW() {
  const c = state.cfg, R = Model.tijRights(c.agents, c.tij);
  $("tijw").innerHTML = `<span class="sublabel">w</span>` + R.p.map((p, i) => `<span data-agent="${i}"><span class="chip" style="background:${avar(i)}">${NAMES[i]}</span>${fracBig(p, R.Q)}</span>`).join("");
}
/* Règle de Tijdeman : agents dont le besoin dépasse le droit (leur état diverge) */
function tijOverMsg(over) {
  const c = state.cfg, R = Model.tijRights(c.agents, c.tij), F = Model.finalPower(c.powers), i = over[0], a = c.agents[i];
  return over.length > 1 ? tr("asym_tij_many", { a: joinNames(over) })
    : tr("asym_tij_one", { a: NAMES[i], w: fracBig(R.p[i], R.Q), x: fracStr(a.lam * F.q, a.sig * F.p) });
}
let chiDir = "xmin";                                     // dernier sens choisi pour χ par le besoin
function renderPolicy() {
  const c = state.cfg, rr = c.policy === "rr", tij = c.policy === "tijdeman", bx = byNeed(c.chi);
  if (bx) chiDir = c.chi;
  $("pol").value = c.policy;
  $("rrbox").hidden = !rr; $("chigroup").hidden = rr || tij; $("tijbox").hidden = !tij;
  if (tij) renderTij();
  $("chi").value = bx ? "x" : c.chi;
  $("chixbox").hidden = !bx; $("chixmax").checked = c.chi === "xmax";
  texInto($("chitex"), chiTex(c.chi));
  $("priobox").hidden = !(c.chi === "prio" || bx);         // χ par le besoin : la priorité départage les besoins égaux
  renderOrder("prio"); renderOrder("order");
  $("reroll").hidden = c.chi !== "random";
  renderRel();                                             // appelle renderPolTex
}
/* « A », « A et B », « A, B et C » */
function joinNames(L) {
  const N = L.map(i => NAMES[i]), and = tr("and");
  return N.length < 2 ? N.join("") : N.slice(0, -1).join(", ") + and + N[N.length - 1];
}
/* Tourniquet simple : message pour les agents dont le besoin dépasse la part 1/n (leur état diverge). */
function overMsg(key, over) {
  const n = state.cfg.agents.length, a = state.cfg.agents[over[0]], F = Model.finalPower(state.cfg.powers);
  return tr(key + (over.length > 1 ? "_many" : "_one"), { a: joinNames(over), n, x: fracStr(a.lam * F.q, a.sig * F.p) });
}
/* Ordres (priorité de χ, ordre du tourniquet) : glisser-déposer, ou ← → sur un agent sélectionné */
const ORDER_LISTS = { prio: ["priolist", "prio_move"], order: ["rrlist", "rr_move"] };
function renderOrder(key, focusAgent) {
  const [lid, mv] = ORDER_LISTS[key], L = $(lid), P = state.cfg[key];
  L.innerHTML = P.map((i, r) => `<li draggable="true" data-agent="${i}"><button type="button" class="chip" style="background:${avar(i)}" ` +
    `title="${tr(mv, { a: NAMES[i], r: r + 1 })}" aria-label="${tr(mv, { a: NAMES[i], r: r + 1 })}">${NAMES[i]}</button></li>`).join("");
  L.querySelectorAll("li").forEach(li => { li.onmouseenter = () => onHover("a" + li.dataset.agent); li.onmouseleave = () => onHover(null); });
  if (focusAgent !== undefined) { const b = L.querySelector(`li[data-agent="${focusAgent}"] button`); if (b) b.focus(); }
}
function setOrder(key, p, focusAgent) { state.cfg[key] = p; renderOrder(key, focusAgent); rebuild(); }
function wireOrder(key, resetId, revId) {
  const L = $(ORDER_LISTS[key][0]); let drag = null;
  L.addEventListener("dragstart", e => { const li = e.target.closest("li"); if (!li) return; drag = +li.dataset.agent; li.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(drag)); });
  L.addEventListener("dragend", () => { drag = null; L.querySelectorAll("li").forEach(li => li.classList.remove("dragging", "over")); });
  L.addEventListener("dragover", e => {
    const li = e.target.closest("li"); if (drag === null || !li) return;
    e.preventDefault(); L.querySelectorAll("li").forEach(x => x.classList.toggle("over", x === li && +li.dataset.agent !== drag));
  });
  L.addEventListener("drop", e => {
    const li = e.target.closest("li"); if (drag === null || !li) return; e.preventDefault();
    const to = +li.dataset.agent; if (to === drag) return;
    const p = state.cfg[key].filter(i => i !== drag); p.splice(p.indexOf(to), 0, drag);   // se place avant l'agent visé
    setOrder(key, p);
  });
  L.addEventListener("keydown", e => {
    const li = e.target.closest("li"); if (!li || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault(); e.stopPropagation();
    const a = +li.dataset.agent, p = state.cfg[key].slice(), r = p.indexOf(a), q = r + (e.key === "ArrowLeft" ? -1 : 1);
    if (q < 0 || q >= p.length) return;
    [p[r], p[q]] = [p[q], p[r]]; setOrder(key, p, a);
  });
  $(resetId).addEventListener("click", () => setOrder(key, state.cfg.agents.map((_, i) => i)));
  $(revId).addEventListener("click", () => setOrder(key, state.cfg[key].slice().reverse()));
}
function renderKnobs() {
  $("speed").value = state.speedIdx; $("speedval").textContent = nf1.format(SPEEDS[state.speedIdx]);
  $("win").value = state.win; $("winval").textContent = state.win;
  $("whole").checked = state.whole; $("norm").checked = state.norm; $("mean").checked = state.mean;
  $("histsrc").value = state.histsrc;
}
let selMes = null;                 // mesure des libellés des menus d'analyse
function renderSelects() {
  const G = tr("glob_opts"), P = tr("per_opts");
  selMes = mes();
  const lab = (k, v) => (["range", "sum", "u", "un", "d", "m"].includes(k) ? withMes(v) : v);   // libellés sur u : réécrits pour R ou U
  $("globsel").innerHTML = Object.entries(G).map(([k, v]) => `<option value="${k}">${lab(k, v)}</option>`).join(""); $("globsel").value = state.glob;
  $("persel").innerHTML = Object.entries(P).map(([k, v]) => `<option value="${k}">${lab(k, v)}</option>`).join(""); $("persel").value = state.per;
}
function renderAbout() {
  $("aboutname").textContent = ABOUT.name;
  $("aboutrole").textContent = ABOUT.role[state.lang] || ABOUT.role.fr;
  $("contacts").innerHTML = ABOUT.links.map(l =>
    `<a class="contact" href="${l.url}" ${l.url.startsWith("mailto:") ? "" : 'target="_blank" rel="noopener"'}><svg viewBox="0 0 24 24"><path d="${ICONS[l.icon]}"/></svg><span>${l.key ? tr(l.key) : l.label}</span></a>`).join("");
}
function applyLang() {
  setFormats();
  document.documentElement.lang = state.lang;
  document.title = tr("doc_title");
  document.querySelectorAll("[data-i18n]").forEach(el => { el.innerHTML = tr(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = tr(el.dataset.i18nTitle); });
  document.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", tr(el.dataset.i18nAria)); });
  document.querySelectorAll(".langtoggle button").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === state.lang));
  document.querySelector(".langtoggle").classList.toggle("en", state.lang === "en");
  $("modeltext").innerHTML = MODEL_TEXT[state.lang];
  renderMath();
  $("playtxt").textContent = tr(playing ? "pause" : "play");
}
function renderAll() {
  applyLang(); renderPresets(); renderPolicy(); renderKnobs(); renderSelects(); renderAgents(); renderBoosts(); renderPowers(); renderPlayers(); renderGSettings(); renderAbout();
  EqUI.renderStatic();
  TachesUI.renderStatic();
  CampagneUI.renderStatic();
  PeriodiqueUI.renderStatic();
}
const SIM_TABS = ["sim", "ana", "eq"];                 // onglets qui suivent la simulation (réglages, lecture, lien)
function setTab(t) {
  state.tab = t;
  for (const k of ["sim", "ana", "eq", "tasks", "camp", "perio", "play", "model", "about"]) { $("v-" + k).hidden = k !== t; $("tab-" + k).setAttribute("aria-selected", k === t); }
  const ed = SIM_TABS.includes(t);                       // réglages du scénario et barre de lecture : Simulation, Analyse, Équité
  $("editor").hidden = !ed; document.querySelector("main").classList.toggle("has-editor", ed);
  $("toolbar").hidden = !ed;
  if (t === "play") { if (playing) setPlaying(false); renderWords(false); }   // la simulation principale s'arrête pendant le jeu
  else { setGplay(false); $("gsettings").hidden = true; $("gsetbtn").setAttribute("aria-expanded", "false"); }
  if (t === "eq") EqUI.show();
  if (t === "tasks") TachesUI.show();                    // onglet autonome : sa propre instance, ses propres réglages
  if (t === "camp") CampagneUI.show();
  if (t === "perio") PeriodiqueUI.show();               // onglet autonome, comme Tâches
  lastT = -1; dirty = true; save(); syncURL();
}

/* =============================================================================
   Sauvegarde locale et lien partageable
   ============================================================================= */
function snapshot() {
  const { lang, tab, preset, cfg, norm, mean, win, whole, histsrc, glob, per, game } = state;
  const o = { lang, tab, preset, cfg, norm, mean, speed: SPEEDS[state.speedIdx], win, whole, histsrc, glob, per, game };
  if (state.mesure !== "u") o.mesure = state.mesure;          // absente par défaut : sauvegardes et liens inchangés
  return o;
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(snapshot())); } catch (e) { /* stockage indisponible */ } }
function validCfg(c) {
  if (!c || !Array.isArray(c.agents) || c.agents.length < 1 || c.agents.length > Model.MAX_AGENTS) return null;
  const agents = c.agents.map(a => ({ u0: Number(a.u0), lam: Number(a.lam), sig: Number(a.sig) }));
  if (!agents.every(a => Number.isInteger(a.u0) && a.u0 >= 0 && Number.isInteger(a.lam) && a.lam >= 1 && Number.isInteger(a.sig) && a.sig > a.lam)) return null;
  const n = agents.length, id = Array.from({ length: n }, (_, i) => i);
  // anciennes valeurs : "min" = ordre A, B, C… ; "max" = ordre inverse
  const policy = Model.POLICIES.includes(c.policy) ? c.policy : "argmax", order = Model.normPrio(c.order, n);
  const chi = Model.CHIS.includes(c.chi) ? c.chi : "prio";
  const prio = c.chi === "max" ? id.slice().reverse() : Model.normPrio(c.prio, n);
  const boosts = (Array.isArray(c.boosts) ? c.boosts : []).map(b => ({ agent: Number(b.agent), t: Number(b.t), q: Number(b.q) }))
    .filter(b => Number.isInteger(b.agent) && b.agent >= 0 && b.agent < n && Number.isInteger(b.t) && b.t >= 0 && b.t <= MAX_T && Number.isInteger(b.q) && b.q >= 1);
  const powers = (Array.isArray(c.powers) ? c.powers : []).map(w => ({ f: Number(w.f), t0: Number(w.t0), t1: w.t1 === null || w.t1 === undefined || w.t1 === "" ? null : Number(w.t1) }))
    .filter(w => Model.powerK(w.f) !== null && Number.isInteger(w.t0) && w.t0 >= 0 && w.t0 <= MAX_T && (w.t1 === null || (Number.isInteger(w.t1) && w.t1 > w.t0 && w.t1 <= MAX_T)))
    .slice(0, Model.POWER.maxPeriods);
  const names = Array.isArray(c.names) && c.names.length === n ? c.names.map(v => (typeof v === "string" && v.trim() ? v.replace(/,/g, " ").trim().slice(0, 24) : null)) : null;
  const out = { agents, policy, order, chi, prio, seed: Number.isInteger(c.seed) ? c.seed : 1, boosts, powers,
    names: names && names.some(v => v) ? names : null };
  // règle de Tijdeman : droits w (gardés même si une autre politique est choisie, pour y revenir)
  if (c.tij && typeof c.tij === "object") {
    const ok = Array.isArray(c.tij.contrat) && c.tij.contrat.length === n && c.tij.contrat.every(v => typeof v === "number" && Number.isFinite(v) && v > 0);
    out.tij = { droits: Model.TIJ_DROITS.includes(c.tij.droits) ? c.tij.droits : "egaux", contrat: ok ? c.tij.contrat.slice() : null };
  }
  // frustration relative : gardée seulement si elle s'écarte des valeurs par défaut
  if (c.rel && typeof c.rel === "object") {
    const R = Model.relOptions(c.rel, n), rel = { mu: Array.from(R.mu), beta: R.beta, agregat: R.agregat, comparaison_si_attente: R.comparaison_si_attente, decision: R.decision };
    if (R.on || Object.keys(REL_DEF).some(k => rel[k] !== REL_DEF[k])) out.rel = rel;
  }
  return out;
}
function restore(obj) {
  if (!obj || typeof obj !== "object") return false;
  const cfg = validCfg(obj.cfg); if (!cfg) return false;
  state.cfg = cfg;
  state.preset = obj.preset in PRESETS ? obj.preset : "custom";
  if (["fr", "en"].includes(obj.lang)) state.lang = obj.lang;
  if (["sim", "ana", "eq", "tasks", "camp", "perio", "play", "model", "about"].includes(obj.tab)) state.tab = obj.tab;
  const G = validGame(obj.game);
  if (G) state.game = G;
  for (const k of ["norm", "mean", "whole"]) if (typeof obj[k] === "boolean") state[k] = obj[k];
  if (SPEEDS.includes(obj.speed)) state.speedIdx = SPEEDS.indexOf(obj.speed);
  else if (Number.isInteger(obj.speedIdx) && SPEEDS[obj.speedIdx + 1]) state.speedIdx = obj.speedIdx + 1;   // ancien format (sans 1/4)
  if (Number.isInteger(obj.win) && obj.win >= 10 && obj.win <= 300) state.win = obj.win;
  if (["all", "win", "per"].includes(obj.histsrc)) state.histsrc = obj.histsrc;
  if (obj.glob in I18N.fr.glob_opts) state.glob = obj.glob;
  if (obj.per in I18N.fr.per_opts) state.per = obj.per;
  if (Model.MESURES.includes(obj.mesure)) state.mesure = obj.mesure;
  if (Number.isFinite(obj.t) && obj.t >= 0) step = null, tc = Math.min(MAX_T, Math.floor(obj.t));
  return true;
}
const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
/** Lien complet : tout l'état dans « #s=… », sur l'adresse nue (sans paramètres de scénario, qui l'écraseraient) */
function shareLink() {
  const o = { ...snapshot(), t: Math.floor(tc) };
  return location.href.split(/[?#]/)[0] + "#s=" + b64e(JSON.stringify(o));
}

/* =============================================================================
   Exports
   ============================================================================= */
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}
function download(name, blob) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(tr("toast_saved", { f: name }));
}
const csvNum = v => (v === null || v === undefined || !isFinite(v) ? "" : String(Math.round(v * 1e9) / 1e9));
const csv = rows => rows.map(r => r.join(",")).join("\n") + "\n";
function stamp() { return `${sim.n}ag_${state.cfg.agents.map(a => `${a.lam}-${a.sig}`).join("_")}`; }
/* Périodes de puissance, pour l'en-tête des CSV : f@t0-t1 (inf : jamais finie) */
const powerMeta = () => state.cfg.powers.map(w => `${w.f}@${w.t0}-${w.t1 ?? "inf"}`).join(" ") || "none";
/* Frustration relative, pour l'en-tête des CSV (rien si tous les μ sont nuls) */
function relMeta() {
  if (!sim.rel.on) return "";
  const R = sim.rel;
  return ` ; rel_mu=${Array.from(R.mu).join(" ")} ; rel_beta=${R.beta} ; rel_agregat=${R.agregat} ; rel_comparaison_si_attente=${R.comparaison_si_attente} ; rel_decision=${R.decision}`;
}
/* Politique, pour l'en-tête des CSV */
function policyMeta() {
  const c = state.cfg, word = L => L.map(i => NAMES[i]).join("");
  if (c.policy === "tijdeman") { const R = Model.tijRights(c.agents, c.tij); return `policy=tijdeman ; rights=${R.kind} ; w=${R.p.map(p => fracBig(p, R.Q)).join(" ")}`; }
  return c.policy === "rr" ? `policy=rr ; order=${word(c.order)}` : `policy=${c.policy} ; chi=${c.chi} ; priority=${word(c.prio)}`;
}

function exportTraj() {
  const T = Math.floor(tc), n = sim.n, L = [...NAMES.slice(0, n)];
  const rel = sim.rel.on;                                   // frustration relative : progrès P et R en fin de ligne
  const rows = [["t", "served", "ties", ...L.map(a => "u_" + a), ...L.map(a => "N_" + a), ...L.map(a => "y_" + a), "waste_g", "Gamma", "power_F",
    ...(rel ? [...L.map(a => "P_" + a), ...L.map(a => "R_" + a)] : [])]];
  for (let t = 0; t <= T; t++) {
    const g = sim.seg(t);
    rows.push([t, t < T ? NAMES[sim.served(t)] : "", t < T ? sim.ties(t) : "", ...sim.row(t).map(csvNum), ...sim.Nrow(t),
      ...L.map((_, i) => (t ? csvNum(sim.Nc(t, i) / t) : "")), t < T ? csvNum(sim.waste(t)) : "", csvNum(sim.gamma(t)), csvNum(g.p / g.q),
      ...(rel ? [...L.map((_, i) => csvNum(sim.Pp(t, i))), ...L.map((_, i) => csvNum(sim.R(t, i)))] : [])]);
  }
  const meta = `# lambda=${sim.lam.join(" ")} ; sigma=${sim.sig.join(" ")} ; u0=${state.cfg.agents.map(a => a.u0).join(" ")} ; ${policyMeta()} ; seed=${state.cfg.seed} ; boosts=${state.cfg.boosts.map(b => `${NAMES[b.agent]}@${b.t}+${b.q}`).join(" ") || "none"} ; powers=${powerMeta()}${relMeta()}\n`;
  download(`trajectoire_${stamp()}_t${T}.csv`, new Blob([meta + csv(rows)], { type: "text/csv" }));
}
function exportAgents() {
  const T = Math.floor(tc), A = getAsym(), ok = A.status === "ok", I = infoAt(T);
  const head = ["agent", "u0", "lambda", "sigma", "x", "u_t", "N_t", "y_t", "r_t", "mean_u_since_0", "Gamma_i"];
  if (ok) head.push("peak", "trough", "mean_period", "y_period", "gamma_per_step", "tau", "tau0");
  if (sim.rel.on) head.push("mu", "P_t", "R_t", "U_t", "mean_R_since_0", "mean_U_since_0");
  const rows = [head];
  for (let i = 0; i < sim.n; i++) {
    const y = sim.y(T, i);
    const r = [NAMES[i], state.cfg.agents[i].u0, sim.lam[i], csvNum(sim.sigAt(T, i)), csvNum(I.x[i]), csvNum(sim.U(T, i)), sim.Nc(T, i), csvNum(y),
      csvNum(y === null ? null : I.x[i] - y), csvNum(sim.meanU(T, i)), csvNum(sim.GAc(T, i))];
    if (ok) { const a = A.agents[i]; r.push(csvNum(a.hi), csvNum(a.lo), csvNum(a.mean), csvNum(a.y), csvNum(a.gamma), A.tau, A.tau0); }
    if (sim.rel.on) r.push(csvNum(sim.rel.mu[i]), csvNum(sim.Pp(T, i)), csvNum(sim.R(T, i)), csvNum(sim.Utot(T, i)), csvNum(sim.meanVal(T, i, "R")), csvNum(sim.meanVal(T, i, "U")));
    rows.push(r);
  }
  download(`agents_${stamp()}_t${T}.csv`, new Blob([`# t=${T} ; X=${xStr(I.Xf)} ; power_F=${csvNum(sim.seg(T).p / sim.seg(T).q)} ; ${policyMeta()} ; powers=${powerMeta()}${relMeta()}\n` + csv(rows)], { type: "text/csv" }));
}
/** Image d'un tracé : titre et légende au-dessus, fond opaque, sans le survol. */
function exportPng(which) {
  const map = { main: ["c-main", () => drawMain(), $("maintitle").textContent, "legend"],
    hist: ["c-hist", () => drawHist(), tr("hist_title"), null],
    glob: ["c-glob", () => drawGlob(), $("globsel").selectedOptions[0].textContent, "globlegend"],
    per: ["c-per", () => drawPer(), $("persel").selectedOptions[0].textContent, "perlegend"] };
  const [cid, redraw, title, legId] = map[which], cv = $(cid);
  const keep = hover; hover = null; for (const c of Object.values(charts)) { c.setHover(null); c.emph && c.emph.clear(); if (c.tip) c.tip.hidden = true; }
  redraw();
  const dpr = window.devicePixelRatio || 1, head = 52 * dpr, out = document.createElement("canvas");
  out.width = cv.width; out.height = cv.height + head;
  const g = out.getContext("2d");
  g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, out.width, out.height);
  g.scale(dpr, dpr);
  g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${Charts.css("--font")}`; g.textBaseline = "top";
  const I = infoAt(Math.floor(tc));
  g.fillText(`${title}   ·   X = ${xStr(I.Xf)} (${tr("regime_" + I.regime)})   ·   t = ${Math.floor(tc)}`, 46, 10);
  // légende
  let x = 46; g.font = `12px ${Charts.css("--font")}`; g.textBaseline = "middle";
  const items = legId ? [...$(legId).querySelectorAll("button")].filter(b => !b.classList.contains("off")).map(b => { const c = getComputedStyle(b.querySelector("i")).backgroundColor; return { c: /^rgba\(.*,\s*0\)$|transparent/.test(c) ? Charts.css("--muted") : c, l: b.textContent }; })
    : [{ c: Charts.css("--fg"), l: tr("hist_common") }, { c: Charts.css("--plus"), l: tr("hist_plus") }, { c: Charts.css("--minus"), l: tr("hist_minus") }];
  for (const it of items) { g.fillStyle = it.c; g.fillRect(x, 35, 14, 3); g.fillStyle = Charts.css("--fg"); g.fillText(it.l, x + 19, 37); x += 19 + g.measureText(it.l).width + 16; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(cv, 0, head);
  hover = keep; syncHover();
  out.toBlob(b => download(`${which}_${stamp()}_t${Math.floor(tc)}.png`, b), "image/png");
}
function exportJson() {
  const o = { app: "convivium-simulateur", version: 1, cfg: state.cfg, t: Math.floor(tc) };
  download(`scenario_${stamp()}.json`, new Blob([JSON.stringify(o, null, 2)], { type: "application/json" }));
}
function importJson(file) {
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const o = JSON.parse(rd.result), cfg = validCfg(o.cfg || o);
      if (!cfg) throw new Error("bad");
      state.cfg = cfg; state.preset = "custom"; hidden.clear();
      step = null; tc = Number.isFinite(o.t) ? Math.max(0, Math.min(MAX_T, Math.floor(o.t))) : 0;
      renderAll(); rebuild(); renderLegends(); toast(tr("toast_imported"));
    } catch (e) { toast(tr("toast_import_err")); }
  };
  rd.readAsText(file);
}

/* =============================================================================
   Branchements
   ============================================================================= */
function wire() {
  document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", e => { e.preventDefault(); setTab(b.dataset.tab); }));
  document.querySelectorAll(".langtoggle button").forEach(b => b.addEventListener("click", () => {
    state.lang = b.dataset.lang; renderAll(); renderLegends(); lastT = -1; dirty = true; save(); syncURL();
  }));
  $("lk-github").href = ABOUT.links.find(l => l.icon === "github").url;
  $("lk-linkedin").href = ABOUT.links.find(l => l.icon === "linkedin").url;
  document.querySelectorAll("path[data-icon]").forEach(p => p.setAttribute("d", ICONS[p.dataset.icon]));

  $("play").addEventListener("click", () => setPlaying(!playing));
  $("fwd").addEventListener("click", () => stepBy(1));
  $("back").addEventListener("click", () => stepBy(-1));
  $("zero").addEventListener("click", () => jump(0));
  $("speed").addEventListener("input", e => { state.speedIdx = +e.target.value; renderKnobs(); save(); });
  $("win").addEventListener("input", e => { state.win = +e.target.value; renderKnobs(); dirty = true; lastT = -1; save(); });
  $("whole").addEventListener("change", e => { state.whole = e.target.checked; dirty = true; lastT = -1; save(); });

  $("preset").addEventListener("change", e => { if (e.target.value !== "custom") loadPreset(e.target.value); });
  $("pol").addEventListener("change", e => { state.cfg.policy = e.target.value; renderPolicy(); rebuild(); });
  $("tijdroits").addEventListener("change", e => {
    const T = tijCfg(); T.droits = e.target.value;
    if (T.droits === "contrat" && !T.contrat) T.contrat = state.cfg.agents.map(() => 1);
    renderPolicy(); rebuild();
  });
  $("chi").addEventListener("change", e => { state.cfg.chi = e.target.value === "x" ? chiDir : e.target.value; renderPolicy(); rebuild(); });
  $("chixmax").addEventListener("change", e => { state.cfg.chi = e.target.checked ? "xmax" : "xmin"; renderPolicy(); rebuild(); });
  wireOrder("prio", "prioreset", "priorev");
  wireOrder("order", "rrreset", "rrrev");
  $("reroll").addEventListener("click", () => { state.cfg.seed++; rebuild(); });
  $("addagent").addEventListener("click", () => {
    if (state.cfg.agents.length >= Model.MAX_AGENTS) return;
    const k = state.cfg.agents.length;
    state.cfg.agents.push({ u0: 0, lam: 1, sig: 4 }); state.cfg.prio.push(k); state.cfg.order.push(k);
    if (state.cfg.names) state.cfg.names.push(null);
    if (state.cfg.tij && state.cfg.tij.contrat) state.cfg.tij.contrat.push(1);
    renderPolicy(); custom(); renderAgents(); rebuild(); renderLegends();
    $(`ag-${state.cfg.agents.length - 1}-lam`).focus();
  });
  $("addboost").addEventListener("click", () => {
    state.cfg.boosts.push({ agent: 0, t: Math.floor(tc), q: 1 }); custom(); renderBoosts(); rebuild();
    $(`bo-${state.cfg.boosts.length - 1}-agent`).focus();
  });
  $("addpower").addEventListener("click", () => {
    if (state.cfg.powers.length >= Model.POWER.maxPeriods) return;
    state.cfg.powers.push({ f: 1.5, t0: Math.floor(tc), t1: null }); custom(); renderPowers(); rebuild();
    $(`pw-${state.cfg.powers.length - 1}-f`).focus();
  });
  $("gpolicy").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setGamePolicy(b.dataset.v); });
  $("gpreset").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setGameGpu(b.dataset.v); });
  $("gundo").addEventListener("click", gameUndo);
  $("greset").addEventListener("click", gameReset);
  $("gfirst").addEventListener("click", gameReset);
  $("gprev").addEventListener("click", () => gameStepBy(-1));
  $("gnext").addEventListener("click", () => gameStepBy(1));
  $("gplay").addEventListener("click", () => setGplay(!gplay));
  $("grule").addEventListener("click", () => { state.game.rule = !state.game.rule; gameBuild("jump"); });
  // réglages de la scène et lien à copier : panneau qui s'ouvre sous la barre
  const gset = $("gsettings"), gbtn = $("gsetbtn");
  const gsetShow = open => { gset.hidden = !open; gbtn.setAttribute("aria-expanded", String(open)); if (open) renderGSettings(); };
  gbtn.addEventListener("click", () => gsetShow(gset.hidden));
  document.addEventListener("click", e => { if (!gset.hidden && !gset.contains(e.target) && !gbtn.contains(e.target)) gsetShow(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !gset.hidden) { gsetShow(false); gbtn.focus(); } });
  $("gaddagent").addEventListener("click", () => {
    const G = state.game, n = G.agents.length; if (n >= GAME.maxAgents) return;
    setGplay(false); G.agents.push({ name: GAME.names[n], lam: 1, sig: 4, u0: 0 }); G.word = []; G.t = 0;
    renderPlayers(); renderGSettings(); gameBuild("jump"); $(`ga-${n}-lam`).focus();
  });
  $("ghours").addEventListener("change", e => {
    const v = Number(e.target.value), G = state.game;
    if (!Number.isInteger(v) || v < 1 || v > GAME.maxHours) { flash(tr("g_err_hours"), "gsetmsg"); e.target.value = G.hours; return; }
    setGplay(false); G.hours = v; G.t = Math.min(G.t, v); gameBuild("jump");
  });
  $("urlwarnx").addEventListener("click", () => { $("urlwarn").hidden = true; });
  $("copyscen").addEventListener("click", copySimLink);
  $("stopat").addEventListener("change", e => {
    const raw = e.target.value.trim(), v = Number(raw);
    if (raw === "") stopAt = null; else if (Number.isInteger(v) && v >= 1 && v <= MAX_T) stopAt = v; else e.target.value = stopAt ?? "";
    syncURL();
  });
  $("zerou0").addEventListener("click", () => { state.cfg.agents.forEach(a => { a.u0 = 0; }); custom(); renderAgents(); rebuild(); });
  $("relbeta").addEventListener("change", e => {
    const v = Number(e.target.value.trim() === "" ? NaN : e.target.value), r = relCfg();
    if (!Number.isFinite(v) || v <= 0 || v > 1) { flash(tr("err_beta"), "relmsg"); e.target.value = r.beta; relTidy(); return; }
    r.beta = v; relChanged();
  });
  $("relbeta").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
  $("relagg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; relCfg().agregat = b.dataset.v; relChanged(); });
  $("reldec").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; relCfg().decision = b.dataset.v; relChanged(); });
  $("relwait").addEventListener("change", e => { relCfg().comparaison_si_attente = e.target.checked; relChanged(); });
  $("relzero").addEventListener("click", () => { relCfg().mu.fill(0); relChanged(); });
  $("mes").addEventListener("change", e => {
    state.mesure = e.target.value;
    for (const c of [charts.main, charts.glob, charts.per]) c.resetScale();
    renderSelects(); renderLegends(); lastT = -1; tablesStale = true; dirty = true; save();
  });
  $("norm").addEventListener("change", e => { state.norm = e.target.checked; charts.main.resetScale(); renderLegends(); dirty = true; save(); });
  $("mean").addEventListener("change", e => { state.mean = e.target.checked; renderLegends(); dirty = true; save(); });

  $("histsrc").addEventListener("change", e => { state.histsrc = e.target.value; dirty = true; save(); });
  $("globsel").addEventListener("change", e => { state.glob = e.target.value; charts.glob.resetScale(); renderLegends(); dirty = true; save(); });
  $("persel").addEventListener("change", e => { state.per = e.target.value; charts.per.resetScale(); dirty = true; save(); });
  document.querySelectorAll("[data-png]").forEach(b => b.addEventListener("click", () => exportPng(b.dataset.png)));

  // menu d'export
  const menu = $("expmenu"), list = menu.querySelector(".menu-list"), btn = $("expbtn");
  const close = () => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => { list.hidden = !list.hidden; btn.setAttribute("aria-expanded", String(!list.hidden)); if (!list.hidden) list.querySelector("button").focus(); });
  document.addEventListener("click", e => { if (!menu.contains(e.target)) close(); });
  list.addEventListener("click", e => {
    const b = e.target.closest("[data-exp]"); if (!b) return; close();
    const k = b.dataset.exp;
    if (k === "traj") exportTraj();
    else if (k === "agents") exportAgents();
    else if (k === "png") { if (state.tab !== "sim") { setTab("sim"); render(); } exportPng("main"); }
    else if (k === "json") exportJson();
    else if (k === "import") $("importfile").click();
    else if (k === "link") copySimLink();
  });
  $("importfile").addEventListener("change", e => { if (e.target.files[0]) importJson(e.target.files[0]); e.target.value = ""; });

  // clavier
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { close(); return; }
    const tag = (e.target.tagName || "").toLowerCase();
    if (["input", "select", "textarea"].includes(tag) && e.target.type !== "range" && e.target.type !== "checkbox") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest(".priolist")) return;
    if (state.tab === "play") {
      const G = state.game, k = e.key;
      if (G.policy === "manuel") {                     // A, B, C… : servir ; Retour arrière : annuler ; Début : tout effacer
        const i = k.length === 1 ? GAME.keys.indexOf(k.toLowerCase()) : -1;
        if (i >= 0 && i < G.agents.length) { e.preventDefault(); if (!e.repeat) gameServe(i); }
        else if (k === "Backspace") { e.preventDefault(); gameUndo(); }
        else if (k === "Home") { e.preventDefault(); gameReset(); }
      } else {                                         // Espace : lecture ; → ← : une heure ; Début, Fin
        if (k === " " && tag !== "button") { e.preventDefault(); setGplay(!gplay); }
        else if (k === "ArrowRight") { e.preventDefault(); gameStepBy(1); }
        else if (k === "ArrowLeft" || k === "Backspace") { e.preventDefault(); gameStepBy(-1); }
        else if (k === "Home") { e.preventDefault(); gameReset(); }
        else if (k === "End") { e.preventDefault(); setGplay(false); gameGo(G.hours, "fwd", 650); }
      }
      return;
    }
    if (!SIM_TABS.includes(state.tab)) return;
    if (e.key === " " && tag !== "button") { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === "ArrowRight" && e.target.type !== "range") { e.preventDefault(); stepBy(1); }
    else if (e.key === "ArrowLeft" && e.target.type !== "range") { e.preventDefault(); stepBy(-1); }
    else if (e.key === "Home") { e.preventDefault(); jump(0); }
  });

  // redimensionnement et thème
  const ro = new ResizeObserver(() => { dirty = true; });
  document.querySelectorAll(".chartbox").forEach(b => ro.observe(b));
  new ResizeObserver(() => { if (state.tab === "play" && gsim) renderWords(false); }).observe($("gwords"));   // nombre de cases qui tiennent
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { Charts.clearCss(); renderAgents(); renderBoosts(); renderPowers(); renderLegends(); lastT = -1; dirty = true; });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { dirty = true; });
}

/* =============================================================================
   Démarrage : lien partagé > dernière session > scénario par défaut
   ============================================================================= */
(function start() {
  charts.main = new Charts.LineChart($("c-main"), { fmt: v => fmt(v), onHover });
  charts.glob = new Charts.LineChart($("c-glob"), { fmt: v => fmt(v), onHover });
  charts.per = new Charts.LineChart($("c-per"), { fmt: v => fmt(v), onHover });
  charts.play = new Charts.LineChart($("c-play"), { fmt: v => fmt(v), onHover: id => { charts.play.setHover(id); dirty = true; },
    fontSize: 16, ribbonH: 30, leftPad: 60, rightPad: MARK / 2 + 8 });          // lisible de loin ; place pour les avatars
  charts.hist = new Charts.HistChart($("c-hist"), { fmt: v => fmt(v), onHover,
    text: { get need() { return tr("hist_need"); }, get share() { return tr("hist_share"); }, get plus() { return tr("hist_plus"); }, get minus() { return tr("hist_minus"); }, get ref() { return tr("hist_ref_short"); } } });

  state.lang = (navigator.language || "fr").toLowerCase().startsWith("fr") ? "fr" : "en";
  let ok = false;
  const m = location.hash.match(/^#s=([\w-]+)/);
  if (m) { try { ok = restore(JSON.parse(b64d(m[1]))); } catch (e) { ok = false; } history.replaceState(null, "", location.pathname + location.search); }
  if (!ok) { try { ok = restore(JSON.parse(localStorage.getItem(STORE))); } catch (e) { ok = false; } tc = 0; }
  const qlang = new URLSearchParams(location.search).get("lang");   // ?lang=fr|en l'emporte (lien depuis l'accueil)
  if (qlang === "fr" || qlang === "en") state.lang = qlang;
  if (!ok) state.cfg = presetCfg("eq5");                // première visite : le scénario par défaut
  // lien de scénario (?scenario=…, ?lambda=…) : il l'emporte sur la dernière session
  const scene = m && ok ? null : readURL();             // un lien complet #s=… se suffit à lui-même
  if (scene && scene.kind === "game") { state.game = scene.game; state.tab = "play"; }
  if (scene && scene.kind === "sim") {
    state.cfg = scene.cfg; state.preset = matchPreset(scene.cfg) || "custom"; state.tab = "sim"; tc = 0; step = null;
    stopAt = scene.stopAt;
    if (stopAt) {                                       // fenêtre de 0 à « heures », lecture assez rapide pour finir en 15 s au plus
      state.win = Math.max(10, Math.min(300, stopAt)); state.whole = false;
      while (stopAt / SPEEDS[state.speedIdx] > 15 && state.speedIdx < SPEEDS.length - 1) state.speedIdx++;
    }
  }
  if (!state.game) state.game = sceneGame();

  wire();
  EqUI.init();
  TachesUI.init();
  CampagneUI.init();
  PeriodiqueUI.init();
  renderAll();
  rebuild();
  gameBuild("jump");
  renderLegends();
  if (scene) showUrlWarn(scene.warnings);
  $("stopat").value = stopAt ?? "";
  setTab(state.tab);
  setPlaying(!m && state.tab !== "play" && state.tab !== "eq" && state.tab !== "tasks" && state.tab !== "camp" && state.tab !== "perio" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  requestAnimationFrame(frame);
})();
