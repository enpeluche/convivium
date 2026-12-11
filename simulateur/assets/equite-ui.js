/* =============================================================================
   Onglet « Équité » : mesure, sur la trajectoire de la simulation, à quel point des notions d'équité sont respectées,
   EN DIRECT : tout se lit à l'instant t de la lecture (barre du haut, comme en Simulation et en Analyse).
   Calculs : equite.js ; ici, les réglages et les vues (frise, synthèse, matrice d'envie et son graphe, marge minimale
   selon w). Le graphe d'envie (graphe-envie.js) ne recalcule rien : il lit les marges de la matrice affichée.

   Les marges à l'instant t ne dépendent que des instants d'avant t : on calcule une fois jusqu'à un horizon T ≥ t
   (doublé quand la lecture le dépasse, 20 000 au plus), puis on lit les résultats à t. La frise suit la fenêtre de
   temps de la simulation (horizon, ou « tout »). Synthèse, matrice et courbe : au plus 4 fois par seconde pendant la
   lecture. L'onglet lit la simulation (sim.ensure la prolonge, à l'identique) et ne la modifie pas.

   Valuations (valuations.js) : un menu groupé par classe (additives, sous-modulaires, XOS, non monotones), la formule
   dessous, un badge de classe et « vérifier » (tous les paquets sur T ≤ 10 instants, pour un agent) ; seuls les réglages
   de la valuation choisie sont affichés. « Par agent » : chaque agent a sa valuation (et ses réglages) et juge avec elle.
   Rejeu à mémoire δ < 1 de l'aire ou du pic (plus coûteux) : l'horizon analysé est plafonné, et on le dit.

   Présentation : une seule échelle de couleur (couleurs-equite.js) pour la synthèse, la frise et la matrice, en fond de
   case (la valeur reste écrite). La frise et la matrice partagent une grille : la ligne de l'agent i a le même haut et la
   même hauteur --eqh des deux côtés. Les notes des cartes sont dans l'infobulle d'une icône « i » à côté du titre.

   Chargé avant app.js : il n'utilise les globales d'app.js (sim, state, tr, fmt, $, esc, avar, acol, aname, chipName,
   NAMES, fracStr, download, stamp, windowRange, jump, Charts, TEX_MACROS) qu'une fois la page démarrée ; couleurs-equite.js
   (CouleursEquite) et graphe-envie.js (GrapheEnvie) sont chargés avant lui.
   Réglages sauvegardés à part (localStorage EQ_STORE) : la sauvegarde et les liens du simulateur sont inchangés.
   ============================================================================= */
"use strict";

