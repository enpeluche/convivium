/* =============================================================================
   Onglet « Tâches » : une instance d'ordonnancement (m machines parallèles identiques, non préemptives, par liste),
   d'où l'on tire λ_i(t) et σ_i(t) selon le mode, des politiques classiques ou fondées sur l'état, et l'échange
   efficacité / équité (frontière de Pareto, prix de l'équité, énumération exacte des petites instances).
   Calculs : taches.js ; vues sur canvas (histogrammes, tableau virtualisé, Gantt) : taches-vues.js.

   Onglet AUTONOME : sa propre instance et ses propres réglages (localStorage TK_STORE) ; il ne lit ni ne modifie la
   simulation des onglets Simulation, Analyse et Équité, dont le comportement, la sauvegarde et les liens sont inchangés.
   Nombres affichés : Equite.format, le même format que l'onglet Équité.

   Grandes instances : la politique choisie (au-delà de SYNC_MAX tâches) et toute la vue Pareto sont calculées dans un
   Web Worker (construit à partir du code de taches.js, sans fichier à part : la page marche aussi en file://), avec
   une barre de progression ; sans Worker, sur la page, par tranches pour la vue Pareto.

   Chargé avant app.js : il n'utilise les globales d'app.js (state, tr, $, esc, fracStr, download, toast, TEX_MACROS,
   Charts) qu'une fois la page démarrée.
   ============================================================================= */
"use strict";

