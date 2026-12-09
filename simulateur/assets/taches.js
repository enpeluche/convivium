/* =============================================================================
   Instance de tâches : ordonnancement multi-agent sur une machine — aucune dépendance au DOM (se charge aussi dans
   Node, pour les tests). L'onglet « Tâches » (taches-ui.js) s'en sert ; le simulateur des autres onglets n'en dépend pas.

   Instance : n agents (1 à 8) et des tâches j = (a_j, r_j, p_j, d_j, w_j) : agent propriétaire, date de disponibilité,
   durée p_j ≥ 1, échéance, poids w_j > 0 (tous entiers sauf le poids). L'indice d'une tâche est sa place dans la liste.

   Machine : une seule, non préemptive (une tâche commencée va jusqu'au bout), conservative (jamais inactive quand une
   tâche disponible attend). Elle avance instant par instant : à l'instant t, si elle est libre et qu'une tâche est
   disponible (r_j ≤ t, pas encore commencée), la politique en choisit une, qui occupe les instants S_j … C_j − 1
   (S_j = t, C_j = t + p_j). L'agent servi en t est le propriétaire de la tâche en cours, ou personne (−1).
   Une tâche est « en attente » en t si r_j ≤ t < C_j (pendant son traitement aussi) ; son temps de séjour est
   F_j = C_j − r_j.

   Politiques (choix de la prochaine tâche quand la machine se libère) : on prend la tâche disponible de plus grand
   score ; À ÉGALITÉ, celle de plus petit r_j, puis de plus petit indice (convention unique, partout).
     fifo   score −r_j                    spt    −p_j               lpt   p_j
     wspt   w_j / p_j                     edf    −d_j               hrrn  (t − r_j + p_j) / p_j
     rr     tourniquet entre agents : le premier agent, dans l'ordre circulaire A, B, C…, qui suit le dernier agent
            choisi et a une tâche disponible ; dans cet agent, FIFO (plus petit r_j, puis plus petit indice)
     alea   tirage uniforme parmi les tâches disponibles (graine fixée, donc reproductible)
   Fondées sur l'état u (celui du mode choisi, à l'instant t de la décision) :
     maxetat  l'agent i qui maximise u_i(t), ou u_i(t)/λ̄_i(t) (norm = "ulam"), puis sa tâche la plus ancienne
              (le départage général le fait : à score égal, plus petit r_j) ; λ̄_i(t) = (1/(t+1)) Σ_{k ≤ t} λ_i(k),
              la moyenne de λ_i sur les instants passés ET l'instant t (jamais nulle pour un agent qui a une tâche
              disponible : sa tâche compte déjà dans λ_i) ;
     h_spt    (1 + u_{a(j)}(t))^α / p_j        α = 0 : SPT
     h_wspt   (1 + u_{a(j)}(t))^α · w_j / p_j  α = 0 : WSPT (même calcul que w_j / p_j)
     h_edf    −d_j + β · u_{a(j)}(t)           β = 0 : EDF
   Deux scores flottants sont égaux s'ils diffèrent d'au plus 10⁻¹² en valeur relative (w_j / p_j, HRRN, hybrides).

   Modes : d'où viennent λ_i(t) et σ_i(t). La dynamique générale est
     i servi en t :  u_i(t+1) = max(0, u_i(t) + λ_i(t) − σ_i(t)) ;   sinon :  u_i(t+1) = u_i(t) + λ_i(t).
     "constant"  λ_i(t) = λ_i, σ_i(t) = σ_i (saisis par agent, avec u_i(0)) : la dynamique du simulateur, inchangée,
                 l'agent servi étant celui de la machine (personne : tout le monde gagne λ_i) ;
     "age"       âge pondéré, calculé DIRECTEMENT par la formule u_i(t) = Σ_{j de i, en attente en t} w_j (t − r_j).
                 Il correspond à λ_i(t) = Σ_{j de i, en attente en t} w_j et à un soulagement σ_i(t) = w_j F_j à
                 l'instant t = C_j − 1 où la tâche j se termine (0 sinon) ; u_i ne descend jamais sous 0 : le
                 plancher ne joue aucun rôle ;
     "travail"   travail restant : u_i(t) = Σ des durées restantes des tâches de i en attente en t, ARRIVÉES AVANT t
                 (r_j < t). Une tâche compte dans u_i à partir de r_j + 1, comme l'apport λ du modèle, qui arrive
                 pendant le pas : λ_i(t) = Σ_{j de i, r_j = t} p_j, σ_i(t) = 1 quand une tâche de i est traitée en t.

   Critères d'efficacité (plus bas = mieux) : C_max, Σ C_j, Σ w_j C_j, Σ F_j, Σ w_j F_j, L_max = max (C_j − d_j),
   Σ T_j (T_j = max(0, C_j − d_j)), nombre de tâches en retard (C_j > d_j). Les critères additifs sont aussi donnés
   par agent. Avec une machine et des politiques conservatives, C_max ne dépend pas de la politique.
   ============================================================================= */
