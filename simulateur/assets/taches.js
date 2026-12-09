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
   Deux scores flottants sont égaux s'ils diffèrent d'au plus 10⁻¹² en valeur relative (w_j / p_j, HRRN).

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
  const POLITIQUES = [...CLASSIQUES];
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
   * Instance vérifiée, ou { erreur, ligne } : { n, taches: [{ a, r, p, d, w }], graine, gen }.
   * o.n facultatif (sinon le plus grand agent + 1) ; o.taches : agent (« A » ou 0), r, p, d, w.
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
    const inst = { n, taches };
    if (Number.isInteger(o.graine)) inst.graine = o.graine;
    if (o.gen && typeof o.gen === "object") { const g = normGen(o.gen); if (g) inst.gen = g; }
    return inst;
  }
  /** Objet JSON d'une instance (agents écrits A, B, C…) */
  function versJSON(inst) {
    const o = { app: "convivium-taches", version: 1, n: inst.n };
    if (Number.isInteger(inst.graine)) o.graine = inst.graine;
    if (inst.gen) o.gen = { ...inst.gen };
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
    return { n: g.n, taches: L.map(({ a, r, p, d, w }) => ({ a, r, p, d, w })), graine: g.graine, gen: g };
  }

  /* ---------- Machine ---------- */
  /** a vaut mieux que b ? scores comparés à 10⁻¹² près en valeur relative, puis plus petit r, puis plus petit indice */
  function mieux(sa, sb, ja, jb, R) {
    if (sa !== sb && Math.abs(sa - sb) > TOL * Math.max(Math.abs(sa), Math.abs(sb))) return sa > sb;
    return R[ja] < R[jb] || (R[ja] === R[jb] && ja < jb);
  }
  /**
   * Machine de l'instance, instant par instant. debut() rend disponibles les tâches arrivées en t ; fin(j) traite
   * l'instant t avec la tâche j (−1 : machine vide) et passe à t + 1.
   */
  class Machine {
    constructor(inst) {
      const L = inst.taches, N = this.N = L.length;
      this.inst = inst; this.n = inst.n;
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
      return this;
    }
    debut() {
      const t = this.t, R = this.R, O = this.ordreR;
      while (this.ptr < this.N && R[O[this.ptr]] <= t) this.dispo.push(O[this.ptr++]);
    }
    /** La tâche j commence en t (elle doit être disponible) */
    demarre(j) {
      const k = this.dispo.indexOf(j);
      if (k < 0) throw new Error("tâche non disponible");
      this.dispo.splice(k, 1); this.S[j] = this.t;
    }
    fin(j) {
      const t = this.t;
      this.s.push(j >= 0 ? this.A[j] : -1); this.job.push(j);
      if (j >= 0 && --this.rem[j] === 0) { this.C[j] = t + 1; this.nFini++; }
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
        default: throw new Error("politique inconnue : " + pol);
      }
    };
    let best = D[0], sb = sc(best);
    for (let k = 1; k < D.length; k++) { const j = D[k], s = sc(j); if (mieux(s, sb, j, best, R)) { best = j; sb = s; } }
    return best;
  }

  /**
   * Ordonnancement de l'instance par la politique spec = { pol, graineAlea } :
   * { T = C_max, C, S, s (agent servi par instant, −1 : personne), job (tâche par instant), ordre (tâches par date de début) }.
   */
  function ordonnancer(inst, spec) {
    const M = new Machine(inst), ctx = { dernier: -1, rng: Mdl.mulberry(9001 + 7919 * (spec.graineAlea || 1)) }, ordre = [];
    let cur = -1;
    while (M.nFini < M.N) {
      M.debut();
      if (cur < 0 && M.dispo.length) { cur = choisir(M, spec, ctx); M.demarre(cur); ordre.push(cur); }
      const j = cur;
      M.fin(j);
      if (j >= 0 && M.rem[j] === 0) cur = -1;
    }
    return { T: M.t, C: M.C, S: M.S, s: M.s, job: M.job, ordre };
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

  return { NOMS, FAMILLES, CLASSIQUES, POLITIQUES, EFFICACITE, ADDITIFS, LIM, GEN_DEF, TOL,
    valider, versJSON, normGen, profil, generer, Machine, mieux, ordonnancer, efficacite };
})();
if (typeof module === "object" && module && module.exports) module.exports = Taches;   // Node (tests) ; sans effet dans la page
