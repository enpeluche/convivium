/* =============================================================================
   Onglet « Tâches » : une instance d'ordonnancement (m machines parallèles identiques, non préemptives, par liste),
   d'où l'on tire λ_i(t) et σ_i(t) selon le mode, des politiques classiques ou fondées sur l'état, et l'échange
   efficacité / équité (frontière de Pareto, prix de l'équité, énumération exacte des petites instances).
   Calculs : taches.js ; petits histogrammes du résumé : taches-vues.js ; géométrie des deux graphiques : taches-graphes.js.

   Onglet AUTONOME : sa propre instance et ses propres réglages (localStorage TK_STORE) ; il ne lit ni ne modifie la
   simulation des onglets Simulation, Analyse et Équité, dont le comportement, la sauvegarde et les liens sont inchangés.
   Nombres affichés : Equite.format, le même format que l'onglet Équité.

   La vue Pareto (toutes les politiques testées) est calculée dans un Web Worker (construit à partir du code de taches.js,
   sans fichier à part : la page marche aussi en file://), avec une barre de progression ; sans Worker, sur la page, par
   tranches.

   Chargé avant app.js : il n'utilise les globales d'app.js (state, tr, $, esc, fracStr, download, toast, TEX_MACROS,
   Charts) qu'une fois la page démarrée.
   ============================================================================= */
"use strict";

