/* =============================================================================
   Équité d'une trajectoire — aucune dépendance au DOM (se charge aussi dans Node, pour les tests).

   On lit une trajectoire simulée (s(t) et u(t)) ; on ne la modifie jamais. Chaque instant k est un bien
   indivisible attribué à s(k) ; le panier de i à l'instant t est B_i(t) = { k < t : s(k) = i }.

   Valuations (valeur d'un panier B pour l'agent i), sur les biens de l'échelle, [a, b), L = b − a instants :
     "comptage"     v_i(B) = |B| ;
     "part"         v_i(B) = |B| / L : la part reçue (y_i(t) sur un préfixe). Sur une même échelle, mêmes verdicts que
                    le comptage (tout est divisé par le même L) ; sert à comparer des valeurs entre échelles ;
     "aire_n"       v_i(B) = Σ_{k ∈ B} (b − k) : aire sous N. Un service reçu en k rapporte à chaque instant restant de
                    l'échelle. Additive, la même pour tous les agents, sans rejeu, sans λ ni σ. À nombre de services
                    égal, la maximiser revient à minimiser la somme des dates de service de i ;
     "utiles"       v_i(B) = Σ_{k∈B} (1 − γ_i^B(k)) : services utiles, la trajectoire u_i^B étant REJOUÉE en servant i
                    exactement aux instants de B, depuis son état au début des biens considérés ;
     "delai"        coût c_i(B) = (1/L) Σ_k u_i^B(k)/λ_i sur les L instants considérés (plus bas = mieux) ;
     "delai_cumul"  coût c_i(B) = Σ_k u_i^B(k)/λ_i : aire sous u, temps d'attente cumulé des unités de travail de i
                    (loi de Little), L fois le délai moyen : mêmes verdicts sur une même échelle.
                    Pour les notions, un coût devient un gain : délai évité G_i(B) = c_i(∅) − c_i(B) (≥ 0, G(∅) = 0).
                    EF reste « c_i(B_i) ≤ c_i(B_j) » ; les autres notions portent sur G.
     Comptage, part et aire sous N sont « directes » (calculées sans rejeu) et comparables entre agents.
   Les autres valuations (agrégateurs temporels : comptage pondéré, récence, écarts, pertes, déficit, pic, discrépance,
   RTV, périodes sèches, et les services utiles et le délai avec une mémoire δ < 1) sont dans valuations.js ; la
   valuation demandée peut être un nom, une spécification { id, réglages } ou un tableau (une par agent) : chacun juge
   alors avec la sienne. Une valuation existante, à δ = 1, est calculée ici exactement comme avant.

   Le rejeu suit la dynamique exacte du simulateur : σ_i(k) = F(k)·σ_i (puissance) et apports ponctuels q_i(k).
   L'apport s'applique avant le service : b = max(0, u + λ − q), puis, si i est servi, il retire min(σ, b) ;
   la part utile du service vaut min(σ_i(k), b)/σ_i(k). Sans puissance ni apport, c'est 1 − γ_i(k) avec
   γ_i(k) = max(0, σ_i − λ_i − u_i(k))/σ_i, et u_i^{B_i} redonne la trajectoire réelle.

   Notions (marge signée : positive = respectée, négative = violée), M = tous les biens de l'échelle, n agents :
     WPROP   v_i(B_i) − w_i v_i(M)
     WPROP1  max_{g ∈ M∖B_i} v_i(B_i ∪ {g}) − w_i v_i(M)        (si B_i = M : la marge de WPROP)
     PROP    v_i(B_i) − v_i(M)/n                                  (non pondérée)
     MMS     v_i(B_i) − ⌊L/n⌋ (part : divisé par L)               (comptage et part seulement : forme close)
     Quota   1 − |N_i − w_i |M||  (comptage seulement ; inégalité stricte : une marge nulle est une violation)
     Couv.   N_i − x_i L  (part : y_i − x_i), couverture des besoins, propre au modèle (comptage et part seulement)
     EF      min_j [ v_i(B_i) − v_i(B_j) ]
     EF1     min_j [ v_i(B_i) − min_{g ∈ B_j} v_i(B_j ∖ {g}) ]   (si B_j = ∅ : v_i(B_i) − v_i(∅))
     EFX     min_j [ v_i(B_i) − max_{g ∈ B_j} v_i(B_j ∖ {g}) ]   (tout g ; si B_j = ∅ : comme EF1)
     WEF     min_j [ v_i(B_i) − (w_i/w_j) v_i(B_j) ]             (même signe que v_i(B_i)/w_i − v_i(B_j)/w_j)
     WEF1    min_j [ v_i(B_i) − (w_i/w_j) min_{g ∈ B_j} v_i(B_j ∖ {g}) ]
     EQ      min_j [ v_i(B_i) − v_j(B_j) ]   ; la pire marge vaut −(max_i v_i(B_i) − min_i v_i(B_i))
     EQ1     min_j [ v_i(B_i) − min_{g ∈ B_j} v_j(B_j ∖ {g}) ]
     EQ et EQ1 comparent des valeurs d'agents différents : valuations directes seulement.

   Meilleur bien g (EF1, WPROP1) pour les valuations rejouées : recherche exacte et incrémentale. Retirer (ou ajouter)
   le service g décale l'état d'un écart d ≥ 0 après g ; cet écart évolue par une application croissante de d, la même
   pour tous les candidats, et le gain futur est croissant en d. Un candidat moins bon à la fois sur le score et sur d
   le reste donc pour toujours : on ne garde que la frontière de Pareto (score, d), en général de quelques éléments.

   Meilleur et pire retrait (EF1, EFX) : la même frontière, l'une pour le plus grand score, l'autre pour le plus petit
   (un plus petit score reste plus petit si son d est aussi favorable à un petit score : l'argument est symétrique).

   Échelles : "prefixe" (B_i(t), pour chaque t = 1 … T), "fenetre" (biens de [t − w, t), rejeu depuis l'état RÉEL
   u_i(t − w)), "moyenne" (moyenne cumulée (1/t) Σ_{τ ≤ t} m(τ) des marges des préfixes ; respectée en moyenne si ≥ 0),
   "final" (t = T seulement, identique au préfixe en T).
   ============================================================================= */
