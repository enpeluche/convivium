/* =============================================================================
   Onglet « Périodique » : ordonnancement périodique de tâches unitaires sur une machine. Le calcul est celui de
   periodique.js (toute la simulation d'un coup, à chaque changement de réglage) ; ici, seulement l'affichage :
   panneau des agents (profil q_i(h) modifiable à la souris, mesure, valuation, u_i(t) et v_i(A_i) en direct),
   lecture, Gantt qui défile, courbes u_i(t) et v_i(A_i)(t), charge par heure, exports CSV.
   Onglet autonome : ses propres réglages (localStorage, clé STORE) ; il ne lit ni ne modifie les autres onglets.
   ============================================================================= */
"use strict";

const PeriodiqueUI = (() => {
  const P = Periodique;
  const STORE = "convivium-simulateur-periodique-v1";
  const VITESSES = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];         // heures par seconde
  const PRESETS = ["journee", "nuit", "creux", "soir"];
  const DEFAUT = ["journee", "soir", "nuit", "creux"];             // profil du i-ième agent ajouté
  const MES = Object.keys(P.MESURES), VALS = Object.keys(P.VALUATIONS), POLS = Object.keys(P.POLITIQUES);
  const PAD = { L: 58, R: 30 };                                      // marges des tracés en temps (leftPad des LineChart ; leur marge droite avec étiquettes en bout)
  const nouvelAgent = i => ({ profil: P.profil(DEFAUT[i % DEFAUT.length]), mesure: "age", valuation: "comptage" });
  const st = { agents: [0, 1, 2].map(nouvelAgent), politique: "fifo", jours: 7, graine: 1, vitesse: 3 };
  let R = null, t = 0, playing = false, raf = 0, last = 0, acc = 0, dirty = true;
  let edit = null;                                                   // modification d'un profil à la souris : { i, h }
  const charts = {};
  const visible = () => state.tab === "perio";
  const col = i => Charts.css("--a" + i);
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cfg = () => ({ agents: st.agents.map(a => ({ profil: a.profil.slice(), mesure: a.mesure, valuation: a.valuation })), politique: st.politique, jours: st.jours, graine: st.graine });

  /* ---------- Sauvegarde ---------- */
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(STORE));
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o.agents) && o.agents.length >= 1 && o.agents.length <= P.MAX_AGENTS &&
          o.agents.every(a => a && Array.isArray(a.profil) && a.profil.length === P.H && a.profil.every(q => typeof q === "number" && q >= 0 && q <= 1)))
        st.agents = o.agents.map(a => ({ profil: a.profil.slice(), mesure: MES.includes(a.mesure) ? a.mesure : "age", valuation: VALS.includes(a.valuation) ? a.valuation : "comptage" }));
      if (POLS.includes(o.politique)) st.politique = o.politique;
      if (Number.isInteger(o.jours) && o.jours >= 1 && o.jours <= P.MAX_JOURS) st.jours = o.jours;
      if (Number.isInteger(o.graine)) st.graine = o.graine;
      if (Number.isInteger(o.vitesse) && VITESSES[o.vitesse]) st.vitesse = o.vitesse;
    } catch (e) { /* rien de sauvegardé */ }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) { /* stockage indisponible */ } }

  /** Toute la simulation, d'un coup ; l'instant affiché est gardé (borné par le nouvel horizon) */
  function recalcul() {
    R = P.simuler(cfg());
    t = Math.min(t, R.T);
    for (const k in charts) charts[k].resetScale();
    save(); renderLegendes(); demande();
  }

  /* =============================================================================
     Panneau des agents
     ============================================================================= */
  const options = (ids, cle, choisi) => ids.map(id => `<option value="${id}"${id === choisi ? " selected" : ""}>${tr(cle + id)}</option>`).join("");
  function htmlAgent(a, i) {
    const pre = P.profilDe(a.profil);
    return `<div class="card pdag" data-i="${i}" style="--c:var(--a${i})">
      <div class="pdag-h"><span class="chip" style="background:var(--a${i})">${P.NOMS[i]}</span><span class="hint pdag-q" data-q></span></div>
      <label class="pdag-l" title="${esc(tr("pd_profil"))}"><span>q<sub>${P.NOMS[i]}</sub></span><select data-k="preset" aria-label="${esc(tr("pd_profil"))}">${options(PRESETS, "pd_pre_", pre)}<option value=""${pre ? " hidden" : " selected"}>${tr("pd_pre_perso")}</option></select></label>
      <div class="pdmini"><canvas data-mini="${i}" aria-label="${esc(tr("pd_mini_aria", { a: P.NOMS[i] }))}"></canvas></div>
      <div class="pdag-ax hint"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
      <label class="pdag-l"><span title="${esc(tr("pd_mesure"))}">u<sub>${P.NOMS[i]}</sub></span><select data-k="mesure" aria-label="${esc(tr("pd_mesure"))}" title="${esc(tr("pd_mes_def_" + a.mesure))}">${options(MES, "pd_mes_", a.mesure)}</select></label>
      <label class="pdag-l"><span title="${esc(tr("pd_val"))}">v<sub>${P.NOMS[i]}</sub></span><select data-k="valuation" aria-label="${esc(tr("pd_val"))}" title="${esc(tr("pd_val_def_" + a.valuation))}">${options(VALS, "pd_val_", a.valuation)}</select></label>
      <div class="pdag-live"><span>u<sub>${P.NOMS[i]}</sub>(t) = <b data-u></b></span><span>v<sub>${P.NOMS[i]}</sub>(A<sub>${P.NOMS[i]}</sub>) = <b data-v></b></span></div>
    </div>`;
  }
  function renderAgents() {
    const n = st.agents.length;
    $("pdagents").innerHTML = st.agents.map(htmlAgent).join("") +
      `<div class="pdbtns"><button class="btn small" type="button" id="pdadd"${n >= P.MAX_AGENTS ? " disabled" : ""}>${tr("pd_add")}</button>` +
      `<button class="btn small" type="button" id="pddel"${n <= 1 ? " disabled" : ""}>${tr("pd_del")}</button></div>`;
    for (let i = 0; i < n; i++) dessineMini(i);
    renderLive();
  }
  /** Mini-graphe du profil q_i(h) : 24 barres, de 0 à 1 */
  function dessineMini(i, hSurvol = null) {
    const cv = document.querySelector(`canvas[data-mini="${i}"]`); if (!cv) return;
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W = box.clientWidth, Hh = box.clientHeight;
    if (!W || !Hh) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext("2d"), q = st.agents[i].profil, bw = W / P.H;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    g.strokeStyle = Charts.css("--grid"); g.lineWidth = 1;
    for (const y of [0.5, 1]) { const yy = Math.round(Hh - 1 - y * (Hh - 2)) + 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke(); }
    g.fillStyle = col(i);
    for (let h = 0; h < P.H; h++) {
      const bh = q[h] * (Hh - 2);
      g.globalAlpha = hSurvol === null || hSurvol === h ? 1 : 0.55;
      g.fillRect(h * bw + 0.5, Hh - 1 - bh, Math.max(1, bw - 1), Math.max(q[h] > 0 ? 1 : 0, bh));
    }
    g.globalAlpha = 1; g.strokeStyle = Charts.css("--line-strong");
    g.beginPath(); g.moveTo(0, Hh - 0.5); g.lineTo(W, Hh - 0.5); g.stroke();
    const lab = cv.closest(".pdag").querySelector("[data-q]");
    lab.textContent = hSurvol === null ? "" : `q(${hSurvol} h) = ${fmt(q[hSurvol])}`;
  }
  /** Heure et valeur sous le pointeur dans un mini-graphe (valeur arrondie à 0,05) */
  function sousPointeur(cv, e) {
    const r = cv.getBoundingClientRect();
    const h = Math.max(0, Math.min(P.H - 1, Math.floor((e.clientX - r.left) / r.width * P.H)));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 1) / Math.max(1, r.height - 2)));
    return { h, v: Math.round(v * 20) / 20 };
  }
  function renderLive() {
    if (!R) return;
    document.querySelectorAll(".pdag").forEach(c => {
      const i = +c.dataset.i; if (i >= R.n) return;
      c.querySelector("[data-u]").textContent = fmt(R.u[i][t]);
      c.querySelector("[data-v]").textContent = fmt(R.v[i][t]);
    });
  }

  /* =============================================================================
     Tracés
     ============================================================================= */
  /** Fenêtre commune au Gantt et aux courbes : W heures, l'instant courant (et sa colonne de file) à droite */
  function fenetre() {
    const box = $("pdc-gantt").parentElement, pw = Math.max(1, box.clientWidth - PAD.L - PAD.R);
    const W = Math.max(24, Math.min(168, Math.round(pw / 16)));
    const x0 = Math.max(0, t + 1 - W);
    return { x0, x1: x0 + W };
  }
  function setupCanvas(cv) {
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W = box.clientWidth, Hh = box.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    g.font = `11px ${Charts.css("--font")}`;
    return [g, W, Hh];
  }
  /**
   * Gantt : en haut, la machine (une case par heure, couleur de l'agent servi) ; dessous, la file d'attente de
   * chaque heure (une case par tâche qui attend la machine, la plus ancienne en bas) ; la colonne de l'instant
   * courant t montre toute la file en t, avant le choix de la politique.
   */
  function dessineGantt(x0, x1) {
    const [g, W, Hh] = setupCanvas($("pdc-gantt"));
    const L = PAD.L, pw = W - L - PAD.R, top = 18, mh = 22, qTop = top + mh + 6, qBot = Hh - 4;
    if (pw < 30) return;
    const X = k => L + (k - x0) / (x1 - x0) * pw, cw = pw / (x1 - x0);
    const muted = Charts.css("--muted"), line = Charts.css("--line"), grid = Charts.css("--grid");
    // graduations : heure du jour, et le début de chaque jour
    const pas = cw * 6 >= 34 ? 6 : 12;
    g.textBaseline = "middle"; g.textAlign = "center";
    for (let k = Math.ceil(x0 / pas) * pas; k <= x1; k += pas) {
      const x = Math.round(X(k)) + 0.5, jour = k % P.H === 0;
      g.strokeStyle = jour ? Charts.css("--line-strong") : grid; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, top - 2); g.lineTo(x, qBot); g.stroke();
      g.fillStyle = muted; g.font = `${jour ? 600 : 400} 11px ${Charts.css("--font")}`;
      g.fillText(jour ? tr("pd_day", { d: k / P.H + 1 }) : `${k % P.H} h`, x, 8);
    }
    g.font = `11px ${Charts.css("--font")}`; g.textAlign = "right";
    g.fillText(tr("pd_machine"), L - 6, top + mh / 2); g.fillText(tr("pd_file"), L - 6, qBot - 6);
    // fin des publications
    const fin = P.H * R.cfg.jours;
    if (fin > x0 && fin < x1) {
      const x = Math.round(X(fin)) + 0.5;
      g.strokeStyle = muted; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, top - 2); g.lineTo(x, qBot); g.stroke(); g.setLineDash([]);
    }
    // colonne de l'instant courant
    g.fillStyle = Charts.css("--accent-soft"); g.fillRect(X(t), top - 2, cw, qBot - top + 2);
    // machine
    g.textAlign = "center"; g.font = `600 10px ${Charts.css("--font")}`;
    for (let k = Math.max(0, Math.floor(x0)); k < Math.min(t, x1); k++) {
      const s = R.servi[k], xa = X(k);
      if (s < 0) { g.strokeStyle = line; g.strokeRect(xa + 1.5, top + 0.5, Math.max(1, cw - 3), mh - 1); continue; }
      g.fillStyle = col(s); g.fillRect(xa + 0.5, top, Math.max(1, cw - 1), mh);
      if (cw >= 11) { g.fillStyle = "#fff"; g.fillText(P.NOMS[s], xa + cw / 2, top + mh / 2 + 0.5); }
    }
    // file : à chaque heure k < t, les tâches qui attendent (r_j ≤ k, C_j > k + 1) ; en t, toutes celles en attente
    const side = Math.max(2, Math.min(cw - 2, 9)), cap = Math.max(1, Math.floor((qBot - qTop) / (side + 1)));
    const k0 = Math.max(0, Math.floor(x0)), k1 = Math.min(t, Math.ceil(x1) - 1), nb = k1 - k0 + 1;
    const piles = Array.from({ length: Math.max(0, nb) }, () => []), compte = new Int32Array(Math.max(0, nb));
    for (const j of R.taches) {
      if (j.r > k1) break;
      for (let k = Math.max(j.r, k0); k <= k1 && (k === t ? j.C > k : j.C > k + 1); k++) {
        const c = k - k0; compte[c]++;
        if (piles[c].length < cap) piles[c].push(j.agent);
      }
    }
    for (let c = 0; c < nb; c++) {
      const xa = X(k0 + c) + (cw - side) / 2, plein = compte[c] > cap;
      piles[c].forEach((a, m) => {
        if (plein && m === cap - 1) return;                       // la dernière place dit « il y en a plus »
        g.fillStyle = col(a); g.fillRect(xa, qBot - (m + 1) * (side + 1), side, side);
      });
      if (plein) {
        const y = qBot - cap * (side + 1);
        g.fillStyle = muted; g.beginPath(); g.moveTo(xa, y + side); g.lineTo(xa + side / 2, y); g.lineTo(xa + side, y + side); g.closePath(); g.fill();
      }
    }
    g.strokeStyle = line; g.strokeRect(L + 0.5, top - 2.5, pw - 1, qBot - top + 3);
    // en-tête : la file en t
    const parts = [];
    for (let i = 0; i < R.n; i++) { const a = R.attente[t * R.n + i]; if (a) parts.push(`${P.NOMS[i]} ${a}`); }
    const tot = parts.length ? Array.from({ length: R.n }, (_, i) => R.attente[t * R.n + i]).reduce((s, a) => s + a, 0) : 0;
    $("pdfile").textContent = tr("pd_queue", { n: tot }) + (parts.length ? ` (${parts.join(", ")})` : "");
  }
  /** Courbes u_i(t) ou v_i(A_i)(t), avec LineChart (survol et infobulle) */
  function dessineCourbes(x0, x1) {
    let moving = false;
    for (const [k, data] of [["u", R.u], ["v", R.v]]) {
      moving = charts[k].draw({
        series: data.map((arr, i) => ({ id: "a" + i, color: col(i), label: P.NOMS[i], value: s => (s >= 0 && s <= t ? arr[s] : null) })),
        x0, x1, tEnd: t, endLabels: true, integerY: k === "u",
      }) || moving;
    }
    return moving;
  }
  /** Charge par heure : barres empilées q_i(h) par agent, ligne à 1, heure courante encadrée */
  function dessineCharge() {
    const [g, W, Hh] = setupCanvas($("pdc-charge"));
    const L = PAD.L, Rr = 14, T = 10, B = 22, pw = W - L - Rr, ph = Hh - T - B;
    if (pw < 30 || ph < 20) return;
    const C = P.charge(st.agents.map(a => a.profil)), hi = Math.max(1.2, Math.max(...C) * 1.08);
    const X = h => L + h / P.H * pw, Y = y => T + (1 - y / hi) * ph, bw = pw / P.H;
    const muted = Charts.css("--muted");
    g.textAlign = "right"; g.textBaseline = "middle";
    const ys = hi > 3 ? 1 : 0.5;
    for (let y = 0; y <= hi + 1e-9; y += ys) {
      g.strokeStyle = Charts.css(y === 0 ? "--line-strong" : "--grid"); g.beginPath(); g.moveTo(L, Math.round(Y(y)) + 0.5); g.lineTo(L + pw, Math.round(Y(y)) + 0.5); g.stroke();
      g.fillStyle = muted; g.fillText(fmt(y), L - 7, Y(y));
    }
    for (let h = 0; h < P.H; h++) {
      let y = 0;
      st.agents.forEach((a, i) => {
        if (!a.profil[h]) return;
        g.fillStyle = col(i); g.fillRect(X(h) + 1, Y(y + a.profil[h]), Math.max(1, bw - 2), Y(y) - Y(y + a.profil[h]));
        y += a.profil[h];
      });
    }
    const hc = t % P.H;
    g.strokeStyle = Charts.css("--fg"); g.lineWidth = 1.5; g.strokeRect(X(hc) + 0.5, Y(Math.max(C[hc], 0)) - 2, bw - 1, Y(0) - Y(Math.max(C[hc], 0)) + 2);
    g.lineWidth = 1.5; g.strokeStyle = Charts.css("--fg"); g.setLineDash([6, 4]);            // la ligne à 1, par-dessus les barres
    g.beginPath(); g.moveTo(L, Math.round(Y(1)) + 0.5); g.lineTo(L + pw, Math.round(Y(1)) + 0.5); g.stroke(); g.setLineDash([]);
    g.lineWidth = 1;
    g.textAlign = "center"; g.textBaseline = "top"; g.fillStyle = muted;
    const pas = bw >= 22 ? 1 : bw >= 11 ? 2 : 3;
    for (let h = 0; h < P.H; h += pas) g.fillText(String(h), X(h) + bw / 2, T + ph + 6);
  }
  function dessine() {
    if (!R) return false;
    const { x0, x1 } = fenetre();
    $("pdt").textContent = t;
    $("pdjh").textContent = tr("pd_clock", { d: Math.floor(t / P.H) + 1, h: t % P.H });
    dessineGantt(x0, x1);
    const moving = dessineCourbes(x0, x1);
    dessineCharge();
    renderLive();
    return moving;
  }

  /* =============================================================================
     Lecture
     ============================================================================= */
  function boucle(ts) {
    raf = 0;
    if (!visible()) { if (playing) setPlaying(false); return; }
    if (playing) {
      acc += (last ? Math.min(0.25, (ts - last) / 1000) : 0) * VITESSES[st.vitesse]; last = ts;
      const k = Math.floor(acc);
      if (k) { acc -= k; t = Math.min(R.T, t + k); dirty = true; }
      if (t >= R.T) setPlaying(false);
    }
    if (dirty) { dirty = false; if (dessine()) dirty = true; }
    if (playing || dirty) raf = requestAnimationFrame(boucle);
  }
  function demande() { dirty = true; if (!raf && visible()) raf = requestAnimationFrame(boucle); }
  function setPlaying(on) {
    if (on && t >= R.T) t = 0;                                   // au bout : on repart de 0
    playing = on; last = 0; acc = 0;
    $("pdplayico").setAttribute("d", ICONS[on ? "pause" : "play"]);
    $("pdplaytxt").textContent = tr(on ? "pause" : "play");
    if (on) demande();
  }
  function renderControles() {
    $("pdpol").innerHTML = POLS.map(p => `<option value="${p}"${p === st.politique ? " selected" : ""}>${tr("pd_pol_" + p)}</option>`).join("");
    $("pdjours").value = st.jours; $("pdjours").max = P.MAX_JOURS;
    $("pdgraine").value = st.graine;
    $("pdspeed").value = st.vitesse; $("pdspeedval").textContent = fmt(VITESSES[st.vitesse]);
    $("pdplaytxt").textContent = tr(playing ? "pause" : "play");
    $("pdplayico").setAttribute("d", ICONS[playing ? "pause" : "play"]);
  }
  function renderLegendes() {
    if (!R) return;
    const leg = cle => st.agents.map((a, i) => `<span><i style="background:var(--a${i})"></i>${P.NOMS[i]} · ${tr(cle + a[cle === "pd_mes_" ? "mesure" : "valuation"])}</span>`).join("");
    $("pdleg-u").innerHTML = leg("pd_mes_");
    $("pdleg-v").innerHTML = leg("pd_val_");
  }

  /* =============================================================================
     Branchements
     ============================================================================= */
  function exporte(nom, texte) { download(nom, new Blob([texte], { type: "text/csv" })); }
  const stamp = () => `${st.politique}_${st.jours}j_graine${st.graine}`;
  function init() {
    load();
    charts.u = new Charts.LineChart($("pdc-u"), { fmt: v => fmt(v), leftPad: PAD.L, onHover: id => { charts.u.setHover(id); demande(); } });
    charts.v = new Charts.LineChart($("pdc-v"), { fmt: v => fmt(v), leftPad: PAD.L, onHover: id => { charts.v.setHover(id); demande(); } });
    $("pdplay").addEventListener("click", () => setPlaying(!playing));
    $("pdstep").addEventListener("click", () => { setPlaying(false); t = Math.min(R.T, t + 1); demande(); });
    $("pdspeed").addEventListener("input", e => { st.vitesse = +e.target.value; $("pdspeedval").textContent = fmt(VITESSES[st.vitesse]); save(); });
    $("pdpol").addEventListener("change", e => { st.politique = e.target.value; recalcul(); });
    $("pdjours").addEventListener("change", e => {
      const v = Math.round(Number(e.target.value));
      if (Number.isFinite(v)) { st.jours = Math.max(1, Math.min(P.MAX_JOURS, v)); recalcul(); }
      e.target.value = st.jours;
    });
    $("pdgraine").addEventListener("change", e => {
      const v = Math.round(Number(e.target.value));
      if (Number.isFinite(v)) { st.graine = v; recalcul(); }
      e.target.value = st.graine;
    });
    $("pdcsvt").addEventListener("click", () => exporte(`taches_${stamp()}.csv`, P.csvTaches(R)));
    $("pdcsvu").addEventListener("click", () => exporte(`u_${stamp()}.csv`, P.csvU(R)));

    // panneau des agents (délégation : les cartes sont redessinées)
    const A = $("pdagents");
    A.addEventListener("click", e => {
      if (e.target.id === "pdadd" && st.agents.length < P.MAX_AGENTS) { st.agents.push(nouvelAgent(st.agents.length)); renderAgents(); recalcul(); }
      if (e.target.id === "pddel" && st.agents.length > 1) { st.agents.pop(); renderAgents(); recalcul(); }
    });
    A.addEventListener("change", e => {
      const k = e.target.dataset.k, card = e.target.closest(".pdag"); if (!k || !card) return;
      const i = +card.dataset.i, a = st.agents[i];
      if (k === "preset") { if (!e.target.value) return; a.profil = P.profil(e.target.value); dessineMini(i); e.target.querySelector('option[value=""]').hidden = true; }
      else { a[k] = e.target.value; e.target.title = tr((k === "mesure" ? "pd_mes_def_" : "pd_val_def_") + a[k]); }
      recalcul();
    });
    A.addEventListener("pointerdown", e => {
      const cv = e.target.closest("canvas[data-mini]"); if (!cv || e.button !== 0) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      const i = +cv.dataset.mini, { h, v } = sousPointeur(cv, e);
      st.agents[i].profil[h] = v; edit = { i, h };
      dessineMini(i, h); demande();
    });
    A.addEventListener("pointermove", e => {
      const cv = e.target.closest("canvas[data-mini]"); if (!cv) return;
      const i = +cv.dataset.mini, { h, v } = sousPointeur(cv, e);
      if (edit && edit.i === i) {                                // les heures franchies entre deux événements prennent la même valeur
        for (let k = Math.min(h, edit.h); k <= Math.max(h, edit.h); k++) st.agents[i].profil[k] = v;
        edit.h = h; demande();
      }
      dessineMini(i, h);
    });
    const fin = e => {
      const cv = e.target.closest && e.target.closest("canvas[data-mini]");
      if (cv && e.type === "pointerleave" && !edit) dessineMini(+cv.dataset.mini);
      if (!edit || e.type === "pointerleave") return;
      const i = edit.i, sel = document.querySelector(`.pdag[data-i="${i}"] select[data-k="preset"]`), pre = P.profilDe(st.agents[i].profil);
      edit = null;
      sel.querySelector('option[value=""]').hidden = !!pre; sel.value = pre || "";
      dessineMini(i); recalcul();
    };
    A.addEventListener("pointerup", fin); A.addEventListener("pointercancel", fin);
    A.addEventListener("pointerleave", fin, true);

    const ro = new ResizeObserver(() => { for (let i = 0; i < st.agents.length; i++) dessineMini(i); demande(); });
    for (const id of ["pdc-gantt", "pdc-u", "pdc-v", "pdc-charge"]) ro.observe($(id).parentElement);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { Charts.clearCss(); for (let i = 0; i < st.agents.length; i++) dessineMini(i); demande(); });
    R = P.simuler(cfg());
  }
  function renderStatic() { renderControles(); renderAgents(); renderLegendes(); demande(); }
  function show() { renderAgents(); demande(); }
  return { init, show, renderStatic, get state() { return st; }, get resultat() { return R; }, get t() { return t; }, get playing() { return playing; } };
})();
