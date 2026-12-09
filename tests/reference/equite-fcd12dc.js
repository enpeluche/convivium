/* =============================================================================
   Équité d'une trajectoire — aucune dépendance au DOM (se charge aussi dans Node, pour les tests).

   On lit une trajectoire simulée (s(t) et u(t)) ; on ne la modifie jamais. Chaque instant k est un bien
   indivisible attribué à s(k) ; le panier de i à l'instant t est B_i(t) = { k < t : s(k) = i }.

   Valuations (valeur d'un panier B pour l'agent i) :
     "comptage"  v_i(B) = |B| ;
     "utiles"    v_i(B) = Σ_{k∈B} (1 − γ_i^B(k)) : services utiles, la trajectoire u_i^B étant REJOUÉE en servant i
                 exactement aux instants de B, depuis son état au début des biens considérés ;
     "delai"     coût c_i(B) = (1/L) Σ_k u_i^B(k)/λ_i sur les L instants considérés (plus bas = mieux).
                 Pour les notions, on le change en gain : délai évité G_i(B) = c_i(∅) − c_i(B) (≥ 0, G(∅) = 0).
                 EF reste « c_i(B_i) ≤ c_i(B_j) » ; WPROP, WPROP1 et WEF portent sur G.

   Le rejeu suit la dynamique exacte du simulateur : σ_i(k) = F(k)·σ_i (puissance) et apports ponctuels q_i(k).
   L'apport s'applique avant le service : b = max(0, u + λ − q), puis, si i est servi, il retire min(σ, b) ;
   la part utile du service vaut min(σ_i(k), b)/σ_i(k). Sans puissance ni apport, c'est 1 − γ_i(k) avec
   γ_i(k) = max(0, σ_i − λ_i − u_i(k))/σ_i, et u_i^{B_i} redonne la trajectoire réelle.

   Notions (marge signée : positive = respectée, négative = violée), M = tous les biens de l'échelle :
     WPROP   v_i(B_i) − w_i v_i(M)
     WPROP1  max_{g ∈ M∖B_i} v_i(B_i ∪ {g}) − w_i v_i(M)        (si B_i = M : la marge de WPROP)
     EF      min_j [ v_i(B_i) − v_i(B_j) ]
     EF1     min_j [ v_i(B_i) − min_{g ∈ B_j} v_i(B_j ∖ {g}) ]   (si B_j = ∅ : v_i(B_i) − v_i(∅))
     WEF     min_j [ v_i(B_i) − (w_i/w_j) v_i(B_j) ]             (même signe que v_i(B_i)/w_i − v_i(B_j)/w_j)
     Quota   1 − |N_i − w_i |M||  (comptage seulement ; inégalité stricte : une marge nulle est une violation)

   Meilleur bien g (EF1, WPROP1) pour les valuations rejouées : recherche exacte et incrémentale. Retirer (ou ajouter)
   le service g décale l'état d'un écart d ≥ 0 après g ; cet écart évolue par une application croissante de d, la même
   pour tous les candidats, et le gain futur est croissant en d. Un candidat moins bon à la fois sur le score et sur d
   le reste donc pour toujours : on ne garde que la frontière de Pareto (score, d), en général de quelques éléments.

   Échelles : "prefixe" (B_i(t), pour chaque t = 1 … T), "fenetre" (biens de [t − w, t), rejeu depuis l'état RÉEL
   u_i(t − w)), "final" (t = T seulement, identique au préfixe en T).
   ============================================================================= */
"use strict";

