/* =============================================================================
   Onglet « Équité » : mesure, sur la trajectoire de la simulation, à quel point des notions d'équité sont respectées,
   EN DIRECT : tout se lit à l'instant t de la lecture (barre du haut, comme en Simulation et en Analyse).
   Calculs : equite.js ; ici, les réglages et les quatre vues (frise, synthèse, matrice d'envie, marge minimale selon w).

   Les marges à l'instant t ne dépendent que des instants d'avant t : on calcule une fois jusqu'à un horizon T ≥ t
   (doublé quand la lecture le dépasse, 20 000 au plus), puis on lit les résultats à t. La frise suit la fenêtre de
   temps de la simulation (horizon, ou « tout »). Synthèse, matrice et courbe : au plus 4 fois par seconde pendant la
   lecture. L'onglet lit la simulation (sim.ensure la prolonge, à l'identique) et ne la modifie pas.

   Valuations (valuations.js) : un menu groupé par classe (additives, sous-modulaires, XOS, non monotones), la formule
   dessous, un badge de classe et « vérifier » (tous les paquets sur T ≤ 10 instants, pour un agent) ; seuls les réglages
   de la valuation choisie sont affichés. « Par agent » : chaque agent a sa valuation (et ses réglages) et juge avec elle.
   Rejeu à mémoire δ < 1 de l'aire ou du pic (plus coûteux) : l'horizon analysé est plafonné, et on le dit.

   Chargé avant app.js : il n'utilise les globales d'app.js (sim, state, tr, fmt, $, esc, avar, acol, aname, chipName,
   NAMES, fracStr, download, stamp, windowRange, jump, Charts, TEX_MACROS) qu'une fois la page démarrée.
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
    agent: 0, verifT: 7 };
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
  /** Unité d'une valuation ; les écarts convexes sont en instants à la puissance p */
  function uniteDe(x) {
    const u = tr("eq_unit_" + x.id);
    return x.id !== "ecarts" || x.p === 1 ? u : u + ({ 2: "²", 3: "³" }[x.p] || "^" + fmt(x.p));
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

  /* ---------- Couleurs : échelle divergente rouge (violée), gris (0), bleu (respectée) ---------- */
  function rgb(c) {
    c = String(c).trim();
    if (c[0] === "#") {
      if (c.length === 4) c = "#" + [...c.slice(1)].map(h => h + h).join("");
      const v = parseInt(c.slice(1, 7), 16);
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    }
    const m = c.match(/\d+(\.\d+)?/g);
    return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
  }
  const mix = (a, b, f) => `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(",")})`;
  function palette() { return { neg: rgb(Charts.css("--eq-neg")), mid: rgb(Charts.css("--eq-mid")), pos: rgb(Charts.css("--eq-pos")) }; }
  /** Bornes de l'échelle : la pire violation (min ≤ 0) et la plus grande marge respectée (max ≥ 0).
      Les deux côtés partagent la même intensité S = max(|min|, max) : le côté qui domine se voit plus foncé. */
  function bornes(vals, k) {
    let neg = 0, pos = 0;
    for (const m of vals) { if (!Number.isFinite(m)) continue; if (E.violee(k, m)) neg = Math.max(neg, -m); else pos = Math.max(pos, m); }
    const S = Math.max(neg, pos) || 1;
    return { neg: S, pos: S, min: -neg, max: pos };
  }
  // intensité d'un écart a ≥ 0 à 0 : une violation est toujours bien visible (au moins 30 % de rouge), même minuscule
  const rouge = (a, sc, P, cap = 1) => mix(P.mid, P.neg, cap * (0.3 + 0.7 * Math.sqrt(Math.min(1, a / sc.neg))));
  const bleu = (a, sc, P, cap = 1) => mix(P.mid, P.pos, cap * (0.15 + 0.85 * Math.sqrt(Math.min(1, a / sc.pos))));
  /** Couleur d'une marge */
  function couleur(m, k, sc, P, cap = 1) {
    if (!Number.isFinite(m)) return null;
    if (E.violee(k, m)) return rouge(-m, sc, P, cap);
    if (m <= E.EPS) return mix(P.mid, P.mid, 0);
    return bleu(m, sc, P, cap);
  }
  /** Dégradé de la légende, proportionnel : de la pire violation (en bas) à la plus grande marge (en haut), le 0 à sa place.
      Renvoie le dégradé CSS, ses arrêts { c, p } (p de 0 en bas à 1 en haut, pour le PNG) et la position z du 0. */
  function gradient(sc, P) {
    const span = sc.max - sc.min, mid = mix(P.mid, P.mid, 0);
    if (!(span > 0)) return { bg: mid, stops: [{ c: mid, p: 0 }, { c: mid, p: 1 }], z: null };
    const z = -sc.min / span, N = 24, stops = [];
    if (z > 0) for (let s = 0; s <= N; s++) stops.push({ c: rouge(-sc.min * (1 - s / N), sc, P), p: Math.max(0, z - 0.006) * s / N });
    stops.push({ c: mid, p: z });
    if (z < 1) for (let s = 0; s <= N; s++) stops.push({ c: bleu(sc.max * s / N, sc, P), p: Math.min(1, z + 0.006) + (1 - Math.min(1, z + 0.006)) * s / N });
    return { bg: `linear-gradient(0deg, ${stops.map(s => `${s.c} ${(100 * s.p).toFixed(2)}%`).join(", ")})`, stops, z };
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
  function placeTip(el, cv, x, y) {
    el.hidden = false;
    const bw = cv.parentElement.clientWidth, tw = el.offsetWidth;
    el.style.left = (x + 14 + tw > bw ? Math.max(0, x - 14 - tw) : x + 14) + "px";
    el.style.top = Math.max(0, y - 10) + "px";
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
  function drawFrise() {
    const cv = $("c-eqfrise"), box = cv.parentElement, n = C.traj.n, t = tCur;
    box.parentElement.style.setProperty("--rows", n);       // la frise et sa légende
    const [g, W, H] = setup(cv);
    const { res } = echelle(), k = st.notion, M = res.m[k], fin = st.echelle === "final";
    const L = 40, R = 12, T0 = 6, B = 26, pw = W - L - R, rh = Math.min(30, (H - T0 - B) / n);
    F = null;
    if (pw < 40) { tip(cv).hidden = true; return; }
    const P = palette(), font = Charts.css("--font");
    const [x0, x1] = windowRange(), X = v => L + (v - x0) / (x1 - x0) * pw;
    // instants évalués visibles : dans ]x0, t] ; la case de l'instant τ va de l'instant évalué précédent à τ
    const all = res.times, ja = E.nbJusqua(all, x0), jb = E.nbJusqua(all, t), times = fin ? (t >= 1 ? [t] : []) : all.slice(ja, jb);
    const avant = j => (j > 0 ? all[j - 1] : all[0] - 1);   // instant évalué qui précède all[j]
    const vals = [];
    for (const u of times) for (let i = 0; i < n; i++) vals.push(M[u * n + i]);
    const sc = bornes(vals, k);
    if (fin) {
      g.font = `11px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
      for (let i = 0; i < n; i++) {
        const m = times.length ? M[t * n + i] : NaN, col = couleur(m, k, sc, P);
        if (col) { g.fillStyle = col; g.fillRect(L, T0 + i * rh + 1, pw, rh - 2); }
        g.fillStyle = Charts.css("--fg"); g.fillText(Number.isFinite(m) ? `${fmt(m)} ${uniteI(i)}` : "—", L + pw / 2, T0 + (i + 0.5) * rh);
      }
    } else if (pw / Math.max(1, x1 - x0) >= 3) {             // assez de place : une case par instant évalué
      for (let j = 0; j < times.length; j++) {
        const xa = Math.max(L, X(avant(ja + j))), xb = X(times[j]);
        for (let i = 0; i < n; i++) {
          const col = couleur(M[times[j] * n + i], k, sc, P); if (!col) continue;
          g.fillStyle = col; g.fillRect(xa + 0.5, T0 + i * rh + 1, Math.max(1, xb - xa - 1), rh - 2);
        }
      }
    } else {                                                 // plus d'instants que de pixels : la pire marge de chaque colonne
      const cols = Math.ceil(pw), worst = new Float64Array(cols * n).fill(Infinity);
      for (let j = 0; j < times.length; j++) {
        const ca = Math.max(0, Math.floor(X(avant(ja + j)) - L)), cb = Math.min(cols - 1, Math.max(ca, Math.ceil(X(times[j]) - L) - 1));
        for (let c = ca; c <= cb; c++) for (let i = 0; i < n; i++) { const m = M[times[j] * n + i]; if (m < worst[c * n + i]) worst[c * n + i] = m; }
      }
      for (let i = 0; i < n; i++) {
        let c = 0;
        while (c < cols) {                                     // regroupe les pixels voisins de même couleur
          const col = couleur(worst[c * n + i], k, sc, P); let c2 = c + 1;
          while (c2 < cols && couleur(worst[c2 * n + i], k, sc, P) === col) c2++;
          if (col) { g.fillStyle = col; g.fillRect(L + c, T0 + i * rh + 1, c2 - c, rh - 2); }
          c = c2;
        }
      }
    }
    // agents
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = `600 11px ${font}`;
    for (let i = 0; i < n; i++) {
      const y = T0 + i * rh + rh / 2;
      g.fillStyle = acol(i); g.beginPath(); g.roundRect ? g.roundRect(8, y - 9, 22, 18, 4) : g.rect(8, y - 9, 22, 18); g.fill();
      g.fillStyle = "#fff"; g.fillText(NAMES[i], 19, y + 0.5);
    }
    // axe du temps et instant courant
    g.fillStyle = Charts.css("--muted"); g.font = `11px ${font}`; g.textBaseline = "top";
    if (fin) g.fillText(`t = ${t}`, L + pw / 2, T0 + n * rh + 7);
    else {
      const xs = Math.max(1, Math.round(niceStep(x1 - x0, Math.max(2, Math.floor(pw / 80)))));
      for (let u = Math.ceil(x0 / xs) * xs; u <= x1; u += xs) { g.fillText(String(u), X(u), T0 + n * rh + 7); g.fillRect(Math.round(X(u)), T0 + n * rh, 1, 4); }
      const x = X(t);
      if (x >= L - 1 && x <= L + pw + 1) { g.strokeStyle = Charts.css("--fg"); g.lineWidth = 2; g.beginPath(); g.moveTo(x, T0 - 2); g.lineTo(x, T0 + n * rh + 2); g.stroke(); }
    }
    // légende : de la pire violation à la plus grande marge, le 0 à sa place
    const gr = gradient(sc, P), bar = $("eqbar"), zero = $("eqbarzero"), hb = bar.clientHeight;
    F = { L, T0, pw, rh, n, x0, x1, X, times, k, M, fin, t, sc, gr };
    if (bar._bg !== gr.bg) { bar.style.background = bar._bg = gr.bg; }
    $("eqbarneg").textContent = fmt(sc.min); $("eqbarpos").textContent = fmt(sc.max);
    bar.parentElement.querySelector("span.lo").style.visibility = sc.min < 0 ? "" : "hidden";   // aucune violation : pas de « violée »
    bar.parentElement.querySelector("span.hi").style.visibility = sc.max > 0 ? "" : "hidden";
    zero.hidden = gr.z === null || gr.z * hb < 16 || (1 - gr.z) * hb < 16;   // sinon il chevaucherait une borne
    if (!zero.hidden) zero.style.bottom = `${(100 * gr.z).toFixed(2)}%`;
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
    const num = (k, v, title) => `<td class="num ${Number.isFinite(v) && E.violee(k, v) ? "viol" : ""}"${title ? ` title="${esc(title)}"` : ""}>${Number.isFinite(v) ? fmt(v) : "—"}</td>`;
    const cell = (k, s, fen) => `<td class="num pct ${s.viol ? "viol" : "okc"}">${pct(s.frac)}</td>${num(k, s.pire, ou(s, fen))}`;
    /** Pire marge des agents à l'instant t dans les marges M, et son agent */
    const pireA = M => { let fm = Infinity, fi = -1; if (t >= 1) for (let i = 0; i < n; i++) { const m = M[t * n + i]; if (m < fm) { fm = m; fi = i; } } return [fi < 0 ? NaN : fm, fi]; };
    const H = tr("eq_syn_cols").map(c => c.replace("{w}", C.win).replace("{T}", t));
    // largeurs de colonnes fixes (table-layout: fixed) : rien ne bouge quand t ou les valeurs changent
    let h = `<colgroup><col class="cn">${'<col class="cv">'.repeat(6)}</colgroup>` +
      `<thead><tr><th rowspan="2">${H[0]}</th><th colspan="2">${H[1]}</th><th colspan="2">${H[2]}</th><th>${H[3]}</th><th>${H[4]}</th></tr>` +
      `<tr><th>${H[5]}</th><th>${H[6]}</th><th>${H[5]}</th><th>${H[6]}</th><th>${H[7]}</th><th>${H[8]}</th></tr></thead><tbody>`;
    for (const k of K) {
      const [mm, mi] = pireA(C.moy.m[k]), [fm, fi] = pireA(C.pre.m[k]);
      h += `<tr data-notion="${k}" class="${k === st.notion ? "sel" : ""}" tabindex="0"><td><b>${nom(k)}</b></td>${cell(k, Sp[k], false)}${cell(k, Sf[k], true)}` +
        `${num(k, mm, mi >= 0 ? aname(mi) : "")}${num(k, fm, fi >= 0 ? aname(fi) : "")}</tr>`;
    }
    $("eqsyn").innerHTML = h + "</tbody>";
    // notions non calculées avec cette valuation
    const abs = [];
    if (!K.includes("mms")) abs.push(tr("eq_abs_mms"));
    if (!K.includes("eq")) abs.push(tr("eq_abs_eq"));
    if (!K.includes("quota")) abs.push(tr("eq_abs_quota"));
    if (!K.includes("couverture")) abs.push(tr("eq_abs_couv"));
    $("eqsynabs").textContent = abs.length ? tr("eq_syn_absentes", { L: abs.join(" ; ") }) + "." : "";
    $("eqsyntitle").textContent = tr("eq_syn_title", { val: bas(nomVal()), u: unite() });
    $("eqsynnote").textContent = C.pas > 1 ? tr("eq_syn_pas", { w: C.win, p: C.pas }) : "";
    $("eqsyn").querySelectorAll("tr[data-notion]").forEach(r => {
      const pick = () => choisirNotion(r.dataset.notion);
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  /* =============================================================================
     3. Matrice d'envie à l'instant t : M[i][j] = v_i(B_j) − v_i(B_i)
     ============================================================================= */
  function renderMatrice() {
    const n = C.traj.n, t = tCur, fen = st.echelle === "fenetre", a = fen ? Math.max(0, t - C.win) : 0;
    // préfixe : les valeurs gardées par le calcul (sans rejeu) ; fenêtre : rejeu des seuls biens de [a, t)
    const env = t < 1 ? Array.from({ length: n }, () => Array(n).fill(0)) : fen ? E.instant(C.traj, C.v, C.w, a, t).envie : E.envie(C.pre, t);
    const P = palette();
    let mx = 0; for (const row of env) for (const v of row) mx = Math.max(mx, Math.abs(v));
    const sc = { neg: mx || 1, pos: mx || 1 };
    let h = `<colgroup><col class="ch">${'<col class="cv">'.repeat(n)}</colgroup>` +
      `<thead><tr><th class="corner">${tr("eq_mat_corner")}</th>${Array.from({ length: n }, (_, j) => `<th>${chipName(j)}</th>`).join("")}</tr></thead><tbody>`;
    for (let i = 0; i < n; i++) {
      h += `<tr data-agent="${i}"><th>${chipName(i)}</th>`;
      for (let j = 0; j < n; j++) {
        const v = env[i][j];
        if (i === j) { h += `<td class="diag">—</td>`; continue; }
        const bg = couleur(-v, "ef", sc, P, 0.55), lab = tr(v > E.EPS ? "eq_mat_env" : "eq_mat_noenv", { i: esc(aname(i)), j: esc(aname(j)) });
        h += `<td style="background:${bg}" title="${lab}">${fmt(v)}</td>`;
      }
      h += "</tr>";
    }
    $("eqmat").innerHTML = h + "</tbody>";
    $("eqmat").style.setProperty("--n", n);
    $("eqmat").title = plain(tr(estCout() ? "eq_mat_hint_c" : "eq_mat_hint_v"));
    $("eqmattitle").textContent = tr("eq_mat_title", { t });
    $("eqmatwhere").textContent = fen ? tr("eq_mat_fen", { a, t }) : tr("eq_mat_pref", { t });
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
    $("eqcourbecalc").textContent = D.length < C.tailles.length ? tr("eq_courbe_calc", { k: D.length, n: C.tailles.length }) : "";
    const smp = D.filter(d => d.pas > 1 && d.win <= T);
    $("eqcourbesample").textContent = smp.length ? tr("eq_courbe_sample", { w: smp[0].win, p: Math.max(...smp.map(d => d.pas)) }) : "";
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
    $("eqmoynote").innerHTML = tr("eq_moy_note");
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
    $("eqind").title = plain(tr("eq_ind_hint") + (estCout() ? " " + tr("eq_ind_hint_cout") : ""));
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
    $("eqidnote").innerHTML = A.applicable ? tr("eq_id_note") : `<span class="minus">${tr("eq_id_na")}</span>`;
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
    const vn = "eq_valnote_" + c.val, vt = tr(vn);
    $("eqvalnote").innerHTML = vt === vn ? "" : vt;
    const t = texVal(x);
    tex($("eqvaltex"), t); $("eqvalbox").title = plain(tr("eq_val_hint_" + c.val) + (t[0] === "F" ? " " + tr("eq_val_gene") : ""));
    const k = V.classeDe(x), bd = $("eqbadge");
    bd.className = "eqbadge " + k; bd.textContent = tr("eq_cls_" + k); bd.title = plain(tr("eq_cls_hint_" + k));
    $("eqverif").title = plain(tr("eq_verif_hint"));
    renderParams(c); renderVerif();
    $("eqnotion").querySelectorAll("option").forEach(o => {
      const why = E.pourquoiPas(v, o.value);
      o.disabled = !!why; o.title = why ? plain(tr(why)) : "";
    });
    $("eqnotion").value = st.notion;
    tex($("eqnotiontex"), st.notion === "mms" && E.descr(v).part ? "y_i(B_i) \\ge \\lfloor L/n \\rfloor / L" : NOTION_TEX[st.notion]);
    $("eqnotionbox").title = plain(tr("eq_def_" + st.notion) + (estCout() && st.notion !== "ef" ? " " + tr("eq_def_delai") : ""));
    $("eqnotiondef").innerHTML = st.notion === "couverture" ? tr("eq_couv_note") : "";
    $("eqech").value = st.echelle; $("eqech").title = plain(tr("eq_ech_hint_" + st.echelle));
    tex($("eqechtex"), ECH_TEX[st.echelle]); $("eqechbox").title = plain(tr("eq_ech_hint_" + st.echelle));
    $("eqw").value = st.w; $("eqw").max = MAX_T;
    $("eqwbox").classList.toggle("dim", st.echelle !== "fenetre");
    $("eqfrisetitle").innerHTML = tr("eq_frise_title", { notion: nom(st.notion), val: bas(nomVal()) });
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
    const het = hetero();
    document.querySelectorAll("#v-eq .eqhetero").forEach(p => { p.hidden = !het; });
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

  /** PNG de la frise, avec sa légende à droite (barre proportionnelle, bornes, 0 et libellés, comme à l'écran) */
  function exportFrise() {
    const cv = $("c-eqfrise"), dpr = window.devicePixelRatio || 1, Wc = cv.width / dpr, Hc = cv.height / dpr, head = 34;
    const title = `${$("eqfrisetitle").textContent} · ${tr("eq_ech_" + st.echelle)}${st.echelle === "fenetre" ? " w = " + C.win : ""}`;
    if (!F) { exportPng("c-eqfrise", title, "equite_frise"); return; }
    const font = Charts.css("--font"), g0 = document.createElement("canvas").getContext("2d");
    g0.font = `600 12px ${font}`;
    const vmax = fmt(F.sc.max), vmin = fmt(F.sc.min), wv = Math.max(g0.measureText(vmax).width, g0.measureText(vmin).width, g0.measureText("0").width);
    g0.font = `12px ${font}`;
    const wl = Math.max(g0.measureText(tr("eq_resp")).width, g0.measureText(tr("eq_viol")).width);
    const legW = Math.ceil(14 + 10 + 6 + wv + 6 + wl + 12), out = document.createElement("canvas");
    out.width = Math.round((Wc + legW) * dpr); out.height = Math.round((Hc + head) * dpr);
    const g = out.getContext("2d");
    g.scale(dpr, dpr);
    g.fillStyle = Charts.css("--panel"); g.fillRect(0, 0, Wc + legW, Hc + head);
    g.fillStyle = Charts.css("--fg"); g.font = `600 14px ${font}`; g.textBaseline = "top"; g.fillText(title, 12, 10);
    g.drawImage(cv, 0, head, Wc, Hc);
    // barre : même hauteur que les lignes d'agents
    const x = Wc + 14, top = head + F.T0 + 1, h = F.n * F.rh - 2, lg = g.createLinearGradient(0, top + h, 0, top);
    for (const s of F.gr.stops) lg.addColorStop(Math.min(1, Math.max(0, s.p)), s.c);
    g.beginPath(); g.roundRect ? g.roundRect(x, top, 10, h, 5) : g.rect(x, top, 10, h);
    g.fillStyle = lg; g.fill(); g.strokeStyle = Charts.css("--line"); g.lineWidth = 1; g.stroke();
    const xv = x + 16, xl = xv + wv + 6, vis = { hi: F.sc.max > 0, lo: F.sc.min < 0 };
    g.textBaseline = "top"; g.font = `600 12px ${font}`; g.fillStyle = Charts.css("--fg"); g.fillText(vmax, xv, top);
    g.textBaseline = "bottom"; g.fillText(vmin, xv, top + h);
    g.font = `12px ${font}`; g.fillStyle = Charts.css("--muted");
    if (vis.hi) { g.textBaseline = "top"; g.fillText(tr("eq_resp"), xl, top); }
    if (vis.lo) { g.textBaseline = "bottom"; g.fillText(tr("eq_viol"), xl, top + h); }
    if (F.gr.z !== null && F.gr.z * h >= 16 && (1 - F.gr.z) * h >= 16) {      // le 0, s'il ne chevauche pas une borne
      const y = top + (1 - F.gr.z) * h;
      g.fillStyle = Charts.css("--fg"); g.fillRect(x - 2, y - 1, 14, 2);
      g.textBaseline = "middle"; g.font = `12px ${font}`; g.fillText("0", xv, y);
    }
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

  return { init, show, frame, renderStatic, get state() { return st; }, get calc() { return C; } };
})();
