/* =============================================================================
   Onglet « Tâches » : une instance d'ordonnancement (une machine, non préemptive, conservative), d'où l'on tire
   λ_i(t) et σ_i(t) selon le mode, des politiques classiques ou fondées sur l'état, et l'échange efficacité / équité
   (frontière de Pareto, prix de l'équité, énumération exacte des petites instances). Calculs : taches.js.

   Onglet AUTONOME : sa propre instance et ses propres réglages (localStorage TK_STORE) ; il ne lit ni ne modifie la
   simulation des onglets Simulation, Analyse et Équité, dont le comportement, la sauvegarde et les liens sont inchangés.
   Nombres : Equite.format, le même format que l'onglet Équité.

   Chargé avant app.js : il n'utilise les globales d'app.js (state, tr, $, esc, avar, acol, NAMES, fracStr, download,
   toast, TEX_MACROS, Charts) qu'une fois la page démarrée.
   ============================================================================= */
"use strict";

const TachesUI = (() => {
  const T = Taches;
  const TK_STORE = "convivium-simulateur-taches-v1";
  const SLICE_MS = 40;                 // calculs longs (vue Pareto, exact) : par tranches de 40 ms, sans bloquer la page
  const NOTION_MAX = 1e8;              // coût estimé (pas de rejeu, 2 à 6 ns chacun) au-delà duquel la notion n'est pas calculée
  const NOTION_PARETO = 2e9;           // idem pour toute la vue Pareto (toutes les politiques, toutes les instances)
  const DEF = {
    mode: "constant", pol: "fifo", alpha: 1, beta: 0.5, norm: "u", graineAlea: 1, agent: 0, p: 2,
    nval: "comptage", nnotion: "ef1", px: "sumWF", py: "aireMax", amax: 2, bmax: 1, npts: 9, multi: false, N: 10, exact: false, zoom: false,
    gen: { ...T.GEN_DEF },
  };
  const st = JSON.parse(JSON.stringify(DEF));
  let inst = null;                     // instance affichée
  let C = null;                        // calculs de la politique choisie : { key, R, eff, equ, notionTrop }
  let P = null;                        // vue Pareto : { key, pols, insts, res, done, total, opts, trop }
  let X = null;                        // énumération exacte : { key, nb, res, refus, fini }
  let jobP = 0, jobX = 0, raf = 0, rafPar = 0;
  let geoPar = null, hovPar = null;    // géométrie du nuage de Pareto (survol, clic)
  const charts = {};

  /** Le seul format des nombres de l'onglet : celui de l'onglet Équité */
  const fmt = v => Equite.format(v, state.lang);
  const visible = () => state.tab === "tasks";
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };
  const tex = (el, s) => { if (window.katex) katex.render(s, el, { throwOnError: false, macros: { ...TEX_MACROS } }); else el.textContent = s; };
  const nomPol = id => tr("tk_pol_" + id);
  const court = id => tr("tk_court_" + id);
  /** Nom d'un point de la vue Pareto : « SPT », ou « SPT-α, α = 0,5 » pour un hybride */
  const nomPoint = q => (q.famille ? `${court(q.famille)} (${q.famille === "h_edf" ? "β" : "α"} = ${fmt(q.param)})` : court(q.id));
  const spec = () => ({ pol: st.pol, alpha: st.alpha, beta: st.beta, norm: st.norm, graineAlea: st.graineAlea });
  const notionDe = () => ({ val: st.nval, notion: st.nnotion });

  /* ---------- Réglages et instance : sauvegarde à part ---------- */
  const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  function load() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(TK_STORE)); } catch (e) { o = null; }
    if (o && typeof o === "object") {
      if (T.MODES.includes(o.mode)) st.mode = o.mode;
      if (T.POLITIQUES.includes(o.pol)) st.pol = o.pol;
      if (num(o.alpha, 0, 50)) st.alpha = o.alpha;
      if (num(o.beta, 0, 1e6)) st.beta = o.beta;
      if (["u", "ulam"].includes(o.norm)) st.norm = o.norm;
      if (Number.isInteger(o.graineAlea)) st.graineAlea = o.graineAlea;
      if (Number.isInteger(o.agent) && o.agent >= 0) st.agent = o.agent;
      if (num(o.p, 1, 100)) st.p = o.p;
      if (T.VALS.includes(o.nval)) st.nval = o.nval;
      if (T.NOTIONS.includes(o.nnotion)) st.nnotion = o.nnotion;
      if (T.EFFICACITE.includes(o.px)) st.px = o.px;
      if (T.EQUITE.includes(o.py)) st.py = o.py;
      if (num(o.amax, 0, 50)) st.amax = o.amax;
      if (num(o.bmax, 0, 1e6)) st.bmax = o.bmax;
      if (Number.isInteger(o.npts) && o.npts >= 2 && o.npts <= 41) st.npts = o.npts;
      if (typeof o.multi === "boolean") st.multi = o.multi;
      if (Number.isInteger(o.N) && o.N >= 2 && o.N <= 200) st.N = o.N;
      if (typeof o.exact === "boolean") st.exact = o.exact;
      if (typeof o.zoom === "boolean") st.zoom = o.zoom;
      const g = o.gen && T.normGen(o.gen); if (g) st.gen = g;
      const I = o.inst && T.valider(o.inst); if (I && !I.erreur) inst = I;
    }
    if (!inst) inst = T.generer(st.gen);
  }
  function save() {
    try { localStorage.setItem(TK_STORE, JSON.stringify({ ...st, inst: T.versJSON(inst) })); } catch (e) { /* stockage indisponible */ }
  }

  /* ---------- Calculs de la politique choisie ---------- */
  const cleInst = () => JSON.stringify(T.versJSON(inst));
  /** Coût estimé du calcul d'une notion (nombre de pas de rejeu) : (n − 1) T² paniers × instants, plus pour l'âge pondéré */
  function coutNotion(I, Tm, mode, val) {
    const n = I.n, m = I.taches.length / Math.max(1, n);
    return (n - 1) * Tm * Tm * (val === "comptage" ? 0.2 : mode === "age" ? 1 + Math.min(m, 20) / 4 : 1);
  }
  function calcule() {
    const key = [cleInst(), st.mode, JSON.stringify(spec()), st.p, st.nval, st.nnotion].join("|");
    if (C && C.key === key) return;
    const R = T.ordonnancer(inst, spec(), st.mode), trop = coutNotion(inst, R.T, st.mode, st.nval) > NOTION_MAX;
    C = { key, R, eff: T.efficacite(inst, R.C), equ: T.equite(inst, R, { p: st.p, notion: trop ? undefined : notionDe() }), notionTrop: trop };
    if (st.agent >= inst.n) st.agent = 0;
    if (charts.u) { charts.u.resetScale(); charts.ls.resetScale(); }
  }

  /* =============================================================================
     1. Instance : tableau des tâches, générateur, constantes du mode constant, import et export
     ============================================================================= */
  function flash(html, id) {
    const m = $(id); m.innerHTML = html; m.hidden = false;
    clearTimeout(m._t); m._t = setTimeout(() => { m.hidden = true; }, 7000);
  }
  function renderInfo() {
    const L = inst.taches, S = L.reduce((s, x) => s + x.p, 0), g = inst.gen;
    const H = g ? g.horizon : Math.max(...L.map(x => x.r)) + 1;
    let h = tr("tk_info", { N: L.length, n: inst.n, S, H, rho: fmt(S / H) }) + (g && Number.isInteger(inst.graine) ? " " + tr("tk_info_vise", { c: fmt(g.charge) }) : "");
    h += " · " + (Number.isInteger(inst.graine) && g ? tr("tk_info_gen", { g: inst.graine, f: tr("tk_fam_" + g.famille) }) : tr("tk_info_main"));
    $("tkinfo").innerHTML = h;
  }
  function renderTaches() {
    const opts = sel => Array.from({ length: T.LIM.agents }, (_, i) => `<option value="${i}"${i === sel ? " selected" : ""}>${NAMES[i]}</option>`).join("");
    $("tktasks").innerHTML = inst.taches.map((x, j) => `<tr data-j="${j}"><td class="x">${j}</td>` +
      `<td><select data-k="a" aria-label="${esc(tr("tk_col_agent"))} ${j}" style="--c:${avar(x.a)}">${opts(x.a)}</select></td>` +
      `<td><input type="number" data-k="r" min="0" step="1" value="${x.r}" aria-label="r ${j}"></td>` +
      `<td><input type="number" data-k="p" min="1" step="1" value="${x.p}" aria-label="p ${j}"></td>` +
      `<td><input type="number" data-k="d" min="0" step="1" value="${x.d}" aria-label="d ${j}"></td>` +
      `<td><input type="number" data-k="w" min="0" step="any" value="${x.w}" aria-label="w ${j}"></td>` +
      `<td><button type="button" class="tkdel" title="${esc(tr("tk_del_task"))}" aria-label="${esc(tr("tk_del_task"))} ${j}">×</button></td></tr>`).join("");
  }
  /** Nouvelle liste de tâches saisie : vérifiée (taches.js), sinon refusée avec la raison */
  function remplace(taches, ligne) {
    const n = Math.max(1, ...taches.map(x => x.a + 1)), K = T.constantes(inst);
    const agents = Array.from({ length: n }, (_, i) => (i < K.length ? { ...K[i] } : { lam: 1, sig: n + 1, u0: 0 }));
    const I = T.valider({ n, taches, agents });
    if (I.erreur) { flash(tr("tk_err_" + I.erreur, { l: ligne ?? I.ligne }), "tkmsg"); renderTaches(); return false; }
    inst = I;                                        // saisie manuelle : ni graine ni réglages de générateur
    changed();
    return true;
  }
  function editeTache(e) {
    const el = e.target, tr0 = el.closest("tr[data-j]"); if (!tr0 || !el.dataset.k) return;
    const j = +tr0.dataset.j, k = el.dataset.k, L = inst.taches.map(x => ({ ...x }));
    L[j][k] = k === "a" ? +el.value : Number(el.value);
    remplace(L, j + 1);
  }
  function ajouteTache() {
    if (inst.taches.length >= T.LIM.taches) { flash(tr("tk_err_nombre"), "tkmsg"); return; }
    const last = inst.taches[inst.taches.length - 1], r = last ? last.r : 0;
    remplace([...inst.taches.map(x => ({ ...x })), { a: 0, r, p: 1, d: r + 1, w: 1 }]);
    const w = $("tktasks").closest(".tablewrap"); w.scrollTop = w.scrollHeight;
  }
  function supprimeTache(j) {
    if (inst.taches.length <= 1) { flash(tr("tk_err_derniere"), "tkmsg"); return; }
    remplace(inst.taches.filter((_, k) => k !== j).map(x => ({ ...x })));
  }
  function renderGen() {
    const g = st.gen;
    $("tkgn").value = g.n; $("tkgh").value = g.horizon; $("tkgrho").value = g.charge; $("tkgseed").value = g.graine;
    $("tkgfam").value = g.famille;
    $("tkfamhint").innerHTML = tr("tk_famhint_" + g.famille);
  }
  function lisGen() {
    const g = T.normGen({ n: Number($("tkgn").value), horizon: Number($("tkgh").value), charge: Number($("tkgrho").value),
      famille: $("tkgfam").value, graine: Number($("tkgseed").value) });
    if (!g) { flash(tr("tk_err_gen", { n: T.LIM.agents, h: T.LIM.horizon }), "tkmsg"); renderGen(); return null; }
    return g;
  }
  function genere(g) { st.gen = g; inst = T.generer(g); renderGen(); changed(); }
  function renderConstantes() {
    const K = T.constantes(inst), on = st.mode === "constant";
    $("tkconst").innerHTML = K.map((a, i) => `<tr data-i="${i}"><td><span class="chip" style="background:${avar(i)}">${NAMES[i]}</span></td>` +
      `<td><input type="number" data-k="lam" min="1" step="1" value="${a.lam}" aria-label="λ ${NAMES[i]}"></td>` +
      `<td><input type="number" data-k="sig" min="2" step="1" value="${a.sig}" aria-label="σ ${NAMES[i]}"></td>` +
      `<td><input type="number" data-k="u0" min="0" step="1" value="${a.u0}" aria-label="u(0) ${NAMES[i]}"></td>` +
      `<td class="x">${fracStr(a.lam, a.sig)}</td></tr>`).join("");
    $("tkconstcol").classList.toggle("dim", !on);
    $("tkconsthint").innerHTML = tr(on ? "tk_const_hint" : "tk_const_off");
  }
  function editeConstante(e) {
    const el = e.target, row = el.closest("tr[data-i]"); if (!row || !el.dataset.k) return;
    const i = +row.dataset.i, K = T.constantes(inst).map(a => ({ ...a }));
    K[i][el.dataset.k] = Number(el.value);
    const I = T.valider({ ...T.versJSON(inst), agents: K });
    if (I.erreur) { flash(tr("tk_err_constantes"), "tkmsg"); renderConstantes(); return; }
    inst = I; changed();
  }
  function importe(file) {
    const rd = new FileReader();
    rd.onload = () => {
      let o = null;
      try { o = JSON.parse(rd.result); } catch (e) { flash(tr("tk_err_json"), "tkmsg"); return; }
      const I = T.valider(o);
      if (I.erreur) { flash(tr("tk_err_" + I.erreur, { l: I.ligne }), "tkmsg"); return; }
      inst = I; if (I.gen) st.gen = { ...I.gen };
      renderGen(); changed(); toast(tr("tk_imported"));
    };
    rd.readAsText(file);
  }
  function exporte() {
    const o = T.versJSON(inst), nom = `taches_${inst.n}ag_${inst.taches.length}t${Number.isInteger(inst.graine) ? "_g" + inst.graine : ""}.json`;
    download(nom, new Blob([JSON.stringify(o, null, 1)], { type: "application/json" }));
  }

  /* =============================================================================
     2. Réglages : mode, politique, paramètres
     ============================================================================= */
  const MODE_TEX = {
    constant: "u_i(t+1) = \\begin{cases} \\max\\bigl(0,\\, u_i(t) + \\lambda_i - \\sigma_i\\bigr) & i \\text{ servi} \\\\ u_i(t) + \\lambda_i & \\text{sinon} \\end{cases}",
    age: "u_i(t) = \\sum_{j \\in J_i(t)} w_j\\,(t - r_j)",
    travail: "u_i(t) = \\sum_{j \\in J_i(t),\\; r_j < t} \\mathrm{reste}_j(t)",
  };
  const POL_TEX = {
    fifo: "\\min\\; r_j", spt: "\\min\\; p_j", lpt: "\\max\\; p_j", wspt: "\\max\\; w_j / p_j", edf: "\\min\\; d_j",
    hrrn: "\\max\\; \\frac{t - r_j + p_j}{p_j}", rr: "\\text{A, B, C, …}", alea: "j \\sim \\mathcal{U}",
    maxetat: "\\max_i\\; u_i(t)", maxetat_ulam: "\\max_i\\; u_i(t) / \\bar\\lambda_i(t)",
    h_spt: "\\max\\; \\frac{(1 + u_{a(j)}(t))^{\\alpha}}{p_j}", h_wspt: "\\max\\; \\frac{(1 + u_{a(j)}(t))^{\\alpha}\\, w_j}{p_j}",
    h_edf: "\\max\\; -d_j + \\beta\\, u_{a(j)}(t)",
  };
  function renderPolitiques() {
    const grp = (lab, L) => `<optgroup label="${esc(lab)}">` + L.map(k => `<option value="${k}">${esc(nomPol(k))}</option>`).join("") + "</optgroup>";
    $("tkpol").innerHTML = grp(tr("tk_pol_classiques"), T.CLASSIQUES) + grp(tr("tk_pol_etat"), ["maxetat", ...T.HYBRIDES]);
    const opts = (L, pre) => L.map(k => `<option value="${k}">${esc(tr(pre + k))}</option>`).join("");
    $("tkpx").innerHTML = opts(T.EFFICACITE, "tk_o_");
    $("tkpy").innerHTML = opts(T.EQUITE, "tk_o_");
    $("tknval").innerHTML = T.VALS.map(k => `<option value="${k}">${esc(plain(tr("eq_val_" + k)))}</option>`).join("");
    $("tknnotion").innerHTML = T.NOTIONS.map(k => `<option value="${k}">${k.toUpperCase()}</option>`).join("");
    $("tkgfam").innerHTML = T.FAMILLES.map(k => `<option value="${k}">${esc(tr("tk_fam_" + k))}</option>`).join("");
  }
  function renderReglages() {
    $("tkmode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.mode));
    tex($("tkmodetex"), MODE_TEX[st.mode]);
    $("tkmodenote").innerHTML = tr("tk_modenote_" + st.mode);
    $("tkpol").value = st.pol;
    tex($("tkpoltex"), POL_TEX[st.pol === "maxetat" && st.norm === "ulam" ? "maxetat_ulam" : st.pol]);
    $("tkpolnote").innerHTML = tr("tk_polnote_" + st.pol);
    $("tkalpha").value = st.alpha; $("tkbeta").value = st.beta; $("tkseed").value = st.graineAlea;
    $("tknorm").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.norm));
    const vis = { tkalphabox: st.pol === "h_spt" || st.pol === "h_wspt", tkbetabox: st.pol === "h_edf", tknormbox: st.pol === "maxetat", tkseedbox: st.pol === "alea" };
    for (const [id, on] of Object.entries(vis)) $(id).classList.toggle("dim", !on);
    $("tkp").value = st.p; $("tknval").value = st.nval; $("tknnotion").value = st.nnotion;
    $("tkpx").value = st.px; $("tkpy").value = st.py;
    $("tkamax").value = st.amax; $("tkbmax").value = st.bmax; $("tknpts").value = st.npts;
    $("tkmulti").checked = st.multi; $("tkN").value = st.N; $("tkNbox").classList.toggle("dim", !st.multi);
    $("tkexact").checked = st.exact; $("tkzoom").checked = st.zoom;
  }

  /* =============================================================================
     3. Courbes : état u_i(t) de tous les agents, puis λ_i(t) et σ_i(t) de l'agent choisi
     ============================================================================= */
  function specU() {
    const R = C.R, n = R.n, Tm = R.T;
    return {
      series: Array.from({ length: n }, (_, i) => ({ id: "a" + i, color: acol(i), label: NAMES[i], width: i === st.agent ? 2.6 : 1.7,
        value: t => (t >= 0 && t <= Tm ? R.u[t * n + i] : null) })),
      x0: 0, x1: Math.max(1, Tm), tEnd: Math.max(1, Tm), endLabels: true, integerY: Number.isInteger(R.u.reduce((s, v) => s + v, 0)),
      ribbon: { served: t => (t < Tm ? R.s[t] : -1), color: acol, name: k => NAMES[k], servedLabel: tr("tip_served") },
    };
  }
  function specLS() {
    const R = C.R, n = R.n, Tm = R.T, i = st.agent;
    return {
      series: [
        { id: "lam", color: acol(i), label: "λ", width: 2, value: t => (t >= 0 && t < Tm ? R.lam[t * n + i] : null) },
        { id: "sig", color: Charts.css("--fg"), label: "σ", width: 1.5, dash: [5, 3], value: t => (t >= 0 && t < Tm ? R.sig[t * n + i] : null) },
      ],
      x0: 0, x1: Math.max(1, Tm), tEnd: Math.max(1, Tm), endLabels: false, integerY: inst.taches.every(x => Number.isInteger(x.w)),
      ribbon: { served: t => (t < Tm && R.s[t] === i ? i : -1), color: acol, name: k => NAMES[k], servedLabel: tr("tip_served") },
    };
  }
  /** Les deux courbes, redessinées tant qu'une animation (échelle, mise en avant) est en cours */
  function drawCourbes() {
    if (raf || !visible() || !C) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!visible() || !C) return;
      const a = charts.u.draw(specU()), b = charts.ls.draw(specLS());
      if (a || b) drawCourbes();
    });
  }
  function renderCourbes() {
    const i = st.agent;
    $("tkutitle").innerHTML = tr("tk_u_title", { mode: tr("tk_mode_" + st.mode).toLowerCase(), pol: esc(nomActuel()) });
    $("tklstitle").innerHTML = tr("tk_ls_title", { a: NAMES[i] });
    $("tklslegend").innerHTML = `<span><i style="background:${avar(i)}"></i>λ<sub>${NAMES[i]}</sub>(t)</span><span><i class="dash"></i>σ<sub>${NAMES[i]}</sub>(t)</span>`;
    $("tkagents").innerHTML = Array.from({ length: inst.n }, (_, j) => `<button type="button" class="chip${j === i ? " on" : ""}" data-agent="${j}" style="background:${avar(j)}" ` +
      `aria-pressed="${j === i}" title="${esc(tr("tk_pick", { a: NAMES[j] }))}">${NAMES[j]}</button>`).join("");
    $("tklsnote").innerHTML = tr("tk_lsnote_" + st.mode);
    drawCourbes();
  }
  /** Nom de la politique choisie, avec son paramètre */
  function nomActuel() {
    const p = st.pol;
    if (p === "h_spt" || p === "h_wspt") return `${nomPol(p)}, α = ${fmt(st.alpha)}`;
    if (p === "h_edf") return `${nomPol(p)}, β = ${fmt(st.beta)}`;
    if (p === "maxetat") return `${nomPol(p)} (${st.norm === "ulam" ? "u/λ̄" : "u"})`;
    if (p === "alea") return `${nomPol(p)} (${tr("tk_seed_short")} ${st.graineAlea})`;
    return nomPol(p);
  }

  /* =============================================================================
     4. Critères de la politique choisie : efficacité (total et par agent), équité
     ============================================================================= */
  const chips = n => Array.from({ length: n }, (_, i) => `<th><span class="chip" style="background:${avar(i)}">${NAMES[i]}</span></th>`).join("");
  function renderEfficacite() {
    const n = inst.n, E = C.eff;
    $("tkefftitle").innerHTML = tr("tk_eff_title", { pol: esc(nomActuel()) });
    let h = `<thead><tr><th>${tr("tk_col_crit")}</th><th>${tr("tk_col_total")}</th>${chips(n)}</tr></thead><tbody>`;
    for (const k of T.EFFICACITE) {
      const add = T.ADDITIFS.includes(k);
      h += `<tr><td>${esc(tr("tk_o_" + k))}<div class="fx">${tr("tk_k_" + k)}</div></td><td class="num tot">${fmt(E[k])}</td>` +
        Array.from({ length: n }, (_, i) => `<td class="num">${add ? fmt(E.par[k][i]) : ""}</td>`).join("") + "</tr>";
    }
    $("tkeff").innerHTML = h + "</tbody>";
  }
  /** Valeurs par agent des critères d'équité (le critère est le maximum sur les agents, sauf l'écart et (Σ wF²)^½) */
  function parAgent() {
    const R = C.R, n = R.n, Tm = R.T, q = C.equ, o = { frustMax: [], aireMax: [], lp: [], wfMax: Array.from(q.wf), fMax: Array(n).fill(0) };
    for (let i = 0; i < n; i++) {
      const col = new Float64Array(Tm + 1);
      let m = 0; for (let t = 0; t <= Tm; t++) { const v = R.u[t * n + i]; col[t] = v; if (v > m) m = v; }
      o.frustMax.push(m); o.aireMax.push(q.aires[i]); o.lp.push(T.normeP(col, st.p));
    }
    inst.taches.forEach((x, j) => { o.fMax[x.a] = Math.max(o.fMax[x.a], R.C[j] - x.r); });
    if (q.marges) o.notion = Array.from(q.marges.m, v => -v);
    return o;
  }
  function renderEquite() {
    const n = inst.n, q = C.equ, A = parAgent();
    $("tkequtitle").innerHTML = tr("tk_equ_title", { pol: esc(nomActuel()) });
    let h = `<thead><tr><th>${tr("tk_col_crit")}</th><th>${tr("tk_col_valeur")}</th>${chips(n)}</tr></thead><tbody>`;
    for (const k of T.EQUITE) {
      const v = k === "notion" && C.notionTrop ? NaN : q[k], vals = A[k];
      let lab = tr("tk_k_" + k);
      if (k === "lp") lab += ` <span class="muted">(p = ${fmt(st.p)})</span>`;
      if (k === "notion") lab += ` <span class="muted">(${st.nnotion.toUpperCase()}, ${tr("eq_val_" + st.nval).toLowerCase()})</span>`;
      const pire = vals ? Math.max(...vals) : null;
      h += `<tr><td>${esc(tr("tk_o_" + k))}<div class="fx">${lab}</div></td><td class="num tot">${k === "notion" && C.notionTrop ? `<span class="muted" title="${esc(plain(tr("tk_notion_trop")))}">—</span>` : fmt(v)}</td>` +
        Array.from({ length: n }, (_, i) => `<td class="num${vals && vals[i] === pire && n > 1 ? " worst" : ""}">${vals ? fmt(vals[i]) : ""}</td>`).join("") + "</tr>";
    }
    $("tkequ").innerHTML = h + "</tbody>";
    $("tkreplaynote").innerHTML = (C.notionTrop ? tr("tk_notion_trop") + " " : "") + tr("tk_replay_" + st.mode);
  }

  /* =============================================================================
     5. Vue Pareto : un point par politique, familles hybrides en courbes, frontière, prix de l'équité, exact
     ============================================================================= */
  const FAM_COL = { h_spt: "--eqs1", h_wspt: "--eqs2", h_edf: "--eqs3" };
  /** Instances de l'option « plusieurs instances » : le générateur, graines g, g + 1, …, g + N − 1 */
  function instancesMulti() {
    const K = T.constantes(inst);
    return Array.from({ length: st.N }, (_, q) => {
      const I = T.generer({ ...st.gen, graine: st.gen.graine + q });
      if (I.n === inst.n) I.agents = K.map(a => ({ ...a }));     // mêmes constantes que l'instance affichée
      return I;
    });
  }
  const optsPareto = () => ({ p: st.p, notion: st.py === "notion" ? notionDe() : undefined });
  function clePareto() {
    return JSON.stringify([st.multi ? ["multi", st.gen, st.N, T.constantes(inst)] : cleInst(), st.mode, st.amax, st.bmax, st.npts, st.norm,
      st.graineAlea, st.p, st.py === "notion" ? notionDe() : null]);
  }
  function lancePareto() {
    const key = clePareto();
    if (P && P.key === key) return;
    const my = ++jobP;
    const pols = T.politiquesTestees({ alpha: T.grilleDe(st.amax, st.npts), beta: T.grilleDe(st.bmax, st.npts), norm: st.norm, graineAlea: st.graineAlea });
    const insts = st.multi ? instancesMulti() : [inst], opts = optsPareto();
    // la notion : refusée d'avance si son calcul serait trop long (estimation sur un ordonnancement FIFO)
    let cout = 0;
    if (opts.notion) for (const I of insts) cout += coutNotion(I, T.ordonnancer(I, { pol: "fifo" }, st.mode).T, st.mode, st.nval) * pols.length;
    const trop = cout > NOTION_PARETO;
    P = { key, pols, insts, res: pols.map(() => []), done: 0, total: trop ? 0 : pols.length * insts.length, trop, mode: st.mode };
    const it = (function* () { for (const I of insts) for (let k = 0; k < pols.length; k++) { P.res[k].push(T.evaluer(I, pols[k].spec, st.mode, opts)); P.done++; yield; } })();
    const tranche = () => {
      if (my !== jobP || P.trop) return;
      const t0 = performance.now();
      let fini = false;
      while (performance.now() - t0 < SLICE_MS) if (it.next().done) { fini = true; break; }
      P.pts = null;
      if (visible()) { drawPareto(); renderStatusPareto(); }
      if (!fini) setTimeout(tranche, 0);
    };
    setTimeout(tranche, 0);
  }
  /** Points de la vue Pareto (moyennes sur les instances), une fois chaque politique calculée sur toutes */
  function points() {
    if (!P) return [];
    if (P.pts && P.px === st.px && P.py === st.py) return P.pts;
    const out = [];
    P.pols.forEach((q, k) => {
      if (P.res[k].length < P.insts.length) return;
      const m = T.moyenne(P.res[k]);
      out.push({ ...q, x: m[st.px], y: m[st.py] });
    });
    if (P.done >= P.total) { P.pts = out; P.px = st.px; P.py = st.py; }
    return out;
  }
  const cleExact = () => JSON.stringify([cleInst(), st.mode, st.px, st.py, st.p, st.py === "notion" ? notionDe() : null]);
  function lanceExact() {
    if (!st.exact) { X = null; ++jobX; return; }
    if (st.multi) { X = { refus: "multi" }; ++jobX; return; }
    const key = cleExact();
    if (X && X.key === key) return;
    const my = ++jobX, refus = T.exactRefus(inst, st.py);
    X = { key, nb: 0, res: null, refus, fini: !!refus };
    if (refus) return;
    const g = T.exact(inst, st.mode, st.px, st.py, optsPareto());
    const tranche = () => {
      if (my !== jobX) return;
      const t0 = performance.now();
      while (performance.now() - t0 < SLICE_MS) {
        const r = g.next();
        if (r.done) { X.res = r.value; X.nb = r.value.nb; X.fini = true; break; }
        X.nb = r.value.nb;
      }
      if (visible()) { drawPareto(); renderStatusPareto(); }
      if (!X.fini) setTimeout(tranche, 0);
    };
    setTimeout(tranche, 0);
  }
  function renderStatusPareto() {
    const L = [];
    if (P && P.trop) L.push(`<span class="warn">${tr("tk_par_trop")}</span>`);
    else if (P && P.done < P.total) L.push(tr("tk_par_calc", { k: P.done, n: P.total }));
    else if (P) L.push(tr("tk_par_n", { k: P.pols.length }));
    if (st.multi && P) L.push(tr("tk_par_multi", { N: st.N, a: st.gen.graine, b: st.gen.graine + st.N - 1 }));
    if (X && !X.refus) L.push(X.fini ? tr("tk_exact_fini", { nb: X.nb.toLocaleString(state.lang === "en" ? "en-US" : "fr-FR") })
      : tr("tk_exact_calc", { nb: X.nb.toLocaleString(state.lang === "en" ? "en-US" : "fr-FR") }));
    $("tkparstatus").innerHTML = L.join(" · ");
    const msg = $("tkparmsg");
    if (X && X.refus) {
      msg.innerHTML = X.refus === "multi" ? tr("tk_exact_multi") : tr("tk_exact_" + X.refus, { N: inst.taches.length, max: X.refus === "notion" ? T.LIM.exactNotion : T.LIM.exact });
      msg.hidden = false;
    } else msg.hidden = true;
    $("tkparnote").innerHTML = tr("tk_par_note", { amax: fmt(st.amax), bmax: fmt(st.bmax) }) + (st.exact && X && !X.refus ? " " + tr("tk_par_note_exact") : "");
  }

  /* ---------- Tracés de la vue Pareto (canvas, sans bibliothèque) ---------- */
  function setup(cv) {
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W = box.clientWidth, H = box.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    return [g, W, H];
  }
  function niceStep(range, count) {
    const raw = range / Math.max(1, count), p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw - 1e-12) return m * p;
    return 10 * p;
  }
  /** Texte avec indices et exposants (<sub>, <sup>) sur le canvas ; renvoie sa largeur */
  function rich(g, html, x, y, align = "left", fs = 11, weight = "") {
    const font = Charts.css("--font"), parts = [];
    html.replace(/<(sub|sup)>(.*?)<\/\1>|([^<]+)/g, (_, tag, inner, txt) => { parts.push(tag ? { tag, s: plain(inner) } : { s: plain(txt) }); return ""; });
    const f = p => `${weight}${p.tag ? Math.round(fs * 0.78) : fs}px ${font}`;
    let w = 0; for (const p of parts) { g.font = f(p); w += g.measureText(p.s).width; }
    let cx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    g.textAlign = "left";
    for (const p of parts) { g.font = f(p); g.fillText(p.s, cx, y + (p.tag === "sub" ? fs * 0.3 : p.tag === "sup" ? -fs * 0.35 : 0)); cx += g.measureText(p.s).width; }
    return w;
  }
  /** Échelle d'un axe : bornes un peu élargies et graduations rondes */
  function axe(lo, hi, n) {
    if (!(hi > lo)) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
    const pad = 0.07 * (hi - lo); lo -= pad; hi += pad;
    return { lo, hi, step: niceStep(hi - lo, n) };
  }
  /** Escalier de la frontière (points par x croissant) : la limite de la région dominée */
  function escalier(g, F, X, Y, L, pw, T0) {
    g.beginPath(); g.moveTo(X(F[0].x), T0);
    F.forEach((q, k) => { g.lineTo(X(q.x), Y(q.y)); g.lineTo(k + 1 < F.length ? X(F[k + 1].x) : L + pw, Y(q.y)); });
    g.stroke();
  }
  function drawPareto() {
    if (rafPar || !visible()) return;
    rafPar = requestAnimationFrame(() => { rafPar = 0; dessinePareto(); dessinePof(); renderPoints(); renderLegende(); });
  }
  function dessinePareto() {
    const cv = $("c-tkpar"), [g, W, H] = setup(cv), pts = points(), ex = X && X.res ? X.res : null, font = Charts.css("--font");
    const L = 64, R = 18, T0 = 14, B = 46, pw = W - L - R, ph = H - T0 - B;
    geoPar = null;
    if (pw < 60 || ph < 60) return;
    if (!pts.length && !ex) {
      g.fillStyle = Charts.css("--muted"); g.font = `12px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(P && P.trop ? plain(tr("tk_par_trop")) : tr("tk_par_wait"), L + pw / 2, T0 + ph / 2); return;
    }
    const F = T.frontiere(pts);
    // cadrage : tous les points, ou la frontière (testée et exacte) et ses environs
    let box = null;
    if (st.zoom) {
      const FF = ex ? [...F, ...ex.front] : F;
      if (FF.length) {
        const fx = FF.map(q => q.x), fy = FF.map(q => q.y), a = Math.min(...fx), b = Math.max(...fx), c = Math.min(...fy), d = Math.max(...fy);
        const xr = b - a || Math.max(1, 0.1 * Math.abs(a)), yr = d - c || Math.max(1, 0.1 * Math.abs(c));
        box = { x0: a - 0.2 * xr, x1: b + xr, y0: c - 0.2 * yr, y1: d + yr };
      }
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const take = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y) || (box && (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1))) return;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    };
    for (const q of pts) take(q.x, q.y);
    if (ex) for (let k = 0; k < ex.xs.length; k++) take(ex.xs[k], ex.ys[k]);
    if (!Number.isFinite(x0)) return;
    const ax = axe(x0, x1, Math.max(3, Math.floor(pw / 90))), ay = axe(y0, y1, Math.max(3, Math.floor(ph / 50)));
    const Xp = v => L + (v - ax.lo) / (ax.hi - ax.lo) * pw, Y = v => T0 + (1 - (v - ay.lo) / (ay.hi - ay.lo)) * ph;
    // grille
    g.lineWidth = 1; g.font = `11px ${font}`; g.textBaseline = "middle"; g.textAlign = "right";
    for (let v = Math.ceil(ay.lo / ay.step) * ay.step; v <= ay.hi + 1e-9; v += ay.step) {
      g.strokeStyle = Charts.css("--grid"); g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(L + pw, Y(v)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(v / ay.step) * ay.step), L - 7, Y(v));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    for (let v = Math.ceil(ax.lo / ax.step) * ax.step; v <= ax.hi + 1e-9; v += ax.step) {
      g.strokeStyle = Charts.css("--grid"); g.beginPath(); g.moveTo(Xp(v), T0); g.lineTo(Xp(v), T0 + ph); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(v / ax.step) * ax.step), Xp(v), T0 + ph + 6);
    }
    g.fillStyle = Charts.css("--fg"); g.textBaseline = "alphabetic";
    rich(g, tr("tk_k_" + st.px) + " → " + tr("tk_mieux"), L + pw / 2, H - 8, "center", 12, "600 ");
    g.save(); g.translate(14, T0 + ph / 2); g.rotate(-Math.PI / 2); g.textBaseline = "middle";
    rich(g, tr("tk_k_" + st.py) + (st.py === "lp" ? ` (p = ${fmt(st.p)})` : "") + " → " + tr("tk_mieux"), 0, 0, "center", 12, "600 "); g.restore();
    g.save(); g.beginPath(); g.rect(L, T0, pw, ph); g.clip();
    const geo = [];
    // énumération exacte : nuage (un point par pixel occupé) et frontière exacte
    if (ex) {
      g.fillStyle = Charts.css("--muted"); g.globalAlpha = 0.35;
      const seen = new Set();
      for (let k = 0; k < ex.xs.length; k++) {
        const px = Math.round(Xp(ex.xs[k]) * 2), py = Math.round(Y(ex.ys[k]) * 2), id = px * 100003 + py;
        if (seen.has(id)) continue; seen.add(id); g.fillRect(px / 2 - 1, py / 2 - 1, 2, 2);
      }
      g.globalAlpha = 1;
      if (ex.front.length) {
        g.strokeStyle = Charts.css("--accent"); g.lineWidth = 2; g.setLineDash([]); escalier(g, ex.front, Xp, Y, L, pw, T0);
        g.fillStyle = Charts.css("--accent");
        for (const q of ex.front) { g.beginPath(); g.arc(Xp(q.x), Y(q.y), 3, 0, 7); g.fill(); geo.push({ px: Xp(q.x), py: Y(q.y), exact: true, x: q.x, y: q.y }); }
      }
    }
    // frontière des points testés : pointillés
    if (F.length) { g.strokeStyle = Charts.css("--fg"); g.globalAlpha = 0.75; g.lineWidth = 1.4; g.setLineDash([5, 4]); escalier(g, F, Xp, Y, L, pw, T0); g.setLineDash([]); g.globalAlpha = 1; }
    // familles hybrides : une courbe par famille, α (β) croissant
    const ends = [];
    for (const f of T.HYBRIDES) {
      const Q = pts.filter(q => q.famille === f && Number.isFinite(q.x) && Number.isFinite(q.y)).sort((a, b) => a.param - b.param);
      if (!Q.length) continue;
      const col = Charts.css(FAM_COL[f]);
      g.strokeStyle = col; g.lineWidth = 1.8; g.lineJoin = "round"; g.beginPath();
      Q.forEach((q, k) => (k ? g.lineTo(Xp(q.x), Y(q.y)) : g.moveTo(Xp(q.x), Y(q.y)))); g.stroke();
      g.fillStyle = col;
      for (const q of Q) { g.beginPath(); g.arc(Xp(q.x), Y(q.y), 3, 0, 7); g.fill(); geo.push({ px: Xp(q.x), py: Y(q.y), q }); }
      const last = Q[Q.length - 1];
      ends.push({ x: Xp(last.x), y: Y(last.y), s: `${f === "h_edf" ? "β" : "α"} = ${fmt(last.param)}`, col });
    }
    // politiques classiques et max-état : un point étiqueté (les points confondus partagent une étiquette)
    const cls = pts.filter(q => !q.famille && Number.isFinite(q.x) && Number.isFinite(q.y)), groupes = [];
    for (const q of cls) {
      const gq = groupes.find(G => Math.abs(Xp(G.x) - Xp(q.x)) < 0.5 && Math.abs(Y(G.y) - Y(q.y)) < 0.5);
      if (gq) gq.ids.push(q.id); else groupes.push({ x: q.x, y: q.y, ids: [q.id], q });
    }
    const sel = idActuel(), boites = [];
    for (const G of groupes) {
      const px = Xp(G.x), py = Y(G.y), isSel = G.ids.includes(sel);
      if (G.ids.includes("maxetat")) { g.fillStyle = Charts.css("--fg"); g.fillRect(px - 4, py - 4, 8, 8); }
      else { g.fillStyle = Charts.css("--fg"); g.beginPath(); g.arc(px, py, 4.2, 0, 7); g.fill(); }
      g.strokeStyle = Charts.css("--panel"); g.lineWidth = 1.5; g.stroke();
      if (isSel) { g.strokeStyle = Charts.css("--accent"); g.lineWidth = 2; g.beginPath(); g.arc(px, py, 8, 0, 7); g.stroke(); }
      for (const id of G.ids) geo.push({ px, py, q: cls.find(q => q.id === id) });
    }
    if (sel.includes(":")) { const hq = geo.find(o => o.q && o.q.id === sel); if (hq) { g.strokeStyle = Charts.css("--accent"); g.lineWidth = 2; g.beginPath(); g.arc(hq.px, hq.py, 7, 0, 7); g.stroke(); } }
    // étiquettes : à droite, à gauche, au-dessus ou au-dessous, sans chevauchement si possible
    g.font = `600 11px ${font}`; g.textBaseline = "middle";
    const libre = b => b.x >= L && b.x + b.w <= L + pw && b.y >= T0 && b.y + b.h <= T0 + ph && !boites.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
    for (const G of groupes.slice().sort((a, b) => a.x - b.x)) {
      const s = G.ids.map(court).join(" = "), w = g.measureText(s).width + 4, h = 14, px = Xp(G.x), py = Y(G.y);
      const cands = [{ x: px + 7, y: py - h / 2 }, { x: px - 7 - w, y: py - h / 2 }, { x: px - w / 2, y: py - 8 - h }, { x: px - w / 2, y: py + 8 },
        { x: px + 6, y: py - h - 4 }, { x: px + 6, y: py + 4 }, { x: px - w - 6, y: py - h - 4 }, { x: px - w - 6, y: py + 4 }];
      const b = cands.map(c => ({ ...c, w, h })).find(libre); if (!b) continue;
      boites.push(b);
      g.fillStyle = Charts.css("--panel"); g.globalAlpha = 0.8; g.fillRect(b.x, b.y, w, h); g.globalAlpha = 1;
      g.fillStyle = Charts.css("--fg"); g.textAlign = "left"; g.fillText(s, b.x + 2, b.y + h / 2 + 0.5);
    }
    g.font = `11px ${font}`;
    for (const e of ends) {
      const w = g.measureText(e.s).width + 4, cands = [{ x: e.x + 6, y: e.y - 7 }, { x: e.x - 6 - w, y: e.y - 7 }, { x: e.x - w / 2, y: e.y - 20 }, { x: e.x - w / 2, y: e.y + 6 }];
      const b = cands.map(c => ({ ...c, w, h: 14 })).find(libre); if (!b) continue;
      boites.push(b); g.fillStyle = e.col; g.textAlign = "left"; g.fillText(e.s, b.x + 2, b.y + 7.5);
    }
    g.restore();
    g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.strokeRect(L + 0.5, T0 + 0.5, pw - 1, ph - 1);
    geoPar = { L, T0, pw, ph, geo };
    if (hovPar) tipPareto();
  }
  /** Identifiant de la politique choisie dans la vue Pareto (« h_spt:0.5 » pour un hybride) */
  function idActuel() {
    if (st.pol === "h_spt" || st.pol === "h_wspt") return `${st.pol}:${st.alpha}`;
    if (st.pol === "h_edf") return `${st.pol}:${st.beta}`;
    return st.pol;
  }
  function tipEl(cv) {
    let el = cv.parentElement.querySelector(".tip");
    if (!el) { el = document.createElement("div"); el.className = "tip"; el.hidden = true; cv.parentElement.appendChild(el); }
    return el;
  }
  /** Point le plus proche du pointeur (10 px au plus) ; les politiques passent avant la frontière exacte */
  function prochePar() {
    if (!geoPar || !hovPar) return null;
    let best = null, bd = 10;
    for (const o of geoPar.geo) { const d = Math.hypot(o.px - hovPar.x, o.py - hovPar.y) - (o.q ? 0.5 : 0); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function tipPareto() {
    const cv = $("c-tkpar"), el = tipEl(cv), o = prochePar();
    cv.style.cursor = o && o.q ? "pointer" : "";
    if (!o) { el.hidden = true; return; }
    const mates = o.q ? geoPar.geo.filter(p => p.q && Math.abs(p.px - o.px) < 0.5 && Math.abs(p.py - o.py) < 0.5).map(p => p.q) : [];
    const head = o.q ? mates.map(q => `<b>${esc(nomPoint(q))}</b>`).join("<br>") : `<b>${tr("tk_tip_exact")}</b>`;
    el.innerHTML = head + `<div>${tr("tk_k_" + st.px)}<span class="v">${fmt(o.q ? o.q.x : o.x)}</span></div>` +
      `<div>${tr("tk_k_" + st.py)}<span class="v">${fmt(o.q ? o.q.y : o.y)}</span></div>` + (o.q ? `<div class="muted">${tr("tk_tip_click")}</div>` : "");
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, tw = el.offsetWidth;
    el.style.left = (o.px + 14 + tw > bw ? Math.max(0, o.px - 14 - tw) : o.px + 14) + "px";
    el.style.top = Math.max(0, o.py - 12) + "px";
  }
  /** Choisir une politique depuis la vue Pareto (point ou ligne du tableau) */
  function choisirPoint(q) {
    st.pol = q.famille || q.id;
    if (q.famille === "h_edf") st.beta = q.param; else if (q.famille) st.alpha = q.param;
    save(); calcule(); renderReglages(); renderResultats(); drawPareto();
  }
  /** Prix de l'équité : PoF(U) en escalier, points testés (pointillés) et, si l'option exacte est prête, ordonnancements exacts */
  function dessinePof() {
    const cv = $("c-tkpof"), [g, W, H] = setup(cv), font = Charts.css("--font"), pts = points();
    const tst = pts.length ? T.prixEquite(pts) : null, ex = X && X.res && X.res.front.length ? T.prixEquite(X.res.front) : null;
    const L = 50, R = 14, T0 = 12, B = 40, pw = W - L - R, ph = H - T0 - B;
    const nd = pts.length && !tst;
    $("tkpofnote").innerHTML = nd ? tr("tk_pof_nd", { k: tr("tk_k_" + st.px) }) : tr("tk_pof_note", { x: tr("tk_k_" + st.px), y: tr("tk_k_" + st.py) });
    if (pw < 40 || ph < 40 || (!tst && !ex)) return;
    const S = [tst, ex].filter(Boolean);
    // U de 0 au premier seuil où PoF vaut 1 (au-delà, PoF reste 1 : la politique la plus efficace est atteinte), un peu plus
    let u0 = Infinity, u1 = -Infinity, p1 = 1;
    for (const s of S) {
      for (const m of s.marches) { u0 = Math.min(u0, m.U); p1 = Math.max(p1, m.pof); }
      const un = s.marches.find(m => m.pof <= 1 + 1e-12);
      u1 = Math.max(u1, un ? un.U : s.marches[s.marches.length - 1].U);
    }
    if (!(u1 > u0)) u1 = u0 + Math.max(1, 0.1 * Math.abs(u0));
    const ax = axe(u0, u1 + 0.3 * (u1 - u0), Math.max(3, Math.floor(pw / 80)));
    const pmax = p1 > 1 ? 1 + (p1 - 1) * 1.12 : 1.1, ys = niceStep(pmax - 1, Math.max(2, Math.floor(ph / 40)));
    const pmin = 1 - 0.06 * (pmax - 1), Xf = v => L + (v - ax.lo) / (ax.hi - ax.lo) * pw, Y = v => T0 + (1 - (v - pmin) / (pmax - pmin)) * ph;
    g.lineWidth = 1; g.font = `11px ${font}`; g.textAlign = "right"; g.textBaseline = "middle";
    for (let v = 1; v <= pmax + 1e-9; v += ys) {
      g.strokeStyle = Math.abs(v - 1) < 1e-9 ? Charts.css("--line-strong") : Charts.css("--grid");
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(L + pw, Y(v)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(v), L - 6, Y(v));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    for (let v = Math.ceil(ax.lo / ax.step) * ax.step; v <= ax.hi + 1e-9; v += ax.step) { g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(v / ax.step) * ax.step), Xf(v), T0 + ph + 5); }
    g.fillStyle = Charts.css("--fg"); g.textBaseline = "alphabetic";
    rich(g, "U = " + tr("tk_k_" + st.py), L + pw / 2, H - 6, "center", 11, "600 ");
    g.save(); g.beginPath(); g.rect(L, T0 - 2, pw, ph + 4); g.clip();
    const trace = (s, col, dash, wd) => {
      g.strokeStyle = col; g.lineWidth = wd; g.setLineDash(dash); g.beginPath();
      s.marches.forEach((m, k) => { const xa = Xf(m.U), xb = k + 1 < s.marches.length ? Xf(s.marches[k + 1].U) : L + pw; k ? g.lineTo(xa, Y(m.pof)) : g.moveTo(xa, Y(m.pof)); g.lineTo(xb, Y(m.pof)); });
      g.stroke(); g.setLineDash([]);
      g.fillStyle = col; for (const m of s.marches) { g.beginPath(); g.arc(Xf(m.U), Y(m.pof), 2.5, 0, 7); g.fill(); }
    };
    if (ex) trace(ex, Charts.css("--accent"), [], 2);
    if (tst) trace(tst, Charts.css("--fg"), [5, 4], 1.5);
    g.restore();
    g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.strokeRect(L + 0.5, T0 + 0.5, pw - 1, ph - 1);
  }
  /** Tableau des points : politiques classiques et max-état, et les points hybrides de la frontière */
  function renderPoints() {
    const pts = points(), F = new Set(T.frontiere(pts).map(q => q.id)), sel = idActuel();
    if (!pts.length) { $("tkpts").innerHTML = ""; return; }
    const rows = pts.filter(q => !q.famille || F.has(q.id)).sort((a, b) => a.x - b.x || a.y - b.y);
    $("tkpts").innerHTML = `<thead><tr><th>${tr("tk_col_pol")}</th><th>${tr("tk_k_" + st.px)}</th><th>${tr("tk_k_" + st.py)}</th><th title="${esc(tr("tk_col_front_t"))}">${tr("tk_col_front")}</th></tr></thead><tbody>` +
      rows.map(q => `<tr data-id="${esc(q.id)}" class="${q.id === sel ? "sel" : ""}" tabindex="0"><td>${esc(nomPoint(q))}</td><td class="num">${fmt(q.x)}</td><td class="num">${fmt(q.y)}</td><td class="c">${F.has(q.id) ? "●" : ""}</td></tr>`).join("") + "</tbody>";
    $("tkpts").querySelectorAll("tr[data-id]").forEach(r => {
      const q = pts.find(p => p.id === r.dataset.id), pick = () => choisirPoint(q);
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }
  function renderLegende() {
    const it = [`<span><i class="dot"></i>${tr("tk_leg_classiques")}</span>`, `<span><i class="sq"></i>${court("maxetat")}</span>`,
      ...T.HYBRIDES.map(f => `<span><i style="background:var(${FAM_COL[f]})"></i>${esc(nomPol(f))}</span>`),
      `<span><i class="dash"></i>${tr("tk_leg_front")}</span>`];
    if (X && X.res) it.push(`<span><i style="background:var(--accent)"></i>${tr("tk_leg_exact")}</span>`, `<span><i class="cloud"></i>${tr("tk_leg_cloud")}</span>`);
    $("tkparlegend").innerHTML = it.join("");
  }
  function exportPng() {
    const cv = $("c-tkpar"), dpr = window.devicePixelRatio || 1, head = 34 * dpr, out = document.createElement("canvas");
    out.width = cv.width; out.height = cv.height + head;
    const g = out.getContext("2d");
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, out.width, out.height);
    g.scale(dpr, dpr); g.fillStyle = Charts.css("--fg"); g.textBaseline = "top";
    rich(g, `${tr("tk_par_title")} · ${tr("tk_k_" + st.px)} / ${tr("tk_k_" + st.py)} · ${tr("tk_mode_" + st.mode).toLowerCase()}`, 12, 12, "left", 14, "600 ");
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, head);
    out.toBlob(b => download(`taches_pareto_${st.px}_${st.py}_${st.mode}.png`, b), "image/png");
  }

  /* ---------- Mises à jour ---------- */
  function renderResultats() { renderCourbes(); renderEfficacite(); renderEquite(); }
  function renderAll() {
    if (!visible()) return;
    calcule();
    renderInfo(); renderTaches(); renderConstantes(); renderReglages(); renderResultats();
    lancePareto(); lanceExact(); renderStatusPareto(); drawPareto();
  }
  /** Après un changement de l'instance ou d'un réglage de calcul */
  function changed() { save(); renderAll(); }
  function show() { renderAll(); }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    renderPolitiques(); renderGen();
    tex($("tknorm-u"), "u_i"); tex($("tknorm-ulam"), "u_i / \\bar\\lambda_i");
    renderAll();
  }

  function init() {
    load();
    charts.u = new Charts.LineChart($("c-tku"), { fmt, onHover: id => { charts.u.setHover(id); drawCourbes(); } });
    charts.ls = new Charts.LineChart($("c-tkls"), { fmt, onHover: id => { charts.ls.setHover(id); drawCourbes(); } });
    // instance
    $("tktasks").addEventListener("change", editeTache);
    $("tktasks").addEventListener("click", e => { const b = e.target.closest(".tkdel"); if (b) supprimeTache(+b.closest("tr").dataset.j); });
    $("tktasks").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.target.blur(); });
    $("tkadd").addEventListener("click", ajouteTache);
    $("tkgo").addEventListener("click", () => { const g = lisGen(); if (g) genere(g); });
    $("tknext").addEventListener("click", () => { const g = lisGen(); if (g) genere({ ...g, graine: g.graine + 1 }); });
    $("tkgfam").addEventListener("change", () => { $("tkfamhint").innerHTML = tr("tk_famhint_" + $("tkgfam").value); });
    $("tkconst").addEventListener("change", editeConstante);
    $("tkimp").addEventListener("click", () => $("tkfile").click());
    $("tkfile").addEventListener("change", e => { const f = e.target.files[0]; if (f) importe(f); e.target.value = ""; });
    $("tkexp").addEventListener("click", exporte);
    // réglages
    $("tkmode").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.v !== st.mode) { st.mode = b.dataset.v; changed(); } });
    $("tkpol").addEventListener("change", e => { st.pol = e.target.value; changed(); });
    $("tknorm").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.v !== st.norm) { st.norm = b.dataset.v; changed(); } });
    const nombre = (id, key, ok, entier = false) => $(id).addEventListener("change", e => {
      const v = Number(e.target.value);
      if (!Number.isFinite(v) || (entier && !Number.isInteger(v)) || !ok(v)) { e.target.value = st[key]; return; }
      st[key] = v; changed();
    });
    nombre("tkalpha", "alpha", v => v >= 0 && v <= 50);
    nombre("tkbeta", "beta", v => v >= 0 && v <= 1e6);
    nombre("tkseed", "graineAlea", () => true, true);
    nombre("tkp", "p", v => v >= 1 && v <= 100);
    nombre("tkamax", "amax", v => v >= 0 && v <= 50);
    nombre("tkbmax", "bmax", v => v >= 0 && v <= 1e6);
    nombre("tknpts", "npts", v => v >= 2 && v <= 41, true);
    nombre("tkN", "N", v => v >= 2 && v <= 200, true);
    $("tknval").addEventListener("change", e => { st.nval = e.target.value; changed(); });
    $("tknnotion").addEventListener("change", e => { st.nnotion = e.target.value; changed(); });
    $("tkpx").addEventListener("change", e => { st.px = e.target.value; changed(); });
    $("tkpy").addEventListener("change", e => { st.py = e.target.value; changed(); });
    $("tkmulti").addEventListener("change", e => { st.multi = e.target.checked; changed(); });
    $("tkexact").addEventListener("change", e => { st.exact = e.target.checked; changed(); });
    $("tkzoom").addEventListener("change", e => { st.zoom = e.target.checked; save(); drawPareto(); });
    $("tkagents").addEventListener("click", e => { const b = e.target.closest("button[data-agent]"); if (b) { st.agent = +b.dataset.agent; save(); renderCourbes(); } });
    // vue Pareto : survol et clic
    const cp = $("c-tkpar");
    cp.addEventListener("pointermove", e => { const r = cp.getBoundingClientRect(); hovPar = { x: e.clientX - r.left, y: e.clientY - r.top }; tipPareto(); });
    cp.addEventListener("pointerleave", () => { hovPar = null; tipEl(cp).hidden = true; cp.style.cursor = ""; });
    cp.addEventListener("click", () => { const o = prochePar(); if (o && o.q) choisirPoint(o.q); });
    $("tkpngpar").addEventListener("click", exportPng);
    // redimensionnement et thème
    const ro = new ResizeObserver(() => { if (visible()) { drawCourbes(); drawPareto(); } });
    document.querySelectorAll("#v-tasks .chartbox").forEach(b => ro.observe(b));
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (visible()) { drawCourbes(); drawPareto(); } });
  }

  return { init, show, renderStatic, get state() { return st; }, get instance() { return inst; }, get calc() { return C; },
    get pareto() { return P; }, get exact() { return X; } };
})();
