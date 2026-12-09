/* =============================================================================
   Modèle (voir l'onglet « Modèle ») — aucune dépendance au DOM.

   n agents partagent une ressource ; à chaque instant t, exactement un agent est servi.
     u_i(t+1) = max(0, u_i(t) + λ_i − σ_i)   si s(t) = i
     u_i(t+1) = u_i(t) + λ_i                 sinon
   avec u_i(0) ∈ ℕ, λ_i ∈ ℕ*, σ_i ∈ ℕ, σ_i > λ_i.

   Politiques (cfg.policy) :

   "argmax"        s(t) = χ( argmax_i u_i(t) / λ_i ) ;
   "argmax_sigma"  s(t) = χ( argmax_i u_i(t) / σ_i ) ;
   "argmax_u"      s(t) = χ( argmax_i u_i(t) ),
   où χ départage les ex æquo :
     "prio"   ordre de priorité fixé (une permutation des agents) : on sert l'ex æquo le mieux classé ;
     "rot"    tourniquet : on sert le premier ex æquo (dans l'ordre A, B, C… circulaire) qui suit
              l'agent choisi lors de la dernière égalité ;
     "random" tirage au sort (graine fixée, donc reproductible) ;
     "xmin"   le plus petit besoin x_i = λ_i/σ_i, puis l'ordre de priorité entre besoins égaux ;
     "xmax"   le plus grand besoin x_i, puis l'ordre de priorité entre besoins égaux.
   La comparaison u_i/w_i > u_j/w_j (w = λ, σ ou 1) se fait en entiers (u_i·w_j > u_j·w_i) : aucune erreur d'arrondi.
   Les σ_i de cette comparaison sont ceux de la configuration : une période de puissance les multiplie tous par le
   même facteur, ce qui ne change pas l'ordre des u_i/σ_i ; un apport ponctuel n'y entre pas.

   "rr"      tourniquet simple : s(t) = o_(t mod n) pour un ordre o imposé (une permutation des agents),
             sans regarder les états. Par exemple A, B, C, A, B, C… Chaque agent reçoit la part 1/n ;
             u_i reste borné si et seulement si x_i ≤ 1/n (sinon il gagne au moins nλ_i − σ_i par tour).

   "tijdeman"  la règle de Tijdeman (« The chairman assignment problem », Discrete Mathematics 31, 1980) pour des
             droits w_i > 0, Σ w_i = 1, fixés au départ (cfg.tij) : elle ne regarde que les comptes N_i(t), jamais
             les états u_i. Avec k agents et δ = 1/(2k − 2), à l'instant t (le (t+1)-ième tour) :
               éligibles E(t) = { i : w_i·(t + 1) − N_i(t) ≥ δ } (jamais vide) ;
               échéance d_i(t) = le plus petit entier d ≥ t + 1 tel que w_i·d − N_i(t) ≥ 1 − δ ;
               s(t) = l'éligible d'échéance la plus proche, le premier dans l'ordre A, B, C… en cas d'égalité.
             Tijdeman montre que |N_i(t) − w_i·t| ≤ 1 − δ pour tout i et tout t. Les droits sont des rationnels
             exacts et toutes les comparaisons se font en entiers (BigInt) : aucune erreur d'arrondi.
             cfg.tij = { droits, contrat } : "egaux" (1/n), "besoin" (x_i/X), "rationne" (x_i·min(1, 1/X),
             renormalisé : c'est encore x_i/X), "contrat" (poids saisis > 0, renormalisés), sur les λ_i et σ_i
             de base (sans puissance ni apport), comme les droits de l'onglet Équité.

   cfg.word (mode « à vous de jouer ») : la suite des agents servis est imposée, s(t) = word[t].

   Augmentation de ressource : un apport ponctuel { agent i, instant t, quantité q } donne, une seule fois,
   σ_i := σ_i + q à l'instant t. Si i est servi en t : u_i(t+1) = max(0, u_i(t) + λ_i − σ_i − q) ;
   sinon l'apport lui revient quand même : u_i(t+1) = max(0, u_i(t) + λ_i − q). Ce qui passe sous 0 est gaspillé.

   Puissance de la ressource : une période { f, t0, t1 } (f ∈ {0,5 ; 0,6 ; … ; 2}, t1 = null : jamais finie)
   multiplie tous les σ_i par f aux instants t0 ≤ t < t1 ; les périodes qui se chevauchent se multiplient :
     σ_i(t) = F(t)·σ_i, F(t) = Π f_k,  d'où x_i(t) = x_i / F(t) et X(t) = X / F(t).
   F(t)·σ_i n'est pas toujours entier : on calcule en entiers en multipliant u, λ, σ et les apports par D,
   le dénominateur commun des F(t) (cf. la remarque de l'onglet Modèle) ; les accesseurs redivisent par D.

   Frustration relative (cfg.rel, facultatif) : se comparer aux autres. Progrès normalisé de chaque agent,
     P_k(0) = 0,   P_k(t+1) = β·P_k(t) + 1[s(t) = k] / x_k(t),   x_k(t) = λ_k / σ_k(t)   (β ∈ ]0, 1]),
   frustration relative (un niveau, pas un cumul : elle ne passe pas par le plancher de u)
     R_i(t) = μ_i · max(0, A_{j≠i} P_j(t) − P_i(t)),   A = moyenne (défaut) ou max,
   et frustration totale U_i(t) = u_i(t) + R_i(t). La dynamique de u est inchangée.
   Réglages : rel.mu[i] ≥ 0 (défaut 0), rel.beta (défaut 1), rel.agregat ("moyenne" | "max"),
   rel.comparaison_si_attente (défaut faux ; si vrai, R_i(t) = 0 quand u_i(t) = 0 : rien en attente),
   rel.decision ("u" | "U", défaut "u") : grandeur que regardent les politiques argmax (U_i/w_i au lieu de u_i/w_i).
   Si tous les μ_i sont nuls, rien n'est calculé ni stocké : R ≡ 0, U ≡ u, et la simulation est celle d'avant.
   Les mesures (val, meanVal) prennent une grandeur "u" (défaut), "R" ou "U".
   ============================================================================= */
