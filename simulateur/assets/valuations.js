/* =============================================================================
   Valuations de l'onglet Équité : agrégateurs temporels — aucune dépendance au DOM (se charge aussi dans Node).

   Cadre commun, sur les biens d'une échelle [a, b) (L = b − a ; préfixe : a = 0, b = t ; fenêtre : [t − w, t)) :
     paquet       B ⊂ [a, b), les instants où l'agent est servi ;
     rejeu        u^B(a) = u_i(a) (l'état réel), u^B(k+1) = max(0, δ u^B(k) + λ_i − q_i(k)) − min(σ_i(k), ·) si k ∈ B :
                  le rejeu d'equite.js (puissance σ_i(k), apports q_i(k)), avec la mémoire δ (δ = 1 : inchangé) ;
     N^B(t)       services de B dans [a, t) ;
     écarts g     avec les points a − 1, b_1 < … < b_N, b : nombre d'instants SANS service entre deux points
                  consécutifs (T = 4, B = {0, 2} : écarts (0, 1, 1)) ;
     valuation    v_i(B) = F(∅) − F(B), F une gêne (plus petit = mieux), d'où v_i(∅) = 0 ; les additives sont données
                  directement. Le paquet d'un autre agent j se juge avec la dynamique et les paramètres de i.
   Conventions de temps (celles d'equite.js, inchangées) : à chaque instant k de l'échelle, l'état u est lu AVANT la
   décision en k (le délai somme u(a … b−1)), le compte N APRÈS (l'aire sous N, Σ_{k ∈ B} (b − k), somme N(a+1 … b)).
   D'où, pour les nouvelles valuations :
     agrégats de u (aire sous u, pic)            sur u(a … b−1), plus u(b) quand la formule le nomme (état final, pic-fin) ;
     agrégats de N (pertes, déficit, discrépance) sur t = a+1 … b, avec la cible x_i (t − a).

   Catalogue (le numéro est celui de la liste demandée) :
     additives          comptage |B| et part |B|/L (existantes), 1 comptage pondéré σ_i |B|,
                        2 aire sous N Σ (b − k) (existante), 3 récence Σ δ_r^(b−1−k) ;
     sous-modulaires    4 services utiles / état final F = u^B(b)/σ_i (δ = 1 : l'existante, |B| − Σγ),
                        5 délai, aire sous u F = Σ u^B(k)/λ_i (moyen : divisé par L ; δ = 1 : l'existante),
                        6 écarts convexes Σ g^p, 7 excès de trous Σ (g − d)^+, 8 aversion aux pertes
                        Σ α (x t − N)^+ − β (N − x t)^+, 9 pire déficit max (x t − N)^+ ;
     XOS                10 pic max u^B(k), 11 plus grand trou max g, 12 pic-fin (max u^B(k) + u^B(b))/2 ;
     non monotones      13 discrépance max |N − x t|, 14 RTV Σ (g + 1 − 1/x_i)², 15 périodes sèches #{g > d}.
   Unités : celles des formules (4 en services, 5 en instants comme l'existant, 10 et 12 en unités de travail).

   Calcul (moteurs) : exact et incrémental, un pas par instant, pour toutes les valuations ; pour EF1, EFX et WPROP1, le
   meilleur (ou le pire) bien à retirer ou à ajouter est suivi sans recalcul : écarts (les variations dues à la fusion
   ou à la coupure d'écarts sont figées dès que les écarts le sont) ; comptes (sommes ou maxima décalés d'un service à
   partir de l'instant retiré : préfixes cumulés) ; rejeu (frontière de Pareto des candidats, comme equite.js).
   Les valeurs entières le restent (écarts, comptes en unités de σ_i, RTV en unités de λ_i²) : pas d'erreur d'arrondi
   quand les paramètres sont entiers. brute() calcule chaque valuation à partir de sa définition (référence des tests
   et de la vérification de classe).
   ============================================================================= */
"use strict";

