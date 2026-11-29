/* =============================================================================
   Modèle (voir l'onglet « Modèle ») — aucune dépendance au DOM.

   n agents partagent une ressource ; à chaque instant t, exactement un agent est servi.
     u_i(t+1) = max(0, u_i(t) + λ_i − σ_i)   si s(t) = i
     u_i(t+1) = u_i(t) + λ_i                 sinon
   avec u_i(0) ∈ ℕ, λ_i ∈ ℕ*, σ_i ∈ ℕ, σ_i > λ_i.

   Deux politiques (cfg.policy) :

   "argmax"  s(t) = χ( argmax_i u_i(t) / λ_i ), où χ départage les ex æquo :
     "prio"   ordre de priorité fixé (une permutation des agents) : on sert l'ex æquo le mieux classé ;
     "rot"    tourniquet : on sert le premier ex æquo (dans l'ordre A, B, C… circulaire) qui suit
              l'agent choisi lors de la dernière égalité ;
     "random" tirage au sort (graine fixée, donc reproductible).
   La comparaison u_i/λ_i > u_j/λ_j se fait en entiers (u_i·λ_j > u_j·λ_i) : aucune erreur d'arrondi.

   "rr"      tourniquet simple : s(t) = o_(t mod n) pour un ordre o imposé (une permutation des agents),
             sans regarder les états. Par exemple A, B, C, A, B, C… Chaque agent reçoit la part 1/n ;
             u_i reste borné si et seulement si x_i ≤ 1/n (sinon il gagne au moins nλ_i − σ_i par tour).

   cfg.word (mode « à vous de jouer ») : la suite des agents servis est imposée, s(t) = word[t].
   cfg.decl : λ déclarés (λ̂_i > 0, trois décimales au plus ; null = le vrai λ). La politique "argmax" compare alors u_i / λ̂_i,
   la dynamique gardant les vrais λ_i (un agent peut mentir pour être servi plus souvent).

   Augmentation de ressource : un apport ponctuel { agent i, instant t, quantité q } donne, une seule fois,
   σ_i := σ_i + q à l'instant t. Si i est servi en t : u_i(t+1) = max(0, u_i(t) + λ_i − σ_i − q) ;
   sinon l'apport lui revient quand même : u_i(t+1) = max(0, u_i(t) + λ_i − q). Ce qui passe sous 0 est gaspillé.

   Puissance de la ressource : une période { f, t0, t1 } (f ∈ {0,5 ; 0,6 ; … ; 2}, t1 = null : jamais finie)
   multiplie tous les σ_i par f aux instants t0 ≤ t < t1 ; les périodes qui se chevauchent se multiplient :
     σ_i(t) = F(t)·σ_i, F(t) = Π f_k,  d'où x_i(t) = x_i / F(t) et X(t) = X / F(t).
   F(t)·σ_i n'est pas toujours entier : on calcule en entiers en multipliant u, λ, σ et les apports par D,
   le dénominateur commun des F(t) (cf. la remarque de l'onglet Modèle) ; les accesseurs redivisent par D.
   ============================================================================= */
"use strict";