const TachesUI = (() => {
  const T = Taches, V = TachesVues;
  const TK_STORE = "convivium-simulateur-taches-v2", TK_OLD = "convivium-simulateur-taches-v1";
  const SLICE_MS = 40;                 // calculs sur la page (sans Worker, exact) : par tranches de 40 ms
  const SYNC_MAX = 2000;               // jusqu'à 2 000 tâches, la politique choisie est calculée tout de suite, sur la page
  const NOTION_MAX = 1e8;              // coût estimé (pas de rejeu) au-delà duquel la notion n'est pas calculée
  const NOTION_PARETO = 2e9;           // idem pour toute la vue Pareto (toutes les politiques, toutes les instances)
  const STORE_MAX = 3e6;               // instance sauvegardée telle quelle si son JSON fait au plus ~3 Mo
  /** Concentrations de la loi de Dirichlet proposées par le curseur « parts de travail » (null : toutes égales) */
  const KAPPAS = [null, 100, 50, 20, 10, 5, 3, 2, 1.5, 1, 0.7, 0.5, 0.3, 0.2, 0.1];
  /** Tirets des courbes des agents au-delà de 8 (même teinte, marque différente) */
  const TIRETS = [[], [7, 3], [2, 3], [9, 3, 2, 3], [1, 3], [12, 4], [4, 2, 1, 2], [6, 2, 6, 6]];
  const CHAMPS_NUM = ["n", "m", "N", "charge", "moyenne", "taux", "etendue", "cv", "partLongues", "rapport", "forme", "rafale", "etalement",
    "margeMin", "margeMax", "poidsMax", "graine"];
  const DEF = {
    mode: "constant", pol: "fifo", alpha: 1, beta: 0.5, norm: "u", graineAlea: 1, agent: 0, p: 2,
    nval: "comptage", nnotion: "ef1", px: "sumWF", py: "aireMax", amax: 2, bmax: 1, npts: 9, multi: false, N: 10, exact: false, zoom: false,
    tri: "j", sens: 1, filtre: -1,
    gen: { ...T.GEN_DEF },
  };
  const st = JSON.parse(JSON.stringify(DEF));
  let inst = null;                     // instance affichée ; inst.v : numéro de version (change à chaque nouvelle instance)
  let version = 0;
  let C = null;                        // politique choisie : { key, R, eff, equ, notionTrop, s (une machine : agent servi) }
  let enCours = null;                  // calcul de la politique choisie en cours dans le Worker : { key, job, fait, total }
  let P = null;                        // vue Pareto : { key, pols, nInst, res[k][q], done, total, trop, bornes }
  let X = null;                        // énumération exacte : { key, nb, res, refus, fini }
  let jobC = 0, jobP = 0, jobX = 0, raf = 0, rafPar = 0, hl = -1;
  let geoPar = null, hovPar = null;    // géométrie du nuage de Pareto (survol, clic)
  const charts = {};
  let table = null, gantt = null;

  /** Le seul format des nombres de l'onglet : celui de l'onglet Équité */
  const fmt = v => Equite.format(v, state.lang);
  const pct = v => tr("tk_pct", { v: fmt(100 * v) });
  /** Données entières (nombres de tâches, dates, durées, indices) : écrites telles quelles ; tout le reste passe par fmt */
  const ent = v => (Number.isInteger(v) ? String(v) : fmt(v));
  const visible = () => state.tab === "tasks";
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };
  const tex = (el, s) => { if (window.katex) katex.render(s, el, { throwOnError: false, macros: { ...TEX_MACROS } }); else el.textContent = s; };
  const nomPol = id => tr("tk_pol_" + id);
  const court = id => tr("tk_court_" + id);
  /** Nom d'un point de la vue Pareto : « SPT », ou « SPT-α (α = 0,5) » pour un hybride */
  const nomPoint = q => (q.famille ? `${court(q.famille)} (${q.famille === "h_edf" ? "β" : "α"} = ${fmt(q.param)})` : court(q.id));
  const spec = () => ({ pol: st.pol, alpha: st.alpha, beta: st.beta, norm: st.norm, graineAlea: st.graineAlea });
  const notionDe = () => ({ val: st.nval, notion: st.nnotion });
  const ids = () => T.idsDe(inst);
  const chip = (i, cls = "") => `<span class="chip tkchip${cls}" style="background:${V.fondAgent(i)}">${esc(ids()[i])}</span>`;
  /** Valeur d'un champ texte : virgule ou point décimal, espaces ignorés ; NaN si ce n'est pas un nombre */
  const lis = s => { const t = String(s).trim().replace(/[\s  ]/g, "").replace(",", "."); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN; };
  /** Saisie lue : le nombre, ou le texte tel quel s'il n'en est pas un (le message d'erreur le cite) */
  const saisie = s => { const v = lis(s); return Number.isNaN(v) ? String(s).trim() : v; };
  /** Nombre écrit dans un champ : exact, avec la virgule en français */
  const enTexte = v => (v === null || v === undefined ? "" : state.lang === "en" ? String(v) : String(v).replace(".", ","));

  /* =============================================================================
     Sauvegarde (à part des autres onglets)
     ============================================================================= */
  const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  let jsonCache = { v: -1, s: null };
  /** Ce qu'on garde de l'instance : ses réglages si elle sort du générateur telle quelle, sinon son JSON (s'il n'est pas trop gros) */
  function instSauvee() {
    if (inst.source === "gen" && inst.gen) return { instGen: inst.gen, agents: T.constantes(inst) };
    if (jsonCache.v !== inst.v) jsonCache = { v: inst.v, s: JSON.stringify(T.versJSON(inst)) };
    return jsonCache.s.length <= STORE_MAX ? { inst: jsonCache.s, source: inst.source, fichier: inst.fichier } : {};
  }
  function load() {
    let o = null, ancien = false;
    try { o = JSON.parse(localStorage.getItem(TK_STORE)); } catch (e) { o = null; }
    if (!o) { try { o = JSON.parse(localStorage.getItem(TK_OLD)); ancien = !!o; } catch (e) { o = null; } }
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
      if (["j", "id", "a", "r", "p", "d", "w"].includes(o.tri)) st.tri = o.tri;
      if (o.sens === 1 || o.sens === -1) st.sens = o.sens;
      if (Number.isInteger(o.filtre) && o.filtre >= -1) st.filtre = o.filtre;
      if (o.gen && typeof o.gen === "object") {
        // ancien format : n, charge, famille, graine ; le reste prend les valeurs de la famille ou par défaut
        const g0 = ancien ? { ...(T.NOMS_FAMILLES.includes(o.gen.famille) ? T.appliqueFamille(T.GEN_DEF, o.gen.famille) : T.GEN_DEF), n: o.gen.n, charge: o.gen.charge, graine: o.gen.graine } : o.gen;
        const g = T.normGen(g0); if (g.gen) st.gen = g.gen;
      }
      try {
        if (o.instGen) {
          const g = T.normGen(o.instGen);
          if (g.gen) {
            const I = T.generer(g.gen), K = o.agents;
            if (Array.isArray(K) && K.length === I.n && K.every(a => a && Number.isInteger(a.lam) && Number.isInteger(a.sig) && a.sig > a.lam && Number.isInteger(a.u0) && a.u0 >= 0)) I.agents = K.map(a => ({ lam: a.lam, sig: a.sig, u0: a.u0 }));
            inst = { ...I, source: "gen" };
          }
        } else if (o.inst) {
          const R = T.lireJSON(typeof o.inst === "string" ? JSON.parse(o.inst) : o.inst);
          if (R.inst) inst = { ...R.inst, source: ancien ? "main" : ["fichier", "main", "gen"].includes(o.source) ? o.source : "main", fichier: typeof o.fichier === "string" ? o.fichier : undefined };
        }
      } catch (e) { inst = null; }
    }
    if (!inst) inst = { ...T.generer(st.gen), source: "gen" };
    inst.v = ++version;
  }
  function save() {
    try { localStorage.setItem(TK_STORE, JSON.stringify({ ...st, ...instSauvee() })); } catch (e) { /* stockage indisponible ou plein */ }
  }

  /* =============================================================================
     Calculs dans un Web Worker
     ============================================================================= */
  /** Code du Worker (autonome : il ne voit que Taches et self) */
  function codeTravailleur() {
    self.onmessage = e => {
      const d = e.data;
      try {
        if (d.type === "calcul") {
          const N = d.inst.taches.length;
          const r = Taches.calcul(d.inst, d.spec, d.mode, { ...d.opts, progres: k => self.postMessage({ job: d.job, type: "progres", fait: k, total: N }) });
          self.postMessage({ job: d.job, type: "calcul", r });
        } else if (d.type === "pareto") {
          const nI = d.multi ? d.graines.length : 1, insts = [];
          const instance = q => {
            if (!d.multi) return d.inst;
            const I = Taches.generer({ ...d.gen, graine: d.graines[q] });
            if (I.n === d.agents.length) I.agents = d.agents.map(a => ({ ...a }));   // mêmes constantes que l'instance affichée
            return I;
          };
          for (let q = 0; q < nI; q++) insts.push(instance(q));
          self.postMessage({ job: d.job, type: "bornes", bornes: insts.map(I => Taches.borneCmax(I)) });
          // la notion : refusée d'avance si son calcul serait trop long (estimation sur un ordonnancement FIFO)
          if (d.opts.notion) {
            let cout = 0;
            for (const I of insts) cout += Taches.coutNotion(I, Taches.simuler(I, { pol: "fifo" }, d.mode).T, d.mode, d.opts.notion.val) * d.pols.length;
            if (cout > d.notionMax) { self.postMessage({ job: d.job, type: "trop" }); return; }
          }
          let lot = [], t0 = Date.now();
          for (let q = 0; q < nI; q++) for (let k = 0; k < d.pols.length; k++) {
            lot.push([k, q, Taches.evaluer(insts[q], d.pols[k].spec, d.mode, d.opts)]);
            if (Date.now() - t0 > 80) { self.postMessage({ job: d.job, type: "lot", lot }); lot = []; t0 = Date.now(); }
          }
          self.postMessage({ job: d.job, type: "lot", lot, fin: true });
        }
      } catch (err) { self.postMessage({ job: d.job, type: "erreur", message: String((err && err.message) || err) }); }
    };
  }
  const W = { calcul: null, pareto: null };       // Workers en service (null : pas encore créé ; false : indisponible)
  let workerOk = typeof Worker === "function" && typeof Blob === "function";
  let urlTravailleur = null;
  function travailleur(nom) {
    if (!workerOk) return null;
    if (W[nom]) return W[nom];
    try {
      if (!urlTravailleur) {
        const src = `"use strict";\nconst Model = { mulberry: ${Model.mulberry.toString()} };\n${tachesModule.toString()}\nconst Taches = tachesModule();\n(${codeTravailleur.toString()})();\n`;
        urlTravailleur = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      }
      const w = new Worker(urlTravailleur);
      w.onmessage = e => (nom === "calcul" ? recuCalcul(e.data) : recuPareto(e.data));
      w.onerror = e => { e.preventDefault(); workerOk = false; arrete("calcul"); arrete("pareto"); C = null; enCours = null; P = null; if (visible()) renderAll(); };
      W[nom] = w;
      return w;
    } catch (e) { workerOk = false; return null; }
  }
  /** Arrête un Worker (un nouveau calcul remplace l'ancien : on ne fait pas la queue derrière un calcul périmé) */
  function arrete(nom) { if (W[nom]) { W[nom].terminate(); W[nom] = null; } }

  /* =============================================================================
     Politique choisie
     ============================================================================= */
  const cleCalcul = () => [inst.v, st.mode, JSON.stringify(spec()), st.p, st.nval, st.nnotion].join("|");
  function finCalcul(key, r) {
    C = { key, R: r.R, eff: r.eff, equ: r.equ, notionTrop: r.notionTrop, s: r.R.m === 1 ? T.servis(r.R, inst) : null };
    if (st.agent >= inst.n) st.agent = 0;
    if (charts.u) { charts.u.resetScale(); charts.ls.resetScale(); }
  }
  function calcule() {
    const key = cleCalcul();
    if ((C && C.key === key) || (enCours && enCours.key === key)) return;
    const opts = { p: st.p, notion: notionDe(), notionMax: NOTION_MAX };
    if (enCours) { arrete("calcul"); enCours = null; }       // un calcul périmé ne fait pas attendre le nouveau
    const w = inst.taches.length > SYNC_MAX ? travailleur("calcul") : null;
    if (!w) { finCalcul(key, T.calcul(inst, spec(), st.mode, opts)); return; }   // petite instance (ou pas de Worker) : tout de suite
    const job = ++jobC;
    enCours = { key, job, fait: 0, total: inst.taches.length, instV: inst.v };
    w.postMessage({ type: "calcul", job, inst: brut(inst), spec: spec(), mode: st.mode, opts });
    renderProgresCalcul();
  }
  /** L'instance sans ce qui n'est utile qu'à l'interface (pour l'envoyer au Worker) */
  const brut = I => ({ m: I.m, n: I.n, ids: I.ids, agents: I.agents, taches: I.taches, horizon: I.horizon, graine: I.graine, gen: I.gen });
  function recuCalcul(d) {
    if (!enCours || d.job !== enCours.job) return;
    if (d.type === "progres") { enCours.fait = d.fait; renderProgresCalcul(); return; }
    if (d.type === "erreur") { enCours = null; arrete("calcul"); toast(tr("tk_err_calcul", { m: d.message })); renderProgresCalcul(); return; }
    const key = enCours.key, v = enCours.instV;
    enCours = null;
    renderProgresCalcul();
    if (v !== inst.v) return;
    finCalcul(key, d.r);
    if (visible()) renderResultats();
  }
  function renderProgresCalcul() {
    const el = $("tkcalcprog");
    if (!enCours) { el.hidden = true; return; }
    const f = enCours.total ? enCours.fait / enCours.total : 0;
    el.hidden = false;
    el.setAttribute("aria-valuenow", String(Math.round(100 * f)));
    el.querySelector("i").style.width = (100 * f).toFixed(1) + "%";
    el.querySelector("span").textContent = f >= 1 ? tr("tk_prog_crit") : tr("tk_prog_calc", { k: fmt(enCours.fait), n: fmt(enCours.total) });
  }

  /* =============================================================================
     1. Instance : origine, générateur, résumé, liste des tâches, paramètres des agents, JSON
     ============================================================================= */
  /** Nouvelle instance affichée */
  function nouvelle(I, source, fichier) {
    inst = { ...I, source, fichier };
    inst.v = ++version;
    C = null; enCours = null; arrete("calcul");
    if (st.filtre >= inst.n) st.filtre = -1;
    if (st.agent >= inst.n) st.agent = 0;
    hl = -1; edite = null; $("tkedit").hidden = true;
    save(); renderAll();
  }
  function renderInfo() {
    let h;
    if (inst.source === "gen" && inst.gen) h = tr("tk_src_gen", { f: tr("tk_fam_" + T.familleDe(inst.gen)), g: inst.gen.graine });
    else if (inst.source === "fichier") h = tr("tk_src_fichier", { f: esc(inst.fichier || "?") }) + (Number.isInteger(inst.graine) ? " " + tr("tk_src_graine", { g: inst.graine }) : "");
    else h = tr("tk_src_main");
    if (inst.ancien) h += " · " + tr("tk_src_ancien");
    $("tkinfo").innerHTML = h;
  }

  /* ---------- Générateur ---------- */
  const kappaIdx = k => { if (k === null) return 0; let b = 1; for (let q = 1; q < KAPPAS.length; q++) if (Math.abs(Math.log(KAPPAS[q] / k)) < Math.abs(Math.log(KAPPAS[b] / k))) b = q; return b; };
  function renderGen() {
    const g = st.gen;
    for (const k of CHAMPS_NUM) { const el = $("tkg-" + k); if (document.activeElement !== el || el.getAttribute("aria-invalid") !== "true") { el.value = enTexte(g[k]); el.removeAttribute("aria-invalid"); } }
    $("tkg-famille").value = T.familleDe(g);
    $("tkg-loi").value = g.loi; $("tkg-poids").value = g.poids;
    $("tkg-reference").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === g.reference));
    $("tkg-arrivees").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === g.arrivees));
    document.querySelectorAll("#tkgen [data-ref]").forEach(el => { el.hidden = el.dataset.ref !== g.reference; });
    document.querySelectorAll("#tkgen [data-loi]").forEach(el => { el.hidden = el.dataset.loi !== g.loi; });
    document.querySelectorAll("#tkgen [data-arr]").forEach(el => { el.hidden = el.dataset.arr !== g.arrivees; });
    document.querySelectorAll("#tkgen [data-poids]").forEach(el => { el.hidden = g.poids === "un"; });
    $("tkg-concentration").max = String(KAPPAS.length - 1);
    $("tkg-concentration").value = String(kappaIdx(g.concentration));
    $("tkg-correlation").value = String(g.correlation);
    renderGenInfo();
  }
  /** Textes qui suivent les réglages : CV théorique, valeurs des curseurs, réglages appliqués ou non */
  function renderGenInfo() {
    const g = st.gen, cv = T.cvTheorique(g), mu = T.moyenneDe(g);
    let h = tr("tk_gen_cvth", { cv: cv === Infinity ? "∞" : fmt(cv) });
    if (g.reference === "taux") h += " · " + tr("tk_gen_mu", { mu: fmt(mu) });
    if (g.loi === "uniforme") { const a = Math.max(1, Math.round(mu * (1 - g.etendue))), b = Math.max(a, Math.round(mu * (1 + g.etendue))); h += " · " + tr("tk_gen_ab", { a, b }); }
    if (g.loi === "pareto" && g.forme <= 2) h += " · " + tr("tk_gen_pareto_inf");
    if (g.loi === "bimodale") { const a = mu / (1 - g.partLongues + g.partLongues * g.rapport); h += " · " + tr("tk_gen_bimodale", { a: fmt(a), b: fmt(a * g.rapport) }); }
    $("tkg-cvinfo").innerHTML = h;
    const k = g.concentration;
    $("tkg-concval").textContent = k === null ? tr("tk_gen_conc_egal") : `κ = ${fmt(k)}`;
    $("tkg-corrval").textContent = fmt(g.correlation);
    const applique = inst.source === "gen" && inst.gen && JSON.stringify(inst.gen) === JSON.stringify(g);
    $("tkgenstate").innerHTML = applique ? tr("tk_gen_ajour") : `<span class="warn">${tr("tk_gen_modifie")}</span>`;
    $("tkgo").classList.toggle("tkpulse", !applique);
  }
  /** Libellé d'un champ du générateur (pour les messages) */
  const libChamp = k => plain(tr("tk_gen_lib_" + k));
  /** Message d'un réglage refusé par normGen */
  function msgGen(e) {
    if (e.erreur === "marges") return tr("tk_gen_err_marges");
    if (e.erreur === "moyenne") return tr("tk_gen_err_moyenne", { mu: fmt(T.moyenneDe({ ...st.gen, [e.champ]: e.valeur })) });
    if (e.champ === "poidsMax" && st.gen.poids === "entiers" && !Number.isInteger(e.valeur)) return tr("tk_gen_err_poidsmax");
    if (e.champ === "graine") return tr("tk_gen_err_graine");
    const B = T.BORNES_GEN[e.champ];
    if (!B) return tr("tk_gen_err_champ", { c: esc(e.champ) });
    return tr(B[2] ? "tk_gen_err_entier" : "tk_gen_err_reel", { c: libChamp(e.champ), a: fmt(B[0]), b: fmt(B[1]) });
  }
  function msgGenVoir(html) { const m = $("tkgenmsg"); m.innerHTML = html; m.hidden = !html; }
  /** Un réglage (liste, bouton, curseur) modifié : vérifié avec tous les autres ; refusé avec un message, sinon gardé (pas encore appliqué) */
  function regleGen(champ, v) {
    const r = T.normGen({ ...st.gen, [champ]: v });
    if (r.erreur) { msgGenVoir(msgGen(r)); return false; }
    msgGenVoir("");
    st.gen = r.gen;
    save();
    return true;
  }
  /** Un champ texte du générateur : lu, vérifié avec les autres réglages ; refusé, il reste marqué (aria-invalid) avec un message */
  function essaieChamp(el) {
    const k = el.dataset.champ, v = lis(el.value);
    const err = Number.isNaN(v) ? tr("tk_gen_err_nombre", { c: libChamp(k) }) : (r => (r.erreur ? msgGen(r) : (st.gen = r.gen, null)))(T.normGen({ ...st.gen, [k]: v }));
    if (err) { el.setAttribute("aria-invalid", "true"); msgGenVoir(err); return false; }
    el.removeAttribute("aria-invalid"); msgGenVoir(""); save();
    return true;
  }
  function genere(g) {
    st.gen = g; msgGenVoir("");
    nouvelle(T.generer(g), "gen");
  }
  /** Les champs texte du générateur sont-ils tous valides ? Un champ refusé est relu (un autre réglage a pu changer) ; sinon, message, et rien n'est généré */
  function genValide() {
    for (const el of document.querySelectorAll('#tkgen input[aria-invalid="true"]')) if (!essaieChamp(el)) { el.focus(); return false; }
    $("tkg-famille").value = T.familleDe(st.gen); renderGenInfo();
    return true;
  }

  /* ---------- Résumé : chiffres et petits histogrammes ---------- */
  let resumeCache = { v: -1 };
  function resumeDe() {
    if (resumeCache.v === inst.v) return resumeCache;
    const S = T.resume(inst), L = inst.taches, N = L.length;
    // durées : une barre par valeur si elles sont peu nombreuses, sinon ~30 classes jusqu'au 99e centile et une classe « au-delà »
    const P = Int32Array.from(L, x => x.p).sort();
    const pmin = P[0], pmax = P[N - 1], q99 = P[Math.min(N - 1, Math.floor(0.99 * N))];
    let hp;
    if (pmax - pmin + 1 <= 40) {
      const c = new Array(pmax - pmin + 1).fill(0); for (let k = 0; k < N; k++) c[P[k] - pmin]++;
      hp = c.map((n, k) => ({ n, a: pmin + k, b: pmin + k }));
    } else {
      const haut = pmax > 2 * q99 ? q99 : pmax, w = Math.max(1, Math.ceil((haut - pmin + 1) / 30)), nb = Math.ceil((haut - pmin + 1) / w);
      hp = Array.from({ length: nb }, (_, k) => ({ n: 0, a: pmin + k * w, b: Math.min(haut, pmin + (k + 1) * w - 1) }));
      let au = 0;
      for (let k = 0; k < N; k++) { if (P[k] > haut) au++; else hp[Math.floor((P[k] - pmin) / w)].n++; }
      if (au) hp.push({ n: au, a: haut + 1, b: pmax, au: true });
    }
    // arrivées : ~30 classes sur [0, H)
    const Hc = Math.max(1, Math.ceil(S.H)), wr = Math.max(1, Math.ceil(Hc / 30)), nr = Math.ceil(Hc / wr);
    const hr = Array.from({ length: nr }, (_, k) => ({ n: 0, a: k * wr, b: Math.min(Hc - 1, (k + 1) * wr - 1) }));
    for (const x of L) hr[Math.min(nr - 1, Math.floor(x.r / wr))].n++;
    resumeCache = { v: inst.v, S, hp, hr, pmin, pmax };
    return resumeCache;
  }
  function renderResume() {
    const Z = resumeDe(), S = Z.S, id = ids();
    const vise = S.chargeVisee, ecart = vise ? Math.abs(S.charge - vise) / vise : null;
    const tuile = (k, v, sous = "") => `<div class="tkstat"><dt>${tr(k)}</dt><dd>${v}${sous ? `<small>${sous}</small>` : ""}</dd></div>`;
    const cvth = inst.gen && inst.source !== "main" ? T.cvTheorique(inst.gen) : null;
    $("tkstats").innerHTML =
      tuile("tk_s_N", ent(S.N)) + tuile("tk_s_n", ent(S.n)) + tuile("tk_s_m", ent(S.m)) +
      tuile("tk_s_S", ent(S.S)) +
      tuile("tk_s_H", fmt(S.H), tr(S.hInstance ? (inst.gen ? "tk_s_H_gen" : "tk_s_H_fichier") : "tk_s_H_r")) +
      `<div class="tkstat tkcharge"><dt>${tr("tk_s_charge")}</dt><dd><span><small>${tr("tk_s_vise")}</small>${vise ? fmt(vise) : "—"}</span>` +
        `<span><small>${tr("tk_s_obtenu")}</small>${fmt(S.charge)}</span></dd>` +
        (ecart !== null ? `<dd class="${ecart <= 0.01 ? "ok" : "warn"}">${tr(ecart <= 0.01 ? "tk_s_ecart_ok" : "tk_s_ecart", { e: pct(ecart) })}</dd>` : `<dd class="muted">${tr("tk_s_pas_vise")}</dd>`) + "</div>" +
      tuile("tk_s_cv", fmt(S.cv), cvth !== null ? tr("tk_s_cvth", { v: cvth === Infinity ? "∞" : fmt(cvth) }) : "") +
      tuile("tk_s_p", `${fmt(S.mu)}`, tr("tk_s_pminmax", { a: ent(S.pmin), b: ent(S.pmax) })) +
      tuile("tk_s_taux", fmt(S.taux)) +
      tuile("tk_s_borne", fmt(S.borne), tr("tk_s_borne_d"));
    // histogrammes
    const plage = (a, b) => (a === b ? ent(a) : `${ent(a)}–${ent(b)}`);
    const part = n => pct(n / S.N);
    const derniere = Z.hp[Z.hp.length - 1];
    charts.hp.set({
      fmt: ent, entier: true, barres: Z.hp.map(c => ({ n: c.n, muted: c.au, tip: `<b>${c.au ? tr("tk_h_au", { a: ent(c.a) }) : "p = " + plage(c.a, c.b)}</b><div>${tr("tk_h_taches", { n: ent(c.n), f: part(c.n) })}</div>` })),
      ticks: [{ k: 0, s: ent(Z.hp[0].a) }, { k: Z.hp.length, s: derniere.au ? "> " + ent(derniere.a - 1) : ent(derniere.b) }],
    });
    charts.hr.set({
      fmt: ent, entier: true, barres: Z.hr.map(c => ({ n: c.n, tip: `<b>r = ${plage(c.a, c.b)}</b><div>${tr("tk_h_taches", { n: ent(c.n), f: part(c.n) })}</div>` })),
      ticks: [{ k: 0, s: "0" }, { k: Z.hr.length, s: ent(Math.ceil(S.H)) }],
    });
    charts.ha.set({
      fmt: v => fmt(v) + (state.lang === "en" ? "%" : " %"),
      barres: Array.from({ length: S.n }, (_, i) => ({ n: (100 * S.travail[i]) / S.S, agent: i,
        tip: `<b>${chip(i)} ${esc(id[i])}</b><div>${tr("tk_h_part", { f: pct(S.travail[i] / S.S), n: ent(S.nb[i]), s: ent(S.travail[i]) })}</div>` })),
      ticks: S.n <= 12 ? id.map((s, i) => ({ k: i + 0.5, s })) : [{ k: 0.5, s: id[0] }, { k: S.n - 0.5, s: id[S.n - 1] }],
    });
    $("c-tkhp").setAttribute("aria-label", tr("tk_h_p_aria", { a: ent(S.pmin), b: ent(S.pmax), mu: fmt(S.mu) }));
    $("c-tkhr").setAttribute("aria-label", tr("tk_h_r_aria", { H: fmt(S.H) }));
    $("c-tkha").setAttribute("aria-label", id.map((s, i) => `${s} ${pct(S.travail[i] / S.S)}`).join(", "));
  }

  /* ---------- Liste des tâches : virtualisée, triable, filtrable ; édition d'une tâche ---------- */
  let edite = null;                    // tâche en cours d'édition : indice, ou "nouvelle"
  let vueCache = { cle: "" };
  function indicesVus() {
    const cle = [inst.v, st.tri, st.sens, st.filtre].join("|");
    if (vueCache.cle === cle) return vueCache.idx;
    const L = inst.taches, N = L.length, f = st.filtre;
    let idx = [];
    for (let j = 0; j < N; j++) if (f < 0 || L[j].a === f) idx.push(j);
    idx = Int32Array.from(idx);
    if (st.tri !== "j" || st.sens < 0) {
      const k = st.tri, s = st.sens;
      const cleDe = k === "id" ? (j => L[j].id) : k === "j" ? (j => j) : (j => L[j][k]);
      const cmp = k === "id"
        ? (x, y) => { const a = cleDe(x), b = cleDe(y); return (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === "number" ? -1 : 1) * s || x - y; }
        : (x, y) => (cleDe(x) - cleDe(y)) * s || x - y;
      idx.sort(cmp);
    }
    vueCache = { cle, idx };
    return idx;
  }
  function renderTable() {
    const N = inst.taches.length;
    $("tktabcount").textContent = tr("tk_tab_count", { n: ent(N) });
    if (!$("tkfoldtab").open) return;
    const id = ids();
    const f = $("tkfiltre");
    f.innerHTML = `<option value="-1">${tr("tk_tab_tous")}</option>` + id.map((s, i) => `<option value="${i}">${esc(s)}</option>`).join("");
    f.value = String(st.filtre);
    const idx = indicesVus();
    $("tktabhint").textContent = st.filtre >= 0 ? tr("tk_tab_vues", { k: ent(idx.length), n: ent(N) }) : tr("tk_tab_hint");
    table.set(idx, st.tri, st.sens);
  }
  function cellules(j) {
    const x = inst.taches[j];
    return `<span role="cell" class="num">${j}</span><span role="cell" class="tkid" title="${esc(String(x.id))}">${esc(String(x.id))}</span>` +
      `<span role="cell">${chip(x.a, " small")}</span><span role="cell" class="num">${ent(x.r)}</span><span role="cell" class="num">${ent(x.p)}</span>` +
      `<span role="cell" class="num">${ent(x.d)}</span><span role="cell" class="num">${fmt(x.w)}</span>` +
      `<span role="cell"><button type="button" class="link small" data-edit="${j}" aria-label="${esc(tr("tk_edit_aria", { j }))}">${tr("tk_edit")}</button></span>`;
  }
  function ouvreEditeur(j) {
    edite = j;
    const id = ids(), neuf = j === "nouvelle", L = inst.taches;
    const x = neuf ? { a: Math.max(0, st.filtre), r: L[L.length - 1].r, p: 1, d: L[L.length - 1].r + 1, w: 1 } : L[j];
    $("tkedittitle").innerHTML = neuf ? tr("tk_edit_nouvelle") : tr("tk_edit_titre", { j, id: esc(String(x.id)) });
    $("tke-a").innerHTML = id.map((s, i) => `<option value="${i}">${esc(s)}</option>`).join("");
    $("tke-a").value = String(x.a);
    for (const k of ["r", "p", "d", "w"]) { $("tke-" + k).value = enTexte(x[k]); $("tke-" + k).removeAttribute("aria-invalid"); }
    $("tke-suppr").hidden = neuf;
    $("tkedit").hidden = false;
    $("tke-r").focus();
  }
  function fermeEditeur() { edite = null; $("tkedit").hidden = true; }
  /**
   * Instance modifiée à la main (une tâche, ou une constante) : on repasse par la lecture JSON, qui refuse ce qui est
   * invalide avec un message précis. Une tâche modifiée : l'instance ne sort plus du générateur (ni réglages ni
   * graine) ; l'horizon est gardé s'il dépasse encore toutes les dates d'arrivée, sinon il redevient max r + 1.
   */
  function appliqueJSON(o, source, nomErr) {
    const R = T.lireJSON(o);
    if (R.erreurs) { montreErreurs(R.erreurs, nomErr); return false; }
    $("tkerr").hidden = true;
    const garde = { source, fichier: source === "fichier" ? inst.fichier : undefined };
    const I = R.inst;
    inst = { ...I, ...garde, v: ++version };
    C = null; enCours = null; arrete("calcul");
    if (st.filtre >= inst.n) st.filtre = -1;
    save(); renderAll();
    return true;
  }
  function enregistreTache(e) {
    e.preventDefault();
    if (edite === null) return;
    const o = T.versJSON(inst), id = ids(), x = { agent: id[+$("tke-a").value], r: saisie($("tke-r").value), p: saisie($("tke-p").value), d: saisie($("tke-d").value), w: saisie($("tke-w").value) };
    if (edite === "nouvelle") {
      let k = 0; for (const t of o.jobs) if (typeof t.id === "number" && t.id >= k) k = t.id + 1;
      o.jobs.push({ id: k, ...x });
    } else o.jobs[edite] = { ...o.jobs[edite], ...x };
    sansGenerateur(o);
    const j = edite;
    if (appliqueJSON(o, "main", tr("tk_edit_source"))) { fermeEditeur(); toast(tr(j === "nouvelle" ? "tk_edit_ajoutee" : "tk_edit_ok_toast")); }
  }
  function supprimeTache() {
    if (edite === null || edite === "nouvelle") return;
    const o = T.versJSON(inst);
    o.jobs.splice(edite, 1);
    sansGenerateur(o);
    if (appliqueJSON(o, "main", tr("tk_edit_source"))) { fermeEditeur(); toast(tr("tk_edit_supprimee")); }
  }
  function sansGenerateur(o) {
    delete o.meta;
    if (o.horizon !== undefined) { let rm = -1; for (const t of o.jobs) if (typeof t.r === "number" && t.r > rm) rm = t.r; if (rm >= o.horizon) delete o.horizon; }
  }

  /* ---------- Paramètres des agents (mode constant) ---------- */
  function renderAgents() {
    const K = T.constantes(inst), S = resumeDe().S, on = st.mode === "constant";
    $("tkconstcount").textContent = tr("tk_const_count", { n: inst.n });
    $("tkconsthint").innerHTML = tr(on ? "tk_const_hint" : "tk_const_off");
    if (!$("tkfoldag").open) return;
    $("tkconst").innerHTML = K.map((a, i) => `<tr data-i="${i}"><td>${chip(i)}</td>` +
      `<td><input type="text" inputmode="numeric" data-k="lam" value="${a.lam}" aria-label="λ ${esc(ids()[i])}"></td>` +
      `<td><input type="text" inputmode="numeric" data-k="sig" value="${a.sig}" aria-label="σ ${esc(ids()[i])}"></td>` +
      `<td><input type="text" inputmode="numeric" data-k="u0" value="${a.u0}" aria-label="u(0) ${esc(ids()[i])}"></td>` +
      `<td class="x">${fracStr(a.lam, a.sig)}</td><td class="x">${ent(S.nb[i])}</td><td class="x">${pct(S.travail[i] / S.S)}</td></tr>`).join("");
  }
  const CLE_JSON = { lam: "lambda", sig: "sigma", u0: "u0" };
  function editeConstante(e) {
    const el = e.target, row = el.closest("tr[data-i]"); if (!row || !el.dataset.k) return;
    const o = T.versJSON(inst);
    o.agents[+row.dataset.i][CLE_JSON[el.dataset.k]] = saisie(el.value);
    if (!appliqueJSON(o, inst.source, tr("tk_const_source"))) renderAgents();
  }
  function constantesPourTous() {
    const o = T.versJSON(inst);
    let rien = true;
    for (const k of ["lam", "sig", "u0"]) {
      const s = $("tka-" + k).value.trim(); if (!s) continue;
      rien = false;
      for (const a of o.agents) a[CLE_JSON[k]] = saisie(s);
    }
    if (rien) { toast(tr("tk_const_rien")); return; }
    if (appliqueJSON(o, inst.source, tr("tk_const_source"))) { for (const k of ["lam", "sig", "u0"]) $("tka-" + k).value = ""; toast(tr("tk_const_ok")); }
  }

  /* ---------- JSON : import (bouton, glisser-déposer), export ---------- */
  /** Message d'une erreur de lecture (codes de lireJSON), en HTML */
  function msgErreur(e) {
    const c = `<code>${esc(e.chemin || "")}</code>`, v = e.valeur !== undefined ? `<code>${esc(String(e.valeur))}</code>` : "";
    const vars = { c, v, max: e.max !== undefined ? fmt(e.max) : "", lam: e.lam, r: e.r, j: e.j, g: e.g, attendu: e.attendu !== undefined ? esc(tr("tk_json_type_" + e.attendu)) : "",
      liste: esc(e.liste || ""), raison: e.raison ? tr("tk_json_raison_" + e.raison) : "", m: esc(e.message || "") };
    if (e.code === "gen_incoherent") vars.attendu = e.attendu;
    return tr("tk_json_" + e.code, vars);
  }
  function montreErreurs(E, nom) {
    const el = $("tkerr");
    el.innerHTML = `<button type="button" class="x" aria-label="${esc(tr("tk_fermer"))}">×</button><b>${tr("tk_json_refus", { f: esc(nom), k: E.length })}</b>` +
      `<ul>${E.map(e => `<li>${msgErreur(e)}</li>`).join("")}</ul>` + (E.length >= 25 ? `<p>${tr("tk_json_plus")}</p>` : "") + `<p class="muted">${tr("tk_json_rien")}</p>`;
    el.hidden = false;
    el.scrollIntoView({ block: "nearest" });
  }
  function importe(file) {
    const rd = new FileReader();
    rd.onload = () => {
      let o;
      try { o = JSON.parse(rd.result); } catch (e) { montreErreurs([{ code: "json", message: e.message }], file.name); return; }
      const R = T.lireJSON(o);
      if (R.erreurs) { montreErreurs(R.erreurs, file.name); return; }
      $("tkerr").hidden = true;
      if (R.inst.gen) { st.gen = { ...R.inst.gen }; renderGen(); }
      nouvelle(R.inst, "fichier", file.name);
      toast(tr("tk_imported", { f: file.name }));
    };
    rd.onerror = () => montreErreurs([{ code: "lecture", message: String(rd.error) }], file.name);
    rd.readAsText(file);
  }
  function exporte() {
    const o = T.versJSON(inst), nom = `taches_${inst.n}ag_${T.machinesDe(inst)}m_${inst.taches.length}t${Number.isInteger(inst.graine) ? "_g" + inst.graine : ""}.json`;
    download(nom, new Blob([T.texteJSON(o)], { type: "application/json" }));
  }

  /* =============================================================================
     2. Réglages : mode, politique, paramètres
     ============================================================================= */
  const MODE_TEX = {
    constant: "u_i(t+1) = \\max\\bigl(0,\\; u_i(t) + \\lambda_i - k_i(t)\\,\\sigma_i\\bigr)",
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
    const opts = (L, pre) => L.map(k => `<option value="${k}">${esc(plain(tr(pre + k)))}</option>`).join("");
    $("tkpx").innerHTML = opts(T.EFFICACITE, "tk_o_");
    $("tkpy").innerHTML = opts(T.EQUITE, "tk_o_");
    $("tknval").innerHTML = T.VALS.map(k => `<option value="${k}">${esc(plain(tr("eq_val_" + k)))}</option>`).join("");
    $("tknnotion").innerHTML = T.NOTIONS.map(k => `<option value="${k}">${k.toUpperCase()}</option>`).join("");
    $("tkg-famille").innerHTML = [...T.NOMS_FAMILLES, "personnalisee"].map(k => `<option value="${k}"${k === "personnalisee" ? " disabled" : ""}>${esc(tr("tk_fam_" + k))}</option>`).join("");
    $("tkg-loi").innerHTML = opts(T.LOIS, "tk_loi_");
    $("tkg-poids").innerHTML = opts(T.POIDS, "tk_poids_");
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
    $("tkties").innerHTML = tr(T.machinesDe(inst) > 1 ? "tk_ties_m" : "tk_ties");
  }

  /* =============================================================================
     3. Courbes : état u_i(t) de tous les agents, puis λ_i(t), σ_i(t) (et k_i(t)) de l'agent choisi
     ============================================================================= */
  /**
   * Enveloppe exacte d'une série sur les instants ta … tb, lue sur les morceaux de la trajectoire de l'agent i : sur un
   * morceau, u est monotone et λ, σ, k ne changent qu'au premier ou au dernier instant ; on lit donc chaque morceau en
   * ses deux premiers et ses deux derniers instants. Aucun pic n'est perdu, quelle que soit la durée affichée.
   */
  function enveloppe(R, i, f) {
    const tr0 = R.traj, fin = tr0.off[i + 1] - 1;
    let cur = -1;
    return (ta, tb) => {
      cur = T.morceau(tr0, i, ta, cur);
      let mn = Infinity, mx = -Infinity;
      const vois = t => { const v = f(t); if (v === null || !Number.isFinite(v)) return; if (v < mn) mn = v; if (v > mx) mx = v; };
      for (let k = cur; k <= fin && tr0.t[k] <= tb; k++) {
        const a = Math.max(ta, tr0.t[k]), b = Math.min(tb, k < fin ? tr0.t[k + 1] - 1 : tb);
        vois(a); if (a + 1 <= b) vois(a + 1); if (b - 1 > a + 1) vois(b - 1); if (b > a + 1) vois(b);
      }
      if (mn === Infinity) return null;
      const va = f(ta), vb = f(tb);
      return [va === null ? mn : va, mn, mx, vb === null ? mx : vb];
    };
  }
  function specU() {
    const R = C.R, n = R.n, Tm = R.T, id = ids();
    let entiers = true;
    for (let k = 0; k < R.traj.u.length && entiers; k++) if (!Number.isInteger(R.traj.u[k]) || !Number.isInteger(R.traj.sl[k])) entiers = false;
    return {
      series: Array.from({ length: n }, (_, i) => {
        const lu = T.lecteurU(R, i), f = t => (t >= 0 && t <= Tm ? T.valeurU(R, i, t) : null);
        return { id: "a" + i, color: V.teinte(i), label: id[i], width: i === st.agent ? 2.6 : 1.7, dash: TIRETS[V.marque(i) % TIRETS.length],
          value: t => (t >= 0 && t <= Tm ? lu(t) : null), envelope: enveloppe(R, i, f) };
      }),
      x0: 0, x1: Math.max(1, Tm), tEnd: Math.max(1, Tm), endLabels: n <= 16, integerY: entiers,
      ribbon: C.s ? { served: t => (t < Tm ? C.s[t] : -1), color: V.teinte, name: k => id[k], servedLabel: tr("tip_served") } : null,
    };
  }
  function specLS() {
    const R = C.R, Tm = R.T, i = st.agent, m = R.m, id = ids();
    const lsk = t => (t >= 0 && t < Tm ? T.lamSigK(R, i, t) : null);
    const serie = (key, o) => { const f = t => { const q = lsk(t); return q ? q[key] : null; }; return { ...o, value: f, envelope: enveloppe(R, i, f) }; };
    const S = [serie("lam", { id: "lam", color: V.teinte(i), label: "λ", width: 2 }), serie("sig", { id: "sig", color: Charts.css("--fg"), label: "σ", width: 1.5, dash: [5, 3] })];
    if (m > 1) S.push(serie("k", { id: "k", color: Charts.css("--muted"), label: "k", width: 1.5, dash: [1.5, 3] }));
    return {
      series: S, x0: 0, x1: Math.max(1, Tm), tEnd: Math.max(1, Tm), endLabels: false, integerY: st.mode !== "age" || inst.taches.every(x => Number.isInteger(x.w)),
      ribbon: { served: t => { const q = lsk(t); return q && q.k > 0 ? i : -1; }, color: V.teinte, name: k => id[k], servedLabel: tr("tip_served") },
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
    const i = st.agent, id = ids(), m = C.R.m;
    $("tkutitle").innerHTML = tr("tk_u_title", { mode: tr("tk_mode_" + st.mode).toLowerCase(), pol: esc(nomActuel()) });
    $("tklstitle").innerHTML = tr(m > 1 ? "tk_ls_title_m" : "tk_ls_title", { a: esc(id[i]) });
    // le texte de chaque entrée dans son propre span : l'écart de la boîte flexible ne sépare pas λ, l'indice et (t)
    $("tklslegend").innerHTML = `<span><i style="background:${V.fondAgent(i)}"></i><span>λ<sub>${esc(id[i])}</sub>(t)</span></span><span><i class="dash"></i><span>σ<sub>${esc(id[i])}</sub>(t)</span></span>` +
      (m > 1 ? `<span><i class="dots"></i><span>k<sub>${esc(id[i])}</sub>(t)</span></span>` : "");
    $("tkagents").innerHTML = id.map((s, j) => `<button type="button" class="chip tkchip${j === i ? " on" : ""}" data-agent="${j}" style="background:${V.fondAgent(j)}" ` +
      `aria-pressed="${j === i}" title="${esc(tr("tk_pick", { a: s }))}">${esc(s)}</button>`).join("");
    $("tklsnote").innerHTML = tr("tk_lsnote_" + st.mode) + (m > 1 ? " " + tr("tk_lsnote_k") : "");
    $("tkunote").innerHTML = m > 1 ? tr("tk_unote_m") : ""; $("tkunote").hidden = m === 1;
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
     4. Diagramme de Gantt
     ============================================================================= */
  function tipTache(j) {
    const x = inst.taches[j], R = C.R, F = R.C[j] - x.r, ret = R.C[j] - x.d;
    return `<b>${tr("tk_g_tache", { j, id: esc(String(x.id)) })}</b> ${chip(x.a, " small")}` +
      `<div>${tr("tk_g_machine")}<span class="v">M${R.Mj[j] + 1}</span></div>` +
      `<div>${tr("tk_g_debut")}<span class="v">${ent(R.S[j])} → ${ent(R.C[j])}</span></div>` +
      `<div>r, p, d<span class="v">${ent(x.r)}, ${ent(x.p)}, ${ent(x.d)}</span></div><div>w<span class="v">${fmt(x.w)}</span></div>` +
      `<div>${tr("tk_g_sejour")}<span class="v">${ent(F)}</span></div>` +
      `<div>${tr("tk_g_retard")}<span class="v${ret > 0 ? " minus" : ""}">${ent(Math.max(0, ret))}</span></div>`;
  }
  function renderGantt() {
    const R = C.R, id = ids(), m = R.m;
    $("tkgtitle").innerHTML = tr("tk_gantt_title", { mm: tr(m > 1 ? "tk_machines_n" : "tk_machines_1", { m }), pol: esc(nomActuel()) });
    $("tkgagents").innerHTML = id.map((s, j) => `<button type="button" class="chip tkchip${hl < 0 || j === hl ? " on" : ""}" data-agent="${j}" style="background:${V.fondAgent(j)}" ` +
      `aria-pressed="${j === hl}" title="${esc(tr("tk_gantt_hl", { a: s }))}">${esc(s)}</button>`).join("");
    $("tkganttbox").style.height = Math.max(96, Math.min(480, m * 30 + 34)) + "px";
    gantt.set({ m, T: R.T, S: R.S, C: R.C, Mj: R.Mj, A: T.preparer(inst).A, nom: i => id[i], tip: tipTache });
    gantt.setAgent(hl);
    $("c-tkgantt").setAttribute("aria-label", tr("tk_gantt_aria", { m, N: ent(inst.taches.length), T: ent(R.T) }));
    $("tkgnote").innerHTML = tr(m > 1 ? "tk_gantt_note_m" : "tk_gantt_note_1") + (inst.n > 8 ? " " + tr("tk_gantt_marques") : "");
  }

  /* =============================================================================
     5. Critères de la politique choisie : efficacité (total et par agent), équité ; C_max selon la politique
     ============================================================================= */
  const chips = n => Array.from({ length: n }, (_, i) => `<th>${chip(i, " small")}</th>`).join("");
  function renderEfficacite() {
    const n = inst.n, E = C.eff, m = C.R.m;
    $("tkefftitle").innerHTML = tr("tk_eff_title", { pol: esc(nomActuel()) });
    let h = `<thead><tr><th>${tr("tk_col_crit")}</th><th>${tr("tk_col_total")}</th>${chips(n)}</tr></thead><tbody>`;
    for (const k of T.EFFICACITE) {
      const add = T.ADDITIFS.includes(k);
      const lab = tr("tk_k_" + k) + (k === "cmax" ? ` <span class="muted">(${tr(m > 1 ? "tk_cmax_varie" : "tk_cmax_fixe")})</span>` : "");
      const f = k === "nRetard" ? ent : fmt;   // un décompte de tâches s'écrit en entier ; les autres critères comme dans l'onglet Équité
      h += `<tr><td>${esc(tr("tk_o_" + k))}<div class="fx">${lab}</div></td><td class="num tot">${f(E[k])}</td>` +
        Array.from({ length: n }, (_, i) => `<td class="num">${add ? f(E.par[k][i]) : ""}</td>`).join("") + "</tr>";
    }
    $("tkeff").innerHTML = h + "</tbody>";
  }
  /** Valeurs par agent des critères d'équité (le critère est le maximum sur les agents, sauf l'écart et (Σ wF²)^½) */
  function parAgent() {
    const R = C.R, n = R.n, q = C.equ, o = { frustMax: Array.from(q.umax), aireMax: Array.from(q.aires), lp: Array.from(q.lpA), wfMax: Array.from(q.wf), fMax: Array(n).fill(0) };
    inst.taches.forEach((x, j) => { o.fMax[x.a] = Math.max(o.fMax[x.a], R.C[j] - x.r); });
    if (q.marges) o.notion = Array.from(q.marges.m, v => -v);
    return o;
  }
  function renderEquite() {
    const n = inst.n, q = C.equ, A = parAgent();
    $("tkequtitle").innerHTML = tr("tk_equ_title", { pol: esc(nomActuel()) });
    let h = `<thead><tr><th>${tr("tk_col_crit")}</th><th>${tr("tk_col_valeur")}</th>${chips(n)}</tr></thead><tbody>`;
    for (const k of T.EQUITE) {
      const v = q[k], vals = A[k];
      let lab = tr("tk_k_" + k);
      if (k === "lp") lab += ` <span class="muted">(p = ${fmt(st.p)})</span>`;
      if (k === "notion") lab += ` <span class="muted">(${st.nnotion.toUpperCase()}, ${tr("eq_val_" + st.nval).toLowerCase()})</span>`;
      let pire = -Infinity; if (vals) for (const x of vals) if (x > pire) pire = x;
      h += `<tr><td>${esc(tr("tk_o_" + k))}<div class="fx">${lab}</div></td><td class="num tot">${k === "notion" && C.notionTrop ? `<span class="muted" title="${esc(plain(tr(cleTrop())))}">—</span>` : fmt(v)}</td>` +
        Array.from({ length: n }, (_, i) => `<td class="num${vals && vals[i] === pire && n > 1 ? " worst" : ""}">${vals ? fmt(vals[i]) : ""}</td>`).join("") + "</tr>";
    }
    $("tkequ").innerHTML = h + "</tbody>";
    $("tkreplaynote").innerHTML = (C.notionTrop ? tr(cleTrop()) + " " : "") + tr("tk_replay_" + st.mode) + (C.R.m > 1 ? " " + tr("tk_replay_m") : "");
  }
  /** C_max selon la politique : une machine, le même pour toutes ; plusieurs, un tableau (politiques de la vue Pareto) */
  function renderCmax() {
    const el = $("tkcmax"), m = T.machinesDe(inst);
    if (m === 1) { el.innerHTML = `<p class="hint">${tr("tk_cmax_note")}</p>`; return; }
    const B = T.borneCmax(inst);
    let h = `<span class="label">${tr("tk_cmax_titre", { m })}</span>`;
    const pts = points().filter(q => !q.famille);
    if (!P || !pts.length || P.trop) { el.innerHTML = h + `<p class="hint">${tr(P && P.trop ? "tk_cmax_trop" : "tk_cmax_attente")}</p>`; return; }
    const moy = P.nInst > 1, bm = moy && P.bornes ? P.bornes.reduce((s, x) => s + x, 0) / P.bornes.length : B;
    const L = pts.map(q => ({ q, c: q.cmax })).sort((a, b) => a.c - b.c || a.q.id.localeCompare(b.q.id));
    const lo = L[0].c, hi = L[L.length - 1].c;
    h += `<p class="hint">${tr(lo === hi ? "tk_cmax_egal" : moy ? "tk_cmax_resume_moy" : "tk_cmax_resume", { lo: fmt(lo), plo: esc(court(L[0].q.id)), hi: fmt(hi), phi: esc(court(L[L.length - 1].q.id)), b: fmt(bm), N: P.nInst })}</p>`;
    h += `<div class="tablewrap"><table class="res tkres tkcmaxtab"><thead><tr><th>${tr("tk_col_pol")}</th><th>C<sub>max</sub></th><th>${tr("tk_cmax_ecart")}</th><th></th></tr></thead><tbody>`;
    for (const { q, c } of L) {
      const e = bm > 0 ? c / bm - 1 : 0, w = hi > bm ? (100 * (c - bm)) / (hi - bm) : 0;
      h += `<tr class="${q.id === st.pol ? "sel" : ""}"><td>${esc(court(q.id))}</td><td class="num">${fmt(c)}</td><td class="num">${pct(e)}</td>` +
        `<td class="tkbarcell"><i style="width:${Math.max(0, Math.min(100, w)).toFixed(1)}%"></i></td></tr>`;
    }
    h += `</tbody></table></div><p class="hint">${tr("tk_cmax_borne", { b: fmt(bm) })}</p>`;
    el.innerHTML = h;
  }
  /** Rien à montrer tant que la politique choisie n'est pas calculée (grande instance : calcul dans le Worker) */
  function renderAttente() {
    const msg = `<tbody><tr><td class="muted">${tr("tk_attente")}</td></tr></tbody>`;
    $("tkeff").innerHTML = msg; $("tkequ").innerHTML = msg;
    $("tkefftitle").innerHTML = tr("tk_eff_title", { pol: esc(nomActuel()) });
    $("tkequtitle").innerHTML = tr("tk_equ_title", { pol: esc(nomActuel()) });
    $("tkutitle").innerHTML = tr("tk_u_title", { mode: tr("tk_mode_" + st.mode).toLowerCase(), pol: esc(nomActuel()) });
    for (const id of ["c-tku", "c-tkls", "c-tkgantt"]) { const cv = $(id); cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); }
    $("tkgtitle").innerHTML = tr("tk_gantt_title", { mm: tr(T.machinesDe(inst) > 1 ? "tk_machines_n" : "tk_machines_1", { m: T.machinesDe(inst) }), pol: esc(nomActuel()) });
  }

  /* =============================================================================
     6. Vue Pareto : un point par politique, familles hybrides en courbes, frontière, prix de l'équité, exact
     ============================================================================= */
  const FAM_COL = { h_spt: "--eqs1", h_wspt: "--eqs2", h_edf: "--eqs3" };
  const optsPareto = () => ({ p: st.p, notion: st.py === "notion" ? notionDe() : undefined });
  function clePareto() {
    return JSON.stringify([st.multi ? ["multi", st.gen, st.N, T.constantes(inst)] : inst.v, st.mode, st.amax, st.bmax, st.npts, st.norm,
      st.graineAlea, st.p, st.py === "notion" ? notionDe() : null]);
  }
  function lancePareto() {
    const key = clePareto();
    if (P && P.key === key) return;
    const my = ++jobP;
    const pols = T.politiquesTestees({ alpha: T.grilleDe(st.amax, st.npts), beta: T.grilleDe(st.bmax, st.npts), norm: st.norm, graineAlea: st.graineAlea });
    const nInst = st.multi ? st.N : 1, opts = optsPareto();
    P = { key, job: my, pols, nInst, res: pols.map(() => []), done: 0, total: pols.length * nInst, trop: false, bornes: null, mode: st.mode, multi: st.multi, graine0: st.gen.graine };
    const msg = { type: "pareto", job: my, pols: pols.map(q => ({ spec: q.spec })), mode: st.mode, opts, notionMax: NOTION_PARETO, multi: st.multi };
    if (st.multi) Object.assign(msg, { gen: st.gen, graines: Array.from({ length: st.N }, (_, q) => st.gen.graine + q), agents: T.constantes(inst) });
    else msg.inst = brut(inst);
    arrete("pareto");
    const w = travailleur("pareto");
    if (w) { w.postMessage(msg); return; }
    // sans Worker : sur la page, par tranches
    const insts = st.multi ? msg.graines.map(g => { const I = T.generer({ ...st.gen, graine: g }); if (I.n === msg.agents.length) I.agents = msg.agents.map(a => ({ ...a })); return I; }) : [inst];
    recuPareto({ job: my, type: "bornes", bornes: insts.map(I => T.borneCmax(I)) });
    if (opts.notion) {
      let cout = 0;
      for (const I of insts) cout += T.coutNotion(I, T.simuler(I, { pol: "fifo" }, st.mode).T, st.mode, opts.notion.val) * pols.length;
      if (cout > NOTION_PARETO) { recuPareto({ job: my, type: "trop" }); return; }
    }
    const it = (function* () { for (let q = 0; q < insts.length; q++) for (let k = 0; k < pols.length; k++) yield [k, q, T.evaluer(insts[q], pols[k].spec, st.mode, opts)]; })();
    const tranche = () => {
      if (my !== jobP) return;
      const t0 = performance.now(), lot = [];
      let fin = false;
      while (performance.now() - t0 < SLICE_MS) { const r = it.next(); if (r.done) { fin = true; break; } lot.push(r.value); }
      recuPareto({ job: my, type: "lot", lot, fin });
      if (!fin) setTimeout(tranche, 0);
    };
    setTimeout(tranche, 0);
  }
  function recuPareto(d) {
    if (!P || d.job !== P.job) return;
    if (d.type === "bornes") { P.bornes = d.bornes; return; }
    if (d.type === "trop") { P.trop = true; }
    else if (d.type === "erreur") { P.trop = true; P.erreur = d.message; }
    else if (d.type === "lot") { for (const [k, q, r] of d.lot) { P.res[k][q] = r; P.done++; } P.pts = null; }
    if (visible()) { drawPareto(); renderStatusPareto(); if (T.machinesDe(inst) > 1) renderCmax(); }
  }
  /**
   * Points de la vue Pareto, affichés au fur et à mesure : chaque politique en moyenne sur les mêmes instances (les
   * premières pour lesquelles toutes les politiques sont calculées ; pendant la première, les politiques déjà faites).
   */
  function points() {
    if (!P) return [];
    if (P.pts && P.px === st.px && P.py === st.py) return P.pts;
    let qq = Infinity;
    for (const L of P.res) { let c = 0; while (c < L.length && L[c]) c++; qq = Math.min(qq, c); }
    const out = [];
    P.pols.forEach((q, k) => {
      const L = qq >= 1 ? P.res[k].slice(0, qq) : P.res[k][0] ? [P.res[k][0]] : null;
      if (!L) return;
      const m = T.moyenne(L);
      out.push({ ...q, x: m[st.px], y: m[st.py], cmax: m.cmax });
    });
    P.pts = out; P.px = st.px; P.py = st.py; P.qq = qq;
    return out;
  }
  const cleExact = () => JSON.stringify([inst.v, st.mode, st.px, st.py, st.p, st.py === "notion" ? notionDe() : null]);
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
    const L = [], nb = v => v.toLocaleString(state.lang === "en" ? "en-US" : "fr-FR");
    const prog = $("tkparprog");
    if (P && P.trop) L.push(`<span class="warn">${P.erreur ? tr("tk_err_calcul", { m: esc(P.erreur) }) : tr("tk_par_trop")}</span>`);
    else if (P && P.done < P.total) L.push(P.nInst > 1 ? tr("tk_par_calc_multi", { q: Math.min(P.nInst, Math.floor(P.done / P.pols.length) + 1), N: P.nInst }) : tr("tk_par_calc", { k: P.done, n: P.total }));
    else if (P) L.push(tr("tk_par_n", { k: P.pols.length }));
    if (P && !P.trop && P.done < P.total) {
      const f = P.done / P.total;
      prog.hidden = false; prog.setAttribute("aria-valuenow", String(Math.round(100 * f)));
      prog.querySelector("i").style.width = (100 * f).toFixed(1) + "%"; prog.querySelector("span").textContent = pct(f);
    } else prog.hidden = true;
    if (P && P.multi) L.push(tr("tk_par_multi", { N: P.nInst, a: P.graine0, b: P.graine0 + P.nInst - 1 }) + (P.qq >= 1 && P.qq < P.nInst ? " " + tr("tk_par_multi_partiel", { q: P.qq }) : ""));
    if (X && !X.refus) L.push(X.fini ? tr("tk_exact_fini", { nb: nb(X.nb) }) : tr("tk_exact_calc", { nb: nb(X.nb) }));
    $("tkparstatus").innerHTML = L.join(" · ");
    const msg = $("tkparmsg");
    if (X && X.refus) {
      msg.innerHTML = X.refus === "multi" ? tr("tk_exact_multi") : tr("tk_exact_" + X.refus, { N: inst.taches.length, m: T.machinesDe(inst), max: X.refus === "notion" ? T.LIM.exactNotion : T.LIM.exact });
      msg.hidden = false;
    } else msg.hidden = true;
    $("tkparnote").innerHTML = tr("tk_par_note", { amax: fmt(st.amax), bmax: fmt(st.bmax) }) + (st.exact && X && !X.refus ? " " + tr("tk_par_note_exact") : "") +
      (T.machinesDe(inst) > 1 ? " " + tr("tk_par_note_m") : "");
  }

  /* ---------- Tracés de la vue Pareto (canvas, sans bibliothèque) ---------- */
  function setup(cv) {
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W0 = box.clientWidth, H = box.clientHeight;
    if (cv.width !== Math.round(W0 * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W0 * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W0, H);
    return [g, W0, H];
  }
  const niceStep = V.niceStep;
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
  /** Message « notion non calculée » : ne pas proposer la valuation « comptage » si c'est déjà elle */
  const cleTrop = () => st.nval === "comptage" ? "tk_notion_trop_c" : "tk_notion_trop";
  /** Nombre de graduations qui tiennent sur une largeur w sans que les libellés (formatés par fmt) se chevauchent */
  function nGrad(g, lo, hi, w, ecart = 18) {
    const lw = Math.max(g.measureText(fmt(lo)).width, g.measureText(fmt(hi)).width, g.measureText(fmt((lo + hi) / 2)).width);
    return Math.max(2, Math.floor(w / (lw + ecart)));
  }
  /** Échelle d'un axe : bornes un peu élargies et graduations rondes */
  function axe(lo, hi, n) {
    if (!(hi > lo)) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
    const pad = 0.07 * (hi - lo); lo -= pad; hi += pad;
    return { lo, hi, step: niceStep(hi - lo, n) };
  }
  /** Escalier de la frontière (points par x croissant) : la limite de la région dominée */
  function escalier(g, F, Xf, Y, L, pw, T0) {
    g.beginPath(); g.moveTo(Xf(F[0].x), T0);
    F.forEach((q, k) => { g.lineTo(Xf(q.x), Y(q.y)); g.lineTo(k + 1 < F.length ? Xf(F[k + 1].x) : L + pw, Y(q.y)); });
    g.stroke();
  }
  function drawPareto() {
    if (rafPar || !visible()) return;
    rafPar = requestAnimationFrame(() => { rafPar = 0; dessinePareto(); dessinePof(); renderPoints(); renderLegende(); });
  }
  function dessinePareto() {
    const cv = $("c-tkpar"), [g, W0, H] = setup(cv), pts = points(), ex = X && X.res ? X.res : null, font = Charts.css("--font");
    let L = 64, pw = W0 - L - 18;
    const R = 18, T0 = 14, B = 46, ph = H - T0 - B;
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
    // marge gauche : la plus large graduation de l'axe des ordonnées, plus le titre tourné
    g.lineWidth = 1; g.font = `11px ${font}`;
    const ay = axe(y0, y1, Math.max(3, Math.floor(ph / 50)));
    let lw = 0;
    for (let v = Math.ceil(ay.lo / ay.step) * ay.step; v <= ay.hi + 1e-9; v += ay.step) lw = Math.max(lw, g.measureText(fmt(Math.round(v / ay.step) * ay.step)).width);
    L = Math.max(64, Math.ceil(lw) + 7 + 28); pw = W0 - L - R;
    if (pw < 60) return;
    const ax = axe(x0, x1, Math.min(Math.max(3, Math.floor(pw / 90)), nGrad(g, x0, x1, pw)));
    const Xp = v => L + (v - ax.lo) / (ax.hi - ax.lo) * pw, Y = v => T0 + (1 - (v - ay.lo) / (ay.hi - ay.lo)) * ph;
    // grille
    g.textBaseline = "middle"; g.textAlign = "right";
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
    // borne inférieure de C_max (plusieurs machines, instance affichée) : trait vertical
    if (st.px === "cmax" && P && P.bornes && Number.isFinite(x0)) {
      const b = P.bornes.reduce((s, x) => s + x, 0) / P.bornes.length;
      g.fillStyle = Charts.css("--muted"); g.textBaseline = "top";
      if (b >= ax.lo && b <= ax.hi) {
        g.strokeStyle = Charts.css("--muted"); g.setLineDash([2, 3]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(Xp(b), T0); g.lineTo(Xp(b), T0 + ph); g.stroke(); g.setLineDash([]);
        rich(g, tr("tk_par_borne"), Xp(b) + 4, T0 + 4, "left", 11);
      } else if (b < ax.lo) rich(g, "← " + tr("tk_par_borne") + " : " + fmt(b), L + 4, T0 + 4, "left", 11);   // hors cadre, à gauche des points
      g.textBaseline = "alphabetic";
    }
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
      boites.push(b); g.fillStyle = Charts.css("--fg"); g.textAlign = "left"; g.fillText(e.s, b.x + 2, b.y + 7.5);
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
    save(); renderReglages(); calcule(); renderResultats(); drawPareto();
  }
  /** Prix de l'équité : PoF(U) en escalier, points testés (pointillés) et, si l'option exacte est prête, ordonnancements exacts */
  function dessinePof() {
    const cv = $("c-tkpof"), [g, W0, H] = setup(cv), font = Charts.css("--font"), pts = points();
    const tst = pts.length ? T.prixEquite(pts) : null, ex = X && X.res && X.res.front.length ? T.prixEquite(X.res.front) : null;
    const L = 50, R = 14, T0 = 12, B = 40, pw = W0 - L - R, ph = H - T0 - B;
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
    g.font = `11px ${font}`;
    const ax = axe(u0, u1 + 0.3 * (u1 - u0), Math.min(Math.max(3, Math.floor(pw / 80)), nGrad(g, u0, u1 + 0.3 * (u1 - u0), pw)));
    const pmax = p1 > 1 ? 1 + (p1 - 1) * 1.12 : 1.1, ys = niceStep(pmax - 1, Math.max(2, Math.floor(ph / 40)));
    const pmin = 1 - 0.06 * (pmax - 1), Xf = v => L + (v - ax.lo) / (ax.hi - ax.lo) * pw, Y = v => T0 + (1 - (v - pmin) / (pmax - pmin)) * ph;
    g.lineWidth = 1; g.font = `11px ${font}`; g.textAlign = "right"; g.textBaseline = "middle";
    for (let v = 1; v <= pmax + 1e-9; v += ys) {
      g.strokeStyle = Math.abs(v - 1) < 1e-9 ? Charts.css("--line-strong") : Charts.css("--grid");
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(L + pw, Y(v)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(v), L - 6, Y(v));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    for (let v = Math.ceil(ax.lo / ax.step) * ax.step; v <= ax.hi + 1e-9; v += ax.step) {
      const s = fmt(Math.round(v / ax.step) * ax.step), w = g.measureText(s).width;
      if (Xf(v) + w / 2 > W0 - 1 || Xf(v) - w / 2 < 1) continue;   // libellé qui sortirait du canevas
      g.fillStyle = Charts.css("--muted"); g.fillText(s, Xf(v), T0 + ph + 5);
    }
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
    if (st.px === "cmax" && P && P.bornes) it.push(`<span><i class="dots"></i><span>${tr("tk_par_borne")}</span></span>`);
    $("tkparlegend").innerHTML = it.join("");
  }
  /** Image PNG d'un canvas de l'onglet, avec un titre */
  function exportPng(cv, titre, nom) {
    const dpr = window.devicePixelRatio || 1, head = 34 * dpr, out = document.createElement("canvas");
    out.width = cv.width; out.height = cv.height + head;
    const g = out.getContext("2d");
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, out.width, out.height);
    g.scale(dpr, dpr); g.fillStyle = Charts.css("--fg"); g.textBaseline = "top";
    rich(g, titre, 12, 12, "left", 14, "600 ");
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, head);
    out.toBlob(b => download(nom, b), "image/png");
  }

  /* ---------- Mises à jour ---------- */
  function renderResultats() {
    if (!C) { renderAttente(); return; }
    renderCourbes(); renderGantt(); renderEfficacite(); renderEquite(); renderCmax();
  }
  function renderAll() {
    if (!visible()) return;
    renderInfo(); renderGenInfo(); renderResume(); renderTable(); renderAgents(); renderReglages();
    calcule(); renderProgresCalcul(); renderResultats();
    lancePareto(); lanceExact(); renderStatusPareto(); drawPareto();
  }
  /** Après un changement d'un réglage de calcul */
  function changed() { save(); renderAll(); }
  function show() { renderAll(); requestAnimationFrame(() => { if (visible()) { charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); } }); }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    renderPolitiques(); renderGen();
    tex($("tknorm-u"), "u_i"); tex($("tknorm-ulam"), "u_i / \\bar\\lambda_i");
    if (table) table.setColonnes(colonnes());
    renderAll();
  }
  const colonnes = () => [
    { id: "j", titre: "j", num: true, tri: true }, { id: "id", titre: tr("tk_col_id"), tri: true }, { id: "a", titre: tr("tk_col_agent"), tri: true },
    { id: "r", titre: "r", num: true, tri: true }, { id: "p", titre: "p", num: true, tri: true }, { id: "d", titre: "d", num: true, tri: true },
    { id: "w", titre: "w", num: true, tri: true }, { id: "e", titre: "" },
  ];

  function init() {
    load();
    charts.u = new Charts.LineChart($("c-tku"), { fmt, onHover: id => { charts.u.setHover(id); drawCourbes(); } });
    charts.ls = new Charts.LineChart($("c-tkls"), { fmt, onHover: id => { charts.ls.setHover(id); drawCourbes(); } });
    charts.hp = new V.Histo($("c-tkhp")); charts.hr = new V.Histo($("c-tkhr")); charts.ha = new V.Histo($("c-tkha"));
    gantt = new V.Gantt($("c-tkgantt"), { fmt: ent });
    table = new V.TableVirtuelle($("tktable"), { colonnes: colonnes(), gabarit: "3.6rem minmax(4rem, 8rem) 4.6rem 5rem 4rem 5rem 4rem 4.6rem", cellules,
      onTri: col => { if (col === st.tri) st.sens = -st.sens; else { st.tri = col; st.sens = 1; } save(); renderTable(); } });

    /* instance : générateur */
    const form = $("tkgen");
    form.addEventListener("submit", e => { e.preventDefault(); if (genValide()) genere(st.gen); });
    $("tknext").addEventListener("click", () => { if (!genValide()) return; const g = { ...st.gen, graine: st.gen.graine + 1 }; genere(g); renderGen(); });
    form.addEventListener("input", e => {
      const el = e.target, k = el.dataset.champ; if (!k) return;
      if (el.type === "range") {
        const v = k === "concentration" ? KAPPAS[+el.value] : Math.round(+el.value * 100) / 100;
        if (regleGen(k, v)) { $("tkg-famille").value = T.familleDe(st.gen); renderGenInfo(); }
        return;
      }
      if (el.tagName === "INPUT" && essaieChamp(el)) { $("tkg-famille").value = T.familleDe(st.gen); renderGenInfo(); }
    });
    form.addEventListener("change", e => {
      const el = e.target, k = el.dataset.champ; if (!k || el.tagName !== "SELECT") return;
      if (k === "famille") { st.gen = T.appliqueFamille(st.gen, el.value); save(); msgGenVoir(""); renderGen(); return; }
      if (regleGen(k, el.value)) renderGen();
    });
    form.addEventListener("focusout", e => { const el = e.target; if (el.dataset && el.dataset.champ && el.tagName === "INPUT" && el.type === "text" && el.getAttribute("aria-invalid") !== "true") el.value = enTexte(st.gen[el.dataset.champ]); });
    for (const [id, champ] of [["tkg-reference", "reference"], ["tkg-arrivees", "arrivees"]])
      $(id).addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b && regleGen(champ, b.dataset.v)) renderGen(); });
    /* instance : liste des tâches */
    $("tkfoldtab").addEventListener("toggle", renderTable);
    $("tkfiltre").addEventListener("change", e => { st.filtre = +e.target.value; save(); renderTable(); });
    $("tktable").addEventListener("click", e => { const b = e.target.closest("button[data-edit]"); if (b) ouvreEditeur(+b.dataset.edit); });
    $("tkadd").addEventListener("click", () => ouvreEditeur("nouvelle"));
    $("tkedit").addEventListener("submit", enregistreTache);
    $("tke-annule").addEventListener("click", fermeEditeur);
    $("tke-suppr").addEventListener("click", supprimeTache);
    $("tkedit").addEventListener("keydown", e => { if (e.key === "Escape") fermeEditeur(); });
    /* instance : paramètres des agents */
    $("tkfoldag").addEventListener("toggle", renderAgents);
    $("tkconst").addEventListener("change", editeConstante);
    $("tka-go").addEventListener("click", constantesPourTous);
    /* JSON */
    $("tkimp").addEventListener("click", () => $("tkfile").click());
    $("tkfile").addEventListener("change", e => { const f = e.target.files[0]; if (f) importe(f); e.target.value = ""; });
    $("tkexp").addEventListener("click", exporte);
    $("tkerr").addEventListener("click", e => { if (e.target.closest("button.x")) $("tkerr").hidden = true; });
    const zone = $("v-tasks"), avecFichier = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
    let prof = 0;
    zone.addEventListener("dragenter", e => { if (!avecFichier(e)) return; e.preventDefault(); prof++; $("tkdrop").hidden = false; });
    zone.addEventListener("dragover", e => { if (!avecFichier(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
    zone.addEventListener("dragleave", e => { if (!avecFichier(e)) return; if (--prof <= 0) { prof = 0; $("tkdrop").hidden = true; } });
    zone.addEventListener("drop", e => { if (!avecFichier(e)) return; e.preventDefault(); prof = 0; $("tkdrop").hidden = true; const f = e.dataTransfer.files[0]; if (f) importe(f); });
    /* réglages */
    $("tkmode").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.v !== st.mode) { st.mode = b.dataset.v; changed(); } });
    $("tkpol").addEventListener("change", e => { st.pol = e.target.value; changed(); });
    $("tknorm").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.v !== st.norm) { st.norm = b.dataset.v; changed(); } });
    const nombre = (id, key, ok, entier = false) => $(id).addEventListener("change", e => {
      const v = lis(e.target.value);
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
    $("tkagents").addEventListener("click", e => { const b = e.target.closest("button[data-agent]"); if (b && C) { st.agent = +b.dataset.agent; save(); renderCourbes(); } });
    /* Gantt */
    $("tkgagents").addEventListener("click", e => { const b = e.target.closest("button[data-agent]"); if (b && C) { hl = hl === +b.dataset.agent ? -1 : +b.dataset.agent; renderGantt(); } });
    $("tkgzmoins").addEventListener("click", () => gantt.zoom(1.6));
    $("tkgzplus").addEventListener("click", () => gantt.zoom(1 / 1.6));
    $("tkgz0").addEventListener("click", () => gantt.tout());
    $("tkpnggantt").addEventListener("click", () => exportPng($("c-tkgantt"), plain($("tkgtitle").innerHTML), `taches_gantt_${st.pol}_${T.machinesDe(inst)}m.png`));
    /* vue Pareto : survol et clic */
    const cp = $("c-tkpar");
    cp.addEventListener("pointermove", e => { const r = cp.getBoundingClientRect(); hovPar = { x: e.clientX - r.left, y: e.clientY - r.top }; tipPareto(); });
    cp.addEventListener("pointerleave", () => { hovPar = null; tipEl(cp).hidden = true; cp.style.cursor = ""; });
    cp.addEventListener("click", () => { const o = prochePar(); if (o && o.q) choisirPoint(o.q); });
    $("tkpngpar").addEventListener("click", () => exportPng(cp, `${tr("tk_par_title")} · ${tr("tk_k_" + st.px)} / ${tr("tk_k_" + st.py)} · ${tr("tk_mode_" + st.mode).toLowerCase()}`, `taches_pareto_${st.px}_${st.py}_${st.mode}.png`));
    // redimensionnement et thème
    const ro = new ResizeObserver(() => { if (visible()) { drawCourbes(); drawPareto(); charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); gantt.draw(); table.rendu(true); } });
    document.querySelectorAll("#v-tasks .chartbox, #tktable").forEach(b => ro.observe(b));
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (visible()) { drawCourbes(); drawPareto(); charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); gantt.draw(); } });
  }

  return { init, show, renderStatic, get state() { return st; }, get instance() { return inst; }, get calc() { return C; },
    get occupe() { return !!enCours; }, get pareto() { return P; }, get exact() { return X; }, get worker() { return workerOk; },
    get vue() { return { table, gantt, charts }; } };
})();