const Valuations = (() => {
  /* ---------- Catalogue ---------- */
  /** Groupes du sélecteur, dans l'ordre ; « delai » couvre le délai moyen et le délai cumulé (bouton) */
  const GROUPES = {
    additive: ["comptage", "part", "comptage_pondere", "aire_n", "recence"],
    sousmod: ["utiles", "delai", "ecarts", "exces", "pertes", "deficit"],
    xos: ["pic", "trou", "pic_fin"],
    regul: ["discrepance", "rtv", "seches"],
  };
  /**
   * classe : additive, sousmod_prouve, sousmod_obs, xos, nonmono (badge) ; params : réglages utilisés ;
   * rejeu : mode du rejeu (etat, aire, pic, picfin) ; ecart, compte : calcul sur les écarts ou sur N.
   */
  const INFO = {
    comptage: { num: 0, classe: "additive", params: [] },
    part: { num: 0, classe: "additive", params: [] },
    comptage_pondere: { num: 1, classe: "additive", params: [] },
    aire_n: { num: 2, classe: "additive", params: [] },
    recence: { num: 3, classe: "additive", params: ["dr"] },
    utiles: { num: 4, classe: "sousmod_obs", params: ["delta"], rejeu: "etat" },
    delai: { num: 5, classe: "sousmod_obs", params: ["delta"], rejeu: "aire", cout: true },
    delai_cumul: { num: 5, classe: "sousmod_obs", params: ["delta"], rejeu: "aire", cout: true },
    ecarts: { num: 6, classe: "sousmod_prouve", params: ["p"], ecart: true },
    exces: { num: 7, classe: "sousmod_obs", params: ["d"], ecart: true },
    pertes: { num: 8, classe: "sousmod_obs", params: ["alpha", "beta"], compte: true },
    deficit: { num: 9, classe: "sousmod_obs", params: [], compte: true },
    pic: { num: 10, classe: "xos", params: ["delta"], rejeu: "pic" },
    trou: { num: 11, classe: "xos", params: [], ecart: true },
    pic_fin: { num: 12, classe: "xos", params: ["delta"], rejeu: "picfin" },
    discrepance: { num: 13, classe: "nonmono", params: [], compte: true },
    rtv: { num: 14, classe: "nonmono", params: [], ecart: true },
    seches: { num: 15, classe: "nonmono", params: ["d"], ecart: true },
  };
  const IDS = Object.keys(INFO);
  /** Les valuations qui existaient avant ce module (calculées par equite.js, à l'identique, quand δ = 1) */
  const EXISTANTES = ["comptage", "part", "aire_n", "utiles", "delai", "delai_cumul"];
  /** Réglages : valeur par défaut et domaine. d = null : ⌈1/x_i⌉ = ⌈σ_i/λ_i⌉, propre à chaque agent. */
  const PARAMS = {
    delta: { def: 1, ok: v => v > 0 && v <= 1 },
    dr: { def: 0.8, ok: v => v > 0 && v < 1 },
    p: { def: 2, ok: v => v >= 1 },
    d: { def: null, ok: v => v === null || v >= 0 },
    alpha: { def: 2, ok: v => v >= 0 },
    beta: { def: 0.5, ok: v => v >= 0 },
  };
  const fini = v => typeof v === "number" && Number.isFinite(v);

  /**
   * Spécification normalisée d'une valuation : une chaîne (le nom) ou { id, delta, dr, p, d, alpha, beta } (ou
   * { id, params: { … } }) ; réglages absents ou hors domaine : valeur par défaut ; β > α ramené à α.
   * → { id, réglages utilisés, cle, existante (calcul d'equite.js), commune (la même fonction pour tous les agents) }
   */
  function spec(x) {
    if (x && x._spec) return x;
    const o = typeof x === "string" ? { id: x } : x || {}, I = INFO[o.id];
    if (!I) throw new Error(`Valuation inconnue : ${o.id}`);
    const s = { id: o.id, _spec: true };
    for (const k of I.params) {
      const v = o[k] === undefined && o.params ? o.params[k] : o[k];
      s[k] = (v === null || fini(v)) && PARAMS[k].ok(v) ? v : PARAMS[k].def;
    }
    if (I.params.includes("beta") && s.beta > s.alpha) s.beta = s.alpha;
    s.cle = s.id + I.params.map(k => `:${s[k]}`).join("");
    s.existante = EXISTANTES.includes(s.id) && !(I.params.includes("delta") && s.delta !== 1);
    s.commune = ["comptage", "part", "aire_n", "recence", "ecarts", "trou"].includes(s.id) || ((s.id === "exces" || s.id === "seches") && s.d !== null);
    return s;
  }
  /** Seuil d des écarts pour l'agent (λ, σ) : le réglage, ou ⌈1/x⌉ = ⌈σ/λ⌉ */
  const seuil = (s, lam, sig) => (s.d === null ? Math.ceil(sig / lam) : s.d);

  /* =============================================================================
     Définitions directes (référence) : un agent ag = { u0, lam, sig, sigs?, qs? } (sigs[k], qs[k] : σ(k) et apports aux
     instants absolus k, facultatifs), un paquet B (tableau ou Set d'instants), l'échelle [a, b).
     ============================================================================= */
  /** États rejoués u(a), u(a+1), …, u(b) (L + 1 valeurs) */
  function etats(ag, S, a, b, delta = 1) {
    const u = [ag.u0];
    let x = ag.u0;
    for (let k = a; k < b; k++) {
      const sig = ag.sigs ? ag.sigs[k] : ag.sig, q = ag.qs ? ag.qs[k] : 0;
      let v = delta * x + ag.lam - q;
      if (v < 0) v = 0;
      if (S.has(k)) v -= v < sig ? v : sig;
      u.push(x = v);
    }
    return u;
  }
  /** Écarts de S sur [a, b), points a − 1 et b compris */
  function ecartsDe(S, a, b) {
    const g = [];
    let p = a - 1;
    for (let k = a; k < b; k++) if (S.has(k)) { g.push(k - p - 1); p = k; }
    g.push(b - p - 1);
    return g;
  }
  /** Gêne F(S) des valuations définies par une gêne */
  function gene(s, ag, S, a, b) {
    const L = b - a, x = ag.lam / ag.sig, id = s.id;
    if (INFO[id].rejeu) {
      const u = etats(ag, S, a, b, s.delta), pic = () => Math.max(...u.slice(0, L));
      if (id === "utiles") return u[L] / ag.sig;
      if (id === "delai" || id === "delai_cumul") { let t = 0; for (let k = 0; k < L; k++) t += u[k]; return id === "delai" ? t / (ag.lam * L) : t / ag.lam; }
      if (id === "pic") return pic();
      return (pic() + u[L]) / 2;                                         // pic_fin
    }
    if (INFO[id].ecart) {
      const G = ecartsDe(S, a, b), d = seuil(s, ag.lam, ag.sig);
      if (id === "trou") return Math.max(...G);
      let F = 0;
      for (const g of G) F += id === "ecarts" ? Math.pow(g, s.p) : id === "exces" ? Math.max(0, g - d) : id === "rtv" ? (g + 1 - 1 / x) ** 2 : g > d ? 1 : 0;
      return F;
    }
    // comptes : t = a+1 … b, N(t) = services dans [a, t), cible x (t − a)
    let N = 0, F = 0;
    for (let k = a; k < b; k++) {
      if (S.has(k)) N++;
      const e = x * (k + 1 - a) - N;
      if (id === "pertes") F += s.alpha * Math.max(0, e) - s.beta * Math.max(0, -e);
      else F = Math.max(F, id === "deficit" ? e : Math.abs(e));             // F part de 0 : (·)^+ pour le déficit
    }
    return F;
  }
  /** v_i(B) à partir de la définition */
  function brute(sp, ag, B, a, b) {
    const s = spec(sp), S = new Set([...(B instanceof Set ? B : B)].filter(k => k >= a && k < b)), L = b - a;
    switch (s.id) {
      case "comptage": return S.size;
      case "part": return S.size / L;
      case "comptage_pondere": return ag.sig * S.size;
      case "aire_n": { let v = 0; for (const k of S) v += b - k; return v; }
      case "recence": { let v = 0; for (const k of S) v += Math.pow(s.dr, b - 1 - k); return v; }
      case "utiles":
        if (s.delta === 1) {                                              // l'existante : Σ_{k ∈ B} min(σ(k), ·)/σ(k)
          let u = ag.u0, V = 0;
          for (let k = a; k < b; k++) {
            const sig = ag.sigs ? ag.sigs[k] : ag.sig, q = ag.qs ? ag.qs[k] : 0;
            let v = u + ag.lam - q; if (v < 0) v = 0;
            if (S.has(k)) { const use = v < sig ? v : sig; V += use / sig; v -= use; }
            u = v;
          }
          return V;
        }
    }
    return gene(s, ag, new Set(), a, b) - gene(s, ag, S, a, b);
  }

  /* =============================================================================
     Vérification de classe : tous les paquets de [0, T) (T ≤ 12), valeurs par brute(), pour un agent { u0, lam, sig }.
     Monotonie v(A + g) ≥ v(A) ; additivité v(A) = Σ_{k ∈ A} v({k}) ; sous-modularité v(A + g) − v(A) ≥ v(B + g) − v(B)
     pour A ⊂ B = A + h (forme locale, équivalente) ; sous-additivité v(A ∪ B) ≤ v(A) + v(B), A et B disjoints non vides.
     → { T, paquets, essais, viol, ex } : nombres d'essais et de violations, et un contre-exemple par propriété.
     ============================================================================= */
  function classe(sp, ag, T) {
    T = Math.max(1, Math.min(12, Math.floor(T)));
    const s = spec(sp), K = 1 << T, v = new Float64Array(K);
    const ens = m => { const L = []; for (let k = 0; k < T; k++) if ((m >> k) & 1) L.push(k); return L; };
    let big = 1;
    for (let m = 0; m < K; m++) { v[m] = brute(s, ag, ens(m), 0, T); big = Math.max(big, Math.abs(v[m])); }
    const tol = 1e-9 * big, viol = { mono: 0, add: 0, sousmod: 0, sousadd: 0 }, essais = { mono: 0, add: 0, sousmod: 0, sousadd: 0 }, ex = {};
    for (let m = 0; m < K; m++) {
      let somme = 0;
      for (let g = 0; g < T; g++) {
        if ((m >> g) & 1) { somme += v[1 << g]; continue; }
        const mg = m | (1 << g);
        essais.mono++;
        if (v[mg] < v[m] - tol) { viol.mono++; if (!ex.mono) ex.mono = { A: ens(m), g, vA: v[m], vAg: v[mg] }; }
        for (let h = g + 1; h < T; h++) {
          if ((m >> h) & 1) continue;
          const mh = m | (1 << h);
          for (const [x, y] of [[g, h], [h, g]]) {                       // A = m, B = m + y, on ajoute x
            const mA = v[m | (1 << x)] - v[m], mB = v[mh | mg] - v[m | (1 << y)];
            essais.sousmod++;
            if (mA < mB - tol) { viol.sousmod++; if (!ex.sousmod) ex.sousmod = { A: ens(m), B: ens(m | (1 << y)), g: x, mA, mB }; }
          }
        }
      }
      essais.add++;
      if (Math.abs(v[m] - v[0] - somme) > tol) { viol.add++; if (!ex.add) ex.add = { A: ens(m), vA: v[m], somme }; }
      // sous-additivité : B parcourt les sous-ensembles non vides du complément, B > A (paires non ordonnées)
      const comp = (K - 1) & ~m;
      if (m) for (let b = comp; b; b = (b - 1) & comp) {
        if (b < m) continue;
        essais.sousadd++;
        if (v[m | b] > v[m] + v[b] + tol) { viol.sousadd++; if (!ex.sousadd) ex.sousadd = { A: ens(m), B: ens(b), vAB: v[m | b], vA: v[m], vB: v[b] }; }
      }
    }
    return { T, paquets: K, essais, viol, ex, vide: v[0] };
  }

  /* =============================================================================
     Moteurs : moteur(tr, s, rows) → { reset(a), step(k), lire(V, b) }.
     tr : trajectoire d'equite.js (Equite.trajectoire) ; s : spécification ; rows : agents à calculer (lignes de V).
     reset(a) commence l'échelle en a ; step(k) traite l'instant k (k = a, a + 1, …) ; lire(V, b) écrit, pour chaque i de
     rows, les valeurs de l'échelle [a, b) : V.P[i·n + j] = v_i(B_j) ; V.PM[i] = v_i(M) ; V.P1a[i] = max_{g ∉ B_i}
     v_i(B_i ∪ {g}) ; V.P1r[i·n + j] = min_{g ∈ B_j} v_i(B_j ∖ {g}) ; V.PXr[i·n + j] = max_{g ∈ B_j} v_i(B_j ∖ {g}) ;
     pour une valuation commune, V.S1[j] (EQ1). Conventions d'equite.js : B_j = ∅ → retraits = v(∅) = 0 ; B_i = M →
     P1a = v_i(B_i). Les retraits sont aussi écrits sur la diagonale (j = i), qu'equite.js ne lit pas.
     ============================================================================= */
  const pos = v => (v > 0 ? v : 0);

  /* ---------- Additives : comptage pondéré (le comptage, ligne i multipliée par σ_i) et récence ---------- */
  function moteurPondere(tr, s, rows) {
    const n = tr.n;
    let a = 0;
    return {
      reset(a0) { a = a0; }, step() {},
      lire(V, b) {
        const L = b - a;
        for (const i of rows) {
          const sg = tr.sig[i];
          let ni = 0;
          for (let j = 0; j < n; j++) {
            const c = tr.N[b * n + j] - tr.N[a * n + j], o = i * n + j;
            if (j === i) ni = c;
            V.P[o] = sg * c; V.P1r[o] = V.PXr[o] = sg * Math.max(0, c - 1);
          }
          V.PM[i] = sg * L; V.P1a[i] = sg * (ni + (L > ni ? 1 : 0));
        }
        V.L = L;
      },
    };
  }
  function moteurRecence(tr, s, rows) {
    const n = tr.n, dr = s.dr, R = new Float64Array(n), prem = new Int32Array(n), der = new Int32Array(n), derNon = new Int32Array(n);
    let a = 0, RM = 0;
    return {
      reset(a0) { a = a0; R.fill(0); prem.fill(-1); der.fill(-1); derNon.fill(-1); RM = 0; },
      step(k) {
        const sk = tr.s[k];
        for (let j = 0; j < n; j++) {
          R[j] *= dr;
          if (j === sk) { R[j] += 1; if (prem[j] < 0) prem[j] = k; der[j] = k; } else derNon[j] = k;
        }
        RM = RM * dr + 1;
      },
      lire(V, b) {
        const p = k => Math.pow(dr, b - 1 - k);
        for (let j = 0; j < n; j++) {
          const v = R[j], r1 = der[j] >= 0 ? v - p(der[j]) : 0, rx = prem[j] >= 0 ? v - p(prem[j]) : 0;   // retirer le plus récent ; le plus ancien
          V.S1[j] = r1;
          for (const i of rows) { const o = i * n + j; V.P[o] = v; V.P1r[o] = r1; V.PXr[o] = rx; }
        }
        for (const i of rows) { V.PM[i] = RM; V.P1a[i] = R[i] + (derNon[i] >= 0 ? p(derNon[i]) : 0); }   // ajouter le plus récent
        V.L = b - a;
      },
    };
  }

  /* ---------- Écarts : 6, 7, 14, 15 (somme de φ(g)) et 11 (max g) ----------
     Retirer le service b_k fusionne ses deux écarts voisins : F varie de φ(g_{k−1} + g_k + 1) − φ(g_{k−1}) − φ(g_k),
     figé dès que g_k l'est (au service suivant) ; seul le dernier service dépend de l'écart vivant (jusqu'à b).
     Ajouter un instant coupe un écart g en l et g − 1 − l : le meilleur gain est au milieu (φ convexe : 6, 7, 14), ou
     au bord (15 : φ en escalier) ; on prend le meilleur des deux. Plus grand trou : F(B ∖ b_k) = max(G, g_{k−1} + g_k + 1),
     G le plus grand écart ; F(B ∪ {c}) au mieux = max(G₂, ⌈(G − 1)/2⌉), G₂ le deuxième plus grand. */
  function phiDe(s, lam, sig) {
    let f, sc = 1;
    if (s.id === "ecarts") { const p = s.p; f = p === 1 ? g => g : p === 2 ? g => g * g : g => Math.pow(g, p); }
    else if (s.id === "exces") { const d = seuil(s, lam, sig); f = g => (g > d ? g - d : 0); }
    else if (s.id === "seches") { const d = seuil(s, lam, sig); f = g => (g > d ? 1 : 0); }
    else { f = g => { const e = lam * (g + 1) - sig; return e * e; }; sc = lam * lam; }   // RTV × λ² : (λ(g + 1) − σ)², entier
    const coupe = g => (g < 1 ? -Infinity : f(g) - Math.min(f(Math.floor((g - 1) / 2)) + f(Math.ceil((g - 1) / 2)), f(0) + f(g - 1)));
    return { f, sc, coupe };
  }
  function moteurEcarts(tr, s, rows) {
    const n = tr.n, trou = s.id === "trou", Fs = [], trk = [];
    for (const i of rows) { Fs[i] = trou ? null : phiDe(s, tr.lam[i], tr.sig[i]); trk[i] = Array.from({ length: n }, () => ({})); }
    let a = 0;
    const raz = c => {
      c.last = a - 1; c.prev = 0; c.nb = 0; c.sum = 0; c.dMax = -Infinity; c.dMin = Infinity; c.cMax = -Infinity;
      c.t1 = -Infinity; c.t2 = -Infinity; c.mMax = -Infinity; c.mMin = Infinity;
    };
    return {
      reset(a0) { a = a0; for (const i of rows) for (const c of trk[i]) raz(c); },
      step(k) {
        const j = tr.s[k];
        for (const i of rows) {
          const c = trk[i][j], g = k - c.last - 1;
          if (trou) {
            if (c.nb) { const m = c.prev + g + 1; if (m > c.mMax) c.mMax = m; if (m < c.mMin) c.mMin = m; }
            if (g > c.t1) { c.t2 = c.t1; c.t1 = g; } else if (g > c.t2) c.t2 = g;
          } else {
            const { f, coupe } = Fs[i];
            if (c.nb) { const D = f(c.prev + g + 1) - f(c.prev) - f(g); if (D > c.dMax) c.dMax = D; if (D < c.dMin) c.dMin = D; }
            c.sum += f(g);
            if (j === i) { const h = coupe(g); if (h > c.cMax) c.cMax = h; }
          }
          c.prev = g; c.last = k; c.nb++;
        }
      },
      lire(V, b) {
        const L = b - a;
        for (const i of rows) {
          if (trou) {
            V.PM[i] = L;
            for (let j = 0; j < n; j++) {
              const c = trk[i][j], vif = b - c.last - 1, o = i * n + j;
              let G1 = c.t1, G2 = c.t2;
              if (vif >= G1) { G2 = G1; G1 = vif; } else if (vif > G2) G2 = vif;
              V.P[o] = L - G1;
              if (c.nb) { const mv = c.prev + vif + 1; V.P1r[o] = L - Math.max(G1, c.mMax, mv); V.PXr[o] = L - Math.max(G1, Math.min(c.mMin, mv)); }
              else V.P1r[o] = V.PXr[o] = V.P[o];
              if (j === i) V.P1a[i] = G1 >= 1 ? L - Math.max(G2, Math.ceil((G1 - 1) / 2)) : V.P[o];
            }
            continue;
          }
          const { f, sc, coupe } = Fs[i], F0 = f(L);
          V.PM[i] = (F0 - (L + 1) * f(0)) / sc;
          for (let j = 0; j < n; j++) {
            const c = trk[i][j], vif = b - c.last - 1, base = F0 - (c.sum + f(vif)), o = i * n + j;
            V.P[o] = base / sc;
            if (c.nb) {
              const D = f(c.prev + vif + 1) - f(c.prev) - f(vif);
              V.P1r[o] = (base - Math.max(c.dMax, D)) / sc; V.PXr[o] = (base - Math.min(c.dMin, D)) / sc;
            } else V.P1r[o] = V.PXr[o] = V.P[o];
            if (j === i) { const h = Math.max(c.cMax, coupe(vif)); V.P1a[i] = h > -Infinity ? (base + h) / sc : V.P[o]; }
          }
        }
        if (s.commune) for (let j = 0; j < n; j++) V.S1[j] = V.P1r[rows[0] * n + j];
        V.L = L;
      },
    };
  }

  /* ---------- Comptes : 8, 9, 13, en unités de σ_i (e = λ_i τ − σ_i N, entier ; τ = t − a = 1 … L) ----------
     Retirer le service k ajoute σ_i à e pour τ ≥ k + 1 − a (et ajouter c le retire).
     Pertes (somme) : F(B ∖ k) − F(B) = W(b) − W(k), W(t) = Σ_{instants < t} [ψ(e + σ) − ψ(e)] : on garde le min et le max
     de W aux instants servis (et, pour les ajouts, de W⁺ aux instants non servis).
     Déficit et discrépance (max) : un candidat vaut le max avant k (figé) puis le max des valeurs décalées ; tous les
     candidats reçoivent le même max à chaque instant, l'ordre est gardé : il suffit du plus grand et du plus petit. */
  function moteurCompte(tr, s, rows) {
    const n = tr.n, id = s.id, al = s.alpha, be = s.beta, dis = id === "discrepance", trk = [];
    for (const i of rows) trk[i] = Array.from({ length: n }, () => ({}));
    let a = 0;
    const raz = c => {
      c.N = 0; c.A = 0; c.Bn = 0; c.DA = 0; c.DB = 0; c.wMin = Infinity; c.wMax = -Infinity; c.DAp = 0; c.DBp = 0; c.wpMax = -Infinity;
      c.E = 0; c.cMax = -Infinity; c.cMin = Infinity; c.aMin = Infinity;
    };
    return {
      reset(a0) { a = a0; for (const i of rows) for (const c of trk[i]) raz(c); },
      step(k) {
        const sk = tr.s[k], tau = k + 1 - a;
        for (const i of rows) {
          const sig = tr.sig[i], lt = tr.lam[i] * tau;
          for (let j = 0; j < n; j++) {
            const c = trk[i][j], servi = sk === j;
            if (servi) c.N++;
            const e = lt - sig * c.N;
            if (id === "pertes") {
              if (servi) { const W = al * c.DA - be * c.DB; if (W < c.wMin) c.wMin = W; if (W > c.wMax) c.wMax = W; }
              const e1 = e + sig;
              c.DA += pos(e1) - pos(e); c.DB += pos(-e1) - pos(-e); c.A += pos(e); c.Bn += pos(-e);
              if (j === i) {
                if (!servi) { const W = al * c.DAp - be * c.DBp; if (W > c.wpMax) c.wpMax = W; }
                const e2 = e - sig;
                c.DAp += pos(e2) - pos(e); c.DBp += pos(-e2) - pos(-e);
              }
              continue;
            }
            if (servi) { if (c.E < c.cMin) c.cMin = c.E; if (c.E > c.cMax) c.cMax = c.E; }
            if (c.cMax > -Infinity) { const z = dis ? Math.abs(e + sig) : e + sig; if (z > c.cMax) c.cMax = z; if (z > c.cMin) c.cMin = z; }
            if (j === i) {
              if (!servi && c.E < c.aMin) c.aMin = c.E;
              if (c.aMin < Infinity) { const z = dis ? Math.abs(e - sig) : e - sig; if (z > c.aMin) c.aMin = z; }
            }
            const v = dis ? Math.abs(e) : e;
            if (v > c.E) c.E = v;
          }
        }
      },
      lire(V, b) {
        const L = b - a, T2 = L * (L + 1) / 2;
        for (const i of rows) {
          const lam = tr.lam[i], sig = tr.sig[i], dm = lam - sig;
          const F0 = id === "pertes" ? al * lam * T2 : lam * L;
          const FM = id === "pertes" ? (dm > 0 ? al * dm : -be * -dm) * T2 : dis ? Math.abs(dm) * L : pos(dm * L);
          V.PM[i] = (F0 - FM) / sig;
          for (let j = 0; j < n; j++) {
            const c = trk[i][j], o = i * n + j;
            if (id === "pertes") {
              const base = F0 - (al * c.A - be * c.Bn), Wb = al * c.DA - be * c.DB;
              V.P[o] = base / sig;
              if (c.wMax > -Infinity) { V.P1r[o] = (base - (Wb - c.wMin)) / sig; V.PXr[o] = (base - (Wb - c.wMax)) / sig; }
              else V.P1r[o] = V.PXr[o] = V.P[o];
              if (j === i) V.P1a[i] = c.wpMax > -Infinity ? (base - (al * c.DAp - be * c.DBp - c.wpMax)) / sig : V.P[o];
            } else {
              V.P[o] = (F0 - c.E) / sig;
              if (c.cMax > -Infinity) { V.P1r[o] = (F0 - c.cMax) / sig; V.PXr[o] = (F0 - c.cMin) / sig; }
              else V.P1r[o] = V.PXr[o] = V.P[o];
              if (j === i) V.P1a[i] = c.aMin < Infinity ? (F0 - c.aMin) / sig : V.P[o];
            }
          }
        }
        V.L = L;
      },
    };
  }

  /* ---------- Rejeu avec mémoire δ : 4 (état final), 5 (aire sous u), 10 (pic), 12 (pic-fin) ----------
     Comme le Rejeu d'equite.js (états × D) : un candidat est un retrait (u' = u + d) ou un ajout (u'' = u − d) ; l'écart
     d ≥ 0 évolue par la même application croissante pour tous les candidats, et δ-lipschitzienne (|Δd'| ≤ δ|Δd|).
     Chaque candidat garde aussi S (Σ des écarts d'état, aire sous u) et m (le max de sa trajectoire, pic).
     Hausse de F par un retrait (baisse par un ajout) : état d ; aire S ; pic m − m_B ; pic-fin (m − m_B) + d (× 2).
     Élagage exact (un candidat dominé ne redevient jamais le meilleur) :
       état     le plus grand d (le plus petit pour EFX) : un seul candidat ;
       aire     δ = 1 : Pareto sur (d, S) ; δ < 1 : sur (S, S + K d), K = 1/(1 − δ), car l'aire future d'un candidat est
                d + d' + d'' + … et deux candidats ne s'écartent ensuite que de (d₂ − d₁)(1 + δ + δ² + …) au plus ;
       pic      Pareto sur (d, m) (et (d, −m) pour les ajouts).
     Tri par la première coordonnée, puis on garde un candidat si sa seconde dépasse celle de tous ceux qui le précèdent
     d'au moins 10⁻¹² en relatif : sans cette marge, le bruit d'arrondi (S + K d est le même, à 10⁻⁹ près, pour des
     candidats équivalents) garderait des milliers de candidats. Un candidat écarté ne peut dépasser celui qui l'écarte
     que de cette marge (le score est 1-lipschitzien en la seconde coordonnée, à première coordonnée dominée). */
  function elague(C, c1, c2) {
    const n = C.length;
    if (n < 2) return;
    for (let j = 0; j < n; j++) { const c = C[j]; c.k1 = c1(c); c.k2 = c2(c); }
    // tri par insertion, décroissant : la liste est presque triée (le dernier venu, et de rares croisements)
    for (let j = 1; j < n; j++) {
      const c = C[j];
      let p = j - 1;
      while (p >= 0 && (C[p].k1 < c.k1 || (C[p].k1 === c.k1 && C[p].k2 < c.k2))) { C[p + 1] = C[p]; p--; }
      C[p + 1] = c;
    }
    let k = 1, best = C[0].k2;
    for (let j = 1; j < n; j++) if (C[j].k2 > best + 1e-12 * Math.max(1, Math.abs(best))) { best = C[j].k2; C[k++] = C[j]; }
    C.length = k;
  }
  /** Un pas des candidats : retraits (sg = 1, état u + d) ou ajouts (sg = −1, état u − d) ; un = état suivant du paquet */
  function evolue(C, sg, u, servi, un, dl, lam, q, sig) {
    for (let j = 0; j < C.length; j++) {
      const c = C[j], d = c.d, v = u + sg * d;
      c.S += d; if (v > c.m) c.m = v;
      if (d === 0) continue;                                           // écart résorbé : plus rien ne change
      let b2 = dl * v + lam - q; if (b2 < 0) b2 = 0;
      c.d = sg * ((servi ? b2 - (b2 < sig ? b2 : sig) : b2) - un);
    }
  }
  class RejeuG {
    constructor(tr, i, mode, delta, rem, add) {
      this.tr = tr; this.i = i; this.mode = mode; this.delta = delta;
      const K = 1 / (1 - delta), zero = () => 0;
      // coordonnées de dominance « plus grand = mieux » : retraits (hausse max), retraits (hausse min), ajouts (baisse max)
      if (mode === "etat") this.cR = [c => c.d, zero, c => -c.d, zero, c => c.d, zero];
      else if (mode === "aire") this.cR = delta < 1 ? [c => c.S, c => c.S + K * c.d, c => -c.S, c => -(c.S + K * c.d), c => c.S, c => c.S + K * c.d]
        : [c => c.d, c => c.S, c => -c.d, c => -c.S, c => c.d, c => c.S];
      else this.cR = [c => c.d, c => c.m, c => -c.d, c => -c.m, c => c.d, c => -c.m];
      this.R = rem ? [] : null; this.X = rem ? [] : null; this.A = add ? [] : null;
      this.reset(0);
    }
    reset(uD) {
      this.u = uD; this.S = 0; this.m = -Infinity; this.len = 0;
      if (this.R) { this.R.length = 0; this.X.length = 0; }
      if (this.A) this.A.length = 0;
      return this;
    }
    step(k, servi) {
      const tr = this.tr, n = tr.n, i = this.i, lam = tr.lamD[i], sig = tr.sigD[k * n + i], q = tr.qD ? tr.qD[k * n + i] : 0, dl = this.delta;
      const u = this.u;
      this.S += u; if (u > this.m) this.m = u; this.len++;
      let b = dl * u + lam - q; if (b < 0) b = 0;
      const use = servi ? (b < sig ? b : sig) : 0, un = b - use;
      if (this.R) { evolue(this.R, 1, u, servi, un, dl, lam, q, sig); evolue(this.X, 1, u, servi, un, dl, lam, q, sig); }
      if (this.A) evolue(this.A, -1, u, servi, un, dl, lam, q, sig);
      this.u = un;
      const cR = this.cR;
      if (this.R) {
        if (servi) { this.R.push({ d: use, S: 0, m: this.m }); this.X.push({ d: use, S: 0, m: this.m }); }
        elague(this.R, cR[0], cR[1]); elague(this.X, cR[2], cR[3]);
      }
      if (this.A) {
        if (!servi) this.A.push({ d: b < sig ? b : sig, S: 0, m: this.m });
        elague(this.A, cR[4], cR[5]);
      }
    }
    /** Gêne courante (× D ; pic-fin : × 2D) */
    F() { const md = this.mode; return md === "etat" ? this.u : md === "aire" ? this.S : md === "pic" ? this.m : this.m + this.u; }
    hausse(c) { const md = this.mode; return md === "etat" ? c.d : md === "aire" ? c.S : md === "pic" ? c.m - this.m : c.m - this.m + c.d; }
    baisse(c) { const md = this.mode; return md === "etat" ? c.d : md === "aire" ? c.S : md === "pic" ? this.m - c.m : this.m - c.m + c.d; }
    hausseMax() { let h = -Infinity; for (const c of this.R) h = Math.max(h, this.hausse(c)); return this.R.length ? h : 0; }
    hausseMin() { let h = Infinity; for (const c of this.X) h = Math.min(h, this.hausse(c)); return this.X.length ? h : 0; }
    baisseMax() { let h = -Infinity; for (const c of this.A) h = Math.max(h, this.baisse(c)); return this.A.length ? h : 0; }
    get taille() { return (this.R ? this.R.length + this.X.length : 0) + (this.A ? this.A.length : 0); }
  }
  function moteurRejeu(tr, s, rows) {
    const n = tr.n, mode = INFO[s.id].rejeu, G = [], GM = [], G0 = [];
    for (const i of rows) {
      G[i] = Array.from({ length: n }, (_, j) => new RejeuG(tr, i, mode, s.delta, j !== i, j === i));
      GM[i] = new RejeuG(tr, i, mode, s.delta, false, false); G0[i] = new RejeuG(tr, i, mode, s.delta, false, false);
    }
    let a = 0;
    return {
      reset(a0) { a = a0; for (const i of rows) { const u0 = tr.u[a0 * n + i]; for (const r of G[i]) r.reset(u0); GM[i].reset(u0); G0[i].reset(u0); } },
      step(k) {
        const sk = tr.s[k];
        for (const i of rows) { const L = G[i]; for (let j = 0; j < n; j++) L[j].step(k, sk === j); GM[i].step(k, true); G0[i].step(k, false); }
      },
      lire(V, b) {
        const L = b - a;
        for (const i of rows) {
          const nm = mode === "etat" ? tr.sig[i] * tr.D : mode === "aire" ? (s.id === "delai" ? tr.lamD[i] * L : tr.lamD[i]) : mode === "pic" ? tr.D : 2 * tr.D;
          const F0 = G0[i].F();
          V.PM[i] = (F0 - GM[i].F()) / nm;
          for (let j = 0; j < n; j++) {
            const r = G[i][j], base = F0 - r.F(), o = i * n + j;
            V.P[o] = base / nm;
            if (j === i) V.P1a[i] = (base + r.baisseMax()) / nm;
            else { V.P1r[o] = (base - r.hausseMax()) / nm; V.PXr[o] = (base - r.hausseMin()) / nm; }
          }
        }
        V.L = L;
      },
      /** Taille totale des frontières (suivi du coût) */
      taille() { let t = 0; for (const i of rows) for (const r of G[i]) t += r.taille; return t; },
    };
  }

  /** Moteur d'une nouvelle valuation (les existantes, à δ = 1, sont calculées par equite.js) */
  function moteur(tr, sp, rows) {
    const s = spec(sp), I = INFO[s.id];
    rows = rows || Array.from({ length: tr.n }, (_, i) => i);
    if (s.id === "comptage_pondere") return moteurPondere(tr, s, rows);
    if (s.id === "recence") return moteurRecence(tr, s, rows);
    if (I.ecart) return moteurEcarts(tr, s, rows);
    if (I.compte) return moteurCompte(tr, s, rows);
    if (I.rejeu) return moteurRejeu(tr, s, rows);
    throw new Error(`Pas de moteur pour ${s.id}`);
  }
  /** Coût d'une fenêtre de taille win, en pas élémentaires (pour l'échantillonnage des fenêtres) */
  function coutFenetre(tr, sp, win) {
    const s = spec(sp), n = tr.n, I = INFO[s.id];
    if (s.id === "comptage_pondere") return n * n;
    if (s.id === "recence") return win * n + n * n;
    if (I.ecart || I.compte) return win * n * n + n * n;
    return 3 * win * (n * n + 2 * n);
  }
  /** Classe affichée (badge) : celle du catalogue, sauf le pic et le pic-fin à mémoire δ < 1, qui ne sont plus
      sous-additifs (donc pas XOS) : contre-exemple { 0 } et { 1, …, 6 } sur T = 7, λ = 1, σ = 2, u(0) = 0, δ = 0,5 */
  const classeDe = sp => { const s = spec(sp), c = INFO[s.id].classe; return c === "xos" && INFO[s.id].rejeu && s.delta < 1 ? "non_xos" : c; };
  /**
   * Horizon conseillé (Infinity : aucun plafond). Le rejeu à mémoire δ < 1 de l'aire ou du pic garde une frontière de
   * candidats à deux critères ; quand δ approche 1 (K = 1/(1 − δ) grand), presque aucun candidat n'en domine un autre
   * et le coût devient plus que linéaire en T. Mesuré (8 agents, tourniquet) : δ ≤ 0,995, 20 000 instants en moins de
   * 0,7 s ; au-delà, T_max = 4·10⁶/K (au moins 4 000) garde chaque calcul sous 0,6 s environ.
   */
  function horizonMax(sp) {
    const s = spec(sp), r = INFO[s.id].rejeu;
    if (!r || r === "etat" || s.delta >= 1) return Infinity;
    const K = 1 / (1 - s.delta);
    return K <= 200 ? Infinity : Math.max(4000, 1000 * Math.round(4000 / K));
  }

  return { GROUPES, INFO, IDS, EXISTANTES, PARAMS, spec, seuil, etats, ecartsDe, gene, brute, classe, moteur, coutFenetre, horizonMax, classeDe, RejeuG };
})();
if (typeof module === "object" && module && module.exports) module.exports = Valuations;   // Node (tests) ; sans effet dans la page