const Model = (() => {
  const NAMES = "ABCDEFGH";
  const MAX_AGENTS = 8;
  const CHIS = ["prio", "rot", "random"];
  const POLICIES = ["argmax", "rr"];
  const POWER = { min: 5, max: 20, den: 10, maxPeriods: 6 };   // f = k/10, k = 5 … 20 (×0,5 … ×2)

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

  /* ---------- Simulation ----------
     Stockage compact : un grand tableau typé par grandeur, ligne t = instant t (n colonnes),
     agrandi par doublement. Environ 32·n octets par instant. États et gaspillage stockés × D (entiers).
       U(t, i)   état u_i(t)                         (t = 0 … len)
       Nc(t, i)  services reçus avant t, N_i(t)
       SUm(t, i) Σ_{k<t} u_i(k)                      (pour les moyennes)
       GAc(t, i) Σ_{k<t} γ_i(k)                      (gaspillage normalisé cumulé, γ = g / σ_i(t))
       served(t), waste(t) = g_{s(t)}(t), ties(t) = nombre d'ex æquo départagés par χ  (t < len)
  */
  class Sim {
    constructor(cfg) {
      const n = this.n = cfg.agents.length;
      this.lam = cfg.agents.map(a => a.lam);
      this.sig = cfg.agents.map(a => a.sig);
      this.policy = POLICIES.includes(cfg.policy) ? cfg.policy : "argmax";
      this.order = normPrio(cfg.order, n);            // tourniquet : s(t) = order[t mod n]
      this.word = Array.isArray(cfg.word) ? cfg.word : null;   // suite imposée : s(t) = word[t]
      // poids de la règle : λ̂_i déclarés, mis en entiers (× 1000) pour une comparaison exacte ; sinon les vrais λ_i
      const raw = Array.isArray(cfg.decl) && cfg.decl.length === n ? cfg.decl.map((v, i) => (v === null || v === undefined ? this.lam[i] : v)) : null;
      const decl = raw && raw.every(v => v > 0) ? raw : null;   // case vide : le vrai λ
      this.score = decl ? decl.map(v => Math.round(v * 1000)) : this.lam;
      this.chi = CHIS.includes(cfg.chi) ? cfg.chi : "prio";
      const prio = normPrio(cfg.prio, n);
      this.rank = new Int32Array(n); prio.forEach((i, r) => { this.rank[i] = r; });
      this.rot = 0;                                   // tourniquet : premier candidat à la prochaine égalité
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

    choose(t, o) {
      const n = this.n, lam = this.score, u = this._u;
      if (this.word) return [this.word[t] | 0, 1];
      if (this.policy === "rr") return [this.order[t % n], 1];
      const best = [0];
      for (let i = 1; i < n; i++) {
        const b = best[0], c = u[o + i] * lam[b] - u[o + b] * lam[i];   // signe de u_i/λ_i − u_b/λ_b
        if (c > 0) { best.length = 0; best.push(i); } else if (c === 0) best.push(i);
      }
      if (best.length === 1) return [best[0], 1];
      let k = best[0];
      if (this.chi === "prio") { for (const i of best) if (this.rank[i] < this.rank[k]) k = i; }
      else if (this.chi === "rot") {
        const p = this.rot, d = i => (i - p + n) % n;
        for (const i of best) if (d(i) < d(k)) k = i;
        this.rot = (k + 1) % n;
      } else k = best[Math.floor(this.rng() * best.length)];
      return [k, best.length];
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
      this._s[t] = k; this._g[t] = waste; this._t[t] = nt;
      this.len = t + 1;
    }
    ensure(T) { while (this.len < T) this.step(); }
  }

  /** Tourniquet simple : agents dont le besoin dépasse la part 1/n (x_i > 1/n, en entiers n·λ_i·q > σ_i·p pour F = p/q), donc dont l'état diverge. */
  function rrOver(agents, F = { p: 1, q: 1 }) {
    const n = agents.length, L = [];
    agents.forEach((a, i) => { if (n * a.lam * F.q > a.sig * F.p) L.push(i); });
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
    const rr = cfg.policy === "rr", F = finalPower(cfg.powers), L = load(cfg.agents, F);
    if (rr) { const over = rrOver(cfg.agents, F); if (over.length) return { status: "diverge", over, F, load: L }; }
    else {
      if (cfg.chi === "random") return { status: "random", F, load: L };
      if (L.Xf.p > L.Xf.q) return { status: "famine", F, load: L };
    }
    const S = new Sim(cfg), seen = new Map(), rot = !rr && S.chi === "rot";
    for (let t = 0; t <= limit + S.tStable; t++) {
      if (t > S.len) S.step();
      if (t < S.tStable) continue;
      const key = S.rowKey(t) + (rot ? "|" + S.rot : rr ? "|" + (t % S.n) : "");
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

  return { NAMES, MAX_AGENTS, CHIS, POLICIES, POWER, Sim, load, reference, asymptotic, rrOver, powerK, powerSegments, finalPower, normPrio, frac, mulberry };
})();