const TachesUI = (() => {
  const T = Taches, V = TachesVues, TG = TachesGraphes;
  const TK_STORE = "convivium-simulateur-taches-v2", TK_OLD = "convivium-simulateur-taches-v1";
  const SLICE_MS = 40;                 // calculs sur la page (sans Worker, exact) : par tranches de 40 ms
  const NOTION_PARETO = 2e9;           // coût estimé au-delà duquel la notion n'est pas calculée (toutes les politiques, toutes les instances)
  const STORE_MAX = 3e6;               // instance sauvegardée telle quelle si son JSON fait au plus ~3 Mo
  /** Concentrations de la loi de Dirichlet proposées par le curseur « parts de travail » (null : toutes égales) */
  const KAPPAS = [null, 100, 50, 20, 10, 5, 3, 2, 1.5, 1, 0.7, 0.5, 0.3, 0.2, 0.1];
  const CHAMPS_NUM = ["n", "m", "N", "charge", "moyenne", "taux", "etendue", "cv", "partLongues", "rapport", "forme", "cvLog", "rafale", "etalement",
    "margeMin", "margeMax", "poidsMax", "graine"];
  const DEF = {
    mode: "constant", memoire: "rancuniere", h: 10, parAgent: false, gamma: 2, pol: "fifo", alpha: 1, beta: 0.5, norm: "u", graineAlea: 1, p: 2,
    nval: "comptage", nnotion: "ef1", px: "sumWF", py: "aireMax", amax: 2, bmax: 1, npts: 9, multi: false, N: 10, exact: false,
    gen: { ...T.GEN_DEF },
  };
  const st = JSON.parse(JSON.stringify(DEF));
  let inst = null;                     // instance affichée ; inst.v : numéro de version (change à chaque nouvelle instance)
  let version = 0;
  let P = null;                        // vue Pareto : { key, pols, nInst, res[k][q], done, total, trop, bornes }
  let X = null;                        // énumération exacte : { key, nb, res, refus, fini }
  let jobP = 0, jobX = 0;
  const charts = {};                   // petits histogrammes du résumé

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
  const notionDe = () => ({ val: st.nval, notion: st.nnotion });
  const ids = () => T.idsDe(inst);
  /** Pastille de l'agent i, à sa couleur (infobulle de l'histogramme des agents) */
  const chip = i => `<span class="chip tkchip" style="background:${V.fondAgent(i)}">${esc(ids()[i])}</span>`;
  /** Valeur d'un champ texte : virgule ou point décimal, espaces ignorés ; NaN si ce n'est pas un nombre */
  const lis = s => { const t = String(s).trim().replace(/[\s  ]/g, "").replace(",", "."); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN; };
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
      if (["rancuniere", "demi"].includes(o.memoire)) st.memoire = o.memoire;
      if (num(o.h, Number.MIN_VALUE, T.LIM.h)) st.h = o.h;
      if (typeof o.parAgent === "boolean") st.parAgent = o.parAgent;
      if (num(o.gamma, 0, T.LIM.gamma)) st.gamma = o.gamma;
      if (T.POLITIQUES.includes(o.pol)) st.pol = o.pol;
      if (num(o.alpha, 0, 50)) st.alpha = o.alpha;
      if (num(o.beta, 0, 1e6)) st.beta = o.beta;
      if (["u", "ulam"].includes(o.norm)) st.norm = o.norm;
      if (Number.isInteger(o.graineAlea)) st.graineAlea = o.graineAlea;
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
            if (Array.isArray(K) && K.length === I.n && K.every(a => a && Number.isInteger(a.lam) && Number.isInteger(a.sig) && a.sig > a.lam && Number.isInteger(a.u0) && a.u0 >= 0))
              I.agents = K.map(a => {
                const b = { lam: a.lam, sig: a.sig, u0: a.u0 };
                if (num(a.h, Number.MIN_VALUE, T.LIM.h)) b.h = a.h;
                if (num(a.phi, Number.MIN_VALUE, T.LIM.phi)) b.phi = a.phi;
                return b;
              });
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
        if (d.type === "pareto") {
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
            for (const I of insts) cout += Taches.coutNotion(I, Taches.simuler(I, { pol: "fifo" }, "constant").T, d.mode, d.opts.notion.val) * d.pols.length;   // C_max de FIFO : le même dans tous les modes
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
  const W = { pareto: null };                     // Worker en service (null : pas encore créé)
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
      w.onmessage = e => recuPareto(e.data);
      w.onerror = e => { e.preventDefault(); workerOk = false; arrete("pareto"); P = null; if (visible()) renderAll(); };
      W[nom] = w;
      return w;
    } catch (e) { workerOk = false; return null; }
  }
  /** Arrête un Worker (un nouveau calcul remplace l'ancien : on ne fait pas la queue derrière un calcul périmé) */
  function arrete(nom) { if (W[nom]) { W[nom].terminate(); W[nom] = null; } }

  /* =============================================================================
     1. Instance : origine, générateur, résumé, JSON
     ============================================================================= */
  /** L'instance sans ce qui n'est utile qu'à l'interface (pour l'envoyer au Worker) */
  const brut = I => ({ m: I.m, n: I.n, ids: I.ids, agents: I.agents, taches: I.taches, horizon: I.horizon, graine: I.graine, gen: I.gen });
  /** Nouvelle instance affichée */
  function nouvelle(I, source, fichier) {
    inst = { ...I, source, fichier };
    inst.v = ++version;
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
    $("tkg-echeances").checked = g.echeances;
    document.querySelectorAll("#tkgen [data-ech]").forEach(el => { el.hidden = !g.echeances; });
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
  /** Réglage du mode pour le moteur (regle() de taches.js) : mode, mémoire, γ */
  const regleUI = () => ({ mode: st.mode, demiVie: st.memoire === "demi" ? st.h : null, parAgent: st.memoire === "demi" && st.parAgent, gamma: st.gamma });
  /** Formule du mode ; avec la mémoire : δ_i dans la récurrence, ou les contributions c_j des modes par tâche */
  function texMode(mode, mem) {
    const u = mem ? "\\delta_i\\,u_i(t)" : "u_i(t)", J = "\\sum_{j \\in J_i(t)}";
    const deux = l => `\\begin{array}{c}u_i(t+1) = \\max\\bigl(0,\\; ${u} + \\lambda_i(t) - k_i(t)\\bigr)\\\\ ${l}\\end{array}`;
    const parTache = d => `\\begin{array}{c}u_i(t) = ${J} c_j(t)\\\\ c_j(t+1) = \\delta_i\\,c_j(t) + ${d}\\end{array}`;
    switch (mode) {
      case "constant": return `u_i(t+1) = \\max\\bigl(0,\\; ${u} + \\lambda_i - k_i(t)\\,\\sigma_i\\bigr)`;
      case "age": return mem ? parTache("w_j") : `u_i(t) = ${J} w_j\\,(t - r_j)`;
      case "puissance": return mem ? parTache("w_j\\bigl((a+1)^{\\gamma} - a^{\\gamma}\\bigr),\\ a = t - r_j") : `u_i(t) = ${J} w_j\\,(t - r_j)^{\\gamma}`;
      case "etirement": return mem ? parTache("1 / p_j") : `u_i(t) = ${J} \\frac{t - r_j}{p_j}`;
      case "echeance": return mem ? parTache("w_j\\,[\\,t \\ge d_j\\,]") : `u_i(t) = ${J} w_j\\,(t - d_j)^{+}`;
      case "travail": return mem ? `u_i(t+1) = \\max\\bigl(0,\\; ${u} + \\textstyle\\sum_{r_j = t} p_j - k_i(t)\\bigr)` : "u_i(t) = \\sum_{j \\in J_i(t),\\; r_j < t} \\mathrm{reste}_j(t)";
      case "partdue": return deux(`\\lambda_i(t) = ${T.machinesDe(inst) > 1 ? "o(t)\\," : ""}\\varphi_i\\,[\\,J_i(t) \\neq \\varnothing\\,] \\,/\\, \\textstyle\\sum_{k :\\, J_k(t) \\neq \\varnothing} \\varphi_k`);
      default: return deux(`\\lambda_i(t) = [\\,\\text{${tr("tk_tex_bouchons")}}\\,]`);
    }
  }
  const POL_TEX = {
    fifo: "\\min\\; r_j", spt: "\\min\\; p_j", lpt: "\\max\\; p_j", wspt: "\\max\\; w_j / p_j", edf: "\\min\\; d_j",
    hrrn: "\\max\\; \\frac{t - r_j + p_j}{p_j}", rr: "\\text{A, B, C, …}", alea: "j \\sim \\mathcal{U}",
    maxetat: "\\max_i\\; u_i(t)", maxetat_ulam: "\\max_i\\; u_i(t) / \\bar\\lambda_i(t)",
    h_spt: "\\max\\; \\frac{(1 + u_{a(j)}(t))^{\\alpha}}{p_j}", h_wspt: "\\max\\; \\frac{(1 + u_{a(j)}(t))^{\\alpha}\\, w_j}{p_j}",
    h_edf: "\\max\\; -d_j + \\beta\\, u_{a(j)}(t)",
  };
  function renderPolitiques() {
    $("tkmode").innerHTML = Object.entries(T.GROUPES_MODES).map(([g, L]) => `<optgroup label="${esc(tr("tk_modeg_" + g))}">` + L.map(k => `<option value="${k}">${esc(tr("tk_mode_" + k))}</option>`).join("") + "</optgroup>").join("");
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
    const mem = st.memoire === "demi";
    $("tkmode").value = st.mode;
    tex($("tkmodetex"), texMode(st.mode, mem));
    $("tkmodef").title = tr("tk_modei_" + st.mode) + (st.mode === "travail" && mem ? " " + tr("tk_modei_travail_mem") : "");
    $("tkgammabox").hidden = st.mode !== "puissance"; $("tkgamma").value = st.gamma;
    $("tkmem").value = st.memoire;
    tex($("tkmemtex"), !mem ? "\\delta = 1" : st.parAgent ? "\\delta_i = 2^{-1/h_i}" : "\\delta = 2^{-1/h}");
    $("tkmemf").title = mem ? tr("tk_memi") : "";
    $("tkhbox").hidden = $("tkparagbox").hidden = !mem; $("tkh").value = st.h; $("tkparag").checked = st.parAgent;
    renderHAgents();
    $("tkpol").value = st.pol;
    tex($("tkpoltex"), POL_TEX[st.pol === "maxetat" && st.norm === "ulam" ? "maxetat_ulam" : st.pol]);
    $("tkalpha").value = st.alpha; $("tkbeta").value = st.beta; $("tkseed").value = st.graineAlea;
    $("tknorm").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === st.norm));
    const vis = { tkalphabox: st.pol === "h_spt" || st.pol === "h_wspt", tkbetabox: st.pol === "h_edf", tknormbox: st.pol === "maxetat", tkseedbox: st.pol === "alea" };
    for (const [id, on] of Object.entries(vis)) $(id).classList.toggle("dim", !on);
    $("tkp").value = st.p; $("tknval").value = st.nval; $("tknnotion").value = st.nnotion;
    $("tkpx").value = st.px; $("tkpy").value = st.py;
    $("tkamax").value = st.amax; $("tkbmax").value = st.bmax; $("tknpts").value = st.npts;
    $("tkmulti").checked = st.multi; $("tkN").value = st.N; $("tkNbox").classList.toggle("dim", !st.multi);
    $("tkexact").checked = st.exact;
    $("tkpbox").hidden = st.py !== "lp"; $("tknvalbox").hidden = $("tknnotionbox").hidden = st.py !== "notion";
  }

  /** Demi-vies par agent (champs facultatifs, vides : la demi-vie h commune) ; elles sont dans l'instance (JSON : agents[].h) */
  function renderHAgents() {
    const box = $("tkhag"), on = st.memoire === "demi" && st.parAgent;
    box.hidden = !on;
    if (!on) return;
    const cle = `${inst.v}|${state.lang}|${st.h}`;
    if (box.dataset.cle === cle) return;
    box.dataset.cle = cle;
    const K = T.constantes(inst);
    box.innerHTML = ids().map((id, i) => `<label class="tkhi"><span>${esc(id)}</span><input type="number" min="0" step="1" data-i="${i}" placeholder="${esc(enTexte(st.h))}"` +
      ` aria-label="${esc(tr("tk_mem_h_agent", { a: id }))}" value="${K[i].h !== undefined ? K[i].h : ""}"></label>`).join("");
  }
  /** Nouvelle demi-vie de l'agent i (vide : celle de tous) : une nouvelle version de l'instance */
  function regleHAgent(el) {
    const i = +el.dataset.i, txt = el.value.trim(), v = lis(txt);
    if (txt !== "" && !(Number.isFinite(v) && v > 0 && v <= T.LIM.h)) { el.setAttribute("aria-invalid", "true"); return; }
    el.removeAttribute("aria-invalid");
    inst.agents = T.constantes(inst).map((a, k) => {
      if (k !== i) return { ...a };
      const b = { ...a }; if (txt === "") delete b.h; else b.h = v;
      return b;
    });
    inst.v = ++version;
    changed();
  }

  /* =============================================================================
     3. Vue Pareto : un point par politique, familles hybrides en courbes, frontière, prix de l'équité, exact
     ============================================================================= */
  const FAM_COL = { h_spt: "--eqs1", h_wspt: "--eqs2", h_edf: "--eqs3" };
  const optsPareto = () => ({ p: st.p, notion: st.py === "notion" ? notionDe() : undefined });
  function clePareto() {
    return JSON.stringify([st.multi ? ["multi", st.gen, st.N, T.constantes(inst)] : inst.v, regleUI(), st.amax, st.bmax, st.npts, st.norm,
      st.graineAlea, st.p, st.py === "notion" ? notionDe() : null]);
  }
  function lancePareto() {
    const key = clePareto();
    if (P && P.key === key) return;
    const my = ++jobP;
    const pols = T.politiquesTestees({ alpha: T.grilleDe(st.amax, st.npts), beta: T.grilleDe(st.bmax, st.npts), norm: st.norm, graineAlea: st.graineAlea });
    const nInst = st.multi ? st.N : 1, opts = optsPareto();
    P = { key, job: my, pols, nInst, res: pols.map(() => []), done: 0, total: pols.length * nInst, trop: false, bornes: null, mode: st.mode, multi: st.multi, graine0: st.gen.graine };
    const msg = { type: "pareto", job: my, pols: pols.map(q => ({ spec: q.spec })), mode: regleUI(), opts, notionMax: NOTION_PARETO, multi: st.multi };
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
      for (const I of insts) cout += T.coutNotion(I, T.simuler(I, { pol: "fifo" }, "constant").T, msg.mode, opts.notion.val) * pols.length;
      if (cout > NOTION_PARETO) { recuPareto({ job: my, type: "trop" }); return; }
    }
    const it = (function* () { for (let q = 0; q < insts.length; q++) for (let k = 0; k < pols.length; k++) yield [k, q, T.evaluer(insts[q], pols[k].spec, msg.mode, opts)]; })();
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
    if (visible()) { drawPareto(); renderStatusPareto(); }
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
  const cleExact = () => JSON.stringify([inst.v, regleUI(), st.px, st.py, st.p, st.py === "notion" ? notionDe() : null]);
  function lanceExact() {
    if (!st.exact) { X = null; ++jobX; return; }
    if (st.multi) { X = { refus: "multi" }; ++jobX; return; }
    const key = cleExact();
    if (X && X.key === key) return;
    const my = ++jobX, refus = T.exactRefus(inst, st.py);
    X = { key, nb: 0, res: null, refus, fini: !!refus };
    if (refus) return;
    const g = T.exact(inst, regleUI(), st.px, st.py, optsPareto());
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
  }

  /* ---------- Tracés de la vue Pareto (canvas, sans bibliothèque) ---------- */
  function setup(cv) {
    const box = cv.parentElement, dpr = window.devicePixelRatio || 1, W0 = box.clientWidth, H = box.clientHeight;
    if (cv.width !== Math.round(W0 * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W0 * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W0, H);
    return [g, W0, H];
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
  /** Nombre de graduations qui tiennent sur une largeur w sans que les libellés (formatés par fmt) se chevauchent */
  function nGrad(g, lo, hi, w, ecart = 18) {
    const lw = Math.max(g.measureText(fmt(lo)).width, g.measureText(fmt(hi)).width, g.measureText(fmt((lo + hi) / 2)).width);
    return Math.max(2, Math.floor(w / (lw + ecart)));
  }
  /** Graduations rondes (pas 1, 2 ou 5 × 10ᵏ) entre lo et hi, environ n */
  function graduations(lo, hi, n) {
    const raw = (hi - lo) / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map(m => m * p).find(s => s >= raw - 1e-12) || 10 * p, out = [];
    for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9 * step; k++) out.push(k * step || 0);
    return out;
  }
  /** Titres courts des axes, horizontaux : la formule pour l'efficacité (Σ wⱼFⱼ), un nom court pour l'équité (frustration max) */
  const titreX = () => tr("tk_k_" + st.px);
  const titreY = () => tr("tk_ax_" + st.py) + (st.py === "lp" ? ` (p = ${fmt(st.p)})` : "");
  const fini = q => Number.isFinite(q.x) && Number.isFinite(q.y);
  const borne = (v, a, b) => Math.min(b, Math.max(a, v));
  /** Points d'un tracé (pixels), tous les ~7 px : obstacles « doux » pour les étiquettes (éviter de couvrir une courbe) */
  function jalons(P, out) {
    for (let k = 1; k < P.length; k++) {
      const [a, b] = [P[k - 1], P[k]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7));
      for (let i = 0; i <= n; i++) out.push({ x: a[0] + (b[0] - a[0]) * i / n - 1.5, y: a[1] + (b[1] - a[1]) * i / n - 1.5, w: 3, h: 3, doux: true });
    }
  }
  /** Sommets (pixels) de l'escalier d'une frontière (x croissant, y décroissant), limité à ses deux extrémités */
  const sommetsEscalier = (F, Xp, Yp) => F.flatMap((q, k) => (k ? [[Xp(q.x), Yp(F[k - 1].y)], [Xp(q.x), Yp(q.y)]] : [[Xp(q.x), Yp(q.y)]]));
  function trace(g, S) { g.beginPath(); S.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  /** Étiquettes placées sans collision (TachesGraphes.placeEtiquettes), sur un fond du panneau (aucun trait ne les traverse) ; renvoie les boîtes */
  function etiquettes(g, E, obstacles, cadre) {
    for (const e of E) { g.font = e.font; e.w = Math.ceil(g.measureText(e.s).width) + 4; e.h = 13; }
    const B = TG.placeEtiquettes(E, obstacles, cadre);
    g.textAlign = "left"; g.textBaseline = "middle";
    B.forEach((b, k) => {
      if (!b) return;
      const e = E[k]; g.font = e.font;
      g.fillStyle = Charts.css("--panel"); g.globalAlpha = 0.9; g.fillRect(b.x, b.y, b.w, b.h); g.globalAlpha = 1;
      g.fillStyle = e.col; g.fillText(e.s, b.x + 2, b.y + b.h / 2 + 0.5);
    });
    return B.map((b, k) => b && { ...b, s: E[k].s }).filter(Boolean);
  }
  /** Le point est-il sur la frontière ? (par ses coordonnées : SPT et WSPT confondus le sont tous les deux) */
  const surFront = (F, q) => F.some(p => TG.egal(p.x, q.x) && TG.egal(p.y, q.y));
  let etqPar = [];                     // étiquettes dessinées (vérification des chevauchements par les tests)

  /* ---------- Les deux graphiques : même repère, même navigation, survol et choix liés ---------- */
  /**
   * Navigation de chaque graphique (« par » : frontière de Pareto, « pof » : prix de l'équité), en unités du graphique :
   * z, la vue choisie (null : la vue initiale), oubliée dès que les points changent (cle) ; geo, ce qui est dessiné ;
   * hov, le pointeur ; drag, le glissement en cours ; bouge : le dernier appui a déplacé la vue (ce n'est pas un clic).
   */
  const NAV = { par: { z: null, cle: null, geo: null, hov: null, drag: null, bouge: false }, pof: { z: null, cle: null, geo: null, hov: null, drag: null, bouge: false } };
  const RAF = { par: 0, pof: 0 };
  /** Politiques survolées (dans l'un des graphiques ou dans le tableau) : mises en évidence partout */
  let lien = null;
  function redessine(k) {
    if (RAF[k] || !visible()) return;
    RAF[k] = requestAnimationFrame(() => { RAF[k] = 0; if (visible()) (k === "par" ? dessinePareto : dessinePof)(); });
  }
  function drawPareto() {
    if (!visible()) return;
    redessine("par"); redessine("pof"); renderPoints();
  }
  /** Les vues sont oubliées quand les points changent : instance, mode, familles, critères, exact */
  const cleVues = () => JSON.stringify([P && P.key, st.px, st.py, X && X.key]);
  /** Résolution de fmt (Equite.format) à la grandeur a : 2 décimales sous 10, 1 sous 100, aucune au-delà */
  const pasFmt = a => (a < 10 ? 0.01 : a < 100 ? 0.1 : 1);
  /** Graduation que fmt écrit exactement (sinon « 15,1 » s'afficherait sous 15,05) */
  const exactFmt = v => { const r = pasFmt(Math.abs(v)); return Math.abs(v / r - Math.round(v / r)) < 1e-6; };
  /** Étendue minimale d'un axe zoomé : 1/1000 du cadre, et deux pas de fmt (au moins deux graduations écrites) */
  const minVue = (v, c) => ({
    x: Math.max((c.x1 - c.x0) / 1000, 2 * pasFmt(Math.max(Math.abs(v.x0), Math.abs(v.x1)))),
    y: Math.max((c.y1 - c.y0) / 1000, 2 * pasFmt(Math.max(Math.abs(v.y0), Math.abs(v.y1)))),
  });
  /** Vue affichée du graphique k : la vue choisie ramenée dans le cadre complet c, sinon la vue initiale ; boutons à jour */
  function vue(k, c, init, cle) {
    const N = NAV[k];
    if (N.cle !== cle) { N.cle = cle; N.z = null; }
    const v = N.z ? TG.borneVue(N.z, c, minVue(N.z, c)) : TG.borneVue(init, c);
    if (N.z) N.z = v;
    $(`tk${k}zmoins`).disabled = $(`tk${k}z0`).disabled = TG.vueComplete(v, c);
    return v;
  }
  function regle(k, v) {
    const G = NAV[k].geo; if (!G) return;
    NAV[k].z = TG.borneVue(v, G.c, minVue(v, G.c));
    redessine(k);
  }
  /** Zoom de facteur f autour d'un point (unités du graphique) ; sans point, autour du centre de la vue */
  function zoom(k, f, a) {
    const G = NAV[k].geo; if (!G) return;
    const v = G.v, ax = a ? a.x : (v.x0 + v.x1) / 2, ay = a ? a.y : (v.y0 + v.y1) / 2;
    NAV[k].z = TG.zoomVue(v, G.c, f, ax, ay, minVue(TG.zoomVue(v, G.c, f, ax, ay), G.c));
    redessine(k);
  }
  /**
   * Repère commun aux deux graphiques : graduations rondes que fmt écrit exactement, grille claire dans les deux sens,
   * axes gauche et bas, titres courts en bout d'axe (ordonnée en haut à gauche, abscisse en bas à droite). La marge
   * gauche se règle aussi sur les graduations du cadre complet c : le tracé ne bouge pas quand on zoome.
   * basY : pas de graduation de l'ordonnée au-dessous (le surcoût n'est jamais négatif). Renvoie le cadre du tracé.
   */
  const MARGES = { T0: 30, B: 26, R: 14 };
  function repere(g, W0, H, c, v, { fx = fmt, fy = fmt, tx, ty, zero = false, basY = -Infinity, ecartX = 18 }) {
    const { T0, B, R } = MARGES, ph = H - T0 - B, font = Charts.css("--font"), css = Charts.css;
    if (W0 < 160 || ph < 70) return null;
    g.font = `11px ${font}`;
    const ng = Math.max(3, Math.floor(ph / 48));
    const gy = graduations(Math.max(basY, v.y0), v.y1, ng).filter(exactFmt);
    const lw = Math.ceil(Math.max(0, ...graduations(Math.max(basY, c.y0), c.y1, ng).concat(gy).map(y => g.measureText(fy(y)).width)));
    const L = lw + 12, pw = W0 - L - R;
    if (pw < 60) return null;
    const Xp = x => L + ((x - v.x0) / (v.x1 - v.x0)) * pw, Yp = y => T0 + (1 - (y - v.y0) / (v.y1 - v.y0)) * ph;
    g.fillStyle = css("--muted"); g.textBaseline = "alphabetic";
    rich(g, ty, Math.max(4, L - 6 - lw), T0 - 14, "left", 11, "600 ");
    g.textBaseline = "top";
    const wx = rich(g, tx, L + pw, T0 + ph + 6, "right", 11, "600 ");
    g.font = `11px ${font}`;
    const gx = graduations(v.x0, v.x1, Math.min(Math.max(3, Math.floor(pw / 90)), nGrad(g, v.x0, v.x1, pw, ecartX))).filter(exactFmt);
    // grille, puis la ligne 0 (référence) et les axes
    g.lineWidth = 1; g.strokeStyle = css("--grid"); g.beginPath();
    for (const x of gx) { const xp = Math.round(Xp(x)) + 0.5; g.moveTo(xp, T0); g.lineTo(xp, T0 + ph); }
    for (const y of gy) { const yp = Math.round(Yp(y)) + 0.5; g.moveTo(L, yp); g.lineTo(L + pw, yp); }
    g.stroke();
    g.strokeStyle = css("--line-strong"); g.beginPath();
    if (zero && v.y0 < 0 && v.y1 > 0) { const yp = Math.round(Yp(0)) + 0.5; g.moveTo(L, yp); g.lineTo(L + pw, yp); }
    g.moveTo(L + 0.5, T0); g.lineTo(L + 0.5, T0 + ph + 0.5); g.lineTo(L + pw, T0 + ph + 0.5);
    g.stroke();
    // graduations : ni en double, ni contre le titre de l'ordonnée, ni sous celui de l'abscisse
    g.fillStyle = css("--muted"); g.textAlign = "right"; g.textBaseline = "middle";
    let prec = null;
    for (const y of gy) { const s = fy(y), yp = Yp(y); if (s !== prec && yp >= T0 + 6) { g.fillText(s, L - 6, yp); prec = s; } }
    g.textAlign = "center"; g.textBaseline = "top"; prec = null;
    for (const x of gx) {
      const s = fx(x), w = g.measureText(s).width, xp = Xp(x);
      if (s === prec || xp + w / 2 > L + pw - wx - 12 || xp - w / 2 < 2) continue;
      g.fillText(s, xp, T0 + ph + 6); prec = s;
    }
    return { L, T0, pw, ph, Xp, Yp };
  }
  /** Rayons des marques, les mêmes dans les deux graphiques */
  const RAYON = { front: 4.2, domine: 3, hyb: 2.8, bord: 2.6 };
  /** Anneaux : la politique choisie (couleur d'accent) et les politiques survolées (trait du texte) */
  function anneaux(g, L, choisi, survole) {
    const css = Charts.css;
    for (const o of L) {
      const r = o.r + 3.5;
      if (survole(o)) { g.strokeStyle = css("--fg"); g.lineWidth = 1.5; g.beginPath(); g.arc(o.px, o.py, r + (choisi(o) ? 3 : 0), 0, 7); g.stroke(); }
      if (choisi(o)) { g.strokeStyle = css("--accent"); g.lineWidth = 2; g.beginPath(); g.arc(o.px, o.py, r, 0, 7); g.stroke(); }
    }
  }
  const lieA = ids => !!lien && ids.some(id => lien.ids.has(id));
  /** Survol d'une politique (ids) ou de rien : mis en évidence dans les deux graphiques et dans le tableau */
  function survole(src, ids) {
    const cle = ids && ids.length ? [...ids].sort().join("|") : "";
    if (cle === (lien ? lien.cle : "")) return;
    lien = cle ? { src, ids: new Set(ids), cle } : null;
    redessine("par"); redessine("pof");
    $("tkpts").querySelectorAll("tr[data-id]").forEach(r => r.classList.toggle("hov", !!lien && lien.ids.has(r.dataset.id)));
  }

  /**
   * Frontière de Pareto : un point par politique, les familles hybrides en courbes, la frontière en escalier (testée, et
   * exacte si elle est calculée). Vue initiale : la frontière et les courbes hybrides, avec 10 % de marge ; cadre complet :
   * tous les points. Les politiques hors de la vue sont posées au bord, avec une flèche.
   */
  function dessinePareto() {
    const N = NAV.par, cv = $("c-tkpar"), [g, W0, H] = setup(cv), font = Charts.css("--font"), css = Charts.css;
    const pts = points().filter(fini), ex = X && X.res ? X.res : null;
    N.geo = null; etqPar = [];
    const F = T.frontiere(pts), exF = ex ? ex.front : [];
    if (!pts.length && !exF.length) {
      g.fillStyle = css("--muted"); g.font = `12px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(P && P.trop ? plain(tr("tk_par_trop")) : tr("tk_par_wait"), W0 / 2, H / 2); return;
    }
    const tous = [...pts, ...exF];
    if (ex && ex.xs.length) {
      let a = Infinity, b = -Infinity, e = Infinity, f = -Infinity;
      for (let k = 0; k < ex.xs.length; k++) { a = Math.min(a, ex.xs[k]); b = Math.max(b, ex.xs[k]); e = Math.min(e, ex.ys[k]); f = Math.max(f, ex.ys[k]); }
      if (a <= b) tous.push({ x: a, y: e }, { x: b, y: f });
    }
    const c = TG.cadrage(tous), init = TG.cadrage([...F, ...exF], pts.filter(q => q.famille));
    if (!c) return;
    const v = vue("par", c, init || c, cleVues());
    const Rp = repere(g, W0, H, c, v, { tx: titreX(), ty: titreY() });
    if (!Rp) return;
    const { L, T0, pw, ph, Xp, Yp } = Rp, cadre = { x: L, y: T0, w: pw, h: ph }, obst = [];
    // « ↙ meilleur », dans le coin inférieur gauche
    g.font = `10.5px ${font}`; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = css("--muted");
    const sm = tr("tk_meilleur"), wm = g.measureText(sm).width;
    g.fillText(sm, L + 5, T0 + ph - 5);
    obst.push({ x: L + 3, y: T0 + ph - 17, w: wm + 4, h: 15 });
    // borne inférieure de C_max (plusieurs machines, instance affichée) : trait vertical pointillé
    if (st.px === "cmax" && P && P.bornes) {
      const b = P.bornes.reduce((s, x) => s + x, 0) / P.bornes.length;
      g.fillStyle = css("--muted"); g.textBaseline = "top";
      if (b >= v.x0 && b <= v.x1) {
        g.strokeStyle = css("--muted"); g.setLineDash([2, 3]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(Xp(b), T0); g.lineTo(Xp(b), T0 + ph); g.stroke(); g.setLineDash([]);
        const w = rich(g, tr("tk_par_borne"), Xp(b) + 4, T0 + 4, "left", 11);
        obst.push({ x: Xp(b), y: T0 + 2, w: w + 6, h: 16 });
      } else if (b < v.x0) {
        const w = rich(g, "← " + tr("tk_par_borne") + " : " + fmt(b), L + 4, T0 + 4, "left", 11);
        obst.push({ x: L + 2, y: T0 + 2, w: w + 6, h: 16 });
      }
    }
    g.save(); g.beginPath(); g.rect(L, T0, pw, ph); g.clip();
    const geo = [], dedans = (px, py) => px >= L - 0.5 && px <= L + pw + 0.5 && py >= T0 - 0.5 && py <= T0 + ph + 0.5;
    // énumération exacte : nuage (un point par demi-pixel occupé) et frontière exacte (trait violet)
    if (ex) {
      g.fillStyle = css("--muted"); g.globalAlpha = 0.3;
      const vus = new Set();
      for (let k = 0; k < ex.xs.length; k++) {
        const px = Math.round(Xp(ex.xs[k]) * 2), py = Math.round(Yp(ex.ys[k]) * 2), id = px * 100003 + py;
        if (px < 2 * L || px > 2 * (L + pw) || py < 2 * T0 || py > 2 * (T0 + ph) || vus.has(id)) continue;
        vus.add(id); g.fillRect(px / 2 - 1, py / 2 - 1, 2, 2);
      }
      g.globalAlpha = 1;
      if (exF.length) {
        const S = sommetsEscalier(exF, Xp, Yp);
        g.strokeStyle = css("--accent"); g.lineWidth = 2; trace(g, S); jalons(S, obst);
        g.fillStyle = css("--accent");
        for (const q of exF) { const px = Xp(q.x), py = Yp(q.y); g.beginPath(); g.arc(px, py, 2.4, 0, 7); g.fill(); if (dedans(px, py)) geo.push({ px, py, exact: q, r: 2.4 }); }
      }
    }
    // frontière des politiques testées : le même trait que l'escalier du prix de l'équité
    if (F.length > 1) {
      const S = sommetsEscalier(F, Xp, Yp);
      g.strokeStyle = css("--fg"); g.globalAlpha = 0.55; g.lineWidth = 1.4; trace(g, S); g.globalAlpha = 1; jalons(S, obst);
    }
    // familles hybrides : une courbe fine par famille (α ou β croissant), petits points de sa couleur
    const fins = [];
    for (const f of T.HYBRIDES) {
      const Q = pts.filter(q => q.famille === f).sort((a, b) => a.param - b.param);
      if (!Q.length) continue;
      const col = css(FAM_COL[f]), S = Q.map(q => [Xp(q.x), Yp(q.y)]);
      g.strokeStyle = col; g.lineWidth = 1.3; g.lineJoin = "round"; trace(g, S); jalons(S, obst);
      S.forEach(([px, py], k) => {
        g.beginPath(); g.arc(px, py, RAYON.hyb, 0, 7); g.fillStyle = col; g.fill(); g.strokeStyle = css("--panel"); g.lineWidth = 1; g.stroke();
        if (dedans(px, py)) geo.push({ px, py, membres: [Q[k]], hyb: true, r: RAYON.hyb });
      });
      fins.push({ f, px: S[S.length - 1][0], py: S[S.length - 1][1] });
    }
    // politiques classiques et max-état : dans la vue (points quasi confondus regroupés), ou posées au bord
    const dans = [], dehors = [];
    for (const q of pts.filter(q => !q.famille)) {
      const h = TG.horsCadre(q, v);
      if (!h) dans.push({ px: Xp(q.x), py: Yp(q.y), q });
      else dehors.push({ px: borne(Xp(q.x), L + 7, L + pw - 7), py: borne(Yp(q.y), T0 + 7, T0 + ph - 7), q, h });
    }
    const sel = idActuel(), choisi = o => !!o.membres && o.membres.some(q => q.id === sel);
    const groupes = TG.regroupe(dans).map(G => ({ ...G, qs: G.membres.map(m => m.q), front: G.membres.some(m => surFront(F, m.q)) }));
    const bords = TG.regroupe(dehors).map(G => ({ ...G, qs: G.membres.map(m => m.q), h: G.membres[0].h }));
    for (const G of [...groupes, ...bords]) G.r = choisi({ membres: G.qs }) ? 9 : G.h ? RAYON.bord : G.front ? RAYON.front : RAYON.domine;   // rayon occupé (anneau compris)
    for (const G of bords) {
      g.beginPath(); g.arc(G.px, G.py, RAYON.bord, 0, 7); g.fillStyle = css("--panel"); g.fill();
      g.fillStyle = css("--muted"); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
      geo.push({ px: G.px, py: G.py, membres: G.qs, bord: G.h, r: RAYON.bord });
      obst.push({ x: G.px - G.r - 1, y: G.py - G.r - 1, w: 2 * G.r + 2, h: 2 * G.r + 2 });
    }
    for (const G of [...groupes.filter(G => !G.front), ...groupes.filter(G => G.front)]) {
      const r = G.front ? RAYON.front : RAYON.domine;
      g.beginPath(); g.arc(G.px, G.py, r, 0, 7);
      // dominée : gris clair opaque (un disque du fond d'abord, pour ne pas laisser voir la courbe dessous)
      if (G.front) { g.fillStyle = css("--fg"); g.fill(); } else { g.fillStyle = css("--panel"); g.fill(); g.fillStyle = css("--muted"); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; }
      g.strokeStyle = css("--panel"); g.lineWidth = 1.2; g.stroke();
      geo.push({ px: G.px, py: G.py, membres: G.qs, r });
      obst.push({ x: G.px - G.r - 1, y: G.py - G.r - 1, w: 2 * G.r + 2, h: 2 * G.r + 2 });
    }
    // anneaux : la politique choisie (une seule marque : la politique classique d'abord), les politiques survolées
    const os = geo.find(o => o.membres && !o.hyb && choisi(o)) || geo.find(o => o.hyb && choisi(o));
    anneaux(g, geo.filter(o => o.membres), o => o === os, o => lieA(o.membres.map(q => q.id)));
    // étiquettes, par priorité : frontière, noms des familles (au bout de leur courbe), dominées, marqueurs de bord
    const noms = G => G.qs.map(q => court(q.id)).join(" · "), E = [];
    for (const G of groupes.filter(G => G.front).sort((a, b) => a.px - b.px)) E.push({ s: noms(G), ax: G.px, ay: G.py, r: G.r, font: `600 11px ${font}`, col: css("--fg") });
    // familles qui finissent au même point (SPT-α et WSPT-α à poids égaux) : un seul nom « SPT-α · WSPT-α »
    // un bout de courbe sous une politique classique : le nom s'écarte du rayon de sa marque (anneau compris)
    const rFin = G => Math.max(RAYON.hyb, ...[...groupes, ...bords].map(H => { const d = Math.hypot(H.px - G.px, H.py - G.py); return d <= H.r + 2 ? H.r + d + 1 : 0; }));
    for (const G of TG.regroupe(fins.filter(e => dedans(e.px, e.py)))) E.push({ s: G.membres.map(e => court(e.f)).join(" · "), ax: G.px, ay: G.py, r: rFin(G), font: `11px ${font}`, col: css("--muted"), prefs: ["e", "ne", "se", "n", "s", "w", "nw", "sw"] });
    for (const G of groupes.filter(G => !G.front)) E.push({ s: noms(G), ax: G.px, ay: G.py, r: G.r, font: `11px ${font}`, col: css("--muted") });
    for (const G of bords) E.push({ s: TG.texteBord(noms(G), G.h.dx, G.h.dy), ax: G.px, ay: G.py, r: G.r, font: `10.5px ${font}`, col: css("--muted"), prefs: TG.positionsBord(G.h.dx, G.h.dy) });
    etqPar = etiquettes(g, E, obst, cadre);
    g.restore();
    N.geo = { L, T0, pw, ph, geo, F, c, v, init: TG.borneVue(init || c, c) };
    if (N.hov && !N.drag) tipPareto();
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
  /** Marque la plus proche du pointeur (10 px au plus) ; les politiques passent avant les points hybrides, puis la frontière exacte */
  function proche(geo, hov) {
    if (!geo || !hov) return null;
    let best = null, bd = 10;
    for (const o of geo) { const d = Math.hypot(o.px - hov.x, o.py - hov.y) - (o.membres ? (o.hyb ? 0.5 : 1) : 0); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function placeTip(cv, el, o) {
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, tw = el.offsetWidth;
    el.style.left = (o.px + 14 + tw > bw ? Math.max(0, o.px - 14 - tw) : o.px + 14) + "px";
    el.style.top = Math.max(0, o.py - 12) + "px";
  }
  /** Points de mêmes coordonnées : un bloc commun dans l'infobulle */
  function blocs(L) {
    const out = [];
    for (const q of L) { const b = out.find(b => TG.egal(b[0].x, q.x) && TG.egal(b[0].y, q.y)); if (b) b.push(q); else out.push([q]); }
    return out;
  }
  /** Curseur : une main qui saisit (on peut glisser), un doigt sur une politique (on peut la choisir) */
  const curseur = (cv, o) => { cv.style.cursor = o && (o.membres || o.p) && !o.exact ? "pointer" : "grab"; };
  /** Infobulle : nom (avec α ou β pour un hybride), les deux critères, sur la frontière ou non */
  function tipPareto() {
    const N = NAV.par, cv = $("c-tkpar"), el = tipEl(cv), o = N.geo ? proche(N.geo.geo, N.hov) : null;
    curseur(cv, o);
    survole("par", o && o.membres ? o.membres.map(q => q.id) : null);
    if (!o) { el.hidden = true; return; }
    const { F } = N.geo;
    const lignes = q => `<div><span>${titreX()}</span><span class="v">${fmt(q.x)}</span></div><div><span>${titreY()}</span><span class="v">${fmt(q.y)}</span></div>`;
    el.innerHTML = o.membres
      ? blocs(o.membres).map(b => `<b>${b.map(q => esc(nomPoint(q))).join(" · ")}</b>${lignes(b[0])}<div class="muted">${tr(surFront(F, b[0]) ? "tk_tip_front" : "tk_tip_domine")}</div>`).join("") +
        `<div class="muted">${tr(o.membres.length > 1 ? "tk_tip_cycle" : "tk_tip_click")}</div>`
      : `<b>${tr("tk_tip_exact")}</b>${lignes(o.exact)}`;
    placeTip(cv, el, o);
  }
  /** Choisir une politique depuis l'un des graphiques ou le tableau */
  function choisirPoint(q) {
    st.pol = q.famille || q.id;
    if (q.famille === "h_edf") st.beta = q.param; else if (q.famille) st.alpha = q.param;
    save(); renderReglages(); drawPareto();
  }
  /** Clic sur une marque : sa politique ; sur un groupe, la suivante de celle déjà choisie */
  function choisirParmi(M) {
    const i = M.findIndex(q => q.id === idActuel());
    choisirPoint(M[(i + 1) % M.length]);
  }
  function cliquePar() {
    const N = NAV.par, o = N.geo ? proche(N.geo.geo, N.hov) : null;
    if (o && o.membres) choisirParmi(o.membres);
  }
  function cliquePof() {
    const N = NAV.pof, o = N.geo ? proche(N.geo.geo, N.hov) : null;
    if (o && !o.exact) choisirParmi(o.p.memes);
  }

  /**
   * Prix de l'équité (présentation seulement : la frontière vient de T.frontiere, le surcoût est PoF − 1).
   * Abscisse : gain d'équité g = (U_réf − U) / U_réf ; ordonnée : surcoût d'efficacité. Même repère, mêmes marques et
   * mêmes couleurs que la frontière de Pareto ; la vue initiale est le cadre complet.
   */
  function dessinePof() {
    const N = NAV.pof, cv = $("c-tkpof"), [g, W0, H] = setup(cv), css = Charts.css;
    const pts = points().filter(fini), F = T.frontiere(pts), vt = F.length ? TG.vuePrix(F, pts) : null;
    let ve = X && X.res && X.res.front.length ? TG.vuePrix(X.res.front) : null;
    if (ve && vt && ve.relatif !== vt.relatif) ve = null;   // gains de natures différentes (relatif, absolu) : pas sur le même axe
    N.geo = null;
    const nd = F.length > 0 && !vt, msg = $("tkpofmsg");
    msg.hidden = !nd; msg.innerHTML = nd ? tr("tk_pof_nd", { k: titreX() }) : "";
    $("tkexactleg").hidden = !(X && X.res && X.res.front.length); $("tkexactleg").innerHTML = `<i></i>${tr("tk_exact_leg")}`;
    const v0 = vt || ve, relatif = !v0 || v0.relatif, S = [vt, ve].filter(Boolean);
    if (!v0) return;
    // en % : gain (s'il est relatif) et surcoût
    const kx = relatif ? 100 : 1, tous = S.flatMap(v => v.pts);
    const gmax = Math.max(...tous.map(p => kx * p.g)), gmin = Math.min(0, ...tous.map(p => kx * p.g)), smax = Math.max(...tous.map(p => 100 * p.s));
    const ph = H - MARGES.T0 - MARGES.B, fx = relatif ? v => tr("tk_pct", { v: fmt(v) }) : fmt, fy = v => tr("tk_pct", { v: fmt(v) });
    if (ph < 70) return;
    const gr = gmax - gmin || (relatif ? 10 : 1), sr = smax || 1, ky = (ph - 44) / sr;   // 22 px sous la ligne 0 %, 22 px au-dessus du plus haut
    const c = { x0: gmin - 0.04 * gr, x1: gmax + 0.06 * gr, y0: -22 / ky, y1: sr + 22 / ky };
    const v = vue("pof", c, c, cleVues());
    const Rp = repere(g, W0, H, c, v, { fx, fy, tx: tr(relatif ? "tk_pof_gain" : "tk_pof_gain_abs"), ty: tr("tk_pof_surcout"), zero: true, basY: 0, ecartX: relatif ? 30 : 18 });
    if (!Rp) return;
    const { L, T0, pw, ph: hh, Xp, Yp } = Rp;
    const geo = [], P2 = p => [Xp(kx * p.g), Yp(100 * p.s)];
    const dedans = (px, py) => px >= L - 0.5 && px <= L + pw + 0.5 && py >= T0 - 0.5 && py <= T0 + hh + 0.5;
    g.save(); g.beginPath(); g.rect(L, T0, pw, hh); g.clip();
    // escaliers : exact (violet), politiques testées (le même trait que la frontière de Pareto)
    if (ve) {
      g.strokeStyle = css("--accent"); g.lineWidth = 2; trace(g, ve.escalier.map(P2));
      g.fillStyle = css("--accent");
      for (const p of ve.pts) {
        const [px, py] = P2(p); g.beginPath(); g.arc(px, py, 2.4, 0, 7); g.fill();
        if (dedans(px, py)) geo.push({ px, py, p, exact: true, r: 2.4 });
      }
    }
    if (vt) {
      g.strokeStyle = css("--fg"); g.globalAlpha = 0.55; g.lineWidth = 1.4; trace(g, vt.escalier.map(P2)); g.globalAlpha = 1;
      // les marques de la frontière de Pareto : une politique classique (noire), sinon le point de sa famille (sa couleur)
      for (const p of vt.pts) {
        const [px, py] = P2(p), cl = p.memes.find(q => !q.famille), r = cl ? RAYON.front : RAYON.hyb;
        g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = cl ? css("--fg") : css(FAM_COL[p.memes[0].famille]); g.fill();
        g.strokeStyle = css("--panel"); g.lineWidth = cl ? 1.2 : 1; g.stroke();
        if (dedans(px, py)) geo.push({ px, py, p, r, ids: p.memes.map(q => q.id) });
      }
    }
    const sel = idActuel();
    anneaux(g, geo.filter(o => o.ids), o => o.ids.includes(sel), o => lieA(o.ids));
    g.restore();
    N.geo = { L, T0, pw, ph: hh, geo, relatif, c, v, init: c };
    if (N.hov && !N.drag) tipPof();
  }
  /** Infobulle du prix de l'équité : politique, efficacité, équité, gain, surcoût */
  function tipPof() {
    const N = NAV.pof, cv = $("c-tkpof"), el = tipEl(cv), o = N.geo ? proche(N.geo.geo, N.hov) : null;
    curseur(cv, o);
    survole("pof", o && o.ids ? o.ids : null);
    if (!o) { el.hidden = true; return; }
    const p = o.p, ligne = (k, v) => `<div><span>${k}</span><span class="v">${v}</span></div>`;
    el.innerHTML = `<b>${o.exact ? tr("tk_tip_exact") : esc(p.memes.map(nomPoint).join(" · "))}</b>` +
      ligne(`${tr("tk_tip_eff")} · ${titreX()}`, fmt(p.q.x)) + ligne(`${tr("tk_tip_equ")} · ${titreY()}`, fmt(p.q.y)) +
      ligne(tr("tk_pof_gain"), N.geo.relatif ? pct(p.g) : fmt(p.g)) + ligne(tr("tk_pof_surcout"), pct(p.s)) +
      (o.exact ? "" : `<div class="muted">${tr(p.memes.length > 1 ? "tk_tip_cycle" : "tk_tip_click")}</div>`);
    placeTip(cv, el, o);
  }
  /**
   * Navigation d'un graphique : molette, zoom autour du pointeur ; glisser, déplacer (au-delà de 3 px : sinon c'est un
   * clic) ; double-clic, la vue initiale ; boutons − et + autour du centre ; « Tout voir », le cadre complet.
   */
  function navigue(k, tip, clic) {
    const N = NAV[k], cv = $("c-tk" + k);
    const versDonnees = (G, x, y) => ({
      x: G.v.x0 + ((borne(x, G.L, G.L + G.pw) - G.L) / G.pw) * (G.v.x1 - G.v.x0),
      y: G.v.y0 + (1 - (borne(y, G.T0, G.T0 + G.ph) - G.T0) / G.ph) * (G.v.y1 - G.v.y0),
    });
    cv.addEventListener("wheel", e => {
      if (!N.geo) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoom(k, Math.exp(Math.sign(e.deltaY) * Math.min(0.5, Math.abs(e.deltaY) / 300)), versDonnees(N.geo, e.clientX - r.left, e.clientY - r.top));
    }, { passive: false });
    cv.addEventListener("pointerdown", e => {
      if (!N.geo || e.button !== 0) return;
      N.drag = { x: e.clientX, y: e.clientY, v: N.geo.v }; N.bouge = false;
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", e => {
      const r = cv.getBoundingClientRect(), d = N.drag, G = N.geo;
      N.hov = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (d && G && (N.bouge || Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 3)) {
        N.bouge = true; cv.style.cursor = "grabbing"; tipEl(cv).hidden = true;
        const dx = -((e.clientX - d.x) / G.pw) * (d.v.x1 - d.v.x0), dy = ((e.clientY - d.y) / G.ph) * (d.v.y1 - d.v.y0);
        regle(k, { x0: d.v.x0 + dx, x1: d.v.x1 + dx, y0: d.v.y0 + dy, y1: d.v.y1 + dy });
        return;
      }
      tip();
    });
    const lache = e => {
      if (!N.drag) return;
      N.drag = null;
      try { cv.releasePointerCapture(e.pointerId); } catch (x) { /* déjà relâché */ }
      tip();
    };
    cv.addEventListener("pointerup", lache);
    cv.addEventListener("pointercancel", lache);
    cv.addEventListener("click", e => { if (!N.bouge && e.detail <= 1) clic(); });   // pas après un glissement, ni au second clic d'un double-clic
    cv.addEventListener("pointerleave", () => { N.hov = null; tipEl(cv).hidden = true; cv.style.cursor = ""; if (lien && lien.src === k) survole(k, null); });
    cv.addEventListener("dblclick", () => { N.z = null; redessine(k); });
    $(`tk${k}zmoins`).addEventListener("click", () => zoom(k, 1.6));
    $(`tk${k}zplus`).addEventListener("click", () => zoom(k, 1 / 1.6));
    $(`tk${k}z0`).addEventListener("click", () => { if (N.geo) { N.z = { ...N.geo.c }; redessine(k); } });
  }
  /** Tableau des points : politiques classiques et max-état, et les points hybrides de la frontière */
  function renderPoints() {
    const pts = points(), F = new Set(T.frontiere(pts).map(q => q.id)), sel = idActuel();
    if (!pts.length) { $("tkpts").innerHTML = ""; return; }
    const rows = pts.filter(q => !q.famille || F.has(q.id)).sort((a, b) => a.x - b.x || a.y - b.y);
    $("tkpts").innerHTML = `<thead><tr><th>${tr("tk_col_pol")}</th><th>${tr("tk_k_" + st.px)}</th><th>${tr("tk_k_" + st.py)}</th><th title="${esc(tr("tk_col_front_t"))}">${tr("tk_col_front")}</th></tr></thead><tbody>` +
      rows.map(q => `<tr data-id="${esc(q.id)}" class="${q.id === sel ? "sel" : ""}${lien && lien.ids.has(q.id) ? " hov" : ""}" tabindex="0"><td>${esc(nomPoint(q))}</td><td class="num">${fmt(q.x)}</td><td class="num">${fmt(q.y)}</td><td class="c">${F.has(q.id) ? "●" : ""}</td></tr>`).join("") + "</tbody>";
    $("tkpts").querySelectorAll("tr[data-id]").forEach(r => {
      const q = pts.find(p => p.id === r.dataset.id), pick = () => choisirPoint(q);
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      r.addEventListener("mouseenter", () => survole("tab", [q.id]));
      r.addEventListener("mouseleave", () => survole("tab", null));
    });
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
  function renderAll() {
    if (!visible()) return;
    renderInfo(); renderGenInfo(); renderResume(); renderReglages();
    lancePareto(); lanceExact(); renderStatusPareto(); drawPareto();
  }
  /** Après un changement d'un réglage de calcul */
  function changed() { save(); renderAll(); }
  function show() { renderAll(); requestAnimationFrame(() => { if (visible()) { charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); } }); }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    renderPolitiques(); renderGen();
    tex($("tknorm-u"), "u_i"); tex($("tknorm-ulam"), "u_i / \\bar\\lambda_i");
    renderAll();
  }

  function init() {
    load();
    charts.hp = new V.Histo($("c-tkhp")); charts.hr = new V.Histo($("c-tkhr")); charts.ha = new V.Histo($("c-tkha"));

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
      if (el.tagName === "INPUT" && el.type !== "checkbox" && essaieChamp(el)) { $("tkg-famille").value = T.familleDe(st.gen); renderGenInfo(); }
    });
    form.addEventListener("change", e => {
      const el = e.target, k = el.dataset.champ;
      if (k && el.type === "checkbox") { if (regleGen(k, el.checked)) renderGen(); return; }
      if (!k || el.tagName !== "SELECT") return;
      if (k === "famille") { st.gen = T.appliqueFamille(st.gen, el.value); save(); msgGenVoir(""); renderGen(); return; }
      if (regleGen(k, el.value)) renderGen();
    });
    form.addEventListener("focusout", e => { const el = e.target; if (el.dataset && el.dataset.champ && el.tagName === "INPUT" && el.type === "text" && el.getAttribute("aria-invalid") !== "true") el.value = enTexte(st.gen[el.dataset.champ]); });
    for (const [id, champ] of [["tkg-reference", "reference"], ["tkg-arrivees", "arrivees"]])
      $(id).addEventListener("click", e => { const b = e.target.closest("button[data-v]"); if (b && regleGen(champ, b.dataset.v)) renderGen(); });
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
    $("tkmode").addEventListener("change", e => { st.mode = e.target.value; changed(); });
    $("tkmem").addEventListener("change", e => { st.memoire = e.target.value; changed(); });
    $("tkparag").addEventListener("change", e => { st.parAgent = e.target.checked; changed(); });
    $("tkhag").addEventListener("change", e => { if (e.target.dataset.i !== undefined) regleHAgent(e.target); });
    $("tkpol").addEventListener("change", e => { st.pol = e.target.value; changed(); });
    $("tknorm").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.dataset.v !== st.norm) { st.norm = b.dataset.v; changed(); } });
    const nombre = (id, key, ok, entier = false) => $(id).addEventListener("change", e => {
      const v = lis(e.target.value);
      if (!Number.isFinite(v) || (entier && !Number.isInteger(v)) || !ok(v)) { e.target.value = st[key]; return; }
      st[key] = v; changed();
    });
    nombre("tkgamma", "gamma", v => v >= 0 && v <= T.LIM.gamma);
    nombre("tkh", "h", v => v > 0 && v <= T.LIM.h);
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
    /* les deux graphiques : survol, clic, zoom, déplacement */
    navigue("par", tipPareto, cliquePar);
    navigue("pof", tipPof, cliquePof);
    const sous = () => `${tr("tk_k_" + st.px)} / ${tr("tk_k_" + st.py)} · ${tr("tk_mode_" + st.mode).toLowerCase()}${st.mode === "puissance" ? ` (γ = ${fmt(st.gamma)})` : ""}` +
      (st.memoire === "demi" ? ` · ${tr("tk_mem_demi").toLowerCase()} ${st.parAgent ? "h_i" : "h = " + fmt(st.h)}` : "");
    $("tkpngpar").addEventListener("click", () => exportPng($("c-tkpar"), `${tr("tk_par_front")} · ${sous()}`, `taches_pareto_${st.px}_${st.py}_${st.mode}.png`));
    $("tkpngpof").addEventListener("click", () => exportPng($("c-tkpof"), `${tr("tk_pof_title")} · ${sous()}`, `taches_prix_equite_${st.px}_${st.py}_${st.mode}.png`));
    // redimensionnement et thème
    const ro = new ResizeObserver(() => { if (visible()) { drawPareto(); charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); } });
    document.querySelectorAll("#v-tasks .chartbox").forEach(b => ro.observe(b));
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (visible()) { drawPareto(); charts.hp.draw(); charts.hr.draw(); charts.ha.draw(); } });
  }

  return { init, show, renderStatic, get state() { return st; }, get instance() { return inst; },
    get pareto() { return P; }, get exact() { return X; }, get worker() { return workerOk; },
    get graphes() { return { pareto: NAV.par.geo, pof: NAV.pof.geo, etiquettes: { pareto: etqPar }, lien: lien && [...lien.ids] }; },
    get vue() { return { charts }; } };
})();