const EqUI = (() => {
  const E = Equite, V = Valuations;
  const EQ_STORE = "convivium-simulateur-equite-v1";
  const MAX_T = 20000;                 // instant maximal analysé
  const MIN_H = 256;                   // horizon de calcul minimal
  const BUDGET = 2e6;                  // pas de rejeu au plus pour l'échelle « fenêtres » (≈ 0,1 s)
  const BUDGET_W = 1e6;                // idem pour chaque point de la courbe « marge minimale selon w »
  const VIEWS_MS = 250;                // synthèse, matrice : au plus 4 fois par seconde pendant la lecture
  // val, params : la valuation globale et ses réglages ; parAgent, vals : une valuation { val, params } par agent
  const DEF = { val: "comptage", params: {}, parAgent: false, vals: [], droits: "egaux", contrat: null, echelle: "prefixe", w: 20, notion: "wprop",
    agent: 0, verifT: 7, brute: false, justesse: false };
  const st = { ...DEF, params: {}, vals: [] };
  let C = null;                        // calculs, voir calcule()
  let tCur = 0;                        // instant affiché : ⌊t⌋ de la lecture, plafonné à maxT()
  let job = 0;                         // jeton du calcul de la courbe (par morceaux, interrompu si les calculs changent)
  let recalc = 0;                      // recalcul différé après un changement de scénario (curseurs, saisies rapides)
  let viewsT = -1, viewsAt = 0, viewsStale = true;
  let hovF = null, hovC = null;        // survol de la frise et de la courbe
  const NOMS = { wprop: "WPROP", wprop1: "WPROP1", prop: "PROP", mms: "MMS", quota: "Quota", couverture: "Couverture", ef: "EF", ef1: "EF1",
    efx: "EFX", wef: "WEF", wef1: "WEF1", eq: "EQ", eq1: "EQ1" };
  const nom = k => (k === "couverture" ? tr("eq_nom_couverture") : NOMS[k]);
  /** Le seul format des nombres de l'onglet (voir Equite.format) : il remplace ici celui du reste du simulateur */
  const fmt = v => E.format(v, state.lang);
  const pctTxt = f => (Number.isFinite(f) ? fmt(100 * f) + "\u00a0%" : "—");
  /** Largeur réservée aux nombres, selon la valuation (les grandes valeurs : aires, sommes de carrés, pertes) */
  const LARGES = ["aire_n", "delai_cumul", "pertes", "ecarts", "rtv", "comptage_pondere"];
  /** Famille de la notion k (graphique de la marge minimale selon w : la famille de la notion choisie) */
  const famille = k => Object.keys(E.FAMILLES).find(f => E.FAMILLES[f].includes(k));

  /* ---------- Réglages ---------- */
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(EQ_STORE));
      if (!o || typeof o !== "object") return;
      if (E.TOUTES.includes(o.val)) st.val = o.val;
      st.params = reglages(o.params);
      st.parAgent = o.parAgent === true;
      if (Array.isArray(o.vals)) st.vals = o.vals.slice(0, 64).map(v => (v && E.TOUTES.includes(v.val) ? { val: v.val, params: reglages(v.params) } : null));
      if (Number.isInteger(o.verifT) && o.verifT >= 3 && o.verifT <= 10) st.verifT = o.verifT;
      if (E.DROITS.includes(o.droits)) st.droits = o.droits;
      if (Array.isArray(o.contrat)) st.contrat = o.contrat;
      if (E.ECHELLES.includes(o.echelle)) st.echelle = o.echelle;
      if (Number.isInteger(o.w) && o.w >= 1 && o.w <= MAX_T) st.w = o.w;
      if (E.NOTIONS.includes(o.notion)) st.notion = o.notion;
      st.brute = o.brute === true;
      st.justesse = o.justesse === true;
      if (Number.isInteger(o.agent) && o.agent >= 0) st.agent = o.agent;
    } catch (e) { /* stockage indisponible */ }
  }
  /** Réglages valides seulement (les autres prennent leur valeur par défaut, voir Valuations.spec) */
  function reglages(p) {
    const out = {};
    if (p && typeof p === "object") for (const k of Object.keys(V.PARAMS)) {
      const v = p[k];
      if ((v === null && k === "d") || (typeof v === "number" && V.PARAMS[k].ok(v))) out[k] = v;
    }
    return out;
  }
  function save() {
    try { localStorage.setItem(EQ_STORE, JSON.stringify(st)); } catch (e) { /* stockage indisponible */ }
  }
  const visible = () => state.tab === "eq";
  /** Texte brut d'un libellé HTML (pour une infobulle) */
  const plain = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; };

  /* ---------- Valuation : la globale, ou une par agent ---------- */
  /** Valuation de l'agent i (par agent) : la sienne, sinon une copie de la globale */
  function valAgent(i) {
    if (!st.vals[i]) st.vals[i] = { val: st.val, params: { ...st.params } };
    return st.vals[i];
  }
  /** Agent dont on règle la valuation (par agent) ; c'est aussi celui de la vérification de classe */
  const agentVal = () => Math.max(0, Math.min(st.agent, sim.n - 1));
  /** Ce que règlent le menu et les champs : la valuation globale, ou celle de l'agent choisi */
  const cible = () => (st.parAgent ? valAgent(agentVal()) : st);
  const specDe = c => V.spec({ ...c.params, id: c.val });
  let memo = { cle: null, v: null };
  /** Valuation passée aux calculs : une spécification, ou une par agent (le même objet tant qu'elle ne change pas) */
  function valE() {
    const L = st.parAgent ? Array.from({ length: sim.n }, (_, i) => specDe(valAgent(i))) : null;
    const cle = L ? L.map(x => x.cle).join("|") : specDe(st).cle;
    if (memo.cle !== cle) memo = { cle, v: L || specDe(st) };
    return memo.v;
  }
  /** Spécifications distinctes de la valuation des calculs */
  const specsE = () => { const D = E.descr(valE()); return D.s ? [D.s] : [...new Map(D.specs.map(x => [x.cle, x])).values()]; };
  const hetero = () => E.heterogene(valE());
  const estCout = () => specsE().some(x => V.INFO[x.id].cout);
  /** Exposant p (p ≥ 1) : en chiffres exposants s'il est entier (⁴, ¹²), sinon ^ et le nombre tel quel (^2,5) ;
      pas le format des marges de l'onglet, qui écrirait 4,00 */
  const EXPOSANTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const exposant = p => (Number.isInteger(p) ? [...String(p)].map(c => EXPOSANTS[c]).join("") : "^" + (state.lang === "en" ? String(p) : String(p).replace(".", ",")));
  /** Unité d'une valuation ; les écarts convexes sont en instants à la puissance p */
  function uniteDe(x) {
    const u = tr("eq_unit_" + x.id);
    return x.id !== "ecarts" || x.p === 1 ? u : u + exposant(x.p);
  }
  /** Unité de l'agent i (chacun la sienne, valuation par agent) */
  const uniteI = i => { const D = E.descr(valE()); return uniteDe(D.s || D.specs[i]); };
  const unite = () => { const U = [...new Set(specsE().map(uniteDe))]; return U.length === 1 ? U[0] : tr("eq_unit_mixte"); };
  /** Nom de la valuation, pour les titres (minuscule initiale, sauf un sigle : RTV) */
  const nomVal = () => (hetero() ? tr("eq_val_mixte") : tr("eq_val_" + specsE()[0].id));
  const bas = t => (t.length > 1 && t[1] !== t[1].toUpperCase() ? t[0].toLowerCase() + t.slice(1) : t);
  /** Instant maximal analysé : MAX_T ; moins pour un rejeu à mémoire δ proche de 1 de l'aire ou du pic (plus coûteux) */
  const maxT = () => Math.min(MAX_T, E.horizonMax(valE()));

  /* ---------- Calculs ----------
     C = { sim, T, v (la valuation des calculs), vcle (sa clé), wkey, traj, w, pre (avec les valeurs P), ipre, moy, imoy, fen, ifen, win, pas, exactes, courbe: [{ win, pas, idx }], tailles }
     exactes : fenêtres exactes du mot de services (EF pondérée d-périodique, lue à l'instant t par E.dPeriodique).
     ipre, imoy, ifen : index de synthèse (E.indexSynthese), lus à l'instant t par E.syntheseJusqua. moy : échelle « en moyenne ». */
  function droitsCourants(n) {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, n)) st.contrat = Array(n).fill(1);
    return E.droits(st.droits, sim.lam.map((l, i) => ({ lam: l, sig: sim.sig[i] })), st.contrat);
  }
  const horizon = t => Math.min(maxT(), Math.max(MIN_H, 2 * t));
  function calcule(T) {
    const v = valE(), vcle = memo.cle, w = droitsCourants(sim.n), wkey = Array.from(w).join(","), win = Math.max(1, Math.min(st.w, T));
    const same = C && C.sim === sim && C.T === T;
    const traj = same ? C.traj : E.trajectoire(sim, T);
    const preOk = same && C.vcle === vcle && C.wkey === wkey;
    const pre = preOk ? C.pre : E.prefixe(traj, v, w, true);
    const ipre = preOk ? C.ipre : E.indexSynthese(pre), moy = preOk ? C.moy : E.moyenne(pre), imoy = preOk ? C.imoy : E.indexSynthese(moy);
    let fen = preOk && C.win === win ? C.fen : null, pas = fen ? C.pas : 1, ifen = fen ? C.ifen : null;
    if (!fen) { pas = E.pasFenetres(traj, v, win, BUDGET); fen = E.fenetres(traj, v, w, win, pas); ifen = E.indexSynthese(fen); }
    const courbe = preOk ? C.courbe : null;
    const exactes = same && C.wkey === wkey ? C.exactes : E.fenetresExactes(traj.s, w, T);
    C = { sim, T, v, vcle, wkey, traj, w, pre, ipre, moy, imoy, fen, ifen, win, pas, exactes,
      courbe: courbe || [], tailles: preOk ? C.tailles : E.taillesFenetres(T) };
    if (!courbe) lanceCourbe();
    viewsStale = true;
  }
  /**
   * Calculs prêts pour l'instant t ? Si le scénario a changé, le recalcul est différé un instant (un curseur déplacé
   * en déclencherait des dizaines) et rien n'est redessiné d'ici là. Si la lecture dépasse l'horizon, il double.
   */
  function pret(t) {
    if (C && C.sim !== sim) {
      if (!recalc) recalc = setTimeout(() => { recalc = 0; if (visible()) { calcule(horizon(tCur)); renderAll(); } }, 120);
      return false;
    }
    if (!C || (t > C.T && C.T < maxT())) calcule(horizon(t));
    return true;
  }
  /** Courbe « marge minimale selon w » : une taille de fenêtre par morceau, sans bloquer la page */
  function lanceCourbe() {
    const my = ++job, K = C;
    let k = 0;
    const morceau = () => {
      if (my !== job || K !== C) return;
      const t0 = performance.now();
      while (k < K.tailles.length && performance.now() - t0 < 40) {
        const win = K.tailles[k++], pas = E.pasFenetres(K.traj, K.v, win, BUDGET_W);
        K.courbe.push({ win, pas, idx: E.indexSynthese(E.fenetres(K.traj, K.v, K.w, win, pas)) });
      }
      if (visible()) { drawCourbe(); renderLegendeCourbe(); renderStatus(); }
      if (k < K.tailles.length) setTimeout(morceau, 0);
    };
    setTimeout(morceau, 0);
  }
  /** Marges de l'échelle choisie (« à l'instant t » : le préfixe) et leur index de synthèse */
  const echelle = () => (st.echelle === "fenetre" ? { res: C.fen, idx: C.ifen } : st.echelle === "moyenne" ? { res: C.moy, idx: C.imoy } : { res: C.pre, idx: C.ipre });
  /** La notion choisie n'est pas disponible avec la valuation : WPROP, et on le dit */
  function notionOk() {
    const v = valE();
    if (E.notionsPour(v).includes(st.notion)) return;
    if ($("eqnotionnote")) flash(tr("eq_switched", { k: nom(st.notion) }) + " " + tr(E.pourquoiPas(v, st.notion)), "eqnotionnote");
    st.notion = "wprop";
  }

  /* ---------- Couleurs : l'échelle unique de l'onglet (couleurs-equite.js), en fond de case ----------
     Marges : rouge (violée), orange (de justesse : moins d'un service de marge), vert (respectée) ; taux de violation :
     vert (0 %), orange, rouge ; gris : pas de valeur. Le thème (clair, sombre) est relu à chaque rendu. */
  const CE = CouleursEquite;
  let theme = "clair";
  const fondMarge = m => CE.marge(m, theme), fondTaux = f => CE.taux(f, theme);
  /** Légende commune de la frise et de la matrice : les trois mots, la barre, les repères (−1, 0, 1, 5) et l'unité */
  function renderLegende() {
    const pc = p => (100 * p).toFixed(2) + "%";
    // chaque mot centré sur son segment (violée, de justesse, respectée), même s'il est plus large que lui
    $("eqsbar").innerHTML = CE.MOTS.map(([k, a, b]) => `<span class="w" style="left:${pc((a + b) / 2)}">${tr(k)}</span>`).join("") +
      `<i style="background:${CE.degrade(theme)}"></i>` + CE.REPERES.map(m => `<b style="left:${pc(CE.position(m))}">${fmtRep(m)}</b>`).join("");
    $("eqscaleu").textContent = unite();
  }
  /** Un repère de la légende : entier, signe moins typographique */
  const fmtRep = m => (m < 0 ? "−" : "") + Math.abs(m);

  /* ---------- Icône « i » : les notes d'une carte dans son infobulle ---------- */
  const SUB = { i: "ᵢ", j: "ⱼ", a: "ₐ", e: "ₑ", o: "ₒ", x: "ₓ", h: "ₕ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", p: "ₚ", s: "ₛ", t: "ₜ",
    0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", "+": "₊", "−": "₋", "=": "₌", "(": "₍", ")": "₎" };
  /** Indices pour une infobulle (texte brut) : en caractères indices quand ils existent (v<sub>i</sub> → vᵢ), sinon _(…) */
  const indices = h => h.replace(/<sub>(.*?)<\/sub>/g, (_, x) => ([...x].every(c => SUB[c]) ? [...x].map(c => SUB[c]).join("") : `_(${x})`));
  /** Les notes non vides, une par ligne ; l'icône est cachée sans note ; warn : teinte d'avertissement */
  function info(id, notes, warn = false) {
    const el = $(id), txt = notes.filter(Boolean).map(h => plain(indices(h))).join("\n");
    el.hidden = !txt; el.title = txt;
    if (txt) el.setAttribute("aria-label", tr("eq_info", { t: txt })); else el.removeAttribute("aria-label");
    el.classList.toggle("warn", !!txt && warn);
  }

  /* ---------- Canvas ---------- */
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
  function tip(cv) {
    let el = cv.parentElement.querySelector(".tip");
    if (!el) { el = document.createElement("div"); el.className = "tip"; el.hidden = true; cv.parentElement.appendChild(el); }
    return el;
  }
  /** L'infobulle reste dans le cadre du tracé (la grille de la frise défile : elle n'en déborde pas) */
  function placeTip(el, cv, x, y) {
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, bh = cv.parentElement.clientHeight, tw = el.offsetWidth, th = el.offsetHeight;
    el.style.left = (x + 14 + tw > bw ? Math.max(0, x - 14 - tw) : x + 14) + "px";
    el.style.top = Math.max(0, Math.min(y - 10, bh - th)) + "px";
  }
  /** Libellé des biens d'un instant de l'échelle */
  function biens(t) {
    if (st.echelle === "fenetre") return tr("eq_t_win", { a: Math.max(0, t - C.win), t });
    return `t = ${t}`;
  }

  /* =============================================================================
     1. Frise de violation : agents en lignes, temps en colonnes, dans la fenêtre de temps de la simulation
     ============================================================================= */
  let F = null;                        // géométrie du dernier tracé, pour le survol
  /** Hauteur d'une ligne d'agent, en px : --eqh de la grille (la même pour la frise et la matrice) */
  const hLigne = () => parseFloat(getComputedStyle($("eqfm")).getPropertyValue("--eqh")) || 44;
  /** Pastilles des agents, une par ligne de la frise, dans la page (de la hauteur --eqh, comme les lignes de la matrice) */
  function renderPuces(n) {
    const box = $("eqfchips"), noms = Array.from({ length: n }, (_, i) => aname(i)), sig = noms.join("|");
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = noms.map((a, i) => `<span class="eqfrow" data-agent="${i}"><span class="chip" style="background:${avar(i)}" title="${esc(a)}">${NAMES[i]}</span></span>`).join("");
  }
  function drawFrise() {
    const cv = $("c-eqfrise"), n = C.traj.n, t = tCur;
    $("eqfm").style.setProperty("--rows", n);                // n lignes de hauteur --eqh, puis l'axe du temps
    renderPuces(n); disposition(n);
    theme = CE.theme();
    const [g, W] = setup(cv);
    const { res } = echelle(), k = st.notion, M = res.m[k], fin = st.echelle === "final";
    // ligne i : de i·rh à (i + 1)·rh, comme la ligne i de la matrice ; cases à 2 px du bord, comme celles de la matrice
    const rh = hLigne(), L = 12, R = 18, T0 = 0, pw = W - L - R;   // R : la place du dernier repère du temps (« 20000 »)
    F = null;
    if (pw < 40) { tip(cv).hidden = true; return; }
    const font = Charts.css("--font");
    const [x0, x1] = windowRange(), X = v => L + (v - x0) / (x1 - x0) * pw;
    // instants évalués visibles : dans ]x0, t] ; la case de l'instant τ va de l'instant évalué précédent à τ
    const all = res.times, ja = E.nbJusqua(all, x0), jb = E.nbJusqua(all, t), times = fin ? (t >= 1 ? [t] : []) : all.slice(ja, jb);
    const avant = j => (j > 0 ? all[j - 1] : all[0] - 1);   // instant évalué qui précède all[j]
    if (fin) {
      g.font = `11px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < n; i++) {
        const m = times.length ? M[t * n + i] : NaN;
        g.fillStyle = fondMarge(m); g.fillRect(L, T0 + i * rh + 2, pw, rh - 4);
        g.fillStyle = Charts.css("--fg"); g.fillText(Number.isFinite(m) ? `${fmt(m)} ${uniteI(i)}` : "—", L + pw / 2, T0 + (i + 0.5) * rh);
      }
    } else if (pw / Math.max(1, x1 - x0) >= 3) {             // assez de place : une case par instant évalué
      for (let j = 0; j < times.length; j++) {
        const xa = Math.max(L, X(avant(ja + j))), xb = X(times[j]);
        for (let i = 0; i < n; i++) {
          g.fillStyle = fondMarge(M[times[j] * n + i]); g.fillRect(xa + 0.5, T0 + i * rh + 2, Math.max(1, xb - xa - 1), rh - 4);
        }
      }
    } else {                                                 // plus d'instants que de pixels : la pire marge de chaque colonne
      const cols = Math.ceil(pw), worst = new Float64Array(cols * n).fill(NaN), vu = new Uint8Array(cols);
      for (let j = 0; j < times.length; j++) {
        const ca = Math.max(0, Math.floor(X(avant(ja + j)) - L)), cb = Math.min(cols - 1, Math.max(ca, Math.ceil(X(times[j]) - L) - 1));
        for (let c = ca; c <= cb; c++) {
          vu[c] = 1;
          for (let i = 0; i < n; i++) { const m = M[times[j] * n + i], q = c * n + i, w0 = worst[q]; if (w0 !== w0 || m < w0) worst[q] = m; }
        }
      }
      for (let i = 0; i < n; i++) {
        let c = 0;
        while (c < cols) {                                     // regroupe les pixels voisins de même couleur
          const col = vu[c] ? fondMarge(worst[c * n + i]) : null; let c2 = c + 1;
          while (c2 < cols && (vu[c2] ? fondMarge(worst[c2 * n + i]) : null) === col) c2++;
          if (col) { g.fillStyle = col; g.fillRect(L + c, T0 + i * rh + 2, c2 - c, rh - 4); }
          c = c2;
        }
      }
    }
    // axe du temps et instant courant
    g.fillStyle = Charts.css("--muted"); g.font = `11px ${font}`; g.textAlign = "center"; g.textBaseline = "top";
    if (fin) g.fillText(`t = ${t}`, L + pw / 2, T0 + n * rh + 7);
    else {
      const xs = Math.max(1, Math.round(niceStep(x1 - x0, Math.max(2, Math.floor(pw / 80)))));
      for (let u = Math.ceil(x0 / xs) * xs; u <= x1; u += xs) { g.fillText(String(u), X(u), T0 + n * rh + 7); g.fillRect(Math.round(X(u)), T0 + n * rh, 1, 4); }
      const x = X(t);
      if (x >= L - 1 && x <= L + pw + 1) { g.strokeStyle = Charts.css("--fg"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, T0); g.lineTo(x, T0 + n * rh); g.stroke(); }
    }
    F = { L, T0, pw, rh, n, x0, x1, X, times, k, M, fin, t };
    if (hovF) renderTipF();
  }
  /** Instants évalués couverts par l'abscisse px (une case, ou plusieurs dans une colonne de pixels) */
  function instantsSous(px) {
    const { L, pw, x0, x1, times } = F, ta = x0 + (px - L) / pw * (x1 - x0), tb = x0 + (px + 1 - L) / pw * (x1 - x0);
    let lo = 0, hi = times.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] < ta) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let j = lo; j < times.length && (times[j] <= tb || !out.length); j++) out.push(times[j]);
    return out;
  }
  function renderTipF() {
    const el = tip($("c-eqfrise"));
    if (!F || !hovF) { el.hidden = true; return; }
    const { x, y } = hovF, i = Math.floor((y - F.T0) / F.rh);
    if (x < F.L || x > F.L + F.pw || i < 0 || i >= F.n || !F.times.length) { el.hidden = true; hovF.t = null; return; }
    const L = F.fin ? F.times : instantsSous(x), k = F.k, n = F.n;
    if (!L.length) { el.hidden = true; hovF.t = null; return; }
    let tw = L[0];
    for (const u of L) if (F.M[u * n + i] < F.M[tw * n + i]) tw = u;
    hovF.t = tw;
    const m = F.M[tw * n + i], v = E.violee(k, m), jp = E.PAIRES.includes(k) ? echelle().res.jpire[k][tw * n + i] : -1;
    const span = L.length > 1 ? `<div class="muted">${tr("eq_tip_span", { a: L[0], b: L[L.length - 1] })}</div>` : "";
    el.innerHTML = `<b><span class="sw" style="background:${avar(i)}"></span>${esc(aname(i))} · ${biens(tw)}</b>${span}` +
      `<div class="${v ? "minus" : "on"}">${nom(k)} : ${tr(v ? "eq_viol" : "eq_resp")}<span class="v">${fmt(m)}</span></div>` +
      (jp >= 0 ? `<div>${tr("eq_tip_env", { j: esc(aname(jp)) })}</div>` : "") +
      (F.fin ? "" : `<div class="muted">${tr("eq_tip_click")}</div>`);
    placeTip(el, $("c-eqfrise"), x, y);
  }

  /* =============================================================================
     2. Tableau de synthèse à l'instant t : notion × échelle
     ============================================================================= */
  function renderSynthese() {
    const n = C.traj.n, t = tCur, K = E.notionsPour(C.v), pct = pctTxt;
    const Sp = E.syntheseJusqua(C.ipre, t), Sf = E.syntheseJusqua(C.ifen, t);
    // où est la pire marge : dans l'infobulle de la case (la case garde une largeur fixe)
    const ou = (s, fen) => (s.agent < 0 ? "" : `${aname(s.agent)}, ${fen ? `[${s.t - C.win}, ${s.t})` : `t = ${s.t}`}`);
    // fond : la marge (échelle des marges) ou le taux de violation (échelle des taux) ; le texte garde sa couleur
    const num = (v, title) => `<td class="num" style="background:${fondMarge(v)}"${title ? ` title="${esc(title)}"` : ""}>${Number.isFinite(v) ? fmt(v) : "—"}</td>`;
    const cell = (s, fen) => `<td class="num pct" style="background:${fondTaux(s.frac)}">${pct(s.frac)}</td>${num(s.pire, ou(s, fen))}`;
    /** Pire marge des agents à l'instant t dans les marges M, et son agent */
    const pireA = M => { let fm = Infinity, fi = -1; if (t >= 1) for (let i = 0; i < n; i++) { const m = M[t * n + i]; if (m < fm) { fm = m; fi = i; } } return [fi < 0 ? NaN : fm, fi]; };
    const H = tr("eq_syn_cols").map(c => c.replace("{w}", C.win).replace("{T}", t));
    // largeurs de colonnes fixes (table-layout: fixed) : rien ne bouge quand t ou les valeurs changent
    let h = `<colgroup><col class="cn">${'<col class="cv">'.repeat(6)}</colgroup>` +
      `<thead><tr><th rowspan="2">${H[0]}</th><th colspan="2">${H[1]}</th><th colspan="2">${H[2]}</th><th>${H[3]}</th><th>${H[4]}</th></tr>` +
      `<tr><th>${H[5]}</th><th>${H[6]}</th><th>${H[5]}</th><th>${H[6]}</th><th>${H[7]}</th><th>${H[8]}</th></tr></thead><tbody>`;
    for (const k of K) {
      const [mm, mi] = pireA(C.moy.m[k]), [fm, fi] = pireA(C.pre.m[k]);
      h += `<tr data-notion="${k}" class="${k === st.notion ? "sel" : ""}" tabindex="0"><td><b>${nom(k)}</b></td>${cell(Sp[k], false)}${cell(Sf[k], true)}` +
        `${num(mm, mi >= 0 ? aname(mi) : "")}${num(fm, fi >= 0 ? aname(fi) : "")}</tr>`;
    }
    $("eqsyn").innerHTML = h + "</tbody>";
    // notions non calculées avec cette valuation
    const abs = [];
    if (!K.includes("mms")) abs.push(tr("eq_abs_mms"));
    if (!K.includes("eq")) abs.push(tr("eq_abs_eq"));
    if (!K.includes("quota")) abs.push(tr("eq_abs_quota"));
    if (!K.includes("couverture")) abs.push(tr("eq_abs_couv"));
    $("eqsyntitle").textContent = tr("eq_syn_title", { val: bas(nomVal()), u: unite() });
    info("eqsyninfo", [C.pas > 1 && tr("eq_syn_pas", { w: C.win, p: C.pas }), abs.length && tr("eq_syn_absentes", { L: abs.join(" ; ") }) + ".",
      hetero() && tr("eq_hetero")], hetero());
    $("eqsyn").querySelectorAll("tr[data-notion]").forEach(r => {
      const pick = () => choisirNotion(r.dataset.notion);
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  /* =============================================================================
     3. Matrice d'envie à l'instant t, selon la notion (EF, EF1, EFX, WEF, WEF1, EQ, EQ1), ou brute : v_i(B_j) − v_i(B_i)
     ============================================================================= */
  let sonde = null;
  /** Largeur du texte s, en em (police de la page, chiffres à chasse fixe) */
  function largeurEm(s) {
    if (!sonde) { sonde = document.createElement("span"); sonde.className = "eqsonde"; document.body.appendChild(sonde); }
    sonde.textContent = s;
    return sonde.getBoundingClientRect().width / 100;
  }
  /** Largeur approchée d'un nombre écrit, pour choisir le plus large (la virgule et le point sont étroits) */
  const approx = s => s.length - 0.58 * (s.split(/[,.]/).length - 1);
  /** La matrice suit la notion choisie si elle compare deux agents (EF, EF1, EFX, WEF, WEF1, EQ, EQ1), sinon elle est
      masquée ; « envie brute » : l'ancien affichage, v_i(B_j) − v_i(B_i), quelle que soit la notion */
  const notionPaires = () => E.PAIRES.includes(st.notion) && E.notionsPour(C.v).includes(st.notion);
  function renderMatrice() {
    const n = C.traj.n, t = tCur, fen = st.echelle === "fenetre", a = fen ? Math.max(0, t - C.win) : 0, k = st.notion, brute = st.brute;
    const tab = $("eqmat"), vis = brute || notionPaires();
    $("eqfm").style.setProperty("--n", n);                    // largeur de la matrice, ou de la mention qui la remplace
    $("eqbrute").checked = brute;
    $("eqmattitle").innerHTML = brute ? tr("eq_mat_title_brute") : tr("eq_mat_title", { notion: nom(k) });
    tab.hidden = !vis; $("eqmatvide").hidden = vis;
    const ou = fen ? tr("eq_mat_fen", { a, t }) : tr("eq_mat_pref", { t });
    if (!vis) { info("eqmatinfo", [ou]); renderGraphe(null); return; }
    // valeurs de l'instant t : gardées par le calcul du préfixe (sans rejeu) ; fenêtre : rejeu des seuls biens de [a, t).
    // Case (i, j) : l'opposé du terme en j de la marge de i (Equite.matricePaires) : la plus défavorable de la ligne i
    // est l'opposée de la marge de i dans la frise. Fond : la marge, −valeur ; diagonale : pas de valeur (gris).
    const V = t < 1 ? null : fen ? E.instant(C.traj, C.v, C.w, a, t) : E.valeursEnT(C.pre, t);
    const M = V ? E.matricePaires(brute ? null : k, V, C.w, n) : Array.from({ length: n }, () => Array(n).fill(0));
    let h = `<colgroup><col class="ch">${'<col class="cv">'.repeat(n)}</colgroup>` +
      `<thead><tr><th class="corner">${tr("eq_mat_corner")}</th>${Array.from({ length: n }, (_, j) => `<th>${chipName(j)}</th>`).join("")}</tr></thead><tbody>`;
    let long = "";
    for (let i = 0; i < n; i++) {
      h += `<tr data-agent="${i}"><th>${chipName(i)}</th>`;
      for (let j = 0; j < n; j++) {
        const v = M[i][j];
        if (i === j) { h += `<td class="diag" style="background:${fondMarge(NaN)}">—</td>`; continue; }
        const txt = fmt(v), lab = tr("eq_mat_tip", { i: aname(i), j: aname(j), e: txt, m: fmt(-v) });
        if (approx(txt) > approx(long)) long = txt;
        h += `<td style="background:${fondMarge(-v)}" title="${esc(lab)}">${txt}</td>`;
      }
      h += "</tr>";
    }
    tab.innerHTML = h + "</tbody>";
    // police : 12 px, moins si le plus large nombre ne tient pas dans la case (côté --eqh, moins 2 × 2 px de bord et de marge)
    const em = long ? largeurEm(long) : 0, place = hLigne() - 8;
    tab.style.setProperty("--eqfs", (em > 0 ? Math.max(7, Math.min(12, Math.floor(2 * place / em) / 2)) : 12) + "px");
    info("eqmatinfo", [tr(brute ? "eq_mat_f_brute" : "eq_mat_f_" + k), brute ? tr("eq_mat_lien_brute") : tr("eq_mat_lien"),
      !brute && st.echelle === "moyenne" && tr("eq_mat_moy"), estCout() && tr("eq_ind_hint_cout"), ou]);
    renderGraphe({ M, k: brute ? "ef" : k });
  }

  /* =============================================================================
     3 bis. Graphe d'envie (graphe-envie.js) : les marges de la matrice affichée, rien n'est recalculé.
     Flèche i → j : la marge de i envers j, −M[i][j], est violée ; à côté de la matrice, de la même hauteur (dessous
     quand la place manque) ; masqué avec elle, et au-delà de GrapheEnvie.MAX_N agents.
     ============================================================================= */
  const GE = GrapheEnvie;
  let GR = null;                       // dernier graphe dessiné (pour les tests) : { t, M, k, A, cycle }
  /** Le graphe va sous la matrice si la frise n'a plus 400 px à côté de la matrice et du graphe (voir style.css) */
  function disposition(n) {
    const g = $("eqfm"), cs = getComputedStyle(g), eqh = hLigne(), hc = parseFloat(cs.getPropertyValue("--hc")) || 44;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const besoin = 400 + 2 * 22 + (3.4 * rem + n * eqh) + Math.max(220, hc + n * eqh);
    g.classList.toggle("eqgsous", g.clientWidth < besoin);
  }
  /** mc : la matrice affichée { M, k (notion des violations) }, ou null si elle est masquée */
  function renderGraphe(mc) {
    const n = C.traj.n, g = $("eqfm"), trop = n > GE.MAX_N;
    g.classList.toggle("eqgoff", !mc);
    $("eqjust").checked = st.justesse;
    $("eqgtitle").innerHTML = st.brute ? tr("eq_g_title_brute") : tr("eq_g_title", { notion: nom(st.notion) });
    // curseur : l'instant de la frise et de la matrice, sur la fenêtre de temps de la frise
    const [x0, x1] = windowRange(), cur = $("eqgt");
    cur.min = Math.max(0, Math.floor(x0)); cur.max = Math.max(+cur.min + 1, Math.min(maxT(), Math.ceil(x1))); cur.value = tCur;
    $("eqgtv").textContent = `t = ${tCur}`;
    $("eqgbox").hidden = trop; $("eqgvide").hidden = !trop; $("eqgres").hidden = trop;
    GR = null;
    if (!mc || trop) { $("eqgcycle").textContent = ""; info("eqginfo", []); return; }
    // le cadre du graphe : la hauteur de la matrice, moins la ligne du cycle (--gcy) ; carré à n·--eqh près
    const box = $("eqgbox"), W = box.clientWidth, H = box.clientHeight;
    const marges = mc.M.map((L, i) => L.map((v, j) => (i === j ? NaN : -v)));
    const A = GE.aretes(marges, m => E.violee(mc.k, m), st.justesse), cyc = GE.cycles(n, A), R = GE.resume(n, A, cyc);
    GR = { t: tCur, M: mc.M, k: mc.k, A, cycle: cyc.plusCourt };
    const html = GE.svg({ n, W, H, A, sur: cyc.sur, theme, noms: NAMES.slice(0, n), couleurs: Array.from({ length: n }, (_, i) => avar(i)),
      titres: Array.from({ length: n }, (_, i) => aname(i)),
      libelle: a => tr("eq_mat_tip", { i: aname(a.i), j: aname(a.j), e: fmt(-a.m), m: fmt(a.m) }) });
    if (box.dataset.svg !== html) { box.innerHTML = html; box.dataset.svg = html; }
    $("eqgcycle").textContent = cyc.plusCourt ? tr("eq_g_cycle", { c: cyc.plusCourt.map(i => NAMES[i]).join(" → ") }) : "";
    $("eqgres").textContent = !R.envieux ? tr("eq_g_aucun") : tr("eq_g_resume", { e: R.envieux, n,
      a: R.plusEnvies.map(i => NAMES[i]).join(", "), d: R.degre, c: tr(R.cycle ? "eq_g_cycle_oui" : "eq_g_cycle_non") });
    info("eqginfo", [tr("eq_g_f"), st.justesse && tr("eq_g_f_justesse")]);
  }

  /* =============================================================================
     4. Marge minimale en fonction de la taille de fenêtre w, sur [0, t] (axe logarithmique)
     ============================================================================= */
  let G = null;
  /** Notions tracées : la famille de la notion choisie (6 au plus), parmi celles de la valuation */
  const notionsCourbe = () => E.FAMILLES[famille(st.notion)].filter(k => E.notionsPour(C.v).includes(k));
  const serieCol = k => Charts.css("--eqs" + (E.FAMILLES[famille(k)].indexOf(k) + 1));
  /** Points de la courbe à l'instant t : les tailles w ≤ t, chacune avec sa synthèse jusqu'à t */
  const pointsCourbe = t => C.courbe.filter(d => d.win <= t).map(d => ({ win: d.win, pas: d.pas, syn: E.syntheseJusqua(d.idx, t) }))
    .filter(d => d.syn.wprop.nb > 0);
  function drawCourbe() {
    const cv = $("c-eqcourbe"), [g, W, H] = setup(cv), K = notionsCourbe(), T = tCur, D = pointsCourbe(T);
    // marge de droite : la place des noms écrits au bout des courbes (le plus long, en gras)
    g.font = `600 11px ${Charts.css("--font")}`;
    const R = 20 + Math.ceil(Math.max(0, ...K.map(k => g.measureText(nom(k)).width)));
    const L = 52, T0 = 12, B = 34, pw = W - L - R, ph = H - T0 - B;
    G = null;
    if (pw < 40 || ph < 40 || T < 2 || !D.length) return;
    let lo = 0, hi = 0;
    for (const d of D) for (const k of K) { const v = d.syn[k].pire; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const span = hi - lo || 1; lo -= 0.08 * span; hi += 0.08 * span;
    const lw = Math.log(Math.max(2, T)), X = w => L + Math.log(w) / lw * pw, Y = v => T0 + (1 - (v - lo) / (hi - lo)) * ph;
    const font = Charts.css("--font");
    // grille et axes
    g.font = `11px ${font}`; g.textAlign = "right"; g.textBaseline = "middle"; g.lineWidth = 1;
    const ys = niceStep(hi - lo, Math.max(3, Math.floor(ph / 44)));
    for (let y = Math.ceil(lo / ys) * ys; y <= hi + 1e-9; y += ys) {
      g.strokeStyle = Math.abs(y) < ys * 1e-6 ? Charts.css("--line-strong") : Charts.css("--grid");
      g.lineWidth = Math.abs(y) < ys * 1e-6 ? 1.5 : 1;
      g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(L + pw, Y(y)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(y / ys) * ys), L - 7, Y(y));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    const ticks = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter(v => v <= T);
    for (const v of ticks) { g.fillStyle = Charts.css("--muted"); g.fillText(String(v), X(v), T0 + ph + 6); g.fillStyle = Charts.css("--grid"); g.fillRect(Math.round(X(v)), T0, 1, ph); }
    g.fillStyle = Charts.css("--muted"); g.fillText(tr("eq_courbe_x"), L + pw / 2, T0 + ph + 20);
    g.save(); g.translate(12, T0 + ph / 2); g.rotate(-Math.PI / 2); g.textBaseline = "middle"; g.fillText(tr("eq_courbe_y", { u: unite() }), 0, 0); g.restore();
    // w choisi
    if (st.w >= 1 && st.w <= T) {
      g.strokeStyle = Charts.css("--muted"); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(st.w), T0); g.lineTo(X(st.w), T0 + ph); g.stroke(); g.setLineDash([]);
    }
    // courbes : la notion choisie au premier plan
    const ordre = [...K.filter(k => k !== st.notion), st.notion].filter(k => K.includes(k)), ends = [];
    for (const k of ordre) {
      const col = serieCol(k), sel = k === st.notion, Q = D.filter(d => Number.isFinite(d.syn[k].pire));
      if (!Q.length) continue;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = sel ? 3 : 2; g.lineJoin = "round"; g.globalAlpha = sel ? 1 : 0.75;
      g.beginPath(); Q.forEach((d, j) => { const x = X(d.win), y = Y(d.syn[k].pire); j ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      for (const d of Q) { g.beginPath(); g.arc(X(d.win), Y(d.syn[k].pire), sel ? 4.5 : 4, 0, 7); g.fill(); g.strokeStyle = Charts.css("--panel"); g.lineWidth = 1.5; g.stroke(); }
      g.globalAlpha = 1;
      const last = Q[Q.length - 1]; ends.push({ k, y: Y(last.syn[k].pire) });
    }
    // étiquettes directes en bout de courbe (texte en encre de texte, trait de couleur devant)
    ends.sort((a, b) => a.y - b.y);
    for (let j = 1; j < ends.length; j++) ends[j].y = Math.max(ends[j].y, ends[j - 1].y + 13);
    for (let j = ends.length - 1, lim = T0 + ph; j >= 0; j--) { ends[j].y = Math.min(ends[j].y, lim); lim = ends[j].y - 13; }
    g.font = `600 11px ${font}`; g.textAlign = "left"; g.textBaseline = "middle";
    for (const e of ends) {
      const x = L + pw + 8;
      g.strokeStyle = serieCol(e.k); g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, e.y); g.lineTo(x + 10, e.y); g.stroke();
      g.fillStyle = e.k === st.notion ? Charts.css("--fg") : Charts.css("--muted"); g.fillText(nom(e.k), x + 14, e.y);
    }
    g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.strokeRect(L + 0.5, T0 + 0.5, pw - 1, ph - 1);
    G = { L, T0, pw, ph, X, D, K };
    // repère du survol
    if (hovC && hovC.d) { g.strokeStyle = Charts.css("--muted"); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(X(hovC.d.win), T0); g.lineTo(X(hovC.d.win), T0 + ph); g.stroke(); g.globalAlpha = 1; }
    if (hovC) renderTipC();
  }
  function renderLegendeCourbe() {
    const K = notionsCourbe(), D = C.courbe, T = tCur;
    $("eqlegend").innerHTML = K.map(k => `<button type="button" data-notion="${k}" class="${k === st.notion ? "on" : ""}" aria-pressed="${k === st.notion}"><i style="background:${serieCol(k)}"></i>${nom(k)}</button>`).join("");
    $("eqlegend").querySelectorAll("button").forEach(b => b.addEventListener("click", () => choisirNotion(b.dataset.notion)));
    const smp = D.filter(d => d.pas > 1 && d.win <= T);
    info("eqcourbeinfo", [D.length < C.tailles.length && tr("eq_courbe_calc", { k: D.length, n: C.tailles.length }),
      smp.length && tr("eq_courbe_sample", { w: smp[0].win, p: Math.max(...smp.map(d => d.pas)) }), hetero() && tr("eq_hetero")], hetero());
  }
  function renderTipC() {
    const cv = $("c-eqcourbe"), el = tip(cv);
    if (!G || !hovC || hovC.x < G.L - 10 || hovC.x > G.L + G.pw + 10) { el.hidden = true; if (hovC) hovC.d = null; return; }
    let best = null, bd = Infinity;
    for (const d of G.D) { const dd = Math.abs(G.X(d.win) - hovC.x); if (dd < bd) { bd = dd; best = d; } }
    hovC.d = best;
    const rows = G.K.map(k => ({ k, s: best.syn[k] })).filter(r => Number.isFinite(r.s.pire)).sort((a, b) => a.s.pire - b.s.pire);
    el.innerHTML = `<b>w = ${best.win}</b>` + (best.pas > 1 ? ` <span class="muted">· ${tr("eq_tip_pas", { p: best.pas })}</span>` : "") +
      rows.map(({ k, s }) => `<div class="${k === st.notion ? "on" : ""}"><i class="key" style="background:${serieCol(k)}"></i>${nom(k)}` +
        `<span class="v ${E.violee(k, s.pire) ? "minus" : ""}">${fmt(s.pire)}</span><span class="muted pct">${pctTxt(s.frac)}</span></div>`).join("") +
      `<div class="muted">${tr("eq_tip_setw")}</div>`;
    placeTip(el, cv, G.X(best.win), hovC.y);
  }

  /* =============================================================================
     5. Moyenne cumulée de la marge de la notion choisie : m̄_i(τ) = (1/τ) Σ_{s ≤ τ} m_i(s), τ = 1 … t (préfixes)
     ============================================================================= */
  function drawMoyenne() {
    const cv = $("c-eqmoy"), [g, W, H] = setup(cv), n = C.traj.n, T = tCur, k = st.notion, M = C.moy.m[k];
    const L = 52, R = 14, T0 = 12, B = 34, pw = W - L - R, ph = H - T0 - B;
    $("eqmoytitle").textContent = tr("eq_moy_title", { notion: nom(k) });
    info("eqmoyinfo", [tr("eq_moy_note")]);
    if (pw < 40 || ph < 40 || T < 1 || !M) return;
    // une valeur par colonne de pixels au plus (la dernière de la colonne)
    const pas = Math.max(1, Math.floor(T / pw)), pts = [];
    for (let t = 1; t <= T; t += pas) pts.push(t);
    if (pts[pts.length - 1] !== T) pts.push(T);
    let lo = 0, hi = 0;
    for (const t of pts) for (let i = 0; i < n; i++) { const v = M[t * n + i]; if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const span = hi - lo || 1; lo -= 0.08 * span; hi += 0.08 * span;
    const X = t => L + (T > 1 ? (t - 1) / (T - 1) : 0.5) * pw, Y = v => T0 + (1 - (v - lo) / (hi - lo)) * ph, font = Charts.css("--font");
    g.font = `11px ${font}`; g.textAlign = "right"; g.textBaseline = "middle"; g.lineWidth = 1;
    const ys = niceStep(hi - lo, Math.max(3, Math.floor(ph / 44)));
    for (let y = Math.ceil(lo / ys) * ys; y <= hi + 1e-9; y += ys) {
      const zero = Math.abs(y) < ys * 1e-6;
      g.strokeStyle = zero ? Charts.css("--line-strong") : Charts.css("--grid"); g.lineWidth = zero ? 1.5 : 1;
      g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(L + pw, Y(y)); g.stroke();
      g.fillStyle = Charts.css("--muted"); g.fillText(fmt(Math.round(y / ys) * ys), L - 7, Y(y));
    }
    g.textAlign = "center"; g.textBaseline = "top";
    const xs = Math.max(1, Math.round(niceStep(T, Math.max(2, Math.floor(pw / 80)))));
    for (let t = xs; t <= T; t += xs) { g.fillStyle = Charts.css("--muted"); g.fillText(String(t), X(t), T0 + ph + 6); }
    g.fillText(tr("eq_moy_x"), L + pw / 2, T0 + ph + 20);
    g.save(); g.translate(12, T0 + ph / 2); g.rotate(-Math.PI / 2); g.textBaseline = "middle"; g.fillText(tr("eq_moy_y", { u: unite() }), 0, 0); g.restore();
    for (let i = 0; i < n; i++) {
      g.strokeStyle = acol(i); g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
      let on = false;
      for (const t of pts) { const v = M[t * n + i]; if (!Number.isFinite(v)) { on = false; continue; } const x = X(t), y = Y(v); on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; }
      g.stroke();
    }
    g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.strokeRect(L + 0.5, T0 + 0.5, pw - 1, ph - 1);
  }

  /* =============================================================================
     6. Indicateurs à l'instant t (sans verdict) et identité des aires pour un agent
     ============================================================================= */
  /** Valeurs v_i(B_j) à l'instant t sur les biens de l'échelle : [a, t) pour les fenêtres, [0, t) sinon */
  function valeursA(t) {
    const n = C.traj.n;
    if (st.echelle === "fenetre") { const a = Math.max(0, t - C.win); return { a, P: E.instant(C.traj, C.v, C.w, a, t).P }; }
    return { a: 0, P: C.pre.P.subarray(t * n * n, (t + 1) * n * n) };
  }
  function renderIndicateurs() {
    const n = C.traj.n, t = tCur, cols = tr("eq_ind_cols");
    $("eqindtitle").textContent = tr("eq_ind_title", { t });
    info("eqindinfo", [tr("eq_ind_hint") + (estCout() ? " " + tr("eq_ind_hint_cout") : ""), hetero() && tr("eq_hetero")], hetero());
    if (t < 1) { $("eqind").innerHTML = ""; $("eqindwhere").textContent = ""; return; }
    const { a, P } = valeursA(t), I = E.indicateurs(P, n, C.w), rtv = E.rtvAgents(C.traj, a, t);
    $("eqindwhere").textContent = st.echelle === "fenetre" ? tr("eq_ind_where_fen", { a, t }) : tr("eq_ind_where_pre", { t });
    let h = `<colgroup><col class="ca">${'<col class="cv">'.repeat(3)}</colgroup><thead><tr>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>`;
    for (let i = 0; i < n; i++) h += `<tr data-agent="${i}" class="${i === st.agent ? "sel" : ""}" tabindex="0"><th>${chipName(i)}</th>` +
      `<td class="num">${fmt(I.v[i])}</td><td class="num">${fmt(I.v[i] / C.w[i])}</td><td class="num">${fmt(rtv[i])}</td></tr>`;
    const tot = (lab, v) => `<tr class="tot"><th colspan="3">${lab}</th><td class="num">${fmt(v)}</td></tr>`;
    const dp = E.dPeriodique(C.exactes, t);
    h += "</tbody><tfoot>" + tot(tr("eq_ind_util"), I.util) + tot(tr("eq_ind_egal"), I.egal) + tot(tr("eq_ind_nash"), I.nash) +
      `<tr class="tot" id="eqdper"><th colspan="3">${tr("eq_ind_dper")}<small>${tr("eq_ind_dper_h")}</small></th><td class="num">${dp === null ? tr("eq_ind_dper_aucun") : dp}</td></tr></tfoot>`;
    $("eqind").innerHTML = h;
    $("eqind").querySelectorAll("tr[data-agent]").forEach(r => {
      const pick = () => { st.agent = +r.dataset.agent; save(); renderIndicateurs(); };
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
    renderIdentite();
  }
  const ID_TEX = "\\sum_{t<T} \\frac{u_i(t)}{\\sigma_i} = T\\,\\frac{u_i(0)}{\\sigma_i} + x_i \\sum_{t<T} t - \\sum_{t<T} N_i(t) + \\sum_{t<T} \\Gamma_i(t)";
  function renderIdentite() {
    const n = C.traj.n, T = tCur;
    if (st.agent >= n) st.agent = 0;
    const i = st.agent, A = E.airesIdentite(sim, i, T), rows = tr("eq_id_rows");
    $("eqidtitle").textContent = tr("eq_id_title", { a: aname(i), t: T });
    $("eqidagents").innerHTML = Array.from({ length: n }, (_, j) => `<button type="button" class="chip${j === i ? " on" : ""}" data-agent="${j}" style="background:${avar(j)}" ` +
      `aria-pressed="${j === i}" title="${esc(tr("eq_id_pick", { a: aname(j) }))}">${NAMES[j]}</button>`).join("");
    $("eqidagents").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { st.agent = +b.dataset.agent; save(); renderIndicateurs(); }));
    if (!$("eqidtex").dataset.ok) { tex($("eqidtex"), ID_TEX); $("eqidtex").dataset.ok = "1"; }
    const vals = [A.aireU, A.constante, A.aireN, A.aireG, A.ecart], sg = ["", "", "−", "+", ""];
    // l'écart s'écrit au même format que le reste (0,00 quand l'identité tient) ; sa valeur exacte est dans l'infobulle
    $("eqidtab").innerHTML = `<colgroup><col><col class="co"><col class="cv"></colgroup><tbody>` + rows.map((r, k) => `<tr class="${k === 4 ? "gap" : ""}"><th>${r}</th><td class="op">${sg[k]}</td>` +
      `<td class="num"${k === 4 ? ` title="${esc(ecartExact(vals[k]))}"` : ""}>${fmt(vals[k])}</td></tr>`).join("") + "</tbody>";
    info("eqidinfo", [tr(A.applicable ? "eq_id_note" : "eq_id_na")], !A.applicable);
  }
  /** Valeur exacte de l'écart de l'identité, pour l'infobulle : 0, ou la notation scientifique (erreur d'arrondi) */
  const ecartExact = v => {
    if (v === 0) return tr("eq_id_exact") + " 0";
    const [m, e] = Math.abs(v).toExponential(1).split("e"), sup = d => [...d].map(c => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c]).join("");
    return `${tr("eq_id_exact")} ${v < 0 ? "−" : ""}${state.lang === "en" ? m : m.replace(".", ",")}·10${e[0] === "-" ? "⁻" : ""}${sup(e.replace(/^[+-]/, ""))}`;
  };

  /* =============================================================================
     Réglages (carte du haut)
     ============================================================================= */
  function tex(el, s) { if (window.katex) katex.render(s, el, { throwOnError: false, macros: { ...TEX_MACROS } }); else el.textContent = s; }
  const VAL_TEX = {
    comptage: "v_i(B) = |B|",
    part: "y_i(B) = \\frac{|B|}{L}",
    aire_n: "v_i(B) = \\sum_{k \\in B} (b - k)",
    utiles: "v_i(B) = |B| - \\sum_{k \\in B} \\gamma_i^B(k)",
    delai: "c_i(B) = \\frac{1}{L} \\sum_{k} \\frac{u_i^B(k)}{\\lambda_i}",
    delai_cumul: "c_i(B) = \\sum_{k} \\frac{u_i^B(k)}{\\lambda_i}",
    // nouvelles valuations (valuations.js) ; F : une gêne, v_i(B) = F(∅) − F(B)
    comptage_pondere: "v_i(B) = \\sigma_i\\,|B|",
    recence: "v_i(B) = \\sum_{k \\in B} \\delta_r^{\\,b-1-k}",
    ecarts: "F(B) = \\sum_{g} g^{\\,p}",
    exces: "F(B) = \\sum_{g} (g - d)^+",
    pertes: "F_i(B) = \\sum_{t} \\alpha\\,(x_i t - N)^+ - \\beta\\,(N - x_i t)^+",
    deficit: "F_i(B) = \\max_{t}\\, \\bigl(x_i t - N(t)\\bigr)^+",
    pic: "F_i(B) = \\max_{k}\\, u_i^B(k)",
    trou: "F(B) = \\max_{g}\\, g",
    pic_fin: "F_i(B) = \\tfrac{1}{2}\\bigl(\\max_{k} u_i^B(k) + u_i^B(b)\\bigr)",
    discrepance: "F_i(B) = \\max_{t}\\, \\bigl|N(t) - x_i t\\bigr|",
    rtv: "F_i(B) = \\sum_{g} \\bigl(g + 1 - 1/x_i\\bigr)^2",
    seches: "F(B) = \\#\\{g > d\\}",
  };
  /** Formule d'une valuation : les services utiles à mémoire δ < 1 s'écrivent par l'état final */
  const texVal = x => (x.id === "utiles" && x.delta !== 1 ? "v_i(B) = \\frac{u_i^{\\varnothing}(b) - u_i^{B}(b)}{\\sigma_i}" : VAL_TEX[x.id]);
  const ECH_TEX = {
    prefixe: "\\forall \\tau \\le t,\\; m_i\\bigl(B_i(\\tau)\\bigr) \\ge 0",
    fenetre: "\\forall \\tau \\le t,\\; m_i\\bigl([\\tau - w, \\tau)\\bigr) \\ge 0",
    moyenne: "\\bar m_i(t) = \\frac{1}{t} \\sum_{\\tau \\le t} m_i(\\tau) \\ge 0",
    final: "m_i\\bigl(B_i(t)\\bigr) \\ge 0",
  };
  const NOTION_TEX = {
    prop: "v_i(B_i) \\ge \\tfrac{1}{n}\\, v_i(M)",
    mms: "v_i(B_i) \\ge \\mathrm{MMS}_i = \\lfloor L/n \\rfloor",
    couverture: "N_i \\ge x_i\\, L",
    efx: "\\forall j\\, \\forall g \\in B_j,\\; v_i(B_i) \\ge v_i(B_j \\setminus \\{g\\})",
    wef1: "\\forall j\\, \\exists g \\in B_j,\\; \\frac{v_i(B_i)}{w_i} \\ge \\frac{v_i(B_j \\setminus \\{g\\})}{w_j}",
    eq: "\\forall i, j,\\; v_i(B_i) = v_j(B_j)",
    eq1: "\\forall i, j\\, \\exists g \\in B_j,\\; v_i(B_i) \\ge v_j(B_j \\setminus \\{g\\})",
    wprop: "v_i(B_i) \\ge w_i\\, v_i(M)",
    wprop1: "\\exists g \\in M \\setminus B_i,\\; v_i(B_i \\cup \\{g\\}) \\ge w_i\\, v_i(M)",
    ef: "\\forall j,\\; v_i(B_i) \\ge v_i(B_j)",
    ef1: "\\forall j\\, \\exists g \\in B_j,\\; v_i(B_i) \\ge v_i(B_j \\setminus \\{g\\})",
    wef: "\\forall j,\\; \\frac{v_i(B_i)}{w_i} \\ge \\frac{v_i(B_j)}{w_j}",
    quota: "\\bigl|\\,N_i - w_i\\,|M|\\,\\bigr| < 1",
  };
  const DROITS_TEX = {
    egaux: "w_i = 1/n",
    besoin: "w_i = x_i / X",
    rationne: "w_i \\propto x_i \\cdot \\min(1, 1/X)",
    contrat: "w_i = c_i \\,/ \\textstyle\\sum_j c_j",
    reference: "w_i = \\max(x_i, \\theta^*) \\text{ ou } x_i / X",
  };
  function renderDroits() {
    const n = sim.n, w = C && C.sim === sim ? C.w : droitsCourants(n), contrat = st.droits === "contrat";
    $("eqdroits").value = st.droits;
    $("eqdroits").title = plain(tr("eq_droits_hint_" + st.droits));
    tex($("eqdroitstex"), DROITS_TEX[st.droits]); $("eqdroitsbox").title = $("eqdroits").title;
    $("eqwhead").hidden = !contrat;
    $("eqwtab").innerHTML = Array.from({ length: n }, (_, i) => `<tr data-agent="${i}"><td>${chipName(i)}</td>` +
      `<td class="x">${fracStr(sim.lam[i], sim.sig[i])}</td>` +
      (contrat ? `<td><input type="number" id="eqc-${i}" min="0" step="any" value="${st.contrat[i]}" aria-label="${tr("eq_col_saisi")} ${NAMES[i]}"></td>` : "") +
      `<td class="w">${fmt(w[i])}</td></tr>`).join("");
    $("eqwtab").querySelectorAll("input").forEach(inp => {
      inp.addEventListener("change", () => {
        const i = +inp.id.split("-")[1], v = Number(inp.value);
        if (!Number.isFinite(v) || v <= 0) { flash(tr("eq_err_contrat"), "eqwmsg"); inp.value = st.contrat[i]; return; }
        st.contrat = st.contrat.slice(); st.contrat[i] = v; changed();
      });
      inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
    });
  }
  /** Menu des notions, groupées par famille ; une notion indisponible reste visible, grisée, avec sa raison */
  function renderNotions() {
    $("eqnotion").innerHTML = Object.keys(E.FAMILLES).map(f => `<optgroup label="${esc(tr("eq_fam_" + f))}">` +
      E.FAMILLES[f].map(k => `<option value="${k}">${esc(nom(k))}</option>`).join("") + "</optgroup>").join("");
  }
  /** Menu des valuations, groupées par classe (valuations.js) ; le délai couvre le délai moyen et le délai cumulé */
  function renderVals() {
    $("eqval").innerHTML = Object.keys(V.GROUPES).map(g => `<optgroup label="${esc(tr("eq_grp_" + g))}">` +
      V.GROUPES[g].map(id => `<option value="${id}">${esc(plain(tr("eq_val_" + id)))}</option>`).join("") + "</optgroup>").join("");
  }
  /** Réglages de la valuation choisie : seulement ceux qu'elle utilise */
  function renderParams(c) {
    const box = $("eqparams"), x = specDe(c), keys = V.INFO[x.id].params, sig = keys.join(",") + "|" + state.lang;
    if (box.dataset.k !== sig) {
      box.dataset.k = sig;
      box.innerHTML = keys.map(k => `<label title="${esc(plain(tr("eq_par_hint_" + k)))}"><span>${tr("eq_par_" + k)}</span>` +
        `<input type="number" id="eqp-${k}" ${k === "d" ? `min="0" step="1" placeholder="${esc(tr("eq_par_auto"))}"` : 'step="any"'}></label>`).join("");
      box.querySelectorAll("input").forEach(inp => {
        inp.addEventListener("change", () => setParam(inp.id.slice(4), inp));
        inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); });
      });
    }
    for (const k of keys) { const inp = $("eqp-" + k); if (document.activeElement !== inp) inp.value = x[k] === null ? "" : x[k]; }
  }
  /** Un réglage saisi : refusé (et remis) s'il sort de son domaine, avec α ≥ β */
  function setParam(k, inp) {
    const c = cible(), x = specDe(c), raw = inp.value.trim(), v = raw === "" ? (k === "d" ? null : NaN) : Number(raw.replace(",", "."));
    const ok = (v === null || Number.isFinite(v)) && V.PARAMS[k].ok(v) && !(k === "beta" && v > x.alpha) && !(k === "alpha" && v < x.beta);
    if (!ok) { flash(tr("eq_par_err", { dom: tr("eq_par_dom")[k] }), "eqvalmsg"); inp.value = x[k] === null ? "" : x[k]; return; }
    if (v === x[k]) return;
    c.params = { ...c.params, [k]: v };
    notionOk(); changed();
  }
  /* ---------- Vérification de classe : tous les paquets de [0, T), T ≤ 10, pour un agent et ses paramètres ---------- */
  let verif = null;
  function renderVerif() {
    const box = $("eqverifbox");
    $("eqverif").setAttribute("aria-expanded", !box.hidden);
    if (box.hidden) return;
    const n = sim.n, i = agentVal(), x = specDe(st.parAgent ? valAgent(i) : st), T = st.verifT;
    const ag = { u0: sim.U(0, i), lam: sim.lam[i], sig: sim.sig[i] }, key = [x.cle, ag.u0, ag.lam, ag.sig, T].join("|");
    if (!verif || verif.key !== key) verif = { key, r: V.classe(x, ag, T) };
    const r = verif.r, P = tr("eq_verif_props"), e = A => (A.length ? `{${A.join(", ")}}` : "∅");
    let h = `<div class="eqvhead"><select id="eqvagent" aria-label="${esc(tr("eq_verif_agent"))}">` +
      Array.from({ length: n }, (_, j) => `<option value="${j}"${j === i ? " selected" : ""}>${esc(tr("eq_verif_agent"))} ${esc(aname(j))}</option>`).join("") + "</select>" +
      `<select id="eqvT" aria-label="T">${[4, 5, 6, 7, 8, 9, 10].map(t => `<option value="${t}"${t === T ? " selected" : ""}>T = ${t}</option>`).join("")}</select>` +
      `<span>${tr("eq_verif_head", { k: r.paquets })}</span></div><table><tbody>`;
    for (const k of ["mono", "add", "sousmod", "sousadd"]) {
      const v = r.viol[k];
      h += `<tr><th>${P[k]}</th><td class="${v ? "no" : "ok"}"${v ? ` title="${esc(tr("eq_verif_non_t", { v, e: r.essais[k] }))}"` : ""}>` +
        `${v ? tr("eq_verif_non", { v, e: r.essais[k] }) : tr("eq_verif_oui")}</td></tr>`;
    }
    h += "</tbody></table>";
    // un contre-exemple : la première propriété violée (monotonie, sous-modularité, sous-additivité, additivité)
    const k = ["mono", "sousmod", "sousadd", "add"].find(q => r.viol[q]), c = k && r.ex[k];
    if (c) {
      const ex = k === "mono" ? `A = ${e(c.A)}, g = ${c.g} : v(A) = ${fmt(c.vA)} > v(A ∪ {g}) = ${fmt(c.vAg)}`
        : k === "sousmod" ? `A = ${e(c.A)} ⊂ B = ${e(c.B)}, g = ${c.g} : v(A ∪ {g}) − v(A) = ${fmt(c.mA)} < v(B ∪ {g}) − v(B) = ${fmt(c.mB)}`
          : k === "sousadd" ? `A = ${e(c.A)}, B = ${e(c.B)} : v(A ∪ B) = ${fmt(c.vAB)} > v(A) + v(B) = ${fmt(c.vA + c.vB)}`
            : `A = ${e(c.A)} : v(A) = ${fmt(c.vA)} ≠ Σ<sub>k ∈ A</sub> v({k}) = ${fmt(c.somme)}`;
      h += `<p class="eqvex"><b>${tr("eq_verif_ex", { p: P[k] })}</b><br>${ex}</p>`;
    }
    box.innerHTML = h;
    $("eqvagent").addEventListener("change", ev => { st.agent = +ev.target.value; save(); renderControls(); if (C && C.sim === sim) renderIndicateurs(); });
    $("eqvT").addEventListener("change", ev => { st.verifT = +ev.target.value; save(); renderVerif(); });
  }
  function renderControls() {
    notionOk();
    const c = cible(), x = specDe(c), cout = E.COUTS.includes(c.val), v = valE(), n = sim.n;
    // valuation par agent : la case, puis l'agent dont on règle la valuation
    $("eqparagent").checked = st.parAgent;
    $("eqparagentbox").title = plain(tr("eq_paragent_hint"));
    const va = $("eqvalagents"), a = agentVal();
    va.hidden = !st.parAgent;
    va.innerHTML = !st.parAgent ? "" : Array.from({ length: n }, (_, j) => `<button type="button" class="chip${j === a ? " on" : ""}" data-agent="${j}" ` +
      `style="background:${avar(j)}" aria-pressed="${j === a}" title="${esc(tr("eq_valagent", { a: aname(j) }) + " : " + plain(tr("eq_val_" + valAgent(j).val)))}">${NAMES[j]}</button>`).join("");
    va.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { st.agent = +b.dataset.agent; save(); renderControls(); if (C && C.sim === sim) renderIndicateurs(); }));
    $("eqval").value = cout ? "delai" : c.val;
    $("v-eq").classList.toggle("eqlarge", specsE().some(y => LARGES.includes(y.id)));
    $("eqdelai").hidden = !cout;
    $("eqdelai").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === c.val));
    const vn = "eq_valnote_" + c.val, vt = tr(vn);           // note de la valuation (⚠ : un avertissement)
    info("eqvalinfo", [vt === vn ? "" : vt.replace(/^⚠\s*/, "")], vt.startsWith("⚠"));
    const t = texVal(x);
    tex($("eqvaltex"), t); $("eqvalbox").title = plain(tr("eq_val_hint_" + c.val) + (t[0] === "F" ? " " + tr("eq_val_gene") : ""));
    const k = V.classeDe(x), bd = $("eqbadge");
    bd.className = "eqbadge " + k; bd.textContent = tr("eq_cls_" + k); bd.title = plain(tr("eq_cls_hint_" + k));
    $("eqverif").title = plain(tr("eq_verif_hint"));
    $("eqbrutebox").title = plain(tr("eq_brute_hint"));
    $("eqjustbox").title = plain(tr("eq_g_justesse_hint"));
    renderParams(c); renderVerif();
    $("eqnotion").querySelectorAll("option").forEach(o => {
      const why = E.pourquoiPas(v, o.value);
      o.disabled = !!why; o.title = why ? plain(tr(why)) : "";
    });
    $("eqnotion").value = st.notion;
    tex($("eqnotiontex"), st.notion === "mms" && E.descr(v).part ? "y_i(B_i) \\ge \\lfloor L/n \\rfloor / L" : NOTION_TEX[st.notion]);
    $("eqnotionbox").title = plain(tr("eq_def_" + st.notion) + (estCout() && st.notion !== "ef" ? " " + tr("eq_def_delai") : ""));
    info("eqnotioninfo", [st.notion === "couverture" && tr("eq_couv_note")]);
    $("eqech").value = st.echelle; $("eqech").title = plain(tr("eq_ech_hint_" + st.echelle));
    tex($("eqechtex"), ECH_TEX[st.echelle]); $("eqechbox").title = plain(tr("eq_ech_hint_" + st.echelle));
    $("eqw").value = st.w; $("eqw").max = MAX_T;
    $("eqwbox").classList.toggle("dim", st.echelle !== "fenetre");
    $("eqfrisetitle").innerHTML = tr("eq_frise_title", { notion: nom(st.notion), val: bas(nomVal()) });
    theme = CE.theme(); renderLegende();
  }
  function renderStatus() {
    if (!C) return;
    const L = [];                                         // seulement les avertissements ; rien sinon
    if (C.pas > 1) L.push(tr("eq_status_pas", { w: C.win, p: C.pas }));
    const cap = maxT();
    if (Math.floor(tc) > cap) L.push(cap < MAX_T ? tr("eq_cap_lent", { max: cap }) : tr("eq_cap", { max: MAX_T }));
    $("eqstatus").textContent = L.join(" ");
  }
  function flash(html, id) {
    const m = $(id); m.innerHTML = html; m.hidden = false;
    clearTimeout(m._t); m._t = setTimeout(() => { m.hidden = true; }, 6000);
  }

  /* ---------- Mises à jour ---------- */
  /** Synthèse, matrice, courbe et état, à l'instant tCur */
  function renderViews() {
    theme = CE.theme();
    renderSynthese(); renderMatrice(); drawCourbe(); renderLegendeCourbe(); drawMoyenne(); renderIndicateurs(); renderStatus();
    viewsT = tCur; viewsAt = performance.now(); viewsStale = false;
  }
  function renderAll() {
    if (!visible() || !C || C.sim !== sim) return;
    renderControls(); renderDroits(); drawFrise(); renderViews();
  }
  /** Après un changement de réglage qui touche aux calculs : même horizon (dans la limite de maxT(), qui dépend de la valuation) */
  function changed() {
    save();
    tCur = Math.min(maxT(), Math.max(0, Math.floor(tc)));
    calcule(Math.min(maxT(), C && C.sim === sim && C.T >= tCur ? C.T : horizon(tCur)));
    renderAll();
  }
  function choisirNotion(k) { st.notion = k; save(); renderControls(); drawFrise(); renderViews(); }
  /**
   * Une image de la lecture (appelée par le rendu d'app.js quand l'onglet est ouvert) : frise à chaque image ;
   * synthèse, matrice et courbe quand l'instant entier change, au plus 4 fois par seconde pendant la lecture.
   * Renvoie vrai s'il reste une mise à jour à faire (une autre image est alors demandée).
   */
  function frame(t, live) {
    if (!visible()) return false;
    tCur = Math.min(maxT(), Math.max(0, Math.floor(t)));
    if (!pret(tCur)) return false;
    drawFrise();
    if (viewsStale || tCur !== viewsT) {
      if (!live || performance.now() - viewsAt > VIEWS_MS) renderViews();
      else { drawCourbe(); return true; }
    } else drawCourbe();
    return false;
  }
  /** L'onglet devient visible : recalcule si la simulation a changé */
  function show() {
    if (st.droits === "contrat" && !E.contratValide(st.contrat, sim.n)) st.contrat = null;
    clearTimeout(recalc); recalc = 0;
    if (C && C.sim !== sim) C = null;
    tCur = Math.min(maxT(), Math.max(0, Math.floor(tc)));
    pret(tCur); renderAll();
  }
  /** Textes de l'onglet (langue) */
  function renderStatic() {
    const o = tr("eq_droits_opts");
    $("eqdroits").innerHTML = E.DROITS.map(k => `<option value="${k}">${o[k]}</option>`).join("");
    $("eqdroits").value = st.droits;
    renderVals(); renderNotions(); delete $("eqidtex").dataset.ok;
    renderAll();
  }

  /** Image d'un tracé : titre au-dessus, fond opaque (comme les autres PNG du simulateur) */
  function exportPng(id, title, name) {
    const cv = $(id), dpr = window.devicePixelRatio || 1, head = 34 * dpr, out = document.createElement("canvas");
    out.width = cv.width; out.height = cv.height + head;
    const g = out.getContext("2d");
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, out.width, out.height);
    g.scale(dpr, dpr); g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${Charts.css("--font")}`; g.textBaseline = "top";
    g.fillText(title, 12, 10);
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, head);
    out.toBlob(b => download(`${name}_${stamp()}_t${tCur}.png`, b), "image/png");
  }

  /** PNG de la frise : le titre, les pastilles des agents, la frise, et la légende commune dessous (comme à l'écran) */
  function exportFrise() {
    const cv = $("c-eqfrise"), dpr = window.devicePixelRatio || 1, Wc = cv.width / dpr, Hc = cv.height / dpr;
    const title = `${$("eqfrisetitle").textContent} · ${tr("eq_ech_" + st.echelle)}${st.echelle === "fenetre" ? " w = " + C.win : ""}`;
    if (!F) { exportPng("c-eqfrise", title, "equite_frise"); return; }
    const head = 34, gauche = 32, bas_ = 58, font = Charts.css("--font"), out = document.createElement("canvas");
    const Wt = gauche + Wc, Ht = head + Hc + bas_;
    out.width = Math.round(Wt * dpr); out.height = Math.round(Ht * dpr);
    const g = out.getContext("2d"), rect = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
    g.scale(dpr, dpr);
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, Wt, Ht);
    g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${font}`; g.textBaseline = "top"; g.fillText(title, 12, 10);
    // pastilles, une par ligne d'agent
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 11px ${font}`;
    for (let i = 0; i < F.n; i++) {
      const y = head + F.T0 + (i + 0.5) * F.rh;
      g.fillStyle = acol(i); rect(gauche - 26, y - 11, 22, 22, 5); g.fill();
      g.fillStyle = "#fff"; g.fillText(NAMES[i], gauche - 15, y + 0.5);
    }
    g.drawImage(cv, gauche, head, Wc, Hc);
    // légende : les mots, la barre (même dégradé qu'à l'écran), les repères et l'unité
    const x0 = gauche + F.L, bw = Math.max(120, Math.min(420, F.pw - 90)), y0 = head + Hc + 6, X = p => x0 + p * bw;
    const lg = g.createLinearGradient(x0, 0, x0 + bw, 0);
    for (const [m, p] of CE.LEGENDE) lg.addColorStop(p, CE.marge(m, theme));
    g.font = `11px ${font}`; g.fillStyle = Charts.css("--muted"); g.textBaseline = "top";
    for (const [k, a, b] of CE.MOTS) g.fillText(tr(k), X((a + b) / 2), y0);
    rect(x0, y0 + 16, bw, 9, 4.5); g.fillStyle = lg; g.fill(); g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.stroke();
    g.font = `600 11px ${font}`; g.fillStyle = Charts.css("--fg");
    for (const m of CE.REPERES) { const x = X(CE.position(m)); g.fillRect(Math.round(x), y0 + 26, 1, 4); g.fillText(fmtRep(m), x, y0 + 32); }
    g.font = `11px ${font}`; g.fillStyle = Charts.css("--muted"); g.textAlign = "left"; g.fillText(unite(), x0 + bw + 10, y0 + 32);
    out.toBlob(b => download(`equite_frise_${stamp()}_t${tCur}.png`, b), "image/png");
  }

  function init() {
    load();
    renderVals(); renderNotions();
    // le délai : un seul choix du menu, moyen ou cumulé selon le bouton (on garde le dernier mode choisi)
    let modeDelai = st.val === "delai_cumul" ? "delai_cumul" : "delai";
    $("eqval").addEventListener("change", e => { const c = cible(); c.val = e.target.value === "delai" ? modeDelai : e.target.value; notionOk(); changed(); });
    $("eqdelai").addEventListener("click", e => {
      const b = e.target.closest("button"), c = cible(); if (!b || b.dataset.v === c.val) return;
      modeDelai = c.val = b.dataset.v; changed();
    });
    // valuation par agent : chacun part de la valuation globale (ou de la sienne, gardée)
    $("eqparagent").addEventListener("change", e => {
      st.parAgent = e.target.checked;
      if (st.parAgent) for (let i = 0; i < sim.n; i++) valAgent(i);
      notionOk(); changed();
    });
    $("eqverif").addEventListener("click", () => { $("eqverifbox").hidden = !$("eqverifbox").hidden; renderVerif(); });
    $("eqbrute").addEventListener("change", e => { st.brute = e.target.checked; save(); if (C && C.sim === sim) renderMatrice(); });
    $("eqjust").addEventListener("change", e => { st.justesse = e.target.checked; save(); if (C && C.sim === sim) renderMatrice(); });
    $("eqgt").addEventListener("input", e => jump(+e.target.value));
    $("eqnotion").addEventListener("change", e => choisirNotion(e.target.value));
    $("eqech").addEventListener("change", e => { st.echelle = e.target.value; save(); renderControls(); drawFrise(); renderViews(); });
    $("eqdroits").addEventListener("change", e => { st.droits = e.target.value; changed(); });
    $("eqw").addEventListener("change", e => {
      const v = Number(e.target.value);
      if (!Number.isInteger(v) || v < 1) { e.target.value = st.w; return; }
      st.w = Math.min(MAX_T, v); e.target.value = st.w;
      if (st.echelle !== "fenetre") st.echelle = "fenetre";
      changed();
    });
    $("eqw").addEventListener("keydown", e => { if (e.key === "Enter") e.target.blur(); });
    // frise : survol, et clic pour aller à cet instant
    const fr = $("c-eqfrise");
    fr.addEventListener("pointermove", e => { const r = fr.getBoundingClientRect(); hovF = { x: e.clientX - r.left, y: e.clientY - r.top }; renderTipF(); });
    fr.addEventListener("pointerleave", () => { hovF = null; tip(fr).hidden = true; });
    fr.addEventListener("click", () => { if (hovF && hovF.t && st.echelle !== "final") jump(hovF.t); });
    // courbe : survol, et clic pour choisir cette taille de fenêtre
    const cc = $("c-eqcourbe");
    cc.addEventListener("pointermove", e => { const r = cc.getBoundingClientRect(); hovC = { x: e.clientX - r.left, y: e.clientY - r.top }; drawCourbe(); });
    cc.addEventListener("pointerleave", () => { hovC = null; tip(cc).hidden = true; drawCourbe(); });
    cc.addEventListener("click", () => { if (hovC && hovC.d) { st.w = hovC.d.win; st.echelle = "fenetre"; changed(); } });
    $("eqpngfrise").addEventListener("click", exportFrise);
    $("eqpngcourbe").addEventListener("click", () => exportPng("c-eqcourbe", `${tr("eq_courbe_title")} · ${nomVal()} · t = ${tCur}`, "equite_marge_w"));
    $("eqpngmoy").addEventListener("click", () => exportPng("c-eqmoy", `${$("eqmoytitle").textContent} · ${nomVal()} · t = ${tCur}`, "equite_moyenne"));
  }

  // frise : géométrie du dernier tracé et marges affichées à l'instant t ; graphe : la matrice et les arêtes du dernier
  // graphe (tests : alignement, matrice selon la notion, graphe d'envie)
  return { init, show, frame, renderStatic, get state() { return st; }, get calc() { return C; },
    get graphe() { return GR; },
    get frise() { return F && { rh: F.rh, T0: F.T0, n: F.n, t: F.t, k: F.k, m: F.times.length ? Array.from({ length: F.n }, (_, i) => F.M[F.t * F.n + i]) : null }; } };
})();