const Equite = (() => {
  const Mdl = typeof Model === "object" && Model ? Model : typeof require === "function" ? require("./model.js") : null;
  const VALUATIONS = ["comptage", "utiles", "delai"];
  const DROITS = ["egaux", "besoin", "rationne", "contrat", "reference"];
  const ECHELLES = ["prefixe", "fenetre", "final"];
  const NOTIONS = ["wprop", "wprop1", "ef", "ef1", "wef", "quota"];
  const PAIRES = ["ef", "ef1", "wef"];          // notions entre deux agents : la marge de i est la pire sur j
  const EPS = 1e-9;                             // tolérance d'arrondi sur les marges

  /** Notions disponibles pour une valuation (le quota n'a de sens qu'en comptage) */
  const notionsPour = val => (val === "comptage" ? NOTIONS : NOTIONS.filter(k => k !== "quota"));
  /** Marge violée ? Le quota est une inégalité stricte (|N − wL| < 1) : une marge nulle le viole. */
  const violee = (notion, m) => (notion === "quota" ? !(m > EPS) : m < -EPS);

  /* ---------- Droits w_i (Σ w_i = 1), calculés sur les λ et σ de base (sans puissance ni apport) ---------- */
  const somme = L => { let s = 0; for (const v of L) s += v; return s; };
  /** Droits contractuels valides : n nombres finis strictement positifs, sinon null */
  function contratValide(c, n) {
    return Array.isArray(c) && c.length === n && c.every(v => typeof v === "number" && Number.isFinite(v) && v > 0) ? c : null;
  }
  /**
   * kind : "egaux" (1/n), "besoin" (x_i/X), "rationne" (x_i·min(1, 1/X), renormalisé ; coïncide avec x_i/X),
   * "contrat" (saisis, renormalisés ; null si invalides), "reference" (parts de référence du simulateur : x_i/X en
   * famine, max(x_i, θ*) en abondance).
   */
  function droits(kind, agents, contrat) {
    const n = agents.length, x = agents.map(a => a.lam / a.sig), X = somme(x);
    let w;
    if (kind === "besoin") w = x.map(v => v / X);
    else if (kind === "rationne") { const r = x.map(v => v * Math.min(1, 1 / X)), s = somme(r); w = r.map(v => v / s); }
    else if (kind === "contrat") { const c = contratValide(contrat, n); if (!c) return null; const s = somme(c); w = c.map(v => v / s); }
    else if (kind === "reference") { const y = Mdl.reference(x, X).y, s = somme(y); w = y.map(v => v / s); }
    else w = x.map(() => 1 / n);
    return Float64Array.from(w);
  }

  /* ---------- Trajectoire lue dans une simulation (Model.Sim), en entiers × D comme le simulateur ----------
     s[k] servi en k (k < T) ; u[t·n + i] = D·u_i(t) (t ≤ T) ; N[t·n + i] = N_i(t) ; sigD[k·n + i] = D·σ_i(k) ;
     qD[k·n + i] = D·q_i(k) (apports, null s'il n'y en a pas) ; lamD[i] = D·λ_i. */
  function trajectoire(sim, T) {
    T = Math.max(0, Math.floor(T));
    sim.ensure(T);                                    // prolonge la même trajectoire déterministe, sans la changer
    const n = sim.n, D = sim.D;
    const s = new Uint8Array(T), u = new Float64Array((T + 1) * n), N = new Int32Array((T + 1) * n), sigD = new Float64Array(T * n);
    let qD = null;
    for (let t = 0; t <= T; t++) for (let i = 0; i < n; i++) { u[t * n + i] = Math.round(sim.U(t, i) * D); N[t * n + i] = sim.Nc(t, i); }
    for (let k = 0; k < T; k++) {
      s[k] = sim.served(k);
      const g = sim.seg(k);
      for (let i = 0; i < n; i++) sigD[k * n + i] = g.sigD[i];
      const B = sim.boostAt(k);
      if (B) { if (!qD) qD = new Float64Array(T * n); for (let i = 0; i < n; i++) qD[k * n + i] = B[i] * D; }
    }
    return { n, T, D, s, u, N, sigD, qD, lam: Array.from(sim.lam), sig: Array.from(sim.sig), lamD: Float64Array.from(sim.lam, l => l * D),
      powered: sim.segs.length > 1 || sim.segs[0].p !== sim.segs[0].q, boosted: !!qD };
  }

  /* ---------- Rejeu d'un agent sur un panier, instant par instant ----------
     step(k, servi) traite l'instant k. Champs : u (état courant × D), V (services utiles), cnt (|B|),
     sum (Σ des états × D aux instants traités), len (instants traités).
     rem : candidats au retrait (EF1) ; add : candidats à l'ajout (WPROP1). Chaque candidat { d, o } :
       d  écart d'état (× D) avec le panier modifié ;
       o  score à maximiser : "utiles" retrait : v(B) − v(B∖g) ; ajout : v(B∪g) − v(B) ;
                              "delai"  retrait : Σ(u' − u) ; ajout : Σ(u − u'')   (sommes × D sur les instants traités).
     Pour "utiles", un plus grand d est défavorable (il rend plus utiles les services restants, ou moins utiles les
     services qui suivent un ajout) ; pour "delai", favorable. */
  /* Frontière gardée dans l'ordre de balayage : d décroissant si un grand d est favorable (dBon), croissant sinon.
     La mise à jour applique à tous les d la même application croissante : l'ordre reste valable (sans tri). Le balayage
     ne garde un candidat que si son score dépasse strictement ceux qui le précèdent, c'est-à-dire ceux qui ont un d
     au moins aussi favorable : un candidat retiré est dominé pour toujours. Des candidats dont les d sont devenus égaux
     (ils sont voisins) se confondent : on ne garde que le meilleur score. Renvoie le meilleur score. */
  function elague(C) {
    let m = -Infinity, k = 0, j = 0;
    while (j < C.length) {
      let best = C[j];
      const d = best.d;
      for (j++; j < C.length && C[j].d === d; j++) if (C[j].o > best.o) best = C[j];
      if (best.o > m) { m = best.o; C[k++] = best; }
    }
    C.length = k;
    return m;
  }
  /** Insère un candidat à sa place dans l'ordre de balayage (à égalité de d, le meilleur score d'abord) */
  function insere(C, c, dBon) {
    let j = 0;
    if (dBon) while (j < C.length && (C[j].d > c.d || (C[j].d === c.d && C[j].o >= c.o))) j++;
    else while (j < C.length && (C[j].d < c.d || (C[j].d === c.d && C[j].o >= c.o))) j++;
    C.splice(j, 0, c);
  }
  class Rejeu {
    constructor(tr, i, val, rem, add) {
      this.tr = tr; this.i = i; this.dl = val === "delai";
      this.rem = rem ? [] : null; this.add = add ? [] : null;
      this.reset(0);
    }
    reset(uD) {
      this.u = uD; this.V = 0; this.cnt = 0; this.sum = 0; this.len = 0;
      if (this.rem) this.rem.length = 0;
      if (this.add) this.add.length = 0;
      this.remBest = -Infinity; this.addBest = -Infinity;
      return this;
    }
    step(k, servi) {
      const tr = this.tr, n = tr.n, i = this.i, lam = tr.lamD[i], sig = tr.sigD[k * n + i], q = tr.qD ? tr.qD[k * n + i] : 0;
      const u = this.u, dl = this.dl;
      this.sum += u; this.len++;
      let b = u + lam - q; if (b < 0) b = 0;
      let use = 0;
      if (servi) { use = b < sig ? b : sig; this.V += use / sig; this.cnt++; }
      const un = b - use;
      const R = this.rem, A = this.add;
      if (R && R.length) {                             // trajectoire sans g : u' = u + d
        for (const c of R) {
          const d = c.d; if (d === 0) continue;         // écart résorbé : plus rien ne change
          if (dl) c.o += d;
          let b2 = u + d + lam - q; if (b2 < 0) b2 = 0;
          if (servi) { const use2 = b2 < sig ? b2 : sig; if (!dl) c.o -= (use2 - use) / sig; c.d = b2 - use2 - un; }
          else c.d = b2 - b;
        }
      }
      if (A && A.length) {                             // trajectoire avec g : u'' = u − d
        for (const c of A) {
          const d = c.d; if (d === 0) continue;
          if (dl) c.o += d;
          let b2 = u - d + lam - q; if (b2 < 0) b2 = 0;
          if (servi) { const use2 = b2 < sig ? b2 : sig; if (!dl) c.o -= (use - use2) / sig; c.d = un - (b2 - use2); }
          else c.d = b - b2;
        }
      }
      this.u = un;
      if (R) { if (servi) insere(R, { d: use, o: dl ? 0 : use / sig }, dl); if (R.length) this.remBest = elague(R); }
      if (A) { if (!servi) { const d0 = b < sig ? b : sig; insere(A, { d: d0, o: dl ? 0 : d0 / sig }, dl); } if (A.length) this.addBest = elague(A); }
    }
  }

  /* ---------- Valeurs d'un instant : matrice P[i·n + j] = v_i(B_j) (gain pour le délai) ----------
     PM[i] = v_i(M), P1a[i] = max_g v_i(B_i ∪ {g}), P1r[i·n + j] = min_g v_i(B_j ∖ {g}). */
  function tampons(n) {
    return { P: new Float64Array(n * n), PM: new Float64Array(n), P1a: new Float64Array(n), P1r: new Float64Array(n * n) };
  }
  /** Comptage sur les biens d'effectifs Nb[j] (j = 0 … n−1), |M| = L */
  function valeursComptage(n, Nb, L, V) {
    for (let i = 0; i < n; i++) {
      V.PM[i] = L; V.P1a[i] = Nb[i] + (L > Nb[i] ? 1 : 0);
      for (let j = 0; j < n; j++) { V.P[i * n + j] = Nb[j]; V.P1r[i * n + j] = Math.max(0, Nb[j] - 1); }
    }
  }
  /** Valuations rejouées : R[i·n + j] (i sur B_j), RM[i] (servi partout), R0[i] (jamais servi, délai seulement) */
  function valeursRejeu(tr, dl, R, RM, R0, V) {
    const n = tr.n;
    for (let i = 0; i < n; i++) {
      const L = RM[i].len, sc = dl ? 1 / (tr.lamD[i] * L) : 1, c0 = dl ? R0[i].sum * sc : 0;
      const val = r => (dl ? c0 - r.sum * sc : r.V);
      V.PM[i] = val(RM[i]);
      for (let j = 0; j < n; j++) {
        const r = R[i * n + j], p = val(r);
        V.P[i * n + j] = p;
        if (j === i) V.P1a[i] = p + (r.addBest > -Infinity ? r.addBest * sc : 0);
        else V.P1r[i * n + j] = p - (r.remBest > -Infinity ? r.remBest * sc : 0);
      }
    }
  }

  /* ---------- Marges ---------- */
  /** Résultat vide : marges NaN, pour t = 0 … T */
  function resultat(n, T, val, echelle, win) {
    const m = {}, jpire = {};
    for (const k of notionsPour(val)) m[k] = new Float64Array((T + 1) * n).fill(NaN);
    for (const k of PAIRES) jpire[k] = new Int8Array((T + 1) * n).fill(-1);
    return { n, T, val, echelle, win: win || null, m, jpire, times: [] };
  }
  /** Marges de toutes les notions à partir des valeurs V et des droits w ; écrites à la ligne t de res (si res) */
  function marges(n, V, w, val, res, t) {
    const out = res ? null : {};
    if (out) for (const k of notionsPour(val)) out[k] = new Float64Array(n);
    const put = (k, i, v) => { if (out) out[k][i] = v; else res.m[k][t * n + i] = v; };
    const putj = (k, i, j) => { if (!out) res.jpire[k][t * n + i] = j; };
    for (let i = 0; i < n; i++) {
      const pii = V.P[i * n + i];
      put("wprop", i, pii - w[i] * V.PM[i]);
      put("wprop1", i, V.P1a[i] - w[i] * V.PM[i]);
      if (val === "comptage") put("quota", i, 1 - Math.abs(pii - w[i] * V.PM[i]));
      let ef = Infinity, ef1 = Infinity, wef = Infinity, jef = -1, jef1 = -1, jwef = -1;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const a = pii - V.P[i * n + j], b = pii - V.P1r[i * n + j], c = pii - (w[i] / w[j]) * V.P[i * n + j];
        if (a < ef) { ef = a; jef = j; }
        if (b < ef1) { ef1 = b; jef1 = j; }
        if (c < wef) { wef = c; jwef = j; }
      }
      if (n === 1) { ef = ef1 = wef = 0; }              // personne à envier
      put("ef", i, ef); put("ef1", i, ef1); put("wef", i, wef);
      putj("ef", i, jef); putj("ef1", i, jef1); putj("wef", i, jwef);
    }
    return out;
  }

  /* ---------- Échelle « pour tout t » : incrémental, O(n²) rejeux d'un pas par instant ---------- */
  function prefixe(tr, val, w, garderP = false) {
    const n = tr.n, T = tr.T, res = resultat(n, T, val, "prefixe"), V = tampons(n);
    // garderP : valeurs v_i(B_j) de chaque instant, res.P[t·n² + i·n + j], pour la matrice d'envie sans rejeu (envie(res, t))
    const PP = res.P = garderP ? new Float64Array((T + 1) * n * n).fill(NaN) : null;
    if (val === "comptage") {
      const Nb = new Float64Array(n);
      for (let t = 1; t <= T; t++) {
        for (let j = 0; j < n; j++) Nb[j] = tr.N[t * n + j];
        valeursComptage(n, Nb, t, V); marges(n, V, w, val, res, t); res.times.push(t);
        if (PP) PP.set(V.P, t * n * n);
      }
      return res;
    }
    const dl = val === "delai", R = [], RM = [], R0 = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) R.push(new Rejeu(tr, i, val, j !== i, j === i).reset(tr.u[i]));
      RM.push(new Rejeu(tr, i, val, false, false).reset(tr.u[i]));
      R0.push(dl ? new Rejeu(tr, i, val, false, false).reset(tr.u[i]) : null);
    }
    for (let k = 0; k < T; k++) {
      const s = tr.s[k];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) R[i * n + j].step(k, s === j);
        RM[i].step(k, true); if (dl) R0[i].step(k, false);
      }
      valeursRejeu(tr, dl, R, RM, R0, V); marges(n, V, w, val, res, k + 1); res.times.push(k + 1);
      if (PP) PP.set(V.P, (k + 1) * n * n);
    }
    return res;
  }
  /** Matrice d'envie à l'instant t d'un préfixe calculé avec garderP : M[i][j] = v_i(B_j) − v_i(B_i) (comme instant().envie) */
  function envie(res, t) {
    const n = res.n, o = t * n * n, P = res.P;
    return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => P[o + i * n + j] - P[o + i * n + i]));
  }

  /* ---------- Biens de [a, t) : rejeu depuis l'état réel u_i(a) ---------- */
  function rejeux(tr, val) {
    const n = tr.n, R = [], RM = [], R0 = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) R.push(new Rejeu(tr, i, val, j !== i, j === i));
      RM.push(new Rejeu(tr, i, val, false, false)); R0.push(new Rejeu(tr, i, val, false, false));
    }
    return { R, RM, R0 };
  }
  /** Remplit V pour les biens de [a, t) ; Z = rejeux(tr, val) réutilisables (pour les valuations rejouées) */
  function valeursIntervalle(tr, val, a, t, V, Z) {
    const n = tr.n;
    if (val === "comptage") {
      const Nb = new Float64Array(n);
      for (let j = 0; j < n; j++) Nb[j] = tr.N[t * n + j] - tr.N[a * n + j];
      valeursComptage(n, Nb, t - a, V); return;
    }
    const dl = val === "delai", { R, RM, R0 } = Z || rejeux(tr, val);
    for (let i = 0; i < n; i++) {
      const u0 = tr.u[a * n + i];
      for (let j = 0; j < n; j++) R[i * n + j].reset(u0);
      RM[i].reset(u0); R0[i].reset(u0);
    }
    for (let k = a; k < t; k++) {
      const s = tr.s[k];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) R[i * n + j].step(k, s === j);
        RM[i].step(k, true); if (dl) R0[i].step(k, false);
      }
    }
    valeursRejeu(tr, dl, R, RM, R0, V);
  }
  /** Coût d'une fenêtre, en pas de rejeu */
  const coutFenetre = (tr, val, win) => (val === "comptage" ? tr.n * tr.n : win * (tr.n * tr.n + 2 * tr.n));
  /** Pas d'échantillonnage des fins de fenêtre pour rester sous budget (en pas de rejeu) */
  function pasFenetres(tr, val, win, budget) {
    const nb = tr.T - win + 1;
    if (nb <= 0) return 1;
    return Math.max(1, Math.ceil(nb * coutFenetre(tr, val, win) / budget));
  }
  /** Instants t (fins de fenêtre) évalués : win, win + pas, …, et toujours T */
  function finsFenetres(T, win, pas) {
    const L = [];
    for (let t = win; t <= T; t += pas) L.push(t);
    if (win <= T && L[L.length - 1] !== T) L.push(T);
    return L;
  }
  /** Échelle « fenêtres glissantes de taille win » ; pas : une fin de fenêtre sur pas (échantillonnage) */
  function fenetres(tr, val, w, win, pas = 1) {
    const n = tr.n, res = resultat(n, tr.T, val, "fenetre", win), V = tampons(n), Z = val === "comptage" ? null : rejeux(tr, val);
    res.pas = pas;
    for (const t of finsFenetres(tr.T, win, pas)) { valeursIntervalle(tr, val, t - win, t, V, Z); marges(n, V, w, val, res, t); res.times.push(t); }
    return res;
  }

  /** Tout ce qu'il faut savoir sur les biens de [a, t) : valeurs, marges par agent et matrice d'envie */
  function instant(tr, val, w, a, t) {
    const n = tr.n, V = tampons(n);
    valeursIntervalle(tr, val, a, t, V, null);
    const env = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => V.P[i * n + j] - V.P[i * n + i]));
    return { a, t, P: V.P, PM: V.PM, P1a: V.P1a, P1r: V.P1r, marges: marges(n, V, w, val, null, t), envie: env };
  }

  /* ---------- Synthèse : fraction des instants (ou fenêtres) violés, pire marge ---------- */
  function synthese(res) {
    const n = res.n, out = {};
    for (const k of Object.keys(res.m)) {
      const M = res.m[k];
      let viol = 0, pire = Infinity, pi = -1, pt = -1;
      for (const t of res.times) {
        let v = false;
        for (let i = 0; i < n; i++) {
          const m = M[t * n + i];
          if (violee(k, m)) v = true;
          if (m < pire) { pire = m; pi = i; pt = t; }
        }
        if (v) viol++;
      }
      out[k] = { frac: res.times.length ? viol / res.times.length : NaN, nb: res.times.length, viol, pire: pi < 0 ? NaN : pire, agent: pi, t: pt };
    }
    return out;
  }

  /* ---------- Synthèse jusqu'à un instant t, en direct ----------
     Les marges à l'instant t ne dépendent que des biens d'avant t : un calcul fait jusqu'à T sert pour tout t ≤ T.
     indexSynthese(res) cumule, pour chaque notion et dans l'ordre de res.times, le nombre d'instants violés et la pire
     marge ; syntheseJusqua(idx, t) donne alors synthese() restreinte aux instants ≤ t, en O(log T). */
  function indexSynthese(res) {
    const n = res.n, L = res.times.length, out = { times: res.times, k: {} };
    for (const k of Object.keys(res.m)) {
      const M = res.m[k], cv = new Int32Array(L + 1), pm = new Float64Array(L + 1), pa = new Int8Array(L + 1), pt = new Int32Array(L + 1);
      pm[0] = Infinity; pa[0] = -1; pt[0] = -1;
      for (let j = 0; j < L; j++) {
        const t = res.times[j];
        let v = false, pire = pm[j], ai = pa[j], at = pt[j];
        for (let i = 0; i < n; i++) {
          const m = M[t * n + i];
          if (violee(k, m)) v = true;
          if (m < pire) { pire = m; ai = i; at = t; }
        }
        cv[j + 1] = cv[j] + (v ? 1 : 0); pm[j + 1] = pire; pa[j + 1] = ai; pt[j + 1] = at;
      }
      out.k[k] = { cv, pm, pa, pt };
    }
    return out;
  }
  /** Nombre d'instants de times inférieurs ou égaux à t (times croissant) */
  function nbJusqua(times, t) {
    let lo = 0, hi = times.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function syntheseJusqua(idx, t) {
    const j = nbJusqua(idx.times, t), out = {};
    for (const k of Object.keys(idx.k)) {
      const { cv, pm, pa, pt } = idx.k[k], ok = pa[j] >= 0;
      out[k] = { frac: j ? cv[j] / j : NaN, nb: j, viol: cv[j], pire: ok ? pm[j] : NaN, agent: pa[j], t: ok ? pt[j] : -1 };
    }
    return out;
  }

  /** Tailles de fenêtre du graphique « marge minimale selon w » : 1, 2, 3, 4, 6, 8, 12, 16, 24… jusqu'à T (inclus) */
  function taillesFenetres(T) {
    const L = [];
    for (let p = 1; p <= T; p *= 2) { L.push(p); const q = Math.round(p * 1.5); if (p >= 2 && q <= T) L.push(q); }
    if (T >= 3 && !L.includes(3)) L.splice(2, 0, 3);
    if (T >= 1 && L[L.length - 1] !== T) L.push(T);
    return [...new Set(L)].sort((a, b) => a - b);
  }

  /* ---------- Outils pour un agent seul (tests, vérifications) ---------- */
  /** Trajectoire minimale d'un agent { u0, lam, sig } sur t instants (σ_k et q_k facultatifs, entiers) */
  function trajAgent(agent, t, sigs, qs) {
    return { n: 1, T: t, D: 1, lamD: Float64Array.of(agent.lam), sigD: Float64Array.from({ length: t }, (_, k) => (sigs ? sigs[k] : agent.sig)),
      qD: qs ? Float64Array.from(qs) : null, u: Float64Array.of(agent.u0) };
  }
  /**
   * Rejoue l'agent servi aux instants de B (⊂ [0, t)) : { u (états 0 … t), utiles, delai (coût), remBest, addBest }
   * (remBest, addBest : meilleurs scores de retrait et d'ajout, voir Rejeu).
   */
  function rejouer(agent, B, t, val = "utiles", sigs = null, qs = null) {
    const tr = trajAgent(agent, t, sigs, qs), S = new Set(B), r = new Rejeu(tr, 0, val, true, true).reset(agent.u0), u = [agent.u0];
    for (let k = 0; k < t; k++) { r.step(k, S.has(k)); u.push(r.u); }
    return { u, utiles: r.V, delai: r.sum / (agent.lam * t), remBest: r.remBest, addBest: r.addBest, cnt: r.cnt };
  }
  /** Formule close des services utiles (σ constant, sans apport) : |B| − max_{k ≤ t} (N^B(k) − x k − u0/σ)^+ */
  function utilesFormuleClose(agent, B, t) {
    const x = agent.lam / agent.sig, S = new Set(B);
    let N = 0, m = 0;
    for (let k = 0; k <= t; k++) {
      const v = N - x * k - agent.u0 / agent.sig;
      if (v > m) m = v;
      if (S.has(k)) N++;
    }
    return B.length - m;
  }

  return { VALUATIONS, DROITS, ECHELLES, NOTIONS, PAIRES, EPS, notionsPour, violee, droits, contratValide, trajectoire, Rejeu,
    prefixe, fenetres, instant, envie, synthese, indexSynthese, syntheseJusqua, nbJusqua, pasFenetres, finsFenetres, coutFenetre, taillesFenetres,
    rejouer, utilesFormuleClose };
})();
if (typeof module === "object" && module && module.exports) module.exports = Equite;   // Node (tests) ; sans effet dans la page