"use strict";

const Equite = (() => {
  const Mdl = typeof Model === "object" && Model ? Model : typeof require === "function" ? require("./model.js") : null;
  const Val = typeof Valuations === "object" && Valuations ? Valuations : typeof require === "function" ? require("./valuations.js") : null;
  const VALUATIONS = ["comptage", "part", "aire_n", "utiles", "delai", "delai_cumul"];
  const TOUTES = Val.IDS;                            // toutes les valuations (le sélecteur), les existantes comprises
  const DIRECTES = ["comptage", "part", "aire_n"];   // sans rejeu, et comparables entre agents
  const COUTS = ["delai", "delai_cumul"];            // des coûts : les notions portent sur le délai évité
  const DROITS = ["egaux", "besoin", "rationne", "contrat", "reference"];
  const ECHELLES = ["prefixe", "fenetre", "moyenne", "final"];
  const NOTIONS = ["wprop", "wprop1", "prop", "mms", "quota", "couverture", "ef", "ef1", "efx", "wef", "wef1", "eq", "eq1"];
  /** Familles de notions (graphique de la marge minimale selon w : une famille à la fois) */
  const FAMILLES = { proportionnalite: ["wprop", "wprop1", "prop", "mms", "quota", "couverture"], envie: ["ef", "ef1", "efx", "wef", "wef1"],
    equitabilite: ["eq", "eq1"] };
  const PAIRES = ["ef", "ef1", "wef", "efx", "wef1", "eq", "eq1"];   // notions entre deux agents : la marge de i est la pire sur j
  const EPS = 1e-9;                             // tolérance d'arrondi sur les marges

  /* ---------- La valuation demandée : un nom, une spécification { id, réglages } (valuations.js), ou un tableau ----------
     (une par agent). descr(val) → { s : la spécification, si tous les agents ont la même (sinon null) ; specs : une par
     agent, sinon null ; ex : le nom d'une valuation existante calculée ici à l'identique (δ = 1), sinon null ;
     quota, part, eq : notions propres ; notions : les notions disponibles }. Mise en cache (nom, ou objet). */
  const DESCR = new Map(), DESCR_O = new WeakMap();
  function descr(val) {
    const cache = typeof val === "string" ? DESCR : DESCR_O;
    let d = cache.get(val);
    if (!d) {
      let s = null, specs = null;
      if (Array.isArray(val)) { specs = val.map(Val.spec); if (specs.every(x => x.cle === specs[0].cle)) { s = specs[0]; specs = null; } }
      else s = Val.spec(val);
      const id = s ? s.id : null;
      d = { s, specs, ex: s && s.existante ? id : null, quota: id === "comptage", part: id === "part", eq: !!(s && s.commune) };
      /* Notions disponibles : le quota en comptage ; MMS et couverture des besoins en comptage et part (MMS : forme close
         ⌊L/n⌋ ; ailleurs, problème NP-difficile en général) ; EQ et EQ1 pour une valuation commune à tous les agents. */
      d.notions = NOTIONS.filter(k => (k === "quota" ? d.quota : k === "mms" || k === "couverture" ? id === "comptage" || id === "part"
        : k === "eq" || k === "eq1" ? d.eq : true));
      cache.set(val, d);
    }
    return d;
  }
  /** Notions disponibles pour une valuation (voir descr) */
  const notionsPour = val => descr(val).notions;
  /** Valuations différentes selon les agents ? */
  const heterogene = val => !descr(val).s;
  /** Horizon conseillé pour une valuation (Infinity : aucun plafond ; voir Valuations.horizonMax) */
  const horizonMax = val => { const D = descr(val); return Math.min(...(D.s ? [D.s] : D.specs).map(Val.horizonMax)); };
  /** Raison pour laquelle une notion n'est pas disponible avec une valuation (clé de texte), ou null */
  function pourquoiPas(val, k) {
    if (notionsPour(val).includes(k)) return null;
    if (heterogene(val)) return "eq_only_mixte";
    return k === "quota" ? "eq_only_quota" : k === "mms" ? "eq_only_mms" : k === "couverture" ? "eq_only_couv" : "eq_only_eq";
  }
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
      x: Array.from(sim.lam, (l, i) => l / sim.sig[i]),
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
  /* Même frontière pour le PLUS PETIT score (EFX : le retrait le moins coûteux). dBon : un grand d est favorable à un
     petit score (le contraire du cas du plus grand score). Renvoie le plus petit score. */
  function elagueMin(C) {
    let m = Infinity, k = 0, j = 0;
    while (j < C.length) {
      let best = C[j];
      const d = best.d;
      for (j++; j < C.length && C[j].d === d; j++) if (C[j].o < best.o) best = C[j];
      if (best.o < m) { m = best.o; C[k++] = best; }
    }
    C.length = k;
    return m;
  }
  function insereMin(C, c, dBon) {
    let j = 0;
    if (dBon) while (j < C.length && (C[j].d > c.d || (C[j].d === c.d && C[j].o <= c.o))) j++;
    else while (j < C.length && (C[j].d < c.d || (C[j].d === c.d && C[j].o <= c.o))) j++;
    C.splice(j, 0, c);
  }
  /* remX : candidats au retrait, frontière du plus PETIT score (EFX), tenue comme rem ; remMin, le plus petit score. */
  class Rejeu {
    constructor(tr, i, val, rem, add) {
      this.tr = tr; this.i = i; this.dl = COUTS.includes(val);
      this.rem = rem ? [] : null; this.add = add ? [] : null; this.remX = rem ? [] : null;
      this.reset(0);
    }
    reset(uD) {
      this.u = uD; this.V = 0; this.cnt = 0; this.sum = 0; this.len = 0;
      if (this.rem) this.rem.length = 0;
      if (this.add) this.add.length = 0;
      if (this.remX) this.remX.length = 0;
      this.remBest = -Infinity; this.addBest = -Infinity; this.remMin = Infinity;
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
      const R = this.rem, A = this.add, X = this.remX;
      if (R && R.length) {                             // trajectoire sans g : u' = u + d
        for (const c of R) {
          const d = c.d; if (d === 0) continue;         // écart résorbé : plus rien ne change
          if (dl) c.o += d;
          let b2 = u + d + lam - q; if (b2 < 0) b2 = 0;
          if (servi) { const use2 = b2 < sig ? b2 : sig; if (!dl) c.o -= (use2 - use) / sig; c.d = b2 - use2 - un; }
          else c.d = b2 - b;
        }
      }
      if (X && X.length) {                             // les mêmes retraits, pour le plus petit score
        for (const c of X) {
          const d = c.d; if (d === 0) continue;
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
      if (X) { if (servi) insereMin(X, { d: use, o: dl ? 0 : use / sig }, !dl); if (X.length) this.remMin = elagueMin(X); }
    }
  }

  /* ---------- Valeurs d'un instant : matrice P[i·n + j] = v_i(B_j) (gain pour le délai) ----------
     PM[i] = v_i(M), P1a[i] = max_g v_i(B_i ∪ {g}), P1r[i·n + j] = min_g v_i(B_j ∖ {g}), PXr[i·n + j] = max_g v_i(B_j ∖ {g}) ;
     valuations directes seulement : S1[j] = min_g v_j(B_j ∖ {g}) (EQ1), Nb[j] = |B_j|, L = longueur de l'échelle.
     x : besoins λ_i/σ_i (couverture des besoins). */
  function tampons(n, x) {
    return { P: new Float64Array(n * n), PM: new Float64Array(n), P1a: new Float64Array(n), P1r: new Float64Array(n * n),
      PXr: new Float64Array(n * n), S1: new Float64Array(n), Nb: new Float64Array(n), L: 0, x: x || null };
  }
  /** Comptage sur les biens d'effectifs Nb[j] (j = 0 … n−1), |M| = L */
  function valeursComptage(n, Nb, L, V) {
    for (let i = 0; i < n; i++) {
      V.PM[i] = L; V.P1a[i] = Nb[i] + (L > Nb[i] ? 1 : 0);
      for (let j = 0; j < n; j++) { V.P[i * n + j] = Nb[j]; V.P1r[i * n + j] = Math.max(0, Nb[j] - 1); }
    }
  }
  /** Aides des valuations directes, calculées une fois par trajectoire : SK[t·n + j] = Σ_{k<t, s(k)=j} k ;
      nextS[t·n + j] = premier k ≥ t servi à j (T s'il n'y en a pas) ; prevS[t·n + j] = dernier k < t servi à j (−1) ;
      nextNot[t·n + i] = premier k ≥ t NON servi à i (T s'il n'y en a pas). */
  function aides(tr) {
    if (tr._aides) return tr._aides;
    const n = tr.n, T = tr.T, s = tr.s, SK = new Float64Array((T + 1) * n), nextS = new Int32Array((T + 1) * n),
      prevS = new Int32Array((T + 1) * n), nextNot = new Int32Array((T + 1) * n);
    for (let j = 0; j < n; j++) { prevS[j] = -1; nextS[T * n + j] = T; nextNot[T * n + j] = T; }
    for (let t = 0; t < T; t++) for (let j = 0; j < n; j++) {
      SK[(t + 1) * n + j] = SK[t * n + j] + (s[t] === j ? t : 0);
      prevS[(t + 1) * n + j] = s[t] === j ? t : prevS[t * n + j];
    }
    for (let t = T - 1; t >= 0; t--) for (let j = 0; j < n; j++) {
      nextS[t * n + j] = s[t] === j ? t : nextS[(t + 1) * n + j];
      nextNot[t * n + j] = s[t] !== j ? t : nextNot[(t + 1) * n + j];
    }
    return (tr._aides = { SK, nextS, prevS, nextNot });
  }
  /** Valuations directes (comptage, part, aire sous N) sur les biens de [a, b) */
  function valeursDirectes(tr, val, a, b, V) {
    const n = tr.n, L = b - a, Nb = V.Nb;
    for (let j = 0; j < n; j++) Nb[j] = tr.N[b * n + j] - tr.N[a * n + j];
    V.L = L;
    if (val === "aire_n") {
      const { SK, nextS, prevS, nextNot } = aides(tr);
      for (let j = 0; j < n; j++) {
        const v = b * Nb[j] - (SK[b * n + j] - SK[a * n + j]);           // Σ_{k ∈ B_j ∩ [a, b)} (b − k)
        const f = nextS[a * n + j], l = prevS[b * n + j];                // premier et dernier service de j dans [a, b)
        const vf = f < b ? b - f : 0, vl = l >= a ? b - l : 0;           // le bien le plus précieux, le moins précieux
        V.S1[j] = v - vf;
        for (let i = 0; i < n; i++) { V.P[i * n + j] = v; V.P1r[i * n + j] = v - vf; V.PXr[i * n + j] = v - vl; }
      }
      for (let i = 0; i < n; i++) {
        const g = nextNot[a * n + i];                                    // le premier instant de [a, b) qui n'est pas à i
        V.PM[i] = L * (L + 1) / 2; V.P1a[i] = V.P[i * n + i] + (g < b ? b - g : 0);
      }
      return;
    }
    valeursComptage(n, Nb, L, V);
    for (let j = 0; j < n; j++) { V.S1[j] = Math.max(0, Nb[j] - 1); for (let i = 0; i < n; i++) V.PXr[i * n + j] = V.P1r[i * n + j]; }
    if (val === "part" && L > 0) {
      for (let k = 0; k < n * n; k++) { V.P[k] /= L; V.P1r[k] /= L; V.PXr[k] /= L; }
      for (let i = 0; i < n; i++) { V.PM[i] /= L; V.P1a[i] /= L; V.S1[i] /= L; }
    }
  }
  /** Valuations rejouées : R[i·n + j] (i sur B_j), RM[i] (servi partout), R0[i] (jamais servi, délai seulement) */
  function valeursRejeu(tr, val, R, RM, R0, V) {
    const n = tr.n, dl = COUTS.includes(val), cumul = val === "delai_cumul";
    for (let i = 0; i < n; i++) {
      const L = RM[i].len, sc = dl ? (cumul ? 1 / tr.lamD[i] : 1 / (tr.lamD[i] * L)) : 1, c0 = dl ? R0[i].sum * sc : 0;
      const valeur = r => (dl ? c0 - r.sum * sc : r.V);
      V.PM[i] = valeur(RM[i]);
      for (let j = 0; j < n; j++) {
        const r = R[i * n + j], p = valeur(r);
        V.P[i * n + j] = p;
        if (j === i) V.P1a[i] = p + (r.addBest > -Infinity ? r.addBest * sc : 0);
        else {
          V.P1r[i * n + j] = p - (r.remBest > -Infinity ? r.remBest * sc : 0);
          V.PXr[i * n + j] = p - (r.remMin < Infinity ? r.remMin * sc : 0);
        }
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
    const has = k => (out ? !!out[k] : !!res.m[k]);
    const D = descr(val), direct = D.eq, part = D.part;
    for (let i = 0; i < n; i++) {
      const pii = V.P[i * n + i];
      put("wprop", i, pii - w[i] * V.PM[i]);
      put("wprop1", i, V.P1a[i] - w[i] * V.PM[i]);
      if (D.quota) put("quota", i, 1 - Math.abs(pii - w[i] * V.PM[i]));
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
      // notions ajoutées (après les précédentes, qui restent calculées exactement comme avant)
      put("prop", i, pii - V.PM[i] / n);
      if (has("mms")) put("mms", i, part ? pii - Math.floor(V.L / n) / V.L : pii - Math.floor(V.L / n));
      if (has("couverture")) put("couverture", i, part ? pii - V.x[i] : pii - V.x[i] * V.L);
      let efx = Infinity, wef1 = Infinity, eq = Infinity, eq1 = Infinity, jefx = -1, jwef1 = -1, jeq = -1, jeq1 = -1;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const a = pii - V.PXr[i * n + j], b = pii - (w[i] / w[j]) * V.P1r[i * n + j];
        if (a < efx) { efx = a; jefx = j; }
        if (b < wef1) { wef1 = b; jwef1 = j; }
        if (direct) {
          const c = pii - V.P[j * n + j], d = pii - V.S1[j];
          if (c < eq) { eq = c; jeq = j; }
          if (d < eq1) { eq1 = d; jeq1 = j; }
        }
      }
      if (n === 1) { efx = wef1 = eq = eq1 = 0; }
      put("efx", i, efx); put("wef1", i, wef1); putj("efx", i, jefx); putj("wef1", i, jwef1);
      if (has("eq")) { put("eq", i, eq); put("eq1", i, eq1); putj("eq", i, jeq); putj("eq1", i, jeq1); }
    }
    return out;
  }

  /* ---------- Échelle « pour tout t » : incrémental, O(n²) rejeux d'un pas par instant ---------- */
  function prefixe(tr, val, w, garderP = false) {
    const D = descr(val);
    if (D.ex) val = D.ex;                             // valuation existante : le calcul d'avant, à l'identique
    const n = tr.n, T = tr.T, res = resultat(n, T, val, "prefixe"), V = tampons(n, tr.x);
    // garderP : valeurs de chaque instant, pour la matrice d'envie sans rejeu (envie(res, t), valeursEnT(res, t)) :
    // v_i(B_j) dans res.P[t·n² + i·n + j], les retraits d'EF1 et d'EFX dans res.P1r et res.PXr (même place), S1 dans res.S1[t·n + j]
    const PP = res.P = garderP ? new Float64Array((T + 1) * n * n).fill(NaN) : null;
    if (PP) { res.P1r = new Float64Array((T + 1) * n * n).fill(NaN); res.PXr = new Float64Array((T + 1) * n * n).fill(NaN); res.S1 = new Float64Array((T + 1) * n).fill(NaN); }
    const garde = (t) => { PP.set(V.P, t * n * n); res.P1r.set(V.P1r, t * n * n); res.PXr.set(V.PXr, t * n * n); res.S1.set(V.S1, t * n); };
    if (!D.ex) {                                      // nouvelles valuations, ou une par agent : un moteur, un pas par instant
      const M = moteurDe(tr, D);
      M.reset(0);
      for (let k = 0; k < T; k++) {
        M.step(k); M.lire(V, k + 1); marges(n, V, w, val, res, k + 1); res.times.push(k + 1);
        if (PP) garde(k + 1);
      }
      return res;
    }
    if (DIRECTES.includes(val)) {
      for (let t = 1; t <= T; t++) {
        valeursDirectes(tr, val, 0, t, V); marges(n, V, w, val, res, t); res.times.push(t);
        if (PP) garde(t);
      }
      return res;
    }
    const dl = COUTS.includes(val), R = [], RM = [], R0 = [];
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
      valeursRejeu(tr, val, R, RM, R0, V); marges(n, V, w, val, res, k + 1); res.times.push(k + 1);
      if (PP) garde(k + 1);
    }
    return res;
  }
  /** Matrice d'envie à l'instant t d'un préfixe calculé avec garderP : M[i][j] = v_i(B_j) − v_i(B_i) (comme instant().envie) */
  function envie(res, t) {
    const n = res.n, o = t * n * n, P = res.P;
    return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => P[o + i * n + j] - P[o + i * n + i]));
  }
  /** Valeurs gardées par un préfixe (garderP) à l'instant t : { P, P1r, PXr, S1 }, comme les tampons de marges() */
  function valeursEnT(res, t) {
    const n = res.n, a = t * n * n, b = a + n * n;
    return { P: res.P.subarray(a, b), P1r: res.P1r.subarray(a, b), PXr: res.PXr.subarray(a, b), S1: res.S1.subarray(t * n, (t + 1) * n) };
  }
  /**
   * Matrice d'une notion entre deux agents (PAIRES), à partir des valeurs V d'un instant (valeursEnT, ou instant()) :
   * M[i][j] est l'opposé du terme en j de la marge de i (voir marges()), écrit avec les mêmes opérations, de sorte que
   * max_j M[i][j] = −m_i exactement : la case la plus défavorable de la ligne i est l'opposée de la marge de la frise.
   *   EF   v_i(B_j) − v_i(B_i)                    EF1  min_g v_i(B_j ∖ g) − v_i(B_i)    EFX  max_g v_i(B_j ∖ g) − v_i(B_i)
   *   WEF  (w_i/w_j) v_i(B_j) − v_i(B_i) = w_i [v_i(B_j)/w_j − v_i(B_i)/w_i] : l'envie pondérée, dans l'unité de v_i
   *   WEF1 (w_i/w_j) min_g v_i(B_j ∖ g) − v_i(B_i)
   *   EQ   v_j(B_j) − v_i(B_i)                    EQ1  min_g v_j(B_j ∖ g) − v_i(B_i)   (valuations directes)
   * k = null : l'envie brute v_i(B_j) − v_i(B_i), quelle que soit la notion. Diagonale : NaN (pas de comparaison).
   */
  function matricePaires(k, V, w, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const pii = V.P[i * n + i], L = [];
      for (let j = 0; j < n; j++) {
        if (j === i) { L.push(NaN); continue; }
        const q = i * n + j, r = w[i] / w[j];
        L.push(k === "ef1" ? V.P1r[q] - pii : k === "efx" ? V.PXr[q] - pii : k === "wef" ? r * V.P[q] - pii : k === "wef1" ? r * V.P1r[q] - pii
          : k === "eq" ? V.P[j * n + j] - pii : k === "eq1" ? V.S1[j] - pii : V.P[q] - pii);
      }
      out.push(L);
    }
    return out;
  }

  /* ---------- Moteurs : { reset(a), step(k), lire(V, b) }, comme ceux de valuations.js ---------- */
  /** Une valuation existante (δ = 1), par les calculs d'avant : directes en forme close, rejouées par Rejeu */
  function moteurExistant(tr, val) {
    const n = tr.n;
    if (DIRECTES.includes(val)) { let a = 0; return { reset(a0) { a = a0; }, step() {}, lire(V, b) { valeursDirectes(tr, val, a, b, V); } }; }
    const { R, RM, R0 } = rejeux(tr, val), dl = COUTS.includes(val);
    return {
      reset(a) {
        for (let i = 0; i < n; i++) { const u0 = tr.u[a * n + i]; for (let j = 0; j < n; j++) R[i * n + j].reset(u0); RM[i].reset(u0); R0[i].reset(u0); }
      },
      step(k) {
        const s = tr.s[k];
        for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) R[i * n + j].step(k, s === j); RM[i].step(k, true); if (dl) R0[i].step(k, false); }
      },
      lire(V) { valeursRejeu(tr, val, R, RM, R0, V); },
    };
  }
  /** Le moteur d'une valuation décrite par descr : commune (existante ou nouvelle), ou une par agent (un moteur par
      valuation distincte, sur ses lignes ; chaque agent juge avec la sienne) */
  function moteurDe(tr, D) {
    if (D.s) return D.s.existante ? moteurExistant(tr, D.s.id) : Val.moteur(tr, D.s);
    const n = tr.n, G = new Map();
    D.specs.forEach((s, i) => { const g = G.get(s.cle); if (g) g.rows.push(i); else G.set(s.cle, { s, rows: [i] }); });
    const parts = [...G.values()].map(g => ({ rows: g.rows, V: tampons(n, tr.x), M: g.s.existante ? moteurExistant(tr, g.s.id) : Val.moteur(tr, g.s, g.rows) }));
    return {
      reset(a) { for (const p of parts) p.M.reset(a); },
      step(k) { for (const p of parts) p.M.step(k); },
      lire(V, b) {
        for (const p of parts) {
          p.M.lire(p.V, b);
          for (const i of p.rows) {
            for (let j = 0; j < n; j++) { const o = i * n + j; V.P[o] = p.V.P[o]; V.P1r[o] = p.V.P1r[o]; V.PXr[o] = p.V.PXr[o]; }
            V.PM[i] = p.V.PM[i]; V.P1a[i] = p.V.P1a[i];
          }
        }
        V.L = parts[0].V.L;
      },
    };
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
    const n = tr.n, D = descr(val);
    if (!D.ex) {                                      // Z : le moteur, réutilisé d'une fenêtre à l'autre
      const M = Z || moteurDe(tr, D);
      M.reset(a); for (let k = a; k < t; k++) M.step(k); M.lire(V, t);
      return;
    }
    val = D.ex;
    if (DIRECTES.includes(val)) { valeursDirectes(tr, val, a, t, V); return; }
    const dl = COUTS.includes(val), { R, RM, R0 } = Z || rejeux(tr, val);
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
    valeursRejeu(tr, val, R, RM, R0, V);
  }
  /** Coût d'une fenêtre, en pas de rejeu (valuations par agent : la somme des valuations distinctes) */
  const coutExistant = (tr, val, win) => (DIRECTES.includes(val) ? tr.n * tr.n : win * (tr.n * tr.n + 2 * tr.n));
  function coutFenetre(tr, val, win) {
    const D = descr(val);
    if (D.ex) return coutExistant(tr, D.ex, win);
    const L = D.s ? [D.s] : [...new Map(D.specs.map(s => [s.cle, s])).values()];
    return L.reduce((c, s) => c + (s.existante ? coutExistant(tr, s.id, win) : Val.coutFenetre(tr, s, win)), 0);
  }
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
    const D = descr(val), n = tr.n, res = resultat(n, tr.T, val, "fenetre", win), V = tampons(n, tr.x);
    const Z = D.ex ? (DIRECTES.includes(D.ex) ? null : rejeux(tr, D.ex)) : moteurDe(tr, D);
    res.pas = pas;
    for (const t of finsFenetres(tr.T, win, pas)) { valeursIntervalle(tr, val, t - win, t, V, Z); marges(n, V, w, val, res, t); res.times.push(t); }
    return res;
  }

  /** Tout ce qu'il faut savoir sur les biens de [a, t) : valeurs, marges par agent et matrice d'envie */
  function instant(tr, val, w, a, t) {
    const n = tr.n, V = tampons(n, tr.x);
    valeursIntervalle(tr, val, a, t, V, null);
    const env = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => V.P[i * n + j] - V.P[i * n + i]));
    return { a, t, P: V.P, PM: V.PM, P1a: V.P1a, P1r: V.P1r, PXr: V.PXr, S1: V.S1, marges: marges(n, V, w, val, null, t), envie: env };
  }

  /* ---------- Échelle « en moyenne » : moyenne cumulée des marges des préfixes ----------
     m̄_i(t) = (1/t) Σ_{τ=1}^{t} m_i(τ) ; la notion est respectée en moyenne à t si m̄_i(t) ≥ 0 pour tout i. */
  function moyenne(res) {
    const n = res.n, out = resultat(n, res.T, res.val, "moyenne"), S = new Float64Array(n);
    for (const k of Object.keys(res.m)) {
      const M = res.m[k], O = out.m[k];
      S.fill(0);
      let c = 0;
      for (const t of res.times) { c++; for (let i = 0; i < n; i++) { S[i] += M[t * n + i]; O[t * n + i] = S[i] / c; } }
    }
    out.times = res.times.slice();
    return out;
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

  /* ---------- EF pondérée d-périodique (sur le mot de services) ---------- */
  /** Fraction p/q égale à x (à 1e-12 près), de dénominateur q ≤ qmax (fractions continues) ; null s'il n'y en a pas */
  function fraction(x, qmax) {
    let h0 = 0, h1 = 1, k0 = 1, k1 = 0, y = x;
    for (let it = 0; it < 64; it++) {
      const a = Math.floor(y), h2 = a * h1 + h0, k2 = a * k1 + k0;
      if (k2 > qmax) return null;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (Math.abs(x - h1 / k1) <= 1e-12 * Math.max(1, Math.abs(x))) return { p: h1, q: k1 };
      const r = y - a;
      if (!(r > 0)) return null;
      y = 1 / r;
    }
    return null;
  }
  const pgcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  /**
   * Fenêtres exactes du mot s(0 … T−1) pour les droits w : L[t] = la plus petite longueur L telle que [t, t + L) donne à
   * chaque agent exactement L·w_i services (0 : aucune avant T). Avec w_i = p_i / Q (entiers), [t, t + L) est exacte si et
   * seulement si D(t + L) = D(t), D_i(k) = Q N_i(k) − k p_i : un seul passage. L·w_i entier pour tout i impose Q | L :
   * si les droits ne s'écrivent pas avec Q ≤ T (irrationnels, ou dénominateurs trop grands), aucune fenêtre (L = null).
   */
  function fenetresExactes(s, w, T = s.length) {
    const n = w.length, F = [];
    for (const x of w) { const f = fraction(x, Math.max(1, T)); if (!f) return { T, L: null }; F.push(f); }
    let Q = 1;
    for (const f of F) { Q = (Q / pgcd(Q, f.q)) * f.q; if (Q > T) return { T, L: null }; }
    const p = F.map(f => f.p * (Q / f.q));
    if (p.reduce((a, b) => a + b, 0) !== Q) return { T, L: null };
    const cnt = new Float64Array(n), cle = new Array(T + 1);
    for (let k = 0; k <= T; k++) { let c = ""; for (let i = 0; i < n; i++) c += (Q * cnt[i] - k * p[i]) + ","; cle[k] = c; if (k < T && s[k] < n) cnt[s[k]]++; }
    const L = new Int32Array(T), vu = new Map();
    for (let k = T; k >= 0; k--) { const nx = vu.get(cle[k]); if (k < T && nx !== undefined) L[k] = nx - k; vu.set(cle[k], k); }
    return { T, L };
  }
  /**
   * d* de l'EF pondérée d-périodique sur l'horizon [0, tc) : max_t L(t) − 1 sur les t qui ont une fenêtre exacte finie
   * avant tc. Les derniers t, sans fenêtre avant tc, ne comptent pas (l'horizon les coupe) ; null (« aucun ») si aucun t
   * n'a de fenêtre, ou si un t sans fenêtre précède un t qui en a une.
   */
  function dPeriodique(X, tc = X.T) {
    if (!X.L) return null;
    const L = X.L, ok = t => L[t] > 0 && t + L[t] <= tc;
    let dernier = -1, d = 0;
    for (let t = 0; t < Math.min(tc, X.T); t++) if (ok(t)) { dernier = t; if (L[t] > d) d = L[t]; }
    if (dernier < 0) return null;
    for (let t = 0; t < dernier; t++) if (!ok(t)) return null;
    return d - 1;
  }

  /* ---------- Indicateurs, sans verdict ---------- */
  /**
   * Indicateurs globaux d'un instant, à partir des valeurs P (v_i(B_j), gain pour un coût) et des droits w :
   * utilitariste Σ_i v_i(B_i) ; égalitaire min_i v_i(B_i)/w_i ; Nash Σ_i w_i log v_i(B_i) (−∞ si un v_i(B_i) ≤ 0).
   */
  function indicateurs(P, n, w) {
    const v = Array.from({ length: n }, (_, i) => P[i * n + i]);
    let util = 0, egal = Infinity, nash = 0;
    for (let i = 0; i < n; i++) {
      util += v[i]; egal = Math.min(egal, v[i] / w[i]);
      nash = v[i] > 0 && nash > -Infinity ? nash + w[i] * Math.log(v[i]) : -Infinity;
    }
    return { v, util, egal, nash };
  }
  /**
   * Variabilité des temps de retour (Corominas, Kubiak et Moreno, Journal of Scheduling, 2007), sur une suite
   * d'instants croissants t_1 < … < t_d : écarts g_j = t_{j+1} − t_j, RTV = Σ_j (g_j − ḡ)². 0 s'il y a moins de deux
   * écarts. Un indicateur (plus bas = plus régulier), pas une notion vraie ou fausse.
   */
  function rtv(instants) {
    const d = instants.length;
    if (d < 3) return 0;
    const moy = (instants[d - 1] - instants[0]) / (d - 1);
    let s = 0;
    for (let j = 0; j + 1 < d; j++) { const e = instants[j + 1] - instants[j] - moy; s += e * e; }
    return s;
  }
  /** RTV de chaque agent sur les biens de [a, b) */
  function rtvAgents(tr, a, b) {
    const L = Array.from({ length: tr.n }, () => []);
    for (let k = a; k < b; k++) L[tr.s[k]].push(k);
    return L.map(rtv);
  }
  /** Aire sous N d'un panier sur [a, b) : Σ_{k ∈ B, a ≤ k < b} (b − k) */
  const aireN = (B, a, b) => B.reduce((v, k) => (k >= a && k < b ? v + (b - k) : v), 0);
  /**
   * Identité des aires pour l'agent i jusqu'à T (σ constant, sans apport), quelle que soit la politique :
   *   Σ_{t<T} u_i(t)/σ_i = T u_i(0)/σ_i + x_i Σ_{t<T} t − Σ_{t<T} N_i(t) + Σ_{t<T} Γ_i(t),
   * Γ_i(t) = Σ_{k<t} γ_i(k) le gaspillage normalisé cumulé. Elle vient de u_i(t)/σ_i = u_i(0)/σ_i + x_i t − N_i(t) + Γ_i(t).
   * Lit la simulation (sim.ensure(T) fait) : { aireU, constante, aireN, aireG, ecart, applicable }.
   */
  function airesIdentite(sim, i, T) {
    const sig = sim.sig[i], x = sim.lam[i] / sig;
    // Σ u (× D) et Σ N : des entiers, sommés exactement ; Σ Γ : sommation compensée (Neumaier), Γ étant lu tel quel
    let su = 0, aN = 0, aG = 0, cG = 0;
    for (let t = 0; t < T; t++) {
      su += sim._u[t * sim.n + i]; aN += sim.Nc(t, i);
      const g = sim.GAc(t, i), s = aG + g;
      cG += Math.abs(aG) >= Math.abs(g) ? (aG - s) + g : (g - s) + aG; aG = s;
    }
    aG += cG;
    const aireU = su / (sim.D * sig), constante = T * sim.U(0, i) / sig + x * (T * (T - 1) / 2);
    const applicable = sim.segs.length === 1 && sim.segs[0].p === sim.segs[0].q && sim.boost.size === 0;
    return { aireU, constante, aireN: aN, aireG: aG, ecart: aireU - (constante - aN + aG), applicable };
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
    return { u, utiles: r.V, delai: r.sum / (agent.lam * t), delaiCumul: r.sum / agent.lam, remBest: r.remBest, addBest: r.addBest, remMin: r.remMin, cnt: r.cnt };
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

  /* ---------- Format des nombres de l'onglet (un seul, partout) ----------
     |v| < 10 : 2 décimales ; 10 ≤ |v| < 100 : 1 ; 100 ≤ |v| < 1000 : 0 ; au-delà : entier, sans séparateur de milliers.
     La tranche se choisit après l'arrondi : 9,996 → 10,0 et 99,96 → 100.
     Arrondi au plus proche, la moitié vers le haut (en valeur absolue), sur l'écriture décimale la plus courte du nombre
     (celle de String(v)) : 3,245 → 3,25 et 1,005 → 1,01, comme on l'arrondirait à la main ; toFixed arrondirait la
     valeur binaire (1,005 y vaut 1,00499…, d'où 1,00).
     Signe moins U+2212 (de la largeur d'un chiffre) ; il reste quand l'arrondi donne 0 (−0,004 → −0,00 : une marge
     négative, même minuscule, est une violation) ; un 0 exact (|v| < 5·10⁻¹⁰, le bruit de calcul) s'écrit 0,00.
     Séparateur décimal de la langue : virgule en français, point en anglais. ±∞ : « ∞ », « −∞ » ; non fini : « — ». */
  function arrondi(a, d) {
    const s = String(a);
    if (/e/i.test(s)) return a.toFixed(d);                       // < 10⁻⁶ ou ≥ 10²¹ : l'arrondi binaire suffit
    const [ip, fp = ""] = s.split(".");
    if (fp.length <= d) return d ? `${ip}.${fp.padEnd(d, "0")}` : ip;
    let dg = ip + fp.slice(0, d);
    if (fp.charCodeAt(d) >= 53) dg = (BigInt(dg) + 1n).toString().padStart(dg.length, "0");   // chiffre suivant ≥ 5
    return d ? `${dg.slice(0, dg.length - d)}.${dg.slice(dg.length - d)}` : dg;
  }
  function format(v, lang = "fr") {
    if (v === Infinity) return "∞";
    if (v === -Infinity) return "−∞";
    if (typeof v !== "number" || !Number.isFinite(v)) return "—";
    const a = Math.abs(v) < 5e-10 ? 0 : Math.abs(v);
    let d = a < 10 ? 2 : a < 100 ? 1 : 0, s = arrondi(a, d);
    if (d === 2 && Number(s) >= 10) s = arrondi(a, d = 1);
    if (d === 1 && Number(s) >= 100) s = arrondi(a, d = 0);
    return (a > 0 && v < 0 ? "−" : "") + (lang === "en" ? s : s.replace(".", ","));
  }

  return { VALUATIONS, TOUTES, DIRECTES, COUTS, DROITS, ECHELLES, NOTIONS, FAMILLES, PAIRES, EPS, format, notionsPour, pourquoiPas, violee, droits, contratValide,
    descr, heterogene, horizonMax,
    trajectoire, Rejeu, prefixe, fenetres, instant, moyenne, envie, valeursEnT, matricePaires, synthese, indexSynthese, syntheseJusqua, nbJusqua, pasFenetres, finsFenetres,
    coutFenetre, taillesFenetres, fraction, fenetresExactes, dPeriodique, indicateurs, rtv, rtvAgents, aireN, airesIdentite, rejouer, utilesFormuleClose };
})();
if (typeof module === "object" && module && module.exports) module.exports = Equite;   // Node (tests) ; sans effet dans la page