"use strict";

const Taches = (() => {
  const Mdl = typeof Model === "object" && Model ? Model : typeof require === "function" ? require("./model.js") : null;
  const NOMS = "ABCDEFGH";
  const FAMILLES = ["base", "contrastee", "homogene"];
  const CLASSIQUES = ["fifo", "spt", "lpt", "wspt", "edf", "hrrn", "rr", "alea"];
  const HYBRIDES = ["h_spt", "h_wspt", "h_edf"];
  const POLITIQUES = [...CLASSIQUES, "maxetat", ...HYBRIDES];
  const MODES = ["constant", "age", "travail"];
  const EFFICACITE = ["cmax", "sumC", "sumWC", "sumF", "sumWF", "lmax", "sumT", "nRetard"];
  const ADDITIFS = ["sumC", "sumWC", "sumF", "sumWF", "sumT", "nRetard"];
  /** Bornes de l'instance (tableau éditable, import) */
  const LIM = { agents: 8, taches: 400, r: 10000, p: 1000, d: 1000000, w: 1e6, horizon: 5000 };
  const TOL = 1e-12;

  /* ---------- Instance : validation, JSON ---------- */
  const entier = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  /** Agent écrit « A » … « H » ou 0 … 7 */
  function agentDe(v) {
    if (typeof v === "string" && /^[A-Ha-h]$/.test(v.trim())) return NOMS.indexOf(v.trim().toUpperCase());
    const k = Number(v);
    return Number.isInteger(k) && k >= 0 && k < LIM.agents ? k : -1;
  }
  /**
   * Instance vérifiée, ou { erreur, ligne } : { n, taches: [{ a, r, p, d, w }], agents: [{ lam, sig, u0 }], graine, gen }.
   * o.n facultatif (sinon le plus grand agent + 1) ; o.taches : agent (« A » ou 0), r, p, d, w ; o.agents facultatif
   * (λ_i, σ_i, u_i(0) du mode constant ; par défaut λ = 1, σ = n + 1, u(0) = 0).
   */
  function valider(o) {
    if (!o || typeof o !== "object" || !Array.isArray(o.taches)) return { erreur: "format" };
    const L = o.taches;
    if (L.length < 1 || L.length > LIM.taches) return { erreur: "nombre" };
    const taches = [];
    for (let k = 0; k < L.length; k++) {
      const x = L[k] || {}, a = agentDe(x.agent ?? x.a), r = Number(x.r), p = Number(x.p), d = Number(x.d), w = Number(x.w ?? 1);
      if (a < 0 || !entier(r, 0, LIM.r) || !entier(p, 1, LIM.p) || !entier(d, 0, LIM.d) || !(Number.isFinite(w) && w > 0 && w <= LIM.w))
        return { erreur: "tache", ligne: k + 1 };
      taches.push({ a, r, p, d, w });
    }
    const amax = Math.max(...taches.map(t => t.a)) + 1;
    const n = o.n === undefined ? amax : Number(o.n);
    if (!entier(n, amax, LIM.agents)) return { erreur: "agents" };
    let agents = agentsDefaut(n);
    if (o.agents !== undefined) {
      if (!Array.isArray(o.agents) || o.agents.length !== n) return { erreur: "constantes" };
      agents = o.agents.map(x => ({ lam: Number(x.lam), sig: Number(x.sig), u0: Number(x.u0 ?? 0) }));
      if (!agents.every(x => entier(x.lam, 1, 1e6) && entier(x.sig, x.lam + 1, 1e6) && entier(x.u0, 0, 1e9))) return { erreur: "constantes" };
    }
    const inst = { n, taches, agents };
    if (Number.isInteger(o.graine)) inst.graine = o.graine;
    if (o.gen && typeof o.gen === "object") { const g = normGen(o.gen); if (g) inst.gen = g; }
    return inst;
  }
  /** Constantes du mode constant, par défaut : λ = 1, σ = n + 1 (charge n/(n+1) < 1), u(0) = 0 */
  const agentsDefaut = n => Array.from({ length: n }, () => ({ lam: 1, sig: n + 1, u0: 0 }));
  const constantes = inst => (Array.isArray(inst.agents) && inst.agents.length === inst.n ? inst.agents : agentsDefaut(inst.n));
  /** Objet JSON d'une instance (agents écrits A, B, C…) */
  function versJSON(inst) {
    const o = { app: "convivium-taches", version: 1, n: inst.n };
    if (Number.isInteger(inst.graine)) o.graine = inst.graine;
    if (inst.gen) o.gen = { ...inst.gen };
    o.agents = constantes(inst).map(x => ({ ...x }));
    o.taches = inst.taches.map(t => ({ agent: NOMS[t.a], r: t.r, p: t.p, d: t.d, w: t.w }));
    return o;
  }

  /* ---------- Générateur ----------
     Réglages : n agents, horizon d'arrivée H (r_j tiré uniformément dans 0 … H − 1), charge visée ρ = Σ p_j / H,
     famille de profils, graine. Chaque agent reçoit la même part de travail ρH/n : on lui tire des tâches de son profil
     jusqu'à l'atteindre (au moins une tâche). Échéance d_j = r_j + p_j + marge. Les tâches sont ensuite rangées par
     r_j (puis agent, puis ordre de tirage), ce qui fixe leurs indices. */
  const GEN_DEF = { n: 3, horizon: 40, charge: 0.9, famille: "base", graine: 1 };
  function normGen(g) {
    const n = Number(g.n), H = Number(g.horizon), c = Number(g.charge), s = Number(g.graine);
    if (!entier(n, 1, LIM.agents) || !entier(H, 1, LIM.horizon) || !(Number.isFinite(c) && c > 0 && c <= 5) || !FAMILLES.includes(g.famille) || !Number.isInteger(s)) return null;
    return { n, horizon: H, charge: c, famille: g.famille, graine: s };
  }
  /**
   * Profil de tailles de l'agent i : durées p ∈ [p0, p1], marge d − r − p ∈ [m0(p), m1(p)], poids parmi ws.
   *   base        cycle de trois profils : courtes et urgentes (p 1–3, marge 0–2, poids 2 ou 3), longues (p 6–12,
   *               marge p–3p, poids 1), moyennes (p 3–6, marge 1–2p, poids 1 ou 2) ;
   *   contrastee  tailles très différentes : p ∈ [c, 2c], c = 1, 3, 9, 2, 6, 12, 4, 8 selon l'agent ; marge 0–2p, poids 1 ;
   *   homogene    les mêmes tailles pour tous : p 2–5, marge 0–2p, poids 1.
   */
  function profil(famille, i) {
    if (famille === "base") return [
      { nom: "courtes", p0: 1, p1: 3, m0: () => 0, m1: () => 2, ws: [2, 3] },
      { nom: "longues", p0: 6, p1: 12, m0: p => p, m1: p => 3 * p, ws: [1] },
      { nom: "moyennes", p0: 3, p1: 6, m0: () => 1, m1: p => 2 * p, ws: [1, 2] }][i % 3];
    if (famille === "contrastee") { const c = [1, 3, 9, 2, 6, 12, 4, 8][i % 8]; return { nom: "c" + c, p0: c, p1: 2 * c, m0: () => 0, m1: p => 2 * p, ws: [1] }; }
    return { nom: "homogene", p0: 2, p1: 5, m0: () => 0, m1: p => 2 * p, ws: [1] };
  }
  function generer(g0) {
    const g = normGen({ ...GEN_DEF, ...g0 }) || { ...GEN_DEF };
    const rnd = Mdl.mulberry(1000003 + 7919 * g.graine), ent = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const part = g.charge * g.horizon / g.n, L = [];
    for (let i = 0; i < g.n; i++) {
      const P = profil(g.famille, i);
      let s = 0;
      do {
        const p = ent(P.p0, P.p1), r = ent(0, g.horizon - 1), m = ent(P.m0(p), Math.max(P.m0(p), P.m1(p)));
        L.push({ a: i, r, p, d: r + p + m, w: P.ws[ent(0, P.ws.length - 1)], k: L.length });
        s += p;
      } while (s < part && L.length < LIM.taches);
    }
    L.sort((x, y) => x.r - y.r || x.a - y.a || x.k - y.k);
    return { n: g.n, taches: L.map(({ a, r, p, d, w }) => ({ a, r, p, d, w })), agents: agentsDefaut(g.n), graine: g.graine, gen: g };
  }

  /* ---------- Machine ---------- */
  /** a vaut mieux que b ? scores comparés à 10⁻¹² près en valeur relative, puis plus petit r, puis plus petit indice */
  function mieux(sa, sb, ja, jb, R) {
    if (sa !== sb && Math.abs(sa - sb) > TOL * Math.max(Math.abs(sa), Math.abs(sb))) return sa > sb;
    return R[ja] < R[jb] || (R[ja] === R[jb] && ja < jb);
  }
  /**
   * Machine de l'instance, instant par instant, et état u du mode. debut() rend disponibles les tâches arrivées en t
   * et calcule λ_i(t) ; fin(j) traite l'instant t avec la tâche j (−1 : machine vide), calcule σ_i(t) et u_i(t+1),
   * et passe à t + 1. Trajectoires (n valeurs par instant) : U (t = 0 … T), LAM et SIG (t = 0 … T − 1).
   */
  class Machine {
    constructor(inst, mode = "constant") {
      const L = inst.taches, N = this.N = L.length;
      this.inst = inst; this.n = inst.n; this.mode = MODES.includes(mode) ? mode : "constant";
      const K = constantes(inst);
      this.lamC = Float64Array.from(K, x => x.lam); this.sigC = Float64Array.from(K, x => x.sig); this.u0 = Float64Array.from(K, x => x.u0);
      this.A = Int32Array.from(L, t => t.a); this.R = Int32Array.from(L, t => t.r); this.P = Int32Array.from(L, t => t.p);
      this.Dd = Int32Array.from(L, t => t.d); this.W = Float64Array.from(L, t => t.w);
      this.ordreR = Int32Array.from(L.keys()).sort((x, y) => this.R[x] - this.R[y] || x - y);   // ordre d'arrivée
      this.reset();
    }
    reset() {
      this.t = 0; this.ptr = 0; this.nFini = 0;
      this.rem = Int32Array.from(this.P); this.C = new Int32Array(this.N).fill(-1); this.S = new Int32Array(this.N).fill(-1);
      this.dispo = [];                                   // tâches arrivées, pas encore commencées (ordre d'arrivée)
      this.s = []; this.job = [];                        // agent servi et tâche traitée à chaque instant
      const n = this.n;
      this.actif = Array.from({ length: n }, () => []);  // tâches de i arrivées et pas finies (en attente)
      this.u = this.mode === "constant" ? Float64Array.from(this.u0) : new Float64Array(n);
      this.lam = new Float64Array(n); this.sig = new Float64Array(n); this.lamCum = new Float64Array(n);
      this.U = Array.from(this.u); this.LAM = []; this.SIG = [];
      return this;
    }
    debut() {
      const t = this.t, R = this.R, O = this.ordreR, n = this.n, lam = this.lam, mode = this.mode;
      if (mode === "travail") lam.fill(0);
      while (this.ptr < this.N && R[O[this.ptr]] <= t) {
        const j = O[this.ptr++];
        this.dispo.push(j); this.actif[this.A[j]].push(j);
        if (mode === "travail") lam[this.A[j]] += this.P[j];          // λ_i(t) = Σ_{r_j = t} p_j
      }
      if (mode === "constant") lam.set(this.lamC);
      else if (mode === "age") for (let i = 0; i < n; i++) { let s = 0; for (const j of this.actif[i]) s += this.W[j]; lam[i] = s; }   // Σ w_j en attente
      for (let i = 0; i < n; i++) this.lamCum[i] += lam[i];
    }
    /** λ̄_i(t) : moyenne de λ_i sur les instants 0 … t (après debut()) */
    lamMoy(i) { return this.lamCum[i] / (this.t + 1); }
    /** La tâche j commence en t (elle doit être disponible) */
    demarre(j) {
      const k = this.dispo.indexOf(j);
      if (k < 0) throw new Error("tâche non disponible");
      this.dispo.splice(k, 1); this.S[j] = this.t;
    }
    fin(j) {
      const t = this.t, n = this.n, k = j >= 0 ? this.A[j] : -1, mode = this.mode, u = this.u, sig = this.sig;
      this.s.push(k); this.job.push(j);
      if (mode === "constant") sig.set(this.sigC); else sig.fill(0);
      if (mode === "travail" && k >= 0) sig[k] = 1;
      if (j >= 0 && --this.rem[j] === 0) {
        this.C[j] = t + 1; this.nFini++;
        const L = this.actif[k]; L.splice(L.indexOf(j), 1);
        if (mode === "age") sig[k] = this.W[j] * (t + 1 - this.R[j]);  // soulagement w_j F_j
      }
      for (let i = 0; i < n; i++) {
        if (mode === "constant") { let v = u[i] + this.lam[i] - (i === k ? sig[i] : 0); if (i === k && v < 0) v = 0; u[i] = v; }
        else if (mode === "age") { let v = 0; for (const q of this.actif[i]) v += this.W[q] * (t + 1 - this.R[q]); u[i] = v; }   // formule directe
        else { let v = 0; for (const q of this.actif[i]) v += this.rem[q]; u[i] = v; }   // arrivées avant t + 1, pas finies
      }
      for (let i = 0; i < n; i++) { this.LAM.push(this.lam[i]); this.SIG.push(sig[i]); this.U.push(u[i]); }
      this.t = t + 1;
    }
  }

  /** Tâche choisie parmi M.dispo (non vide) à l'instant t */
  function choisir(M, spec, ctx) {
    const D = M.dispo, R = M.R, P = M.P, t = M.t, pol = spec.pol;
    if (pol === "alea") return D[Math.floor(ctx.rng() * D.length)];
    if (pol === "rr") {
      const n = M.n;
      for (let d = 1; d <= n; d++) {
        const i = (((ctx.dernier + d) % n) + n) % n;
        let best = -1;
        for (const j of D) if (M.A[j] === i && (best < 0 || R[j] < R[best] || (R[j] === R[best] && j < best))) best = j;
        if (best >= 0) { ctx.dernier = i; return best; }
      }
      return -1;
    }
    const sc = j => {
      switch (pol) {
        case "fifo": return -R[j];
        case "spt": return -P[j];
        case "lpt": return P[j];
        case "wspt": return M.W[j] / P[j];
        case "edf": return -M.Dd[j];
        case "hrrn": return (t - R[j] + P[j]) / P[j];
        case "maxetat": { const i = M.A[j]; return spec.norm === "ulam" ? M.u[i] / M.lamMoy(i) : M.u[i]; }
        case "h_spt": return Math.pow(1 + M.u[M.A[j]], spec.alpha || 0) / P[j];
        case "h_wspt": return Math.pow(1 + M.u[M.A[j]], spec.alpha || 0) * M.W[j] / P[j];
        case "h_edf": return -M.Dd[j] + (spec.beta || 0) * M.u[M.A[j]];
        default: throw new Error("politique inconnue : " + pol);
      }
    };
    let best = D[0], sb = sc(best);
    for (let k = 1; k < D.length; k++) { const j = D[k], s = sc(j); if (mieux(s, sb, j, best, R)) { best = j; sb = s; } }
    return best;
  }

  /** Résultat d'une machine arrivée au bout : T = C_max, et les trajectoires en tableaux typés */
  function resultat(M, ordre) {
    return { T: M.t, n: M.n, mode: M.mode, C: M.C, S: M.S, s: Int8Array.from(M.s), job: Int32Array.from(M.job), ordre,
      u: Float64Array.from(M.U), lam: Float64Array.from(M.LAM), sig: Float64Array.from(M.SIG) };
  }
  /**
   * Ordonnancement de l'instance par la politique spec = { pol, alpha, beta, norm: "u" | "ulam", graineAlea }, l'état
   * suivant le mode : { T = C_max, C, S, s (agent servi par instant, −1 : personne), job (tâche par instant),
   * ordre (tâches par date de début), u[t·n + i] (t ≤ T), lam[t·n + i] et sig[t·n + i] (t < T) }.
   */
  function ordonnancer(inst, spec, mode = "constant") {
    const M = new Machine(inst, mode), ctx = { dernier: -1, rng: Mdl.mulberry(9001 + 7919 * (spec.graineAlea || 1)) }, ordre = [];
    let cur = -1;
    while (M.nFini < M.N) {
      M.debut();
      if (cur < 0 && M.dispo.length) { cur = choisir(M, spec, ctx); M.demarre(cur); ordre.push(cur); }
      const j = cur;
      M.fin(j);
      if (j >= 0 && M.rem[j] === 0) cur = -1;
    }
    return resultat(M, ordre);
  }
  /**
   * Trajectoire d'un ordonnancement donné par ses dates de fin C (chaque tâche j occupe [C_j − p_j, C_j)), dans le mode
   * choisi : même résultat qu'ordonnancer. M : une Machine de la même instance et du même mode, réutilisée (facultatif).
   */
  function rejouer(inst, C, mode = "constant", M = null) {
    M = M ? M.reset() : new Machine(inst, mode);
    const N = M.N, T = Math.max(...C), job = new Int32Array(T).fill(-1), ordre = Array.from(C.keys()).sort((x, y) => C[x] - C[y]);
    for (let j = 0; j < N; j++) for (let t = C[j] - M.P[j]; t < C[j]; t++) job[t] = j;
    for (let t = 0; t < T; t++) {
      M.debut();
      const j = job[t];
      if (j >= 0 && M.S[j] < 0) M.demarre(j);
      M.fin(j);
    }
    return resultat(M, ordre);
  }

  /* ---------- Critères d'efficacité ---------- */
  /** Valeurs globales { cmax, sumC, …, nRetard } et par agent : par.sumC[i], … (critères additifs) */
  function efficacite(inst, C) {
    const n = inst.n, L = inst.taches, par = {};
    for (const k of ADDITIFS) par[k] = new Float64Array(n);
    let cmax = 0, lmax = -Infinity;
    L.forEach((x, j) => {
      const c = C[j], f = c - x.r, late = c - x.d, i = x.a;
      cmax = Math.max(cmax, c); lmax = Math.max(lmax, late);
      par.sumC[i] += c; par.sumWC[i] += x.w * c; par.sumF[i] += f; par.sumWF[i] += x.w * f;
      par.sumT[i] += Math.max(0, late); par.nRetard[i] += late > 0 ? 1 : 0;
    });
    const out = { cmax, lmax, par };
    for (const k of ADDITIFS) { let s = 0; for (let i = 0; i < n; i++) s += par[k][i]; out[k] = s; }
    return out;
  }

  return { NOMS, FAMILLES, CLASSIQUES, HYBRIDES, POLITIQUES, MODES, EFFICACITE, ADDITIFS, LIM, GEN_DEF, TOL,
    valider, versJSON, normGen, profil, generer, agentsDefaut, constantes, Machine, mieux, ordonnancer, rejouer, efficacite };
})();
if (typeof module === "object" && module && module.exports) module.exports = Taches;   // Node (tests) ; sans effet dans la page