"use strict";

const Model = (() => {
  const NAMES = "ABCDEFGH";
  const MAX_AGENTS = 8;
  const CHIS = ["prio", "rot", "random", "xmin", "xmax"];
  const POLICIES = ["argmax", "argmax_sigma", "argmax_u", "rr", "tijdeman"];
  const TIJ_DROITS = ["egaux", "besoin", "rationne", "contrat"];
  const POWER = { min: 5, max: 20, den: 10, maxPeriods: 6 };   // f = k/10, k = 5 … 20 (×0,5 … ×2)
  const AGREGATS = ["moyenne", "max"];
  const MESURES = ["u", "R", "U"];

  /* ---------- Petits outils numériques ---------- */
  function mulberry(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  /** Fraction exacte réduite { p, q } */
  const frac = (p, q) => { const g = gcd(p, q); return { p: p / g, q: q / g }; };
  const fracAdd = (A, B) => frac(A.p * B.q + B.p * A.q, A.q * B.q);

  /* ---------- Rationnels exacts en BigInt (droits de la règle de Tijdeman) ---------- */
  const bgcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
  /** Un nombre fini > 0 écrit en décimal (0.3, 2, 1e-7…) : la fraction exacte de cette écriture, { p, q } en BigInt */
  function decFrac(v) {
    const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(v));
    if (!m) return null;
    const f = m[2] || "", e = Number(m[3] || 0) - f.length;
    let p = BigInt(m[1] + f), q = 1n;
    if (e >= 0) p *= 10n ** BigInt(e); else q = 10n ** BigInt(-e);
    const g = bgcd(p, q);
    return { p: p / g, q: q / g };
  }
  /** Contractuels : n nombres finis strictement positifs, ou null */
  const contratOk = (c, n) => Array.isArray(c) && c.length === n && c.every(v => typeof v === "number" && Number.isFinite(v) && v > 0);
  /**
   * Droits de la règle de Tijdeman, exacts : w_i = p_i / Q avec p_i, Q en BigInt, Σ p_i = Q, réduits.
   * Sur les λ_i et σ_i de base. Contractuels invalides : droits égaux.
   */
  function tijRights(agents, tij) {
    const n = agents.length, kind = tij && TIJ_DROITS.includes(tij.droits) ? tij.droits : "egaux";
    let a;
    if (kind === "besoin" || kind === "rationne") {
      // x_i = λ_i/σ_i ; w_i = x_i/X. Rationné : x_i·min(1, 1/X) renormalisé, le facteur commun disparaît : encore x_i/X.
      const L = agents.reduce((m, g) => m / bgcd(m, BigInt(g.sig)) * BigInt(g.sig), 1n);
      a = agents.map(g => BigInt(g.lam) * (L / BigInt(g.sig)));
    } else if (kind === "contrat" && contratOk(tij.contrat, n)) {
      const F = tij.contrat.map(decFrac);
      if (F.every(f => f && f.p > 0n)) {
        const L = F.reduce((m, f) => m / bgcd(m, f.q) * f.q, 1n);
        a = F.map(f => f.p * (L / f.q));
      }
    }
    if (!a) a = agents.map(() => 1n);
    const Q0 = a.reduce((s, v) => s + v, 0n), g = a.reduce((m, v) => bgcd(m, v), Q0);
    return { p: a.map(v => v / g), Q: Q0 / g, kind };
  }

  /* ---------- Grandeurs statiques ---------- */
  /** Besoins x_i = λ_i/(F·σ_i), charge X (exacte) et régime, pour un facteur de puissance F = { p, q } (1 par défaut). */
  function load(agents, F = { p: 1, q: 1 }) {
    let Xf = { p: 0, q: 1 };
    const x = agents.map(a => (a.lam * F.q) / (a.sig * F.p));
    for (const a of agents) Xf = fracAdd(Xf, frac(a.lam * F.q, a.sig * F.p));
    const X = Xf.p / Xf.q;
    const regime = Xf.p < Xf.q ? "abondance" : Xf.p === Xf.q ? "equilibre" : "famine";
    return { x, X, Xf, regime };
  }

  /** Parts de référence : x_i/X en famine, x_i à l'équilibre, max(x_i, θ*) en abondance (Σ = 1). */
  function reference(x, X) {
    if (X >= 1 - 1e-12) return { theta: null, y: x.map(v => v / X) };
    const s = x.slice().sort((a, b) => a - b), n = s.length;
    let tail = s.reduce((p, q) => p + q, 0), theta = 1 / n;
    for (let k = 1; k <= n; k++) {               // les k plus petits besoins sont relevés à θ
      tail -= s[k - 1];
      const th = (1 - tail) / k;
      if (th >= s[k - 1] - 1e-12 && (k === n || th <= s[k] + 1e-12)) { theta = th; break; }
    }
    return { theta, y: x.map(v => Math.max(v, theta)) };
  }

  /** Ordre valide (priorité de χ, ordre du tourniquet) : une permutation de 0 … n−1 (sinon l'ordre A, B, C…). */
  function normPrio(prio, n) {
    const ok = Array.isArray(prio) && prio.length === n && new Set(prio).size === n && prio.every(i => Number.isInteger(i) && i >= 0 && i < n);
    return ok ? prio.slice() : Array.from({ length: n }, (_, i) => i);
  }

  /** Facteur f d'une période, en dixièmes (5 … 20), ou null s'il n'est pas sur l'échelle. */
  function powerK(f) {
    const k = Math.round(f * POWER.den);
    return Number.isFinite(f) && Math.abs(f * POWER.den - k) < 1e-9 && k >= POWER.min && k <= POWER.max ? k : null;
  }
  /**
   * Découpe [0, ∞) en segments [a, b) de facteur constant F = p/q (fraction réduite), les segments voisins
   * de même facteur étant fusionnés. Le dernier segment a b = Infinity : c'est le régime final.
   */
  function powerSegments(powers) {
    const P = (powers || []).filter(w => powerK(w.f) !== null && w.t0 >= 0 && (w.t1 === null || w.t1 === undefined || w.t1 > w.t0));
    const cuts = [...new Set([0, ...P.map(w => w.t0), ...P.filter(w => w.t1 != null).map(w => w.t1)])].sort((a, b) => a - b);
    const segs = [];
    cuts.forEach((a, j) => {
      let F = { p: 1, q: 1 };
      for (const w of P) if (w.t0 <= a && (w.t1 == null || a < w.t1)) F = frac(F.p * powerK(w.f), F.q * POWER.den);
      const b = j + 1 < cuts.length ? cuts[j + 1] : Infinity, last = segs[segs.length - 1];
      if (last && last.p === F.p && last.q === F.q) last.b = b; else segs.push({ a, b, p: F.p, q: F.q });
    });
    return segs;
  }

  /* ---------- Frustration relative ---------- */
  /**
   * Réglages de la frustration relative, complétés par les valeurs par défaut : { on, mu, beta, agregat,
   * comparaison_si_attente, decision }. on = au moins un μ_i > 0 (sinon R ≡ 0 et rien n'est calculé).
   * Une valeur invalide prend la valeur par défaut (μ_i < 0 ou non fini : 0 ; β hors de ]0, 1] : 1).
   */
  function relOptions(rel, n) {
    const r = rel && typeof rel === "object" ? rel : {}, M = Array.isArray(r.mu) ? r.mu : [];
    const mu = Float64Array.from({ length: n }, (_, i) => { const v = Number(M[i]); return Number.isFinite(v) && v > 0 ? v : 0; });
    const b = Number(r.beta);
    return {
      on: mu.some(v => v > 0), mu,
      beta: Number.isFinite(b) && b > 0 && b <= 1 ? b : 1,
      agregat: AGREGATS.includes(r.agregat) ? r.agregat : "moyenne",
      comparaison_si_attente: r.comparaison_si_attente === true,
      decision: r.decision === "U" ? "U" : "u",
    };
  }

  /**
   * R_i = μ_i · max(0, A_{j≠i} P_j − P_i), A = moyenne ou max, pour un vecteur de progrès P.
   * On agrège les écarts P_j − P_i (et non les P_j) : si tous les progrès sont égaux, chaque écart vaut 0 exactement,
   * donc R = 0 sans erreur d'arrondi. R_i = 0 si n = 1 (personne à qui se comparer), si μ_i = 0, ou si
   * attente est donné et attente[i] est faux.
   */
  function relative(P, mu, agregat = "moyenne", attente = null, out = new Float64Array(P.length)) {
    const n = P.length, max = agregat === "max";
    for (let i = 0; i < n; i++) {
      let r = 0;
      if (mu[i] > 0 && n > 1 && (!attente || attente[i])) {
        let a = max ? -Infinity : 0;
        for (let j = 0; j < n; j++) if (j !== i) { const d = P[j] - P[i]; if (max) { if (d > a) a = d; } else a += d; }
        if (!max) a /= n - 1;
        if (a > 0) r = mu[i] * a;
      }
      out[i] = r;
    }
    return out;
  }

  /* ---------- Simulation ----------
     Stockage compact : un grand tableau typé par grandeur, ligne t = instant t (n colonnes),
     agrandi par doublement. Environ 32·n octets par instant. États et gaspillage stockés × D (entiers).
       U(t, i)   état u_i(t)                         (t = 0 … len)
       Nc(t, i)  services reçus avant t, N_i(t)
       SUm(t, i) Σ_{k<t} u_i(k)                      (pour les moyennes)
       GAc(t, i) Σ_{k<t} γ_i(k)                      (gaspillage normalisé cumulé, γ = g / σ_i(t))
       served(t), waste(t) = g_{s(t)}(t), ties(t) = nombre d'ex æquo départagés par χ  (t < len)
     Avec la frustration relative (rel.on) seulement, environ 24·n octets de plus par instant (non multipliés par D) :
       Pp(t, i)  progrès normalisé P_i(t)
       R(t, i)   frustration relative R_i(t)
       SRm(t, i) Σ_{k<t} R_i(k)                      (pour les moyennes)
  */
  class Sim {
    constructor(cfg) {
      const n = this.n = cfg.agents.length;
      this.lam = cfg.agents.map(a => a.lam);
      this.sig = cfg.agents.map(a => a.sig);
      this.policy = POLICIES.includes(cfg.policy) ? cfg.policy : "argmax";
      // poids w_i de la règle argmax u_i/w_i : λ_i, σ_i ou 1
      this.w = this.policy === "argmax_sigma" ? this.sig.slice() : this.policy === "argmax_u" ? this.lam.map(() => 1) : this.lam.slice();
      this.order = normPrio(cfg.order, n);            // tourniquet : s(t) = order[t mod n]
      this.word = Array.isArray(cfg.word) ? cfg.word : null;   // suite imposée : s(t) = word[t]
      this.chi = CHIS.includes(cfg.chi) ? cfg.chi : "prio";
      const prio = normPrio(cfg.prio, n);
      this.rank = new Int32Array(n); prio.forEach((i, r) => { this.rank[i] = r; });
      this.rot = 0;                                   // tourniquet : premier candidat à la prochaine égalité
      if (this.policy === "tijdeman") {
        // retards × Q : Dl_i = p_i·(t + 1) − Q·N_i(t), avant le choix de l'instant t (t = 0 : Dl_i = p_i) ; |Dl_i| ≤ 2Q
        const R = this.tij = tijRights(cfg.agents, cfg.tij);
        this.tijK = BigInt(Math.max(1, 2 * n - 2));     // 2k − 2 (k = 1 : un seul agent, toujours servi)
        this.tijDl = R.p.slice();
      }
      this.rng = mulberry(9001 + 7919 * (cfg.seed || 1));
      // puissance : segments de facteur constant, échelle entière D, σ_i(t)·D par segment, besoins par segment
      this.segs = powerSegments(cfg.powers);
      const D = this.D = this.segs.reduce((m, g) => m / gcd(m, g.q) * g.q, 1);
      for (const g of this.segs) {
        g.sigD = Float64Array.from(this.sig, s => s * g.p * (D / g.q));
        g.info = load(cfg.agents, g);
      }
      this.lamD = Float64Array.from(this.lam, l => l * D);
      this.si = 0;                                    // segment de l'instant this.len
      // apports ponctuels : instant t → Float64Array(n) des quantités (cumulées si plusieurs)
      this.boost = new Map(); this.lastBoost = -1;
      for (const b of cfg.boosts || []) {
        if (!(b.agent >= 0 && b.agent < n && b.t >= 0 && b.q > 0)) continue;
        if (!this.boost.has(b.t)) this.boost.set(b.t, new Float64Array(n));
        this.boost.get(b.t)[b.agent] += b.q;
        if (b.t > this.lastBoost) this.lastBoost = b.t;
      }
      // à partir de tStable, la règle ne change plus (dernier apport passé, facteur final atteint)
      this.tStable = Math.max(this.lastBoost + 1, this.segs[this.segs.length - 1].a);
      // frustration relative : rien n'est alloué ni calculé si tous les μ_i sont nuls (P(0) = 0, donc R(0) = 0)
      this.rel = relOptions(cfg.rel, n);
      this.useU = this.rel.on && this.rel.decision === "U";
      this._att = new Uint8Array(n);                  // tampon de stepRel : agents en attente
      this.len = 0; this.cap = 0;
      this.alloc(1024);
      cfg.agents.forEach((a, i) => { this._u[i] = a.u0 * D; });
    }
    alloc(cap) {
      const n = this.n, rows = (cap + 1) * n;
      const grow = (Old, T, size) => { const a = new T(size); if (Old) a.set(Old.subarray(0, Math.min(Old.length, size))); return a; };
      this._u = grow(this._u, Float64Array, rows); this._N = grow(this._N, Int32Array, rows);
      this._SU = grow(this._SU, Float64Array, rows); this._GA = grow(this._GA, Float64Array, rows);
      this._s = grow(this._s, Uint8Array, cap); this._g = grow(this._g, Float64Array, cap); this._t = grow(this._t, Uint8Array, cap);
      if (this.rel.on) { this._P = grow(this._P, Float64Array, rows); this._R = grow(this._R, Float64Array, rows); this._SR = grow(this._SR, Float64Array, rows); }
      this.cap = cap;
    }

    U(t, i) { return this._u[t * this.n + i] / this.D; }
    Nc(t, i) { return this._N[t * this.n + i]; }
    SUm(t, i) { return this._SU[t * this.n + i] / this.D; }
    GAc(t, i) { return this._GA[t * this.n + i]; }
    row(t) { return Array.from(this._u.subarray(t * this.n, (t + 1) * this.n), v => v / this.D); }
    rowKey(t) { return Array.prototype.join.call(this._u.subarray(t * this.n, (t + 1) * this.n), ","); }   // entiers exacts
    Nrow(t) { return this._N.subarray(t * this.n, (t + 1) * this.n); }
    has(t) { return t >= 0 && t <= this.len; }
    served(t) { return t < this.len ? this._s[t] : null; }
    ties(t) { return t < this.len ? this._t[t] : 0; }
    waste(t) { return t < this.len ? this._g[t] / this.D : null; }
    boostAt(t) { return this.boost.get(t) || null; }                                         // apports en t, ou null
    /** Segment de puissance de l'instant t : { a, b, p, q, info: { x, X, Xf, regime } } */
    seg(t) { const S = this.segs; let j = S.length - 1; while (j > 0 && S[j].a > t) j--; return S[j]; }
    sigAt(t, i) { const g = this.seg(t); return this.sig[i] * g.p / g.q; }                    // σ_i(t) = F(t)·σ_i

    /* Grandeurs dérivées */
    y(t, i) { return t >= 1 && t <= this.len ? this.Nc(t, i) / t : null; }                   // part reçue
    gamma(t) { let s = 0; for (let i = 0; i < this.n; i++) s += this.GAc(t, i); return s; }  // Γ(t)
    meanU(t, i) { return t + 1 <= this.len ? this.SUm(t + 1, i) / (t + 1) : null; }          // moyenne de u(0 … t)

    /* Frustration relative et totale (R ≡ 0 et U ≡ u si tous les μ_i sont nuls). U(t, i) reste l'état absolu u_i(t). */
    Pp(t, i) { return this.rel.on ? this._P[t * this.n + i] : null; }                        // progrès P_i(t), si rel.on
    R(t, i) { return this.rel.on ? this._R[t * this.n + i] : 0; }                            // R_i(t)
    SRm(t, i) { return this.rel.on ? this._SR[t * this.n + i] : 0; }                         // Σ_{k<t} R_i(k)
    Utot(t, i) { return this.rel.on ? this.U(t, i) + this._R[t * this.n + i] : this.U(t, i); }   // U_i(t) = u_i(t) + R_i(t)
    /** Mesure au choix m = "u" (absolue, défaut), "R" (relative) ou "U" (totale) */
    val(t, i, m = "u") { return m === "R" ? this.R(t, i) : m === "U" ? this.Utot(t, i) : this.U(t, i); }
    /** Moyenne de la mesure m sur 0 … t (meanU pour "u") */
    meanVal(t, i, m = "u") {
      if (m !== "R" && m !== "U") return this.meanU(t, i);
      if (t + 1 > this.len) return null;
      const r = this.SRm(t + 1, i);
      return (m === "R" ? r : this.SUm(t + 1, i) + r) / (t + 1);
    }
    rowVal(t, m = "u") { return m !== "R" && m !== "U" ? this.row(t) : Array.from({ length: this.n }, (_, i) => this.val(t, i, m)); }

    choose(t, o) {
      const n = this.n, w = this.w, u = this._u;
      if (this.word) return [this.word[t] | 0, 1];
      if (this.policy === "rr") return [this.order[t % n], 1];
      if (this.policy === "tijdeman") return [this.tijChoose(), 1];
      const best = [0], R = this.useU ? this._R : null, D = this.D;   // rel.decision = "U" : U_i·D = u_i·D + D·R_i
      for (let i = 1; i < n; i++) {
        const b = best[0], c = R ? (u[o + i] + D * R[o + i]) * w[b] - (u[o + b] + D * R[o + b]) * w[i]   // signe de U_i/w_i − U_b/w_b
          : u[o + i] * w[b] - u[o + b] * w[i];   // signe de u_i/w_i − u_b/w_b
        if (c > 0) { best.length = 0; best.push(i); } else if (c === 0) best.push(i);
      }
      if (best.length === 1) return [best[0], 1];
      let k = best[0];
      if (this.chi === "prio") { for (const i of best) if (this.rank[i] < this.rank[k]) k = i; }
      else if (this.chi === "xmin" || this.chi === "xmax") {
        // besoin x_i = λ_i/σ_i, comparé en entiers ; à besoin égal, l'ordre de priorité
        const lam = this.lam, sig = this.sig, sgn = this.chi === "xmin" ? 1 : -1;
        for (const i of best) {
          const d = sgn * (lam[i] * sig[k] - lam[k] * sig[i]);   // < 0 : i est préféré à k
          if (d < 0 || (d === 0 && this.rank[i] < this.rank[k])) k = i;
        }
      }
      else if (this.chi === "rot") {
        const p = this.rot, d = i => (i - p + n) % n;
        for (const i of best) if (d(i) < d(k)) k = i;
        this.rot = (k + 1) % n;
      } else k = best[Math.floor(this.rng() * best.length)];
      return [k, best.length];
    }

    /**
     * Règle de Tijdeman, en entiers : avec K = 2k − 2, i est éligible si K·Dl_i ≥ Q ; son échéance, comptée depuis
     * t + 1, est e_i = max(0, ⌈((K − 1)·Q − K·Dl_i) / (K·p_i)⌉). On sert l'éligible de plus petite échéance
     * (le premier dans l'ordre A, B, C… à égalité), puis Dl_i += p_i pour tous et Dl_s −= Q pour le servi.
     */
    tijChoose() {
      const n = this.n, Dl = this.tijDl, { p, Q } = this.tij, K = this.tijK;
      let k = 0;
      if (n > 1) {
        let best = -1n;
        k = -1;
        for (let i = 0; i < n; i++) {
          if (K * Dl[i] < Q) continue;
          const num = (K - 1n) * Q - K * Dl[i], den = K * p[i];
          const e = num <= 0n ? 0n : (num + den - 1n) / den;
          if (k < 0 || e < best) { k = i; best = e; }
        }
      }
      for (let i = 0; i < n; i++) Dl[i] += p[i];
      Dl[k] -= Q;
      return k;
    }

    step() {
      const t = this.len, n = this.n, D = this.D;
      if (t + 1 >= this.cap) this.alloc(this.cap * 2);
      const o = t * n, p = o + n, u = this._u;
      const [k, nt] = this.choose(t, o);
      while (this.si + 1 < this.segs.length && this.segs[this.si + 1].a <= t) this.si++;
      const sig = this.segs[this.si].sigD, B = this.boost.get(t);
      let waste = 0;
      for (let i = 0; i < n; i++) {
        const q = B ? B[i] * D : 0;
        let v = u[o + i] + this.lamD[i] - (i === k ? sig[i] : 0) - q, w = 0;
        if (v < 0 && (i === k || q > 0)) { w = -v; v = 0; }
        u[p + i] = v; waste += w;
        this._N[p + i] = this._N[o + i] + (i === k ? 1 : 0);
        this._SU[p + i] = this._SU[o + i] + u[o + i];
        this._GA[p + i] = this._GA[o + i] + w / sig[i];
      }
      if (this.rel.on) this.stepRel(t, k);
      this._s[t] = k; this._g[t] = waste; this._t[t] = nt;
      this.len = t + 1;
    }
    /** Frustration relative, après le service de k en t : P(t+1), R(t+1) et le cumul de R. La ligne t + 1 de u est déjà écrite. */
    stepRel(t, k) {
      const n = this.n, o = t * n, p = o + n, P = this._P, rel = this.rel, b = rel.beta, sig = this.segs[this.si].sigD;
      for (let i = 0; i < n; i++) {
        P[p + i] = b * P[o + i] + (i === k ? sig[i] / this.lamD[i] : 0);   // 1 / x_k(t) = σ_k(t) / λ_k
        this._SR[p + i] = this._SR[o + i] + this._R[o + i];
      }
      let att = null;   // comparaison si attente : seulement les agents qui ont quelque chose en attente, u_i(t+1) > 0
      if (rel.comparaison_si_attente) { att = this._att; for (let i = 0; i < n; i++) att[i] = this._u[p + i] > 0 ? 1 : 0; }
      relative(P.subarray(p, p + n), rel.mu, rel.agregat, att, this._R.subarray(p, p + n));
    }
    ensure(T) { while (this.len < T) this.step(); }
  }

  /** Tourniquet simple : agents dont le besoin dépasse la part 1/n (x_i > 1/n, en entiers n·λ_i·q > σ_i·p pour F = p/q), donc dont l'état diverge. */
  function rrOver(agents, F = { p: 1, q: 1 }) {
    const n = agents.length, L = [];
    agents.forEach((a, i) => { if (n * a.lam * F.q > a.sig * F.p) L.push(i); });
    return L;
  }
  /**
   * Règle de Tijdeman : agents dont le besoin dépasse le droit, x_i(F) > w_i (en entiers λ_i·q·Q > σ_i·p·p_i pour F = p/q),
   * donc dont l'état diverge (la part reçue tend vers w_i).
   */
  function tijOver(agents, tij, F = { p: 1, q: 1 }) {
    const R = tijRights(agents, tij), L = [];
    agents.forEach((a, i) => { if (BigInt(a.lam) * BigInt(F.q) * R.Q > BigInt(a.sig) * BigInt(F.p) * R.p[i]) L.push(i); });
    return L;
  }
  /** Facteur de puissance final (après la dernière période qui se termine). */
  function finalPower(powers) { const S = powerSegments(powers); return S[S.length - 1]; }

  /**
   * Régime asymptotique : avec une politique déterministe, l'état suivant ne dépend que de l'état courant
   * (et de la position du tourniquet χ, ou de t mod n pour le tourniquet simple) ; la trajectoire est donc
   * ultimement périodique dès qu'un état se répète (on ne cherche la répétition qu'après le dernier apport ponctuel).
   * La recherche commence quand la règle ne change plus (dernier apport passé, facteur de puissance final F atteint).
   * Renvoie { status, F, load, tau0, tau, word, agents: [{ mean, lo, hi, y, gamma }] }, où load = besoins et charge
   * sous F ; status "diverge" donne aussi over (agents x_i > 1/n).
   */
  function asymptotic(cfg, limit = 60000) {
    const tij = cfg.policy === "tijdeman", rr = cfg.policy === "rr" || tij, F = finalPower(cfg.powers), L = load(cfg.agents, F);
    if (tij) { const over = tijOver(cfg.agents, cfg.tij, F); if (over.length) return { status: "diverge", over, F, load: L, tij: true }; }
    else if (rr) { const over = rrOver(cfg.agents, F); if (over.length) return { status: "diverge", over, F, load: L }; }
    else {
      if (cfg.chi === "random") return { status: "random", F, load: L };
      if (L.Xf.p > L.Xf.q) return { status: "famine", F, load: L };
      // la règle regarde U = u + R : l'état suivant dépend aussi des progrès P, qui ne se répètent pas en général
      const rel = relOptions(cfg.rel, cfg.agents.length);
      if (rel.on && rel.decision === "U") return { status: "relatif", F, load: L };
    }
    const S = new Sim(cfg), seen = new Map(), rot = !rr && S.chi === "rot";
    for (let t = 0; t <= limit + S.tStable; t++) {
      if (t > S.len) S.step();
      if (t < S.tStable) continue;
      const key = S.rowKey(t) + (tij ? "|" + S.tijDl.join(",") : rot ? "|" + S.rot : rr ? "|" + (t % S.n) : "");
      const t0 = seen.get(key);
      if (t0 !== undefined) {
        const tau = t - t0, n = S.n, ag = [];
        for (let i = 0; i < n; i++) {
          let sum = 0, lo = Infinity, hi = -Infinity;
          for (let k = t0; k < t; k++) { const v = S.U(k, i); sum += v; if (v < lo) lo = v; if (v > hi) hi = v; }
          ag.push({ mean: sum / tau, lo, hi, y: (S.Nc(t, i) - S.Nc(t0, i)) / tau, gamma: (S.GAc(t, i) - S.GAc(t0, i)) / tau });
        }
        let word = ""; for (let k = t0; k < t; k++) word += NAMES[S.served(k)];
        return { status: "ok", F, load: L, tau0: t0, tau, word, agents: ag };
      }
      seen.set(key, t);
    }
    return { status: "limit", limit, F, load: L };
  }

  return { NAMES, MAX_AGENTS, CHIS, POLICIES, TIJ_DROITS, POWER, AGREGATS, MESURES, Sim, load, reference, asymptotic, rrOver, tijOver, tijRights,
    decFrac, powerK, powerSegments, finalPower, normPrio, frac, mulberry, relOptions, relative };
})();
if (typeof module === "object" && module && module.exports) module.exports = Model;   // Node (tests, expériences) ; sans effet dans la page
