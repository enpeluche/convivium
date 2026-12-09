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

   Critères d'équité (un nombre par ordonnancement, plus bas = mieux), sur t = 0 … C_max :
     frustMax   max_{i,t} u_i(t)                       aireMax    max_i Σ_t u_i(t)
     lp         max_i (Σ_t u_i(t)^p)^{1/p}             ecartAire  max_i Σ_t u_i(t) − min_i Σ_t u_i(t)
     wfMax      max_i Σ_{j de i} w_j F_j               l2F        (Σ_j w_j F_j²)^{1/2}
     fMax       max_j F_j
     notion     −(pire marge) d'une notion de l'onglet Équité (EF, EF1, EFX, PROP ; droits égaux), sur les paniers
                B_i = { t < C_max : s(t) = i } à la fin (un instant vide n'est à personne). Valuations comptage,
                services utiles, délai moyen (1/L) Σ_k u_i^B(k)/λ̄_i ou cumulé Σ_k u_i^B(k)/λ̄_i, L = C_max, λ̄_i la
                moyenne de λ_i(t) sur la trajectoire réelle (λ_i en mode constant). Comme dans l'onglet Équité, un coût
                devient un gain c(∅) − c(B), et u_i^B est REJOUÉ : l'agent i servi aux seuls instants de B.
                Mode constant : la dynamique du simulateur (le rejeu de l'onglet Équité, exactement). Modes à tâches :
                APPROXIMATION, les instants d'un panier ne sont pas contigus ; on traite les tâches de i dans l'ordre
                FIFO (r_j, puis indice), de façon PRÉEMPTIVE (une tâche peut être interrompue entre deux instants du
                panier), une unité de travail par instant de B où une tâche de i est disponible (service utile).
                Pour le travail restant, le rejeu de son propre panier redonne la vraie trajectoire ; pour l'âge
                pondéré, non en général (la machine n'est ni préemptive ni FIFO dans un agent).

   Frontière de Pareto (les deux critères à minimiser), prix de l'équité PoF(U) = (meilleure efficacité des points
   d'équité ≤ U) / (meilleure efficacité), et énumération exacte des ordonnancements sans inactivité volontaire
   (petites instances : au plus 9 tâches).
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
  const LIM = { agents: 8, taches: 400, r: 10000, p: 1000, d: 1000000, w: 1e6, horizon: 5000, exact: 9, exactNotion: 7 };
  const EQUITE = ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax", "notion"];
  const ETAT = ["frustMax", "aireMax", "lp", "ecartAire"];           // lus sur la trajectoire u
  const VALS = ["comptage", "utiles", "delai", "delai_cumul"];
  const NOTIONS = ["ef", "ef1", "efx", "prop"];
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

  /* ---------- Critères d'équité ---------- */
  /** (Σ_k x_k^p)^{1/p}, calculé à l'échelle du plus grand x (pas de dépassement pour un grand p) */
  function normeP(xs, p) {
    let m = 0; for (const x of xs) if (x > m) m = x;
    if (m === 0) return 0;
    let s = 0; for (const x of xs) s += Math.pow(x / m, p);
    return m * Math.pow(s, 1 / p);
  }
  /**
   * Critères d'équité d'un ordonnancement R (ordonnancer ou rejouer). opts.p : exposant de la norme ℓ^p (défaut 2) ;
   * opts.notion = { val, notion } : la marge de l'onglet Équité (rejeu, coûteux : seulement si demandé) ;
   * opts.seuls : ne calculer que ces critères. Renvoie aussi les aires par agent (aires) et Σ w_j F_j par agent (wf).
   */
  function equite(inst, R, opts = {}) {
    const n = inst.n, T = R.T, p = opts.p > 0 ? opts.p : 2, out = {}, veut = k => !opts.seuls || opts.seuls.includes(k);
    if (ETAT.some(veut)) {
      const aires = new Float64Array(n), col = Array.from({ length: n }, () => new Float64Array(T + 1));
      let fm = 0;
      for (let t = 0; t <= T; t++) for (let i = 0; i < n; i++) { const v = R.u[t * n + i]; aires[i] += v; col[i][t] = v; if (v > fm) fm = v; }
      out.frustMax = fm; out.aireMax = Math.max(...aires); out.ecartAire = Math.max(...aires) - Math.min(...aires);
      if (veut("lp")) out.lp = Math.max(...col.map(c => normeP(c, p)));
      out.aires = aires;
    }
    const wf = new Float64Array(n);
    let l2 = 0, fmax = 0;
    inst.taches.forEach((x, j) => { const f = R.C[j] - x.r; wf[x.a] += x.w * f; l2 += x.w * f * f; if (f > fmax) fmax = f; });
    out.wfMax = Math.max(...wf); out.l2F = Math.sqrt(l2); out.fMax = fmax; out.wf = wf;
    if (opts.notion && veut("notion")) { const M = marges(inst, R, opts.notion.val, opts.notion.notion); out.notion = -M.pire; out.marges = M; }
    return out;
  }

  /* ---------- Rejeu d'un agent sur un panier (notions de l'onglet Équité) ---------- */
  /** Données de rejeu de l'agent i : ses tâches dans l'ordre FIFO (r_j, puis indice), λ̄_i, constantes */
  function prepRejeu(inst, R, i) {
    const L = inst.taches.map((x, j) => ({ ...x, j })).filter(x => x.a === i).sort((x, y) => x.r - y.r || x.j - y.j), n = inst.n, T = R.T, K = constantes(inst)[i];
    let lb = K.lam;
    if (R.mode !== "constant") { lb = 0; for (let k = 0; k < T; k++) lb += R.lam[k * n + i]; lb = T ? lb / T : 0; if (!(lb > 0)) lb = 1; }
    return { mode: R.mode, T, r: L.map(x => x.r), p: L.map(x => x.p), w: L.map(x => x.w), K, lb };
  }
  /** Agent servi aux instants k < T où inB[k] : { sumU = Σ_{k<T} u^B(k), utiles } (u^B(k) avant le service de k) */
  function rejeuAgent(D, inB) {
    const T = D.T;
    let sum = 0, V = 0;
    if (D.mode === "constant") {
      const lam = D.K.lam, sig = D.K.sig;
      let u = D.K.u0;
      for (let k = 0; k < T; k++) {
        sum += u;
        const b = u + lam;
        if (inB[k]) { const use = b < sig ? b : sig; V += use / sig; u = b - use; } else u = b;
      }
      return { sumU: sum, utiles: V };
    }
    // modes à tâches : FIFO préemptif ; les tâches finies forment un préfixe [0, f) de l'ordre FIFO
    const r = D.r, p = D.p, w = D.w, m = r.length, age = D.mode === "age";
    let f = 0, rest = m ? p[0] : 0, rel = 0, arr = 0, fait = 0;
    for (let k = 0; k < T; k++) {
      if (age) {
        while (rel < m && r[rel] <= k) rel++;
        let u = 0; for (let q = f; q < rel; q++) u += w[q] * (k - r[q]);   // âge pondéré des tâches en attente en k
        sum += u;
      } else {
        while (rel < m && r[rel] < k) arr += p[rel++];                    // travail arrivé avant k, moins le travail fait
        sum += arr - fait;
      }
      if (inB[k] && f < m && r[f] <= k) { V++; fait++; if (--rest === 0) { f++; rest = f < m ? p[f] : 0; } }
    }
    return { sumU: sum, utiles: V };
  }
  /**
   * Marges de la notion (EF, EF1, EFX, PROP, droits égaux) à la fin de l'ordonnancement R, valuation val :
   * { m (par agent), pire, agent }. Positive : respectée. Calcul direct (sans la frontière incrémentale de l'onglet
   * Équité) : un rejeu par panier et par bien retiré.
   */
  function marges(inst, R, val, notion) {
    const n = inst.n, T = R.T, s = R.s, cout = val === "delai" || val === "delai_cumul";
    const B = Array.from({ length: n }, (_, j) => { const a = new Uint8Array(T); for (let k = 0; k < T; k++) if (s[k] === j) a[k] = 1; return a; });
    const tous = new Uint8Array(T).fill(1), vide = new Uint8Array(T), m = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const D = prepRejeu(inst, R, i), sc = val === "delai" ? 1 / (D.lb * Math.max(1, T)) : 1 / D.lb;
      const c0 = cout ? rejeuAgent(D, vide).sumU * sc : 0;
      const v = X => {
        if (val === "comptage") { let c = 0; for (let k = 0; k < T; k++) c += X[k]; return c; }
        const r = rejeuAgent(D, X);
        return cout ? c0 - r.sumU * sc : r.utiles;
      };
      const vi = v(B[i]);
      if (notion === "prop") { m[i] = vi - v(tous) / n; continue; }
      let mi = n > 1 ? Infinity : 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const Bj = B[j];
        let cible;
        if (notion === "ef") cible = v(Bj);
        else {
          let lo = Infinity, hi = -Infinity;
          for (let k = 0; k < T; k++) if (Bj[k]) { Bj[k] = 0; const x = v(Bj); Bj[k] = 1; if (x < lo) lo = x; if (x > hi) hi = x; }
          cible = lo === Infinity ? v(vide) : notion === "ef1" ? lo : hi;   // B_j vide : v_i(∅)
        }
        mi = Math.min(mi, vi - cible);
      }
      m[i] = mi;
    }
    let pire = Infinity, agent = -1;
    for (let i = 0; i < n; i++) if (m[i] < pire) { pire = m[i]; agent = i; }
    return { m, pire, agent };
  }

  /* ---------- Politiques testées, points, frontière, prix de l'équité ---------- */
  /** k valeurs régulières de 0 à max (k ≥ 2) */
  const grilleDe = (max, k) => Array.from({ length: Math.max(2, k) }, (_, q) => max * q / (Math.max(2, k) - 1));
  /**
   * Politiques de la vue Pareto : classiques, max-état (norm), puis les familles hybrides sur leurs grilles.
   * Chaque entrée : { id, famille (null ou "h_spt", "h_wspt", "h_edf"), param, spec }.
   */
  function politiquesTestees({ alpha = grilleDe(2, 9), beta = grilleDe(1, 9), norm = "u", graineAlea = 1 } = {}) {
    const L = CLASSIQUES.map(pol => ({ id: pol, famille: null, param: null, spec: { pol, graineAlea } }));
    L.push({ id: "maxetat", famille: null, param: null, spec: { pol: "maxetat", norm } });
    for (const h of HYBRIDES) for (const v of h === "h_edf" ? beta : alpha)
      L.push({ id: `${h}:${v}`, famille: h, param: v, spec: { pol: h, [h === "h_edf" ? "beta" : "alpha"]: v } });
    return L;
  }
  /** Tous les critères (efficacité et équité, à plat) de la politique spec sur une instance */
  function evaluer(inst, spec, mode, opts = {}) {
    const R = ordonnancer(inst, spec, mode), e = efficacite(inst, R.C), q = equite(inst, R, opts), o = {};
    for (const k of EFFICACITE) o[k] = e[k];
    for (const k of EQUITE) if (q[k] !== undefined) o[k] = q[k];
    return o;
  }
  /** Moyenne, critère par critère, d'une liste de résultats d'evaluer */
  function moyenne(L) {
    const o = {};
    for (const k of Object.keys(L[0])) o[k] = L.reduce((s, x) => s + x[k], 0) / L.length;
    return o;
  }
  const egal = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
  /** Points non dominés (x et y à minimiser), par x croissant ; deux points égaux (à 10⁻⁹ près) : le premier gardé */
  function frontiere(pts) {
    const P = pts.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).slice().sort((a, b) => a.x - b.x || a.y - b.y), F = [];
    let yb = Infinity;
    for (const q of P) if (q.y < yb && !egal(q.y, yb)) { if (F.length && egal(F[F.length - 1].x, q.x)) continue; F.push(q); yb = q.y; }
    return F;
  }
  /**
   * Prix de l'équité sur des points { x (efficacité), y (équité) } : marches { U, pof } pour chaque seuil U (les valeurs
   * d'équité, croissantes), PoF(U) = min { x : y ≤ U } / min x. null si la meilleure efficacité n'est pas > 0.
   */
  function prixEquite(pts) {
    const P = pts.filter(q => Number.isFinite(q.x) && Number.isFinite(q.y)).slice().sort((a, b) => a.y - b.y || a.x - b.x);
    if (!P.length) return null;
    const xmin = Math.min(...P.map(q => q.x));
    if (!(xmin > 0)) return null;
    const M = [];
    let best = Infinity;
    for (const q of P) {
      best = Math.min(best, q.x);
      if (M.length && egal(M[M.length - 1].U, q.y)) M[M.length - 1].pof = best / xmin; else M.push({ U: q.y, pof: best / xmin });
    }
    return { xmin, marches: M };
  }

  /* ---------- Énumération exacte ---------- */
  /** Refus de l'option exacte (clé de texte), ou null */
  function exactRefus(inst, ky) {
    const N = inst.taches.length;
    if (N > LIM.exact) return "trop";
    if (ky === "notion" && N > LIM.exactNotion) return "notion";
    return null;
  }
  /**
   * Tous les ordonnancements sans inactivité volontaire (à chaque date où la machine est libre, on essaie chaque tâche
   * disponible ; si aucune ne l'est, la machine attend la prochaine arrivée) : c'est exactement l'ensemble des
   * ordonnancements que peut produire une politique conservative. Générateur : rend { nb } de temps en temps (pour ne
   * pas bloquer la page), puis { nb, xs, ys, front } : les critères kx (efficacité) et ky (équité) de chacun et la
   * frontière de Pareto exacte. opts : { p, notion } comme equite().
   */
  /**
   * Évaluation rapide d'un ordonnancement complet donné par C (énumération exacte), sans allocation : mêmes calculs,
   * dans le même ordre, qu'efficacite(), equite() et la Machine (les valeurs sont identiques bit à bit, voir les tests).
   */
  function evaluateur(inst, mode, p) {
    const L = inst.taches, N = L.length, n = inst.n, K = constantes(inst);
    const A = Int32Array.from(L, x => x.a), R = Int32Array.from(L, x => x.r), P = Int32Array.from(L, x => x.p), Dd = Int32Array.from(L, x => x.d), W = Float64Array.from(L, x => x.w);
    const parAgent = Array.from({ length: n }, (_, i) => Int32Array.from(L.keys()).filter(j => A[j] === i).sort((x, y) => R[x] - R[y] || x - y));
    const Tmax = Math.max(...R) + P.reduce((a, b) => a + b, 0) + 1;
    const acc = new Float64Array(n), col = new Float64Array(Tmax + 1), s = new Int8Array(Tmax);
    /** Critère calculé sur C seul (efficacité, wfMax, l2F, fMax) */
    function surC(C, k) {
      if (k === "cmax") { let m = 0; for (let j = 0; j < N; j++) if (C[j] > m) m = C[j]; return m; }
      if (k === "lmax") { let m = -Infinity; for (let j = 0; j < N; j++) if (C[j] - Dd[j] > m) m = C[j] - Dd[j]; return m; }
      if (k === "fMax") { let m = 0; for (let j = 0; j < N; j++) if (C[j] - R[j] > m) m = C[j] - R[j]; return m; }
      if (k === "l2F") { let v = 0; for (let j = 0; j < N; j++) { const f = C[j] - R[j]; v += W[j] * f * f; } return Math.sqrt(v); }
      acc.fill(0);
      for (let j = 0; j < N; j++) {
        const c = C[j], f = c - R[j], late = c - Dd[j], i = A[j];
        acc[i] += k === "sumC" ? c : k === "sumWC" ? W[j] * c : k === "sumF" ? f : k === "sumWF" || k === "wfMax" ? W[j] * f
          : k === "sumT" ? Math.max(0, late) : late > 0 ? 1 : 0;
      }
      if (k === "wfMax") return Math.max(...acc);
      let v = 0; for (let i = 0; i < n; i++) v += acc[i];
      return v;
    }
    /** Critère lu sur la trajectoire u (frustMax, aireMax, lp, ecartAire) */
    function surEtat(C, k) {
      let T = 0; for (let j = 0; j < N; j++) if (C[j] > T) T = C[j];
      if (mode === "constant") { s.fill(-1, 0, T); for (let j = 0; j < N; j++) for (let t = C[j] - P[j]; t < C[j]; t++) s[t] = A[j]; }
      let fm = 0, amax = -Infinity, amin = Infinity, lp = 0;
      for (let i = 0; i < n; i++) {
        const Q = parAgent[i];
        let aire = 0;
        if (mode === "constant") {
          const lam = K[i].lam, sig = K[i].sig;
          let u = K[i].u0;
          for (let t = 0; t <= T; t++) {
            col[t] = u; aire += u; if (u > fm) fm = u;
            if (t < T) { let v = u + lam - (s[t] === i ? sig : 0); if (s[t] === i && v < 0) v = 0; u = v; }
          }
        } else for (let t = 0; t <= T; t++) {
          let u = 0;
          if (mode === "age") { for (const q of Q) if (R[q] <= t && t < C[q]) u += W[q] * (t - R[q]); }
          else for (const q of Q) if (R[q] < t && t < C[q]) u += Math.min(P[q], C[q] - t);   // reste : p avant le début, C − t pendant
          col[t] = u; aire += u; if (u > fm) fm = u;
        }
        if (aire > amax) amax = aire; if (aire < amin) amin = aire;
        if (k === "lp") lp = Math.max(lp, normeP(col.subarray(0, T + 1), p));
      }
      return k === "frustMax" ? fm : k === "aireMax" ? amax : k === "ecartAire" ? amax - amin : lp;
    }
    return { surC, surEtat };
  }
  /**
   * Tous les ordonnancements sans inactivité volontaire (à chaque date où la machine est libre, on essaie chaque tâche
   * disponible ; si aucune ne l'est, la machine attend la prochaine arrivée) : c'est exactement l'ensemble des
   * ordonnancements que peut produire une politique conservative. Générateur : rend { nb } de temps en temps (pour ne
   * pas bloquer la page), puis { nb, xs, ys, front } : les critères kx (efficacité) et ky (équité) de chacun et la
   * frontière de Pareto exacte. opts : { p, notion } comme equite().
   */
  function* exact(inst, mode, kx, ky, opts = {}) {
    if (exactRefus(inst, ky)) throw new Error(exactRefus(inst, ky));
    const L = inst.taches, N = L.length, R = Int32Array.from(L, x => x.r), P = Int32Array.from(L, x => x.p);
    const C = new Int32Array(N), fait = new Uint8Array(N), xs = [], ys = [], M = new Machine(inst, mode);
    const Ev = evaluateur(inst, mode, opts.p > 0 ? opts.p : 2), etat = ETAT.includes(ky);
    const noeud = (t, de) => {
      let cand = [];
      for (let j = 0; j < N; j++) if (!fait[j] && R[j] <= t) cand.push(j);
      if (!cand.length) { t = Infinity; for (let j = 0; j < N; j++) if (!fait[j] && R[j] < t) t = R[j]; for (let j = 0; j < N; j++) if (!fait[j] && R[j] <= t) cand.push(j); }
      return { t, cand, k: 0, de };
    };
    const pile = [noeud(0, -1)];
    let reste = N, nb = 0;
    while (pile.length) {
      const f = pile[pile.length - 1];
      if (f.k >= f.cand.length) { pile.pop(); if (f.de >= 0) { fait[f.de] = 0; reste++; } continue; }
      const j = f.cand[f.k++];
      fait[j] = 1; reste--; C[j] = f.t + P[j];
      if (reste > 0) { pile.push(noeud(C[j], j)); continue; }
      // feuille : un ordonnancement complet
      xs.push(Ev.surC(C, kx));
      ys.push(ky === "notion" ? -marges(inst, rejouer(inst, C, mode, M), opts.notion.val, opts.notion.notion).pire : etat ? Ev.surEtat(C, ky) : Ev.surC(C, ky));
      fait[j] = 0; reste++;
      if (++nb % 2000 === 0) yield { nb };
    }
    const pts = xs.map((x, k) => ({ x, y: ys[k], k }));
    return { nb, xs: Float64Array.from(xs), ys: Float64Array.from(ys), front: frontiere(pts) };
  }
  /** L'énumération exacte jusqu'au bout (tests, Node) */
  function exactComplet(inst, mode, kx, ky, opts) {
    const g = exact(inst, mode, kx, ky, opts);
    for (;;) { const r = g.next(); if (r.done) return r.value; }
  }

  return { NOMS, FAMILLES, CLASSIQUES, HYBRIDES, POLITIQUES, MODES, EFFICACITE, ADDITIFS, EQUITE, ETAT, VALS, NOTIONS, LIM, GEN_DEF, TOL,
    valider, versJSON, normGen, profil, generer, agentsDefaut, constantes, Machine, mieux, ordonnancer, rejouer, efficacite,
    equite, normeP, marges, prepRejeu, rejeuAgent, grilleDe, politiquesTestees, evaluer, moyenne, frontiere, prixEquite,
    exactRefus, evaluateur, exact, exactComplet };
})();
if (typeof module === "object" && module && module.exports) module.exports = Taches;   // Node (tests) ; sans effet dans la page
