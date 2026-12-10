/* =============================================================================
   Instance de tâches : ordonnancement multi-agent sur m machines parallèles identiques — aucune dépendance au DOM
   (se charge aussi dans Node, pour les tests, et dans un Web Worker : voir travailleur()). L'onglet « Tâches »
   (taches-ui.js) s'en sert ; le simulateur des autres onglets n'en dépend pas.

   Instance : m machines, n agents (ids libres, « A », « B »…), des tâches j = (a_j, r_j, p_j, d_j, w_j) : agent
   propriétaire, date de disponibilité, durée p_j ≥ 1, échéance, poids w_j > 0 (tous entiers sauf le poids), un
   identifiant libre, et un horizon d'arrivée H facultatif (> r_j pour tout j ; sinon H = max r_j + 1). L'indice j
   d'une tâche (départage) est son rang dans la liste. Charge = Σ p_j / (m · H).

   Machines : m machines identiques, non préemptives (une tâche commencée va jusqu'au bout), sans précédences,
   ordonnancement PAR LISTE : à chaque instant t, chaque machine libre, dans l'ordre 0, 1, …, m − 1, prend la tâche
   disponible (r_j ≤ t, pas encore commencée) de plus haute priorité, tant qu'il en reste ; aucune machine ne reste
   inactive quand une tâche disponible attend. La tâche j occupe les instants S_j … C_j − 1 de sa machine
   (C_j = S_j + p_j). k_i(t) : nombre de machines qui traitent une tâche de i à l'instant t. Avec m = 1, on retrouve
   exactement la machine d'avant (k_i(t) ∈ {0, 1}). Une tâche est « en attente » en t si r_j ≤ t < C_j (pendant son
   traitement aussi) ; son temps de séjour est F_j = C_j − r_j.

   Politiques (choix de la prochaine tâche quand une machine se libère) : on prend la tâche disponible de plus grand
   score ; À ÉGALITÉ, celle de plus petit r_j, puis de plus petit indice (convention unique, partout).
     fifo   score −r_j                    spt    −p_j               lpt   p_j
     wspt   w_j / p_j                     edf    −d_j               hrrn  (t − r_j + p_j) / p_j
     rr     tourniquet entre agents : le premier agent, dans l'ordre circulaire A, B, C…, qui suit le dernier agent
            choisi et a une tâche disponible ; dans cet agent, FIFO (plus petit r_j, puis plus petit indice)
     alea   tirage uniforme parmi les tâches disponibles (graine fixée, donc reproductible)
   Fondées sur l'état u (celui du mode choisi, à l'instant t de la décision ; plusieurs machines libres au même
   instant voient le même état u(t)) :
     maxetat  l'agent i qui maximise u_i(t), ou u_i(t)/λ̄_i(t) (norm = "ulam"), puis sa tâche la plus ancienne ;
              λ̄_i(t) = (1/(t+1)) Σ_{k ≤ t} λ_i(k) ;
     h_spt    (1 + u_{a(j)}(t))^α / p_j        α = 0 : SPT
     h_wspt   (1 + u_{a(j)}(t))^α · w_j / p_j  α = 0 : WSPT (même calcul que w_j / p_j)
     h_edf    −d_j + β · u_{a(j)}(t)           β = 0 : EDF
   Deux scores flottants sont égaux s'ils diffèrent d'au plus 10⁻¹² en valeur relative (w_j / p_j, HRRN, hybrides).

   Modes : d'où viennent λ_i(t) et σ_i(t). Cadre commun, avec k_i(t) machines au service de i et la mémoire δ_i :
     u_i(t+1) = max(0, δ_i u_i(t) + λ_i(t) − k_i(t) · σ_i(t))   (constant : plancher seulement si k_i(t) > 0)
   Mémoire : rancunière δ_i = 1 ; demi-vie h : δ_i = 2^(−1/h) (h_i par agent, facultatif). Elle ne change que δ_i.
   J_i(t) = { j de i : r_j ≤ t < C_j } (tâche en cours comprise). Modes « par tâche » : u_i(t) = Σ_{J_i(t)} c_j(t),
   c_j(r_j) = c_j⁰, c_j(t+1) = δ_i c_j(t) + Δ_j(t) ; λ_i(t) = Σ_{J_i(t)} Δ_j(t) ; à la fin de j (C_j = t + 1), on
   retire exactement c_j(t+1) : k_i(t) σ_i(t) = Σ de ces c_j (le plancher ne joue jamais). δ_i = 1 : formule directe.
     "constant"   λ_i(t) = λ_i, σ_i(t) = σ_i (saisis par agent, avec u_i(0)) ;
     "age"        c_j(t) = w_j (t − r_j)              Δ_j = w_j ;
     "puissance"  c_j(t) = w_j a^γ, a = t − r_j       Δ_j = w_j ((a+1)^γ − a^γ)   (0^γ = 0 ; γ = 1 : "age") ;
     "etirement"  c_j(t) = (t − r_j) / p_j            Δ_j = 1 / p_j ;
     "echeance"   c_j(t) = w_j (t − d_j)^+            Δ_j = w_j [t ≥ d_j]   (c_j⁰ = w_j (r_j − d_j)^+, compté dans λ_i(r_j − 1)) ;
     "travail"    δ = 1 : u_i(t) = Σ des restes des tâches de J_i(t) ARRIVÉES AVANT t (r_j < t) ; sinon la récurrence,
                  λ_i(t) = Σ_{r_j = t} p_j, σ_i(t) = 1 : δ < 1 est le retard RESSENTI qui s'estompe, pas le travail dû ;
     "partdue"    λ_i(t) = o(t) φ_i / Σ_{k actif} φ_k si J_i(t) ≠ ∅, sinon 0 ; σ_i(t) = 1 (o(t) : machines occupées,
                  1 avec une machine) ;
     "bouchons"   λ_i(t) = 1 si i a une tâche disponible pas commencée ET une machine sert un autre agent ; σ_i(t) = 1.
   Part due et bouchons : λ_i(t) dépend des décisions de l'instant t ; λ̄_i(t) (max-état u/λ̄) y est la moyenne sur 0 … t − 1.

   Deux moteurs, qui donnent les mêmes résultats (tests) :
     ordonnancer()  instant par instant (la référence : trajectoires denses u[t·n + i], λ, σ, k_i(t)) ;
     simuler()      par événements (arrivées, débuts et fins de tâches ; pour le travail restant, aussi r_j + 1) :
                    entre deux événements d'un agent, u_i est affine (avec le plancher à 0 en mode constant) ; on
                    garde, par agent, les débuts de morceaux et leurs paramètres (trajectoire compacte, voir valeurU).
                    Modes constant, age, travail sans mémoire seulement ; sinon simuler() passe la main à ordonnancer().

   Critères d'efficacité (plus bas = mieux) : C_max, Σ C_j, Σ w_j C_j, Σ F_j, Σ w_j F_j, L_max = max (C_j − d_j),
   Σ T_j (T_j = max(0, C_j − d_j)), nombre de tâches en retard (C_j > d_j). Les critères additifs sont aussi donnés
   par agent. Avec une machine et des politiques conservatives, C_max ne dépend pas de la politique ; avec m > 1, si.
   Borne : C_max ≥ max(Σ p_j / m, max_j (r_j + p_j)).

   Critères d'équité (un nombre par ordonnancement, plus bas = mieux), sur t = 0 … C_max :
     frustMax   max_{i,t} u_i(t)                       aireMax    max_i Σ_t u_i(t)
     lp         max_i (Σ_t u_i(t)^p)^{1/p}             ecartAire  max_i Σ_t u_i(t) − min_i Σ_t u_i(t)
     wfMax      max_i Σ_{j de i} w_j F_j               l2F        (Σ_j w_j F_j²)^{1/2}
     fMax       max_j F_j
     notion     −(pire marge) d'une notion de l'onglet Équité (EF, EF1, EFX, PROP ; droits égaux), voir marges().

   Frontière de Pareto (les deux critères à minimiser), prix de l'équité PoF(U) = (meilleure efficacité des points
   d'équité ≤ U) / (meilleure efficacité), et énumération exacte des ordonnancements sans inactivité volontaire
   (petites instances, une machine : au plus 9 tâches).
   ============================================================================= */
"use strict";

function tachesModule() {
  const Mdl = typeof Model === "object" && Model ? Model : typeof require === "function" ? require("./model.js") : null;
  const CLASSIQUES = ["fifo", "spt", "lpt", "wspt", "edf", "hrrn", "rr", "alea"];
  const HYBRIDES = ["h_spt", "h_wspt", "h_edf"];
  const POLITIQUES = [...CLASSIQUES, "maxetat", ...HYBRIDES];
  /** Modes, par groupe d'interprétation (impatience, retard, relatif) */
  const GROUPES_MODES = { impatience: ["constant", "age", "puissance", "etirement", "echeance"], retard: ["travail", "partdue"], relatif: ["bouchons"] };
  const MODES = Object.values(GROUPES_MODES).flat();
  const MODES_EVT = ["constant", "age", "travail"];                     // ceux du moteur par événements (sans mémoire)
  const PAR_TACHE = ["age", "puissance", "etirement", "echeance"];      // u_i = Σ c_j sur J_i(t)
  const EFFICACITE = ["cmax", "sumC", "sumWC", "sumF", "sumWF", "lmax", "sumT", "nRetard"];
  const ADDITIFS = ["sumC", "sumWC", "sumF", "sumWF", "sumT", "nRetard"];
  /** Bornes d'une instance (import, édition, générateur) */
  const LIM = { agents: 64, machines: 64, taches: 100000, r: 1e8, p: 1e6, d: 2e9, w: 1e6, lam: 1e6, u0: 1e9, id: 24, exact: 9, exactNotion: 7,
    h: 1e9, phi: 1e6, gamma: 10, kappa: 1000 };
  const KAPPA = 2;                     // échéance par défaut d'un JSON sans d : d_j = r_j + ⌈κ p_j⌉
  const EQUITE = ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax", "notion"];
  const ETAT = ["frustMax", "aireMax", "lp", "ecartAire"];           // lus sur la trajectoire u
  const VALS = ["comptage", "utiles", "delai", "delai_cumul"];
  const NOTIONS = ["ef", "ef1", "efx", "prop"];
  const TOL = 1e-12;

  const entier = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const reel = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  /** Identifiant par défaut de l'agent i : A … Z, puis A2 … Z2, A3… */
  const idDefaut = i => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26) + 1) : "");
  /** Plus grand élément d'un grand tableau (sans Math.max(...L), qui déborde la pile au-delà de ~10⁵ éléments) */
  function maxDe(L, f = x => x) { let m = -Infinity; for (let k = 0; k < L.length; k++) { const v = f(L[k], k); if (v > m) m = v; } return m; }

  /* =============================================================================
     1. Instance : constantes du mode constant, horizon, charge, résumé
     ============================================================================= */
  /** Constantes du mode constant, par défaut : λ = 1, σ = n + 1 (charge n/(n+1) < 1), u(0) = 0 */
  const agentsDefaut = n => Array.from({ length: n }, () => ({ lam: 1, sig: n + 1, u0: 0 }));
  const constantes = inst => (Array.isArray(inst.agents) && inst.agents.length === inst.n ? inst.agents : agentsDefaut(inst.n));
  const idsDe = inst => (Array.isArray(inst.ids) && inst.ids.length === inst.n ? inst.ids : Array.from({ length: inst.n }, (_, i) => idDefaut(i)));
  const machinesDe = inst => (Number.isInteger(inst.m) && inst.m >= 1 ? inst.m : 1);
  /**
   * Réglage du mode, normalisé : { norme, mode, delta (δ_i par agent), mem (un δ_i ≠ 1), gamma }. cfg : le nom du mode,
   * ou { mode, demiVie (h > 0 ; absent ou null : rancunière), parAgent (h_i de l'agent s'il en a un), gamma,
   * delta (nombre ou liste par agent, prioritaire sur demiVie) }.
   */
  function regle(cfg, inst) {
    const n = inst.n;
    if (cfg && cfg.norme && cfg.delta && cfg.delta.length === n) return cfg;
    const c = cfg && typeof cfg === "object" ? cfg : { mode: cfg }, K = constantes(inst), delta = new Float64Array(n).fill(1);
    if (c.delta !== undefined && c.delta !== null) {
      for (let i = 0; i < n; i++) delta[i] = typeof c.delta === "number" ? c.delta : c.delta[i];
      if (!delta.every(d => d >= 0 && d <= 1)) throw new Error("mémoire : δ hors de [0, 1]");
    } else if (c.demiVie !== undefined && c.demiVie !== null) {
      if (!(c.demiVie > 0)) throw new Error("mémoire : demi-vie ≤ 0");
      for (let i = 0; i < n; i++) delta[i] = Math.pow(2, -1 / (c.parAgent && K[i].h > 0 ? K[i].h : c.demiVie));
    }
    const gamma = typeof c.gamma === "number" && c.gamma >= 0 && c.gamma <= LIM.gamma ? c.gamma : 1;
    return { norme: true, mode: MODES.includes(c.mode) ? c.mode : "constant", delta, mem: delta.some(d => d !== 1), gamma };
  }
  /** Le moteur par événements sait-il faire ce réglage ? (modes constant, age, travail, sans mémoire) */
  const parEvenements = G => MODES_EVT.includes(G.mode) && !G.mem;
  /** Horizon d'arrivée : celui de l'instance, sinon max r_j + 1 */
  const horizonDe = inst => (typeof inst.horizon === "number" && inst.horizon > 0 ? inst.horizon : maxDe(inst.taches, x => x.r) + 1);
  /** Charge Σ p_j / (m · H) */
  function charge(inst) { let S = 0; for (const x of inst.taches) S += x.p; return S / (machinesDe(inst) * horizonDe(inst)); }
  /**
   * Résumé d'une instance : N, n, m, Σ p, H (et d'où il vient), charge obtenue et visée, moyenne et coefficient de
   * variation des durées, travail et nombre de tâches par agent, taux d'arrivée N / H, borne de C_max.
   */
  function resume(inst) {
    const L = inst.taches, N = L.length, n = inst.n, m = machinesDe(inst), trav = new Float64Array(n), nb = new Int32Array(n);
    let S = 0, S2 = 0, pmin = Infinity, pmax = 0, rmax = 0, rp = 0, wun = true;
    for (const x of L) {
      S += x.p; S2 += x.p * x.p; trav[x.a] += x.p; nb[x.a]++;
      if (x.p < pmin) pmin = x.p; if (x.p > pmax) pmax = x.p; if (x.r > rmax) rmax = x.r; if (x.r + x.p > rp) rp = x.r + x.p;
      if (x.w !== 1) wun = false;
    }
    const H = horizonDe(inst), mu = S / N, cv = mu > 0 ? Math.sqrt(Math.max(0, S2 / N - mu * mu)) / mu : 0;
    return { N, n, m, S, H, hInstance: typeof inst.horizon === "number", charge: S / (m * H), chargeVisee: inst.gen ? inst.gen.charge : null,
      mu, cv, pmin, pmax, rmax, travail: trav, nb, taux: N / H, borne: Math.max(S / m, rp), poidsUn: wun };
  }

  /* =============================================================================
     2. JSON : format versionné (version 1), lecture stricte avec des erreurs précises, écriture
     {
       "version": 1, "machines": 2, "horizon": 55.5 (facultatif),
       "agents": [ { "id": "A", "lambda": 1, "sigma": 9, "u0": 0 } ],        lambda, sigma, u0 facultatifs (1, n + 1, 0) ;
                                                                          h (demi-vie de l'agent) et phi (φ_i, 1) facultatifs
       "jobs":   [ { "id": 0, "agent": "A", "r": 0, "p": 3, "d": 7, "w": 1 } ],  id facultatif (le rang), w facultatif (1),
                                                                          d facultatif (r + ⌈κ p⌉)
       "kappa":  2                                                        facultatif (κ ≥ 1, défaut 2)
       "meta":   { "generateur": { … }, "graine": 10 }                         facultatif
     }
     Un champ inconnu est une erreur (une faute de frappe ne doit pas passer pour une valeur par défaut). L'ancien
     format de l'onglet ({ app: "convivium-taches", taches: […] }) est encore lu (une machine, ids A, B, C…).
     ============================================================================= */
  const CH_RACINE = ["version", "machines", "horizon", "kappa", "agents", "jobs", "meta"];
  const CH_AGENT = ["id", "lambda", "sigma", "u0", "h", "phi"];
  const CH_JOB = ["id", "agent", "r", "p", "d", "w"];
  const MAX_ERREURS = 25;
  const court = v => { let s; try { s = JSON.stringify(v); } catch (e) { s = String(v); } if (s === undefined) s = String(v); return s.length > 40 ? s.slice(0, 39) + "…" : s; };
  /**
   * Lecture d'un objet JSON : { inst } ou { erreurs: [{ code, chemin, valeur?, … }] } (au plus 25 erreurs).
   * Rien n'est corrigé : une instance invalide est refusée, avec la liste des problèmes.
   */
  function lireJSON(o) {
    const E = [], err = (code, chemin, x = {}) => { if (E.length < MAX_ERREURS) E.push({ code, chemin, ...x }); };
    if (!o || typeof o !== "object" || Array.isArray(o)) return { erreurs: [{ code: "racine", chemin: "" }] };
    if (o.app === "convivium-taches" && Array.isArray(o.taches) && o.jobs === undefined) return lireAncien(o);
    if (o.version === undefined) err("manquant", "version");
    else if (o.version !== 1) return { erreurs: [{ code: "version", chemin: "version", valeur: court(o.version) }] };
    for (const k of Object.keys(o)) if (!CH_RACINE.includes(k)) err("inconnu", k);
    let m = 1;
    if (o.machines === undefined) err("manquant", "machines");
    else if (!entier(o.machines, 1, LIM.machines)) err("machines", "machines", { valeur: court(o.machines), max: LIM.machines });
    else m = o.machines;
    const kappa = o.kappa ?? KAPPA;
    if (!reel(kappa, 1, LIM.kappa)) err("kappa", "kappa", { valeur: court(o.kappa), max: LIM.kappa });
    // agents
    const ids = [], agents = [], index = new Map();
    let agentsOk = false;
    if (o.agents === undefined) err("manquant", "agents");
    else if (!Array.isArray(o.agents)) err("type", "agents", { attendu: "liste" });
    else if (!o.agents.length) err("agents_vide", "agents");
    else if (o.agents.length > LIM.agents) err("trop_agents", "agents", { valeur: o.agents.length, max: LIM.agents });
    else {
      agentsOk = true;
      const n = o.agents.length;
      o.agents.forEach((x, i) => {
        const c = `agents[${i}]`;
        if (!x || typeof x !== "object" || Array.isArray(x)) { err("type", c, { attendu: "objet" }); ids.push(idDefaut(i)); agents.push(agentsDefaut(n)[0]); return; }
        for (const k of Object.keys(x)) if (!CH_AGENT.includes(k)) err("inconnu", `${c}.${k}`);
        const id = x.id;
        if (id === undefined) err("manquant", `${c}.id`);
        else if (typeof id !== "string" || !id.length || id !== id.trim() || id.length > LIM.id) err("agent_id", `${c}.id`, { valeur: court(id), max: LIM.id });
        else if (index.has(id)) err("agent_doublon", `${c}.id`, { valeur: court(id) });
        else index.set(id, i);
        const lam = x.lambda ?? 1, sig = x.sigma ?? n + 1, u0 = x.u0 ?? 0;
        if (!entier(lam, 1, LIM.lam)) err("lambda", `${c}.lambda`, { valeur: court(x.lambda) });
        if (!entier(sig, 1, LIM.lam)) err("sigma", `${c}.sigma`, { valeur: court(x.sigma) });
        else if (entier(lam, 1, LIM.lam) && sig <= lam) err("sigma_lambda", `${c}.sigma`, { valeur: sig, lam });
        if (!entier(u0, 0, LIM.u0)) err("u0", `${c}.u0`, { valeur: court(x.u0) });
        if (x.h !== undefined && !reel(x.h, Number.MIN_VALUE, LIM.h)) err("h", `${c}.h`, { valeur: court(x.h), max: LIM.h });
        if (x.phi !== undefined && !reel(x.phi, Number.MIN_VALUE, LIM.phi)) err("phi", `${c}.phi`, { valeur: court(x.phi), max: LIM.phi });
        const K = { lam, sig, u0 };
        if (x.h !== undefined) K.h = x.h;
        if (x.phi !== undefined) K.phi = x.phi;
        ids.push(typeof id === "string" ? id : idDefaut(i)); agents.push(K);
      });
    }
    // tâches
    const taches = [];
    let rmax = -1, jr = -1;
    if (o.jobs === undefined) err("manquant", "jobs");
    else if (!Array.isArray(o.jobs)) err("type", "jobs", { attendu: "liste" });
    else if (!o.jobs.length) err("jobs_vide", "jobs");
    else if (o.jobs.length > LIM.taches) err("trop_taches", "jobs", { valeur: o.jobs.length, max: LIM.taches });
    else {
      const vus = new Set();
      for (let j = 0; j < o.jobs.length && E.length < MAX_ERREURS; j++) {
        const x = o.jobs[j], c = `jobs[${j}]`;
        if (!x || typeof x !== "object" || Array.isArray(x)) { err("type", c, { attendu: "objet" }); continue; }
        for (const k of Object.keys(x)) if (!CH_JOB.includes(k)) err("inconnu", `${c}.${k}`);
        const id = x.id ?? j;
        if (!(typeof id === "string" && id.length && id.length <= LIM.id) && !entier(id, 0, Number.MAX_SAFE_INTEGER)) err("job_id", `${c}.id`, { valeur: court(x.id), max: LIM.id });
        else if (vus.has(id)) err("job_doublon", `${c}.id`, { valeur: court(id) });
        else vus.add(id);
        let a = -1;
        if (x.agent === undefined) err("manquant", `${c}.agent`);
        else if (typeof x.agent !== "string") err("type", `${c}.agent`, { attendu: "texte" });
        else if (!index.has(x.agent)) { if (agentsOk) err("agent_inconnu", `${c}.agent`, { valeur: court(x.agent), liste: ids.slice(0, 10).join(", ") + (ids.length > 10 ? ", …" : "") }); }
        else a = index.get(x.agent);
        for (const k of ["r", "p"]) if (x[k] === undefined) err("manquant", `${c}.${k}`);
        if (x.r !== undefined && !entier(x.r, 0, LIM.r)) err("r", `${c}.r`, { valeur: court(x.r), max: LIM.r });
        if (x.p !== undefined) { if (x.p === 0) err("p_nul", `${c}.p`); else if (!entier(x.p, 1, LIM.p)) err("p", `${c}.p`, { valeur: court(x.p), max: LIM.p }); }
        if (x.d !== undefined && !entier(x.d, 0, LIM.d)) err("d", `${c}.d`, { valeur: court(x.d), max: LIM.d });
        const w = x.w ?? 1;
        if (!reel(w, Number.MIN_VALUE, LIM.w)) err("w", `${c}.w`, { valeur: court(x.w), max: LIM.w });
        if (entier(x.r, 0, LIM.r) && x.r > rmax) { rmax = x.r; jr = j; }
        const d = x.d ?? (entier(x.r, 0, LIM.r) && entier(x.p, 1, LIM.p) && reel(kappa, 1, LIM.kappa) ? x.r + Math.ceil(kappa * x.p) : undefined);
        taches.push({ id, a, r: x.r, p: x.p, d, w });
      }
    }
    let horizon = null;
    if (o.horizon !== undefined) {
      if (!reel(o.horizon, Number.MIN_VALUE, 1e12)) err("horizon", "horizon", { valeur: court(o.horizon) });
      else if (rmax >= o.horizon) err("horizon_r", "horizon", { valeur: o.horizon, r: rmax, j: jr });
      else horizon = o.horizon;
    }
    let gen = null, graine = null;
    if (o.meta !== undefined) {
      if (!o.meta || typeof o.meta !== "object" || Array.isArray(o.meta)) err("type", "meta", { attendu: "objet" });
      else {
        for (const k of Object.keys(o.meta)) if (!["generateur", "graine"].includes(k)) err("inconnu", `meta.${k}`);
        if (o.meta.graine !== undefined) { if (!Number.isInteger(o.meta.graine)) err("graine", "meta.graine", { valeur: court(o.meta.graine) }); else graine = o.meta.graine; }
        if (o.meta.generateur !== undefined) {
          const g = normGen(o.meta.generateur, true);
          if (g.erreur) err("generateur", `meta.generateur${g.champ ? "." + g.champ : ""}`, { valeur: court(g.valeur), raison: g.erreur });
          else {
            gen = g.gen;
            if (graine !== null && graine !== gen.graine) err("graine_incoherente", "meta.graine", { valeur: graine, g: gen.graine });
            if (gen.n !== agents.length && agentsOk) err("gen_incoherent", "meta.generateur.n", { valeur: gen.n, attendu: agents.length });
          }
        }
      }
    }
    if (E.length) return { erreurs: E };
    const inst = { m, n: agents.length, ids, agents, taches, horizon, graine: gen ? gen.graine : graine, gen };
    return { inst };
  }
  /** L'ancien format de l'onglet ({ app, n, taches: [{ agent: "A", r, p, d, w }], agents: [{ lam, sig, u0 }], gen }) */
  function lireAncien(o) {
    const n = Number.isInteger(o.n) ? o.n : 1 + maxDe(o.taches, x => "ABCDEFGH".indexOf(String(x && x.agent).toUpperCase()));
    const ids = Array.from({ length: Math.max(1, Math.min(8, n)) }, (_, i) => idDefaut(i));
    const K = Array.isArray(o.agents) ? o.agents : agentsDefaut(ids.length);
    const v1 = {
      version: 1, machines: 1,
      agents: ids.map((id, i) => ({ id, lambda: K[i] ? K[i].lam : undefined, sigma: K[i] ? K[i].sig : undefined, u0: K[i] ? K[i].u0 ?? 0 : 0 })),
      jobs: o.taches.map((x, j) => {
        const y = x || {}, a = typeof y.agent === "string" ? y.agent.trim().toUpperCase() : Number.isInteger(y.agent) ? idDefaut(y.agent) : y.agent;
        return { id: j, agent: a, r: y.r, p: y.p, d: y.d, w: y.w ?? 1 };
      }),
    };
    if (o.gen && Number.isFinite(o.gen.horizon) && o.gen.horizon > 0) v1.horizon = o.gen.horizon;
    const R = lireJSON(v1);
    if (R.inst) R.inst.ancien = true;
    return R;
  }
  /** Objet JSON (version 1) d'une instance : relu par lireJSON, il redonne exactement la même instance */
  function versJSON(inst) {
    const ids = idsDe(inst), o = { version: 1, machines: machinesDe(inst) };
    if (typeof inst.horizon === "number") o.horizon = inst.horizon;
    o.agents = constantes(inst).map((x, i) => {
      const a = { id: ids[i], lambda: x.lam, sigma: x.sig, u0: x.u0 };
      if (x.h !== undefined) a.h = x.h;
      if (x.phi !== undefined) a.phi = x.phi;
      return a;
    });
    o.jobs = inst.taches.map((x, j) => ({ id: x.id ?? j, agent: ids[x.a], r: x.r, p: x.p, d: x.d, w: x.w }));
    if (inst.gen || Number.isInteger(inst.graine)) {
      o.meta = {};
      if (inst.gen) o.meta.generateur = { ...inst.gen };
      if (Number.isInteger(inst.graine)) o.meta.graine = inst.graine;
    }
    return o;
  }
  /**
   * Texte du fichier JSON : lisible (une tâche par ligne) et exact (JSON.stringify écrit chaque nombre de façon à
   * être relu à l'identique, horizon réel compris).
   */
  function texteJSON(o) {
    const L = ["{", `  "version": ${JSON.stringify(o.version)},`, `  "machines": ${JSON.stringify(o.machines)},`];
    if (o.horizon !== undefined) L.push(`  "horizon": ${JSON.stringify(o.horizon)},`);
    L.push(`  "agents": [`, o.agents.map(a => "    " + JSON.stringify(a)).join(",\n"), "  ],");
    L.push(`  "jobs": [`, o.jobs.map(x => "    " + JSON.stringify(x)).join(",\n"), "  ]" + (o.meta ? "," : ""));
    if (o.meta) L.push(`  "meta": {`, Object.entries(o.meta).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n"), "  }");
    L.push("}");
    return L.join("\n") + "\n";
  }
  /** Ancienne interface (tests, tableau) : instance vérifiée ou { erreur } */
  function valider(o) { const R = lireJSON(o); return R.inst || { erreur: R.erreurs[0].code, erreurs: R.erreurs }; }

  /* =============================================================================
     3. Générateur global
     Réglages (tous globaux, aucun par agent) :
       n agents, m machines, N tâches, charge visée ρ ;
       durées p_j : loi (constante, uniforme, exponentielle, bimodale, Pareto, lognormale), moyenne μ (ou, à la place,
         le taux d'arrivée ν : μ = m ρ / ν) et un paramètre de dispersion selon la loi ; p_j entier ≥ 1 (arrondi) ;
         exponentielle : décalée, CV ≤ 1 ; lognormale : ln p ~ N(ln μ − s²/2, s²), s² = ln(1 + CV²), tout CV > 0 ;
       horizon d'arrivée H = Σ p_j / (m ρ), calculé APRÈS le tirage des durées : la charge est atteinte exactement ;
       arrivées : Poisson (N dates uniformes sur [0, H), r_j = ⌊·⌋) ou par rafales (B ≈ N / taille dates de rafale
         uniformes sur [0, H), chaque tâche rejoint une rafale au hasard, étalée de 0 à « étalement » instants) ;
       échéances d_j = r_j + round((1 + marge) p_j), marge uniforme sur [margeMin, margeMax] ; sans échéances
         (echeances = false) : d_j = LIM.d pour tous (aucune tâche en retard ; EDF se réduit à FIFO) ;
       poids : tous 1, entiers uniformes 1 … K, ou réels uniformes sur [1, K] (au centième) ;
       agents : parts de travail tirées dans une loi de Dirichlet de concentration κ (null : toutes égales ; κ petit :
         très inégales), et corrélation c ∈ [0, 1] entre agent et taille : les tâches sont rangées selon
         c · (rang de p_j) + (1 − c) · U_j, puis découpées en blocs consécutifs de travail proportionnel aux parts
         (c = 0 : même loi pour tous ; c = 1 : A a les plus courtes, le dernier agent les plus longues).
     Chaque étape tire dans son propre flux pseudo-aléatoire (graine, étape) : changer les poids ne change pas les
     durées. Les tâches sont rangées par r_j, puis ordre de tirage, ce qui fixe leurs indices (le départage des
     politiques) : l'agent n'y entre pas, si bien que changer κ ou c ne change que les agents des tâches, jamais
     leurs indices ni (r_j, p_j, d_j, w_j).
     ============================================================================= */
  const LOIS = ["constante", "uniforme", "exponentielle", "bimodale", "pareto", "lognormale"];
  const ARRIVEES = ["poisson", "rafales"];
  const POIDS = ["un", "entiers", "reels"];
  /** Familles prédéfinies : elles ne font que remplir ces réglages (pas n, m, N, ρ ni la graine) */
  const FAMILLES = {
    homogene: { loi: "uniforme", moyenne: 4, etendue: 0.5, arrivees: "poisson", margeMin: 0, margeMax: 2, poids: "un", concentration: null, correlation: 0 },
    base: { loi: "exponentielle", moyenne: 5, cv: 1, arrivees: "poisson", margeMin: 0, margeMax: 3, poids: "entiers", poidsMax: 3, concentration: 2, correlation: 0.5 },
    contrastee: { loi: "bimodale", moyenne: 5, partLongues: 0.2, rapport: 10, arrivees: "poisson", margeMin: 0, margeMax: 2, poids: "un", concentration: null, correlation: 1 },
    queue_lourde: { loi: "pareto", moyenne: 5, forme: 1.5, arrivees: "rafales", rafale: 8, etalement: 2, margeMin: 0, margeMax: 3, poids: "un", concentration: 1, correlation: 0 },
  };
  const NOMS_FAMILLES = Object.keys(FAMILLES);
  const GEN_DEF = {
    famille: "base", n: 3, m: 1, N: 60, charge: 0.9, reference: "moyenne", moyenne: 5, taux: 0.18,
    loi: "exponentielle", etendue: 0.5, cv: 1, partLongues: 0.2, rapport: 10, forme: 1.5, cvLog: 2,
    arrivees: "poisson", rafale: 8, etalement: 0, echeances: true, margeMin: 0, margeMax: 3, poids: "entiers", poidsMax: 3,
    concentration: 2, correlation: 0.5, graine: 1,
  };
  /** Les réglages d'une famille appliqués à g (les autres réglages gardés) */
  const appliqueFamille = (g, f) => ({ ...g, ...FAMILLES[f], famille: f });
  /** Famille dont g a exactement les réglages, sinon "personnalisee" */
  function familleDe(g) {
    for (const f of NOMS_FAMILLES) if (Object.entries(FAMILLES[f]).every(([k, v]) => g[k] === v)) return f;
    return "personnalisee";
  }
  /** Moyenne des durées : μ, ou m ρ / ν avec le taux d'arrivée */
  const moyenneDe = g => (g.reference === "taux" ? (g.m * g.charge) / g.taux : g.moyenne);
  /** Bornes des réglages numériques du générateur : [min, max, entier ?] (l'interface s'en sert pour ses messages) */
  const BORNES_GEN = {
    n: [1, LIM.agents, true], m: [1, LIM.machines, true], N: [1, LIM.taches, true], charge: [0.01, 10], moyenne: [1, 1e5], taux: [1e-6, 1e6],
    etendue: [0, 1], cv: [0, 1], partLongues: [0.001, 0.999], rapport: [1, 1000], forme: [1.01, 100], cvLog: [0.05, 10], rafale: [1, 1e6], etalement: [0, 1e6],
    margeMin: [0, 100], margeMax: [0, 100], poidsMax: [1, 1000], concentration: [0.05, 1000],
  };
  const borne = k => v => (BORNES_GEN[k][2] ? entier : reel)(v, BORNES_GEN[k][0], BORNES_GEN[k][1]);
  const CHAMPS_GEN = {
    famille: v => v === "personnalisee" || NOMS_FAMILLES.includes(v),
    n: borne("n"), m: borne("m"), N: borne("N"), charge: borne("charge"), reference: v => v === "moyenne" || v === "taux", moyenne: borne("moyenne"), taux: borne("taux"),
    loi: v => LOIS.includes(v), etendue: borne("etendue"), cv: borne("cv"), partLongues: borne("partLongues"), rapport: borne("rapport"), forme: borne("forme"),
    cvLog: borne("cvLog"), arrivees: v => ARRIVEES.includes(v), rafale: borne("rafale"), etalement: borne("etalement"), echeances: v => v === true || v === false,
    margeMin: borne("margeMin"), margeMax: borne("margeMax"), poids: v => POIDS.includes(v), poidsMax: borne("poidsMax"),
    concentration: v => v === null || borne("concentration")(v), correlation: v => reel(v, 0, 1), graine: v => Number.isInteger(v) && Math.abs(v) <= 1e9,
  };
  /**
   * Réglages du générateur vérifiés : { gen } ou { erreur, champ, valeur }. strict : un champ inconnu est une erreur ;
   * un champ absent prend la valeur par défaut (GEN_DEF).
   */
  function normGen(g0, strict = false) {
    if (!g0 || typeof g0 !== "object" || Array.isArray(g0)) return { erreur: "type", champ: "", valeur: g0 };
    if (strict) for (const k of Object.keys(g0)) if (!(k in CHAMPS_GEN)) return { erreur: "inconnu", champ: k, valeur: g0[k] };
    const g = {};
    for (const k of Object.keys(CHAMPS_GEN)) {
      const v = g0[k] === undefined ? GEN_DEF[k] : g0[k];
      if (!CHAMPS_GEN[k](v)) return { erreur: "valeur", champ: k, valeur: v };
      g[k] = v;
    }
    if (g.margeMin > g.margeMax) return { erreur: "marges", champ: "margeMax", valeur: g.margeMax };
    if (g.poids === "entiers" && !Number.isInteger(g.poidsMax)) return { erreur: "valeur", champ: "poidsMax", valeur: g.poidsMax };
    const mu = moyenneDe(g);
    if (!(mu >= 1 && mu <= 1e5)) return { erreur: "moyenne", champ: g.reference === "taux" ? "taux" : "moyenne", valeur: g.reference === "taux" ? g.taux : g.moyenne };
    return { gen: g };
  }
  /** Flux pseudo-aléatoire de l'étape k du générateur */
  const flux = (graine, k) => Mdl.mulberry(1000003 + 7919 * graine + 104729 * k);
  const normale = rnd => Math.sqrt(-2 * Math.log(rnd() || 1e-300)) * Math.cos(2 * Math.PI * rnd());
  /** log d'une variable Gamma(k, 1) (Marsaglia et Tsang ; k < 1 : Γ(k + 1) · U^{1/k}, en logarithme : pas de sous-dépassement) */
  function logGamma(k, rnd) {
    if (k < 1) return logGamma(k + 1, rnd) + Math.log(rnd() || 1e-300) / k;
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v;
      do { x = normale(rnd); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = rnd() || 1e-300;
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return Math.log(d * v);
    }
  }
  /** Bornes [a, b] des durées uniformes (entiers ≥ 1) */
  const bornesUniforme = (mu, e) => { const a = Math.max(1, Math.round(mu * (1 - e))); return [a, Math.max(a, Math.round(mu * (1 + e)))]; };
  /** Coefficient de variation de la loi des durées, avant l'arrondi à l'entier (Infinity : variance infinie) */
  function cvTheorique(g) {
    const mu = moyenneDe(g);
    switch (g.loi) {
      case "constante": return 0;
      case "uniforme": { const [a, b] = bornesUniforme(mu, g.etendue), k = b - a + 1; return Math.sqrt((k * k - 1) / 12) / ((a + b) / 2); }
      case "exponentielle": return g.cv;
      case "bimodale": { const p = g.partLongues, K = g.rapport; return (Math.sqrt(p * (1 - p)) * (K - 1)) / (1 - p + p * K); }
      case "lognormale": return g.cvLog;
      default: return g.forme > 2 ? 1 / Math.sqrt(g.forme * (g.forme - 2)) : Infinity;
    }
  }
  function tireDurees(g, rnd) {
    const N = g.N, mu = moyenneDe(g), P = new Int32Array(N), arr = x => Math.min(LIM.p, Math.max(1, Math.round(x)));
    if (g.loi === "constante") P.fill(arr(mu));
    else if (g.loi === "uniforme") { const [a, b] = bornesUniforme(mu, g.etendue); for (let j = 0; j < N; j++) P[j] = a + Math.floor(rnd() * (b - a + 1)); }
    else if (g.loi === "exponentielle") { const s = mu * (1 - g.cv), th = mu - s; for (let j = 0; j < N; j++) P[j] = arr(s - th * Math.log(1 - rnd())); }
    else if (g.loi === "bimodale") { const a = mu / (1 - g.partLongues + g.partLongues * g.rapport); for (let j = 0; j < N; j++) P[j] = arr(rnd() < g.partLongues ? g.rapport * a : a); }
    else if (g.loi === "lognormale") { const s2 = Math.log(1 + g.cvLog * g.cvLog), s = Math.sqrt(s2), m = Math.log(mu) - s2 / 2; for (let j = 0; j < N; j++) P[j] = arr(Math.exp(m + s * normale(rnd))); }
    else { const al = g.forme, xm = (mu * (al - 1)) / al; for (let j = 0; j < N; j++) P[j] = arr(xm / Math.pow(1 - rnd(), 1 / al)); }
    return P;
  }
  /** Parts de travail des agents : égales, ou tirées dans une loi de Dirichlet(κ, …, κ) */
  function tireParts(g, rnd) {
    const n = g.n;
    if (g.concentration === null || n === 1) return new Float64Array(n).fill(1 / n);
    const L = Array.from({ length: n }, () => logGamma(g.concentration, rnd)), mx = Math.max(...L), e = L.map(l => Math.exp(l - mx)), s = e.reduce((a, b) => a + b, 0);
    return Float64Array.from(e, x => x / s);
  }
  /** Instance générée (reproductible : mêmes réglages, même graine, même instance) */
  function generer(g0 = {}) {
    const ng = normGen({ ...GEN_DEF, ...g0 });
    if (ng.erreur) throw new Error(`générateur : ${ng.champ} = ${court(ng.valeur)} (${ng.erreur})`);
    const g = ng.gen, N = g.N, n = g.n, m = g.m;
    const P = tireDurees(g, flux(g.graine, 1));
    let S = 0; for (let j = 0; j < N; j++) S += P[j];
    const H = S / (m * g.charge), rmax = Math.ceil(H) - 1;
    // arrivées
    const rA = flux(g.graine, 2), R = new Int32Array(N);
    if (g.arrivees === "poisson") for (let j = 0; j < N; j++) R[j] = Math.min(rmax, Math.floor(H * rA()));
    else {
      const B = Math.max(1, Math.round(N / g.rafale)), tau = Float64Array.from({ length: B }, () => H * rA());
      for (let j = 0; j < N; j++) { const b = Math.floor(rA() * B); R[j] = Math.min(rmax, Math.floor(tau[b] + g.etalement * rA())); }
    }
    // agents : parts de travail, puis découpage des tâches rangées selon la corrélation
    const parts = tireParts(g, flux(g.graine, 3)), rK = flux(g.graine, 4), U = Float64Array.from({ length: N }, () => rK());
    const idx = Array.from({ length: N }, (_, j) => j), q = new Float64Array(N), c = g.correlation;
    idx.slice().sort((x, y) => P[x] - P[y] || U[x] - U[y] || x - y).forEach((j, k) => { q[j] = N > 1 ? k / (N - 1) : 0.5; });
    const cle = Float64Array.from(idx, j => c * q[j] + (1 - c) * U[j]);
    const Aj = new Int32Array(N);
    let cum = 0, i = 0, borne = parts[0];
    for (const j of idx.slice().sort((x, y) => cle[x] - cle[y] || x - y)) {
      const x = (cum + P[j] / 2) / S;
      while (i < n - 1 && x >= borne) borne += parts[++i];
      Aj[j] = i; cum += P[j];
    }
    // échéances et poids
    const rM = flux(g.graine, 5), rW = flux(g.graine, 6), L = [];
    for (let j = 0; j < N; j++) {
      const marge = g.margeMin + (g.margeMax - g.margeMin) * rM();
      const w = g.poids === "un" ? 1 : g.poids === "entiers" ? 1 + Math.floor(rW() * g.poidsMax) : Math.round(100 * (1 + (g.poidsMax - 1) * rW())) / 100;
      L.push({ a: Aj[j], r: R[j], p: P[j], d: g.echeances ? R[j] + Math.round((1 + marge) * P[j]) : LIM.d, w, k: j });
    }
    L.sort((x, y) => x.r - y.r || x.k - y.k);                 // indices : r, puis ordre de tirage (jamais l'agent)
    return { m, n, ids: Array.from({ length: n }, (_, i) => idDefaut(i)), agents: agentsDefaut(n),
      taches: L.map(({ a, r, p, d, w }, j) => ({ id: j, a, r, p, d, w })), horizon: H, graine: g.graine, gen: g };
  }

  /* =============================================================================
     4. Données typées d'une instance (partagées par les deux moteurs ; gardées pour chaque objet instance)
     ============================================================================= */
  const CACHE = new WeakMap();
  function preparer(inst) {
    let Q = CACHE.get(inst);
    if (Q && Q.taches === inst.taches && Q.N === inst.taches.length && Q.m === machinesDe(inst) && Q.Kref === inst.agents) return Q;
    const L = inst.taches, K = constantes(inst);
    Q = { taches: L, Kref: inst.agents, N: L.length, n: inst.n, m: machinesDe(inst),
      A: Int32Array.from(L, t => t.a), R: Int32Array.from(L, t => t.r), P: Int32Array.from(L, t => t.p), Dd: Int32Array.from(L, t => t.d), W: Float64Array.from(L, t => t.w),
      lamC: Float64Array.from(K, x => x.lam), sigC: Float64Array.from(K, x => x.sig), u0: Float64Array.from(K, x => x.u0), phi: Float64Array.from(K, x => x.phi ?? 1) };
    Q.ordreR = Int32Array.from(L.keys()).sort((x, y) => Q.R[x] - Q.R[y] || x - y);   // ordre d'arrivée
    CACHE.set(inst, Q);
    return Q;
  }

  /* =============================================================================
     5. Moteur de référence, instant par instant (m machines)
     ============================================================================= */
  /** a vaut mieux que b ? scores comparés à 10⁻¹² près en valeur relative, puis plus petit r, puis plus petit indice */
  function mieux(sa, sb, ja, jb, R) {
    if (sa !== sb && Math.abs(sa - sb) > TOL * Math.max(Math.abs(sa), Math.abs(sb))) return sa > sb;
    return R[ja] < R[jb] || (R[ja] === R[jb] && ja < jb);
  }
  /**
   * Les m machines de l'instance, instant par instant, et l'état u du mode. debut() rend disponibles les tâches
   * arrivées en t et calcule λ_i(t) ; demarre(j, k) met la tâche j sur la machine libre k ; fin() traite l'instant t
   * (k_i(t), σ_i(t), fins de tâches, u_i(t+1)) et passe à t + 1. Trajectoires (n valeurs par instant) : U (t = 0 … T),
   * LAM, SIG et KT = k_i(t) (t = 0 … T − 1) ; occT : tâche de chaque machine (m valeurs par instant, −1 : libre).
   */
  class Machine {
    /**
     * mode : nom ou réglage (regle()). opts.garde = false : pas de trajectoires (grandes instances) ; on tient seulement,
     * par agent, Σ_t u_i(t), max_t u_i(t), ‖u_i‖_p (opts.p > 0) et Σ_t λ_i(t), dans le même ordre (mêmes aires).
     */
    constructor(inst, mode = "constant", opts = {}) {
      const Q = preparer(inst), G = regle(mode, inst);
      this.inst = inst; this.n = inst.n; this.m = Q.m; this.N = Q.N;
      this.regle = G; this.mode = G.mode; this.delta = G.delta; this.gamma = G.gamma;
      this.tache = PAR_TACHE.includes(G.mode); this.tard = G.mode === "partdue" || G.mode === "bouchons";
      this.garde = opts.garde !== false; this.p = opts.p > 0 ? opts.p : 0;
      this.lamC = Q.lamC; this.sigC = Q.sigC; this.u0 = Q.u0; this.phi = Q.phi;
      this.A = Q.A; this.R = Q.R; this.P = Q.P; this.Dd = Q.Dd; this.W = Q.W; this.ordreR = Q.ordreR;
      this.reset();
    }
    reset() {
      const n = this.n, N = this.N;
      this.t = 0; this.ptr = 0; this.nFini = 0; this.clos = false;
      this.rem = Int32Array.from(this.P); this.C = new Int32Array(N).fill(-1); this.S = new Int32Array(N).fill(-1); this.Mj = new Int32Array(N).fill(-1);
      this.occ = new Int32Array(this.m).fill(-1);
      this.dispo = [];                                   // tâches arrivées, pas encore commencées (ordre d'arrivée)
      this.s = []; this.job = []; this.occT = []; this.KT = [];
      this.actif = Array.from({ length: n }, () => []);  // J_i(t) : tâches de i arrivées et pas finies
      this.c = this.tache ? new Float64Array(N) : null;  // contributions c_j (modes par tâche, mémoire δ_i < 1)
      this.u = this.mode === "constant" ? Float64Array.from(this.u0) : new Float64Array(n);
      this.lam = new Float64Array(n); this.sig = new Float64Array(n); this.lamCum = new Float64Array(n);
      this.kc = new Int32Array(n); this.rel = new Float64Array(n); this.att = new Uint8Array(n);
      this.U = this.garde ? Array.from(this.u) : null; this.LAM = []; this.SIG = [];
      if (!this.garde) { this.aire = new Float64Array(n); this.umax = new Float64Array(n); this.lpM = new Float64Array(n); this.lpS = new Float64Array(n); this.lamSum = new Float64Array(n); }
      return this;
    }
    /** c_j(t), contribution de la tâche j en t (âge a = t − r_j ≥ 0) : la formule du mode */
    contrib(j, t) {
      const a = t - this.R[j];
      switch (this.mode) {
        case "age": return this.W[j] * a;
        case "puissance": return this.W[j] * (a > 0 ? Math.pow(a, this.gamma) : 0);
        case "etirement": return a / this.P[j];
        default: { const x = t - this.Dd[j]; return x > 0 ? this.W[j] * x : 0; }     // échéance
      }
    }
    /** Δ_j(t) = c_j(t+1) − c_j(t) de la formule : la part de j dans λ_i(t) */
    hausse(j, t) {
      switch (this.mode) {
        case "age": return this.W[j];
        case "puissance": { const a = t - this.R[j], g = this.gamma; return this.W[j] * (Math.pow(a + 1, g) - (a > 0 ? Math.pow(a, g) : 0)); }
        case "etirement": return 1 / this.P[j];
        default: return t >= this.Dd[j] ? this.W[j] : 0;
      }
    }
    /** Sans trajectoire : u_i(t) compté dans l'aire, le max et ‖u_i‖_p (échelle du max courant, sans dépassement) */
    note(i, v) {
      this.aire[i] += v; if (v > this.umax[i]) this.umax[i] = v;
      if (this.p > 0 && v > 0) {
        const M = this.lpM[i];
        if (v > M) { this.lpS[i] = this.lpS[i] * Math.pow(M / v, this.p) + 1; this.lpM[i] = v; } else this.lpS[i] += Math.pow(v / M, this.p);
      }
    }
    debut() {
      const t = this.t, R = this.R, O = this.ordreR, n = this.n, lam = this.lam, mode = this.mode;
      if (mode === "travail") lam.fill(0);
      while (this.ptr < this.N && R[O[this.ptr]] <= t) {
        const j = O[this.ptr++], a = this.A[j];
        this.dispo.push(j); this.actif[a].push(j);
        if (mode === "travail") lam[a] += this.P[j];                    // λ_i(t) = Σ_{r_j = t} p_j
        else if (this.tache) { const c0 = this.c[j] = this.contrib(j, t); if (c0 > 0) this.saut(a, c0); }   // échéance dépassée à l'arrivée
      }
      if (mode === "constant") lam.set(this.lamC);
      else if (this.tache) for (let i = 0; i < n; i++) { let s = 0; for (const j of this.actif[i]) s += this.hausse(j, t); lam[i] = s; }   // Σ Δ_j sur J_i(t)
      if (!this.tard) for (let i = 0; i < n; i++) this.lamCum[i] += lam[i];
    }
    /** Arrivée en t d'une tâche déjà en retard (échéance, d_j < r_j) : u_i(t) monte de c_j⁰, compté dans λ_i(t − 1) */
    saut(i, c0) {
      const t = this.t, n = this.n;
      this.u[i] += c0;
      if (this.garde) { this.U[t * n + i] = this.u[i]; if (t > 0) this.LAM[(t - 1) * n + i] += c0; }
      else if (t > 0) this.lamSum[i] += c0;
      if (t > 0) this.lamCum[i] += c0;
    }
    /** λ̄_i(t) : moyenne de λ_i sur les instants 0 … t (après debut()) ; part due, bouchons : sur 0 … t − 1 */
    lamMoy(i) { return this.tard ? this.lamCum[i] / Math.max(1, this.t) : this.lamCum[i] / (this.t + 1); }
    /** La tâche j commence en t sur la machine k (j disponible, k libre) */
    demarre(j, k = 0) {
      const q = this.dispo.indexOf(j);
      if (q < 0) throw new Error("tâche non disponible");
      if (this.occ[k] >= 0) throw new Error("machine occupée");
      this.dispo.splice(q, 1); this.S[j] = this.t; this.Mj[j] = k; this.occ[k] = j;
    }
    /** λ_i(t) des modes part due et bouchons, après les décisions de t (o : machines occupées) */
    lamRelatif() {
      const n = this.n, kc = this.kc, lam = this.lam;
      let o = 0; for (let i = 0; i < n; i++) o += kc[i];
      if (this.mode === "bouchons") {
        const att = this.att.fill(0);
        for (const j of this.dispo) att[this.A[j]] = 1;                 // une tâche disponible, pas commencée
        for (let i = 0; i < n; i++) lam[i] = att[i] && o - kc[i] > 0 ? 1 : 0;
      } else {
        let F = 0; for (let i = 0; i < n; i++) if (this.actif[i].length) F += this.phi[i];
        for (let i = 0; i < n; i++) lam[i] = this.actif[i].length ? (o * this.phi[i]) / F : 0;
      }
      for (let i = 0; i < n; i++) this.lamCum[i] += lam[i];
    }
    fin() {
      const t = this.t, n = this.n, m = this.m, mode = this.mode, u = this.u, lam = this.lam, sig = this.sig, kc = this.kc, occ = this.occ, A = this.A, del = this.delta;
      if (!this.garde) for (let i = 0; i < n; i++) this.note(i, u[i]);   // u_i(t), arrivées de t comprises
      kc.fill(0);
      for (let k = 0; k < m; k++) if (occ[k] >= 0) kc[A[occ[k]]]++;
      if (this.garde) {
        if (m === 1) { const j = occ[0]; this.s.push(j >= 0 ? A[j] : -1); this.job.push(j); }
        for (let k = 0; k < m; k++) this.occT.push(occ[k]);
        for (let i = 0; i < n; i++) this.KT.push(kc[i]);
      }
      if (this.tard) this.lamRelatif();
      if (mode === "constant") sig.set(this.sigC); else sig.fill(0);
      if (!this.tache && mode !== "constant") for (let i = 0; i < n; i++) if (kc[i] > 0) sig[i] = 1;
      // modes par tâche avec mémoire : c_j(t+1) = δ_i c_j(t) + Δ_j(t), sur J_i(t)
      if (this.tache) for (let i = 0; i < n; i++) { const d = del[i]; if (d !== 1) for (const q of this.actif[i]) this.c[q] = d * this.c[q] + this.hausse(q, t); }
      const rel = this.rel;
      if (this.tache) rel.fill(0);
      for (let k = 0; k < m; k++) {
        const j = occ[k];
        if (j < 0 || --this.rem[j] !== 0) continue;
        const a = A[j], L = this.actif[a];
        this.C[j] = t + 1; this.nFini++; occ[k] = -1;
        L.splice(L.indexOf(j), 1);
        if (this.tache) rel[a] += del[a] !== 1 ? this.c[j] : this.contrib(j, t + 1);   // on retire exactement c_j(t+1)
      }
      if (this.tache) for (let i = 0; i < n; i++) if (kc[i] > 0) sig[i] = rel[i] / kc[i];
      for (let i = 0; i < n; i++) {
        let v;
        if (mode === "constant") { v = del[i] * u[i] + lam[i] - kc[i] * sig[i]; if (kc[i] > 0 && v < 0) v = 0; }
        else if (this.tache) {
          v = 0;
          if (del[i] !== 1) for (const q of this.actif[i]) v += this.c[q];
          else for (const q of this.actif[i]) v += this.contrib(q, t + 1);                 // formule directe
        } else if (mode === "travail" && del[i] === 1) { v = 0; for (const q of this.actif[i]) v += this.rem[q]; }   // arrivées avant t + 1, pas finies
        else { v = del[i] * u[i] + lam[i] - kc[i]; if (v < 0) v = 0; }                      // travail (δ < 1), part due, bouchons
        u[i] = v;
      }
      if (this.garde) for (let i = 0; i < n; i++) { this.LAM.push(lam[i]); this.SIG.push(sig[i]); this.U.push(u[i]); }
      else for (let i = 0; i < n; i++) this.lamSum[i] += lam[i];
      this.t = t + 1;
    }
    /** Fin de la machine : sans trajectoire, u_i(T) compté */
    clore() { if (!this.clos && !this.garde) for (let i = 0; i < this.n; i++) this.note(i, this.u[i]); this.clos = true; }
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
    const sc = scoreur(pol, spec, M.A, R, P, M.W, M.Dd, i => M.u[i], i => M.lamMoy(i));
    let best = D[0], sb = sc(best, t);
    for (let k = 1; k < D.length; k++) { const j = D[k], s = sc(j, t); if (mieux(s, sb, j, best, R)) { best = j; sb = s; } }
    return best;
  }
  /** Score de la tâche j à l'instant t (u(i), lamMoy(i) : état et λ̄ de l'agent i à cet instant) */
  function scoreur(pol, spec, A, R, P, W, Dd, u, lamMoy) {
    switch (pol) {
      case "fifo": return j => -R[j];
      case "spt": return j => -P[j];
      case "lpt": return j => P[j];
      case "wspt": return j => W[j] / P[j];
      case "edf": return j => -Dd[j];
      case "hrrn": return (j, t) => (t - R[j] + P[j]) / P[j];
      case "maxetat": return spec.norm === "ulam" ? j => { const i = A[j], l = lamMoy(i); return l > 0 ? u(i) / l : u(i) > 0 ? Infinity : 0; } : j => u(A[j]);
      case "h_spt": { const a = spec.alpha || 0; return j => Math.pow(1 + u(A[j]), a) / P[j]; }
      case "h_wspt": { const a = spec.alpha || 0; return j => Math.pow(1 + u(A[j]), a) * W[j] / P[j]; }
      case "h_edf": { const b = spec.beta || 0; return j => -Dd[j] + b * u(A[j]); }
      default: throw new Error("politique inconnue : " + pol);
    }
  }

  /**
   * Résultat d'une machine arrivée au bout : T = C_max, et les trajectoires en tableaux typés ; sans trajectoire
   * (garde = false) : etat = { aires, umax, lp, p } (lu par critEtat) et lamSum (Σ_t λ_i(t), pour les notions).
   */
  function resultat(M, ordre) {
    const R = { T: M.t, n: M.n, m: M.m, mode: M.mode, regle: M.regle, C: M.C, S: M.S, Mj: M.Mj, ordre };
    if (!M.garde) {
      M.clore();
      R.etat = { aires: Float64Array.from(M.aire), umax: Float64Array.from(M.umax), lp: Float64Array.from(M.lpM, (x, i) => (x > 0 ? x * Math.pow(M.lpS[i], 1 / M.p) : 0)), p: M.p };
      R.lamSum = Float64Array.from(M.lamSum);
      return R;
    }
    return Object.assign(R, { s: M.m === 1 ? Int16Array.from(M.s) : null, job: M.m === 1 ? Int32Array.from(M.job) : null,
      occ: Int32Array.from(M.occT), K: Uint16Array.from(M.KT),
      u: Float64Array.from(M.U), lam: Float64Array.from(M.LAM), sig: Float64Array.from(M.SIG) });
  }
  /**
   * Ordonnancement de l'instance par la politique spec = { pol, alpha, beta, norm: "u" | "ulam", graineAlea }, l'état
   * suivant le mode, instant par instant : { T = C_max, C, S, Mj (machine de chaque tâche), ordre (tâches par date de
   * début, puis machine), s et job (m = 1 : agent servi et tâche traitée par instant, −1 : personne), occ[t·m + k]
   * (tâche de la machine k en t), K[t·n + i] = k_i(t), u[t·n + i] (t ≤ T), lam[t·n + i] et sig[t·n + i] (t < T) }.
   * mode : nom ou réglage (regle()) ; opts : { garde, p } (voir Machine).
   */
  function ordonnancer(inst, spec, mode = "constant", opts = {}) {
    const M = new Machine(inst, mode, opts), ctx = { dernier: -1, rng: Mdl.mulberry(9001 + 7919 * (spec.graineAlea || 1)) }, ordre = [];
    while (M.nFini < M.N) {
      M.debut();
      for (let k = 0; k < M.m; k++) if (M.occ[k] < 0 && M.dispo.length) { const j = choisir(M, spec, ctx); M.demarre(j, k); ordre.push(j); }
      M.fin();
    }
    return resultat(M, ordre);
  }
  /**
   * Trajectoire d'un ordonnancement donné par ses dates de fin C (chaque tâche j occupe [C_j − p_j, C_j)) et, si m > 1,
   * ses machines Mj (sinon : chaque tâche, par date de début, sur la machine libre de plus petit numéro), dans le mode
   * choisi : même résultat qu'ordonnancer. M : une Machine de la même instance et du même mode, réutilisée (facultatif).
   */
  function rejouer(inst, C, mode = "constant", M = null, Mj = null, opts = {}) {
    M = M ? M.reset() : new Machine(inst, mode, opts);
    const N = M.N, m = M.m, T = maxDe(C), S = Int32Array.from(C, (c, j) => c - M.P[j]);
    const ordre = Array.from(C.keys()).sort((x, y) => S[x] - S[y] || (Mj ? Mj[x] - Mj[y] : 0) || x - y);
    let mach = Mj;
    if (!mach) {
      mach = new Int32Array(N); const libre = new Float64Array(m);
      for (const j of ordre) { let k = 0; while (k < m && libre[k] > S[j]) k++; if (k === m) throw new Error("plus de " + m + " tâches à la fois"); mach[j] = k; libre[k] = C[j]; }
    }
    let q = 0;
    for (let t = 0; t < T; t++) {
      M.debut();
      while (q < N && S[ordre[q]] === t) { const j = ordre[q++]; M.demarre(j, mach[j]); }
      M.fin();
    }
    return resultat(M, ordre);
  }

  /* =============================================================================
     6. Moteur par événements
     ============================================================================= */
  /** Tas binaire de tâches, pour les politiques à score fixe (SPT, LPT, WSPT, EDF) : même ordre que mieux() */
  class Tas {
    constructor(sc, R) { this.h = []; this.sc = sc; this.R = R; }
    get size() { return this.h.length; }
    avant(a, b) { return mieux(this.sc[a], this.sc[b], a, b, this.R); }
    add(j) {
      const h = this.h; let k = h.length; h.push(j);
      while (k > 0) { const p = (k - 1) >> 1; if (!this.avant(h[k], h[p])) break; [h[k], h[p]] = [h[p], h[k]]; k = p; }
    }
    pop() {
      const h = this.h, top = h[0], last = h.pop();
      if (h.length) {
        h[0] = last; let k = 0;
        for (;;) {
          const a = 2 * k + 1, b = a + 1; let m = k;
          if (a < h.length && this.avant(h[a], h[m])) m = a;
          if (b < h.length && this.avant(h[b], h[m])) m = b;
          if (m === k) break;
          [h[k], h[m]] = [h[m], h[k]]; k = m;
        }
      }
      return top;
    }
  }
  /**
   * Simulation par événements : mêmes décisions que le moteur de référence (mêmes règles, mêmes départages), mais on
   * ne s'arrête qu'aux instants où quelque chose change (arrivée, début ou fin d'une tâche ; travail restant : aussi
   * r_j + 1). Entre deux événements d'un agent, u_i(t) = max(0, U0 + (t − t0) · pente) :
   *   constant  pente = λ_i − k σ_i ;   âge pondéré  pente = Σ w_j des tâches en attente ;   travail  pente = −k.
   * Âge pondéré : aux points de rupture et aux décisions, u_i(t) est recalculé par la formule directe
   * Σ w_j (t − r_j), dans le même ordre que le moteur de référence (mêmes valeurs, bit à bit, aux instants de décision :
   * un état nul reste exactement nul, sans résidu d'arrondi qui fausserait les égalités) ; entre deux, forme affine.
   * Modes sans moteur par événements (part due, bouchons, puissance, étirement, échéance) ou avec mémoire : le résultat
   * d'ordonnancer() (opts.garde, opts.p : voir Machine).
   * Renvoie { evt: true, T, n, m, mode, C, S, Mj, ordre, traj } ; traj, par agent i, les morceaux
   * off[i] … off[i+1] − 1 : début t, valeur u, pente sl, k (machines au service de i), lam (λ du morceau : constant
   * λ_i ; âge Σ w_j ; travail λ_i(t0), l'apport de l'instant t0 seulement), rel (âge : soulagement total à l'instant qui
   * précède le morceau suivant). Le dernier morceau de chaque agent commence en T (u_i(T)).
   * opts.progres(fait) : appelé de temps en temps avec le nombre de tâches terminées.
   */
  function simuler(inst, spec, mode = "constant", opts = {}) {
    const G = regle(mode, inst);
    if (!parEvenements(G)) { const Rd = ordonnancer(inst, spec, G, opts); if (opts.progres) opts.progres(Rd.C.length); return Rd; }
    const Q = preparer(inst), N = Q.N, n = Q.n, m = Q.m, A = Q.A, R = Q.R, P = Q.P, W = Q.W, O = Q.ordreR;
    mode = G.mode;
    const cst = mode === "constant", age = mode === "age", trv = mode === "travail", pol = spec.pol;
    const C = new Int32Array(N).fill(-1), S = new Int32Array(N).fill(-1), Mj = new Int32Array(N).fill(-1), ordre = new Int32Array(N);
    // tâches disponibles
    let tas = null, liste = null, files = null, tetes = null;
    if (pol === "spt" || pol === "lpt" || pol === "wspt" || pol === "edf") {
      const sc = new Float64Array(N), f = scoreur(pol, spec, A, R, P, W, Q.Dd);
      for (let j = 0; j < N; j++) sc[j] = f(j);
      tas = new Tas(sc, R);
    } else if (pol === "rr") { files = Array.from({ length: n }, () => []); tetes = new Int32Array(n); }
    else liste = [];
    let nDispo = 0, dernier = -1;
    const rng = Mdl.mulberry(9001 + 7919 * (spec.graineAlea || 1));
    // morceau ouvert de chaque agent, et morceaux fermés
    const t0 = new Float64Array(n), U0 = new Float64Array(n), SL = new Float64Array(n), Kc = new Int32Array(n), Aw = new Float64Array(n), LAM0 = new Float64Array(n);
    const LC = new Float64Array(n), stamp = new Float64Array(n).fill(-1);
    const dK = new Int32Array(n), dLam = new Float64Array(n), rel = new Float64Array(n);
    const att = age ? Array.from({ length: n }, () => []) : null;    // âge : tâches de i en attente, dans l'ordre d'arrivée
    const direct = (i, t) => { let v = 0; for (const q of att[i]) v += W[q] * (t - R[q]); return v; };
    const sommeW = i => { let s = 0; for (const q of att[i]) s += W[q]; return s; };
    const bt = Array.from({ length: n }, () => []), bu = Array.from({ length: n }, () => []), bs = Array.from({ length: n }, () => []);
    const bk = Array.from({ length: n }, () => []), bl = Array.from({ length: n }, () => []), br = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) { U0[i] = cst ? Q.u0[i] : 0; SL[i] = cst ? Q.lamC[i] : 0; }
    const lamSeg = i => (cst ? Q.lamC[i] : age ? Aw[i] : LAM0[i]);
    const pente = i => (cst ? Q.lamC[i] - Kc[i] * Q.sigC[i] : age ? Aw[i] : -Kc[i]);
    const valeur = (i, t) => { const v = U0[i] + (t - t0[i]) * SL[i]; return v > 0 ? v : 0; };
    /** Ferme en t le morceau ouvert de i (avec le soulagement r de l'instant t − 1) et en ouvre un, mêmes paramètres */
    const ferme = (i, t, r) => {
      if (t === t0[i]) return;                          // morceau vide (t = 0) : rien à fermer
      let v;
      if (trv) v = U0[i] + LAM0[i] - (t - t0[i]) * Kc[i];
      else if (age) v = direct(i, t);
      else { v = U0[i] + (t - t0[i]) * SL[i]; if (v < 0) v = 0; }
      bt[i].push(t0[i]); bu[i].push(U0[i]); bs[i].push(SL[i]); bk[i].push(Kc[i]); bl[i].push(lamSeg(i)); br[i].push(r);
      LC[i] += trv ? LAM0[i] : (t - t0[i]) * lamSeg(i);
      t0[i] = t; U0[i] = v; LAM0[i] = 0;
    };
    const touches = [];
    const touche = (i, t) => { if (stamp[i] !== t) { stamp[i] = t; touches.push(i); } };
    // décisions : état u_i(t) et λ̄_i(t), calculés une fois par instant
    const uNow = new Float64Array(n), lmNow = new Float64Array(n);
    let tEtat = -1;
    const etat = t => {
      if (tEtat === t) return;
      tEtat = t;
      for (let i = 0; i < n; i++) { uNow[i] = stamp[i] === t ? U0[i] : age ? direct(i, t) : valeur(i, t); lmNow[i] = (LC[i] + (trv ? LAM0[i] : (t - t0[i] + 1) * lamSeg(i))) / (t + 1); }
    };
    const scoreDyn = pol === "hrrn" || pol === "maxetat" || HYBRIDES.includes(pol) ? scoreur(pol, spec, A, R, P, W, Q.Dd, i => uNow[i], i => lmNow[i]) : null;
    const choisirE = t => {
      if (tas) return tas.pop();
      if (files) {
        for (let d = 1; d <= n; d++) {
          const i = (((dernier + d) % n) + n) % n;
          if (tetes[i] < files[i].length) { dernier = i; return files[i][tetes[i]++]; }
        }
        return -1;
      }
      if (pol === "fifo") return liste.shift();
      if (pol === "alea") return liste.splice(Math.floor(rng() * liste.length), 1)[0];
      if (pol !== "hrrn") etat(t);
      let kb = 0, best = liste[0], sb = scoreDyn(best, t);
      for (let k = 1; k < liste.length; k++) { const j = liste[k], s = scoreDyn(j, t); if (mieux(s, sb, j, best, R)) { best = j; sb = s; kb = k; } }
      liste.splice(kb, 1);
      return best;
    };
    const occ = new Int32Array(m).fill(-1), Cm = new Float64Array(m).fill(Infinity);
    let ptr = 0, nFini = 0, t = 0, nOrdre = 0, imp = [], prochainProgres = 1024;
    for (;;) {
      touches.length = 0;
      // 1. fins de tâches en t
      for (let k = 0; k < m; k++) if (Cm[k] === t) {
        const j = occ[k], a = A[j];
        occ[k] = -1; Cm[k] = Infinity; C[j] = t; nFini++;
        dK[a]--;
        if (age) { rel[a] += W[j] * (t - R[j]); const L = att[a]; L.splice(L.indexOf(j), 1); }
        touche(a, t);
      }
      // 2. arrivées en t
      while (ptr < N && R[O[ptr]] <= t) {
        const j = O[ptr++], a = A[j];
        if (tas) tas.add(j); else if (files) files[a].push(j); else liste.push(j);
        nDispo++;
        if (age) att[a].push(j);
        if (trv) dLam[a] += P[j];
        if (!cst) touche(a, t);
      }
      // 3. travail restant : fin de l'apport de l'instant t − 1
      for (const i of imp) touche(i, t);
      imp = [];
      // 4. les agents touchés : on ferme leur morceau en t et on en ouvre un avec les nouveaux paramètres
      for (const i of touches) {
        ferme(i, t, rel[i]);
        Kc[i] += dK[i];
        if (age) Aw[i] = sommeW(i);                          // λ_i(t) : Σ w_j en attente, comme la référence
        if (trv) { LAM0[i] = dLam[i]; if (dLam[i] > 0) imp.push(i); }
        SL[i] = pente(i);
        dK[i] = 0; dLam[i] = 0; rel[i] = 0;
      }
      if (nFini === N) break;
      // 5. décisions : chaque machine libre, dans l'ordre, prend la tâche prioritaire
      for (let k = 0; k < m && nDispo > 0; k++) {
        if (occ[k] >= 0) continue;
        const j = choisirE(t), a = A[j];
        nDispo--; occ[k] = j; Cm[k] = t + P[j]; S[j] = t; Mj[j] = k; ordre[nOrdre++] = j;
        if (stamp[a] !== t) { stamp[a] = t; ferme(a, t, 0); }
        Kc[a]++; SL[a] = pente(a);
      }
      // 6. prochain événement
      let nt = ptr < N ? R[O[ptr]] : Infinity;
      for (let k = 0; k < m; k++) if (Cm[k] < nt) nt = Cm[k];
      if (imp.length && t + 1 < nt) nt = t + 1;
      if (nt === Infinity) throw new Error("simulation bloquée");
      t = nt;
      if (opts.progres && nFini >= prochainProgres) { opts.progres(nFini); prochainProgres = nFini + 1024; }
    }
    const T = t;
    for (let i = 0; i < n; i++) if (stamp[i] !== T) ferme(i, T, 0);
    for (let i = 0; i < n; i++) { bt[i].push(T); bu[i].push(U0[i]); bs[i].push(0); bk[i].push(0); bl[i].push(0); br[i].push(0); }
    // morceaux de tous les agents, à la suite
    const off = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) off[i + 1] = off[i] + bt[i].length;
    const tot = off[n], traj = { off, t: new Float64Array(tot), u: new Float64Array(tot), sl: new Float64Array(tot), k: new Uint16Array(tot), lam: new Float64Array(tot), rel: new Float64Array(tot) };
    for (let i = 0; i < n; i++) {
      const o = off[i];
      traj.t.set(bt[i], o); traj.u.set(bu[i], o); traj.sl.set(bs[i], o); traj.k.set(bk[i], o); traj.lam.set(bl[i], o); traj.rel.set(br[i], o);
    }
    if (opts.progres) opts.progres(N);
    return { evt: true, T, n, m, mode, regle: G, C, S, Mj, ordre, traj, sigC: Float64Array.from(Q.sigC), lamC: Float64Array.from(Q.lamC) };
  }

  /* ---------- Lecture d'une trajectoire compacte ---------- */
  /** Morceau de l'agent i qui contient t (recherche dichotomique ; cur : dernier morceau trouvé, pour les lectures en ordre) */
  function morceau(tr, i, t, cur = -1) {
    const a = tr.off[i], b = tr.off[i + 1] - 1, Tt = tr.t;
    if (cur >= a && cur <= b && Tt[cur] <= t && (cur === b || Tt[cur + 1] > t)) return cur;
    if (cur >= a && cur < b && Tt[cur + 1] <= t && (cur + 1 === b || Tt[cur + 2] > t)) return cur + 1;
    let lo = a, hi = b;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (Tt[mid] <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }
  const valeurMorceau = (tr, k, t) => { const v = tr.u[k] + (t - tr.t[k]) * tr.sl[k]; return v > 0 ? v : 0; };
  /** u_i(t), 0 ≤ t ≤ T, d'un résultat (dense ou compact) */
  function valeurU(R, i, t) {
    if (!R.traj) return R.u[t * R.n + i];
    return valeurMorceau(R.traj, morceau(R.traj, i, t), t);
  }
  /** Lecteur séquentiel de u_i (rapide quand t croît) : f(t) */
  function lecteurU(R, i) {
    if (!R.traj) return t => R.u[t * R.n + i];
    let cur = -1;
    return t => { cur = morceau(R.traj, i, t, cur); return valeurMorceau(R.traj, cur, t); };
  }
  /** λ_i(t), σ_i(t) et k_i(t), 0 ≤ t < T, d'un résultat (dense ou compact) : { lam, sig, k } */
  function lamSigK(R, i, t) {
    if (!R.traj) return { lam: R.lam[t * R.n + i], sig: R.sig[t * R.n + i], k: R.K[t * R.n + i] };
    const tr = R.traj, q = morceau(tr, i, t), k = tr.k[q];
    if (R.mode === "constant") return { lam: R.lamC[i], sig: R.sigC[i], k };
    if (R.mode === "travail") return { lam: t === tr.t[q] ? tr.lam[q] : 0, sig: k > 0 ? 1 : 0, k };
    const fin = t === tr.t[q + 1] - 1;
    return { lam: tr.lam[q], sig: fin && k > 0 ? tr.rel[q] / k : 0, k };
  }
  /** Agent servi à chaque instant t < T (une machine) ; −1 : personne */
  function servis(R, inst) {
    if (R.s) return R.s;
    if (R.m !== 1) throw new Error("plusieurs machines : pas un seul agent servi par instant");
    const s = new Int16Array(R.T).fill(-1), A = preparer(inst).A;
    for (let j = 0; j < R.C.length; j++) for (let t = R.S[j]; t < R.C[j]; t++) s[t] = A[j];
    return s;
  }

  /* =============================================================================
     7. Critères
     ============================================================================= */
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
  /** Borne inférieure de C_max : max(Σ p_j / m, max_j (r_j + p_j)) */
  function borneCmax(inst) { let S = 0, b = 0; for (const x of inst.taches) { S += x.p; if (x.r + x.p > b) b = x.r + x.p; } return Math.max(S / machinesDe(inst), b); }
  /** (Σ_k x_k^p)^{1/p}, calculé à l'échelle du plus grand x (pas de dépassement pour un grand p) */
  function normeP(xs, p) {
    let m = 0; for (const x of xs) if (x > m) m = x;
    if (m === 0) return 0;
    let s = 0; for (const x of xs) s += Math.pow(x / m, p);
    return m * Math.pow(s, 1 / p);
  }
  /** Σ_{s=0}^{L−1} max(0, u + s · sl) en forme close */
  function sommeMorceau(u, sl, L) {
    if (L <= 0) return 0;
    if (sl >= 0) return L * u + sl * ((L * (L - 1)) / 2);
    const q = Math.min(L, Math.floor(u / -sl) + 1);
    return q * u + sl * ((q * (q - 1)) / 2);
  }
  /**
   * Critères lus sur la trajectoire u, agent par agent, sur t = 0 … T : aires Σ_t u_i(t), max_t u_i(t), et, si p > 0,
   * ‖u_i‖_p. Trajectoire dense : instant par instant (comme avant) ; compacte : sommes et maximums en forme close
   * par morceau, la norme ℓp instant par instant (dans le même ordre).
   */
  function critEtat(R, p) {
    if (!R.u && !R.traj) {
      if (!R.etat || (p > 0 && R.etat.p !== p)) throw new Error("trajectoire non gardée");
      return R.etat;
    }
    const n = R.n, T = R.T, aires = new Float64Array(n), umax = new Float64Array(n), lp = new Float64Array(n);
    if (!R.traj) {
      const col = Array.from({ length: n }, () => new Float64Array(T + 1));
      for (let t = 0; t <= T; t++) for (let i = 0; i < n; i++) { const v = R.u[t * n + i]; aires[i] += v; col[i][t] = v; if (v > umax[i]) umax[i] = v; }
      if (p > 0) for (let i = 0; i < n; i++) lp[i] = normeP(col[i], p);
      return { aires, umax, lp };
    }
    const tr = R.traj;
    for (let i = 0; i < n; i++) {
      const a = tr.off[i], b = tr.off[i + 1] - 1;
      let s = 0, mx = 0;
      for (let k = a; k < b; k++) {
        const L = tr.t[k + 1] - tr.t[k], v0 = valeurMorceau(tr, k, tr.t[k]), v1 = valeurMorceau(tr, k, tr.t[k + 1] - 1);
        s += sommeMorceau(tr.u[k], tr.sl[k], L);
        if (v0 > mx) mx = v0; if (v1 > mx) mx = v1;
      }
      const vT = tr.u[b]; s += vT; if (vT > mx) mx = vT;
      aires[i] = s; umax[i] = mx;
      if (p > 0 && mx > 0) {
        let q = 0;
        for (let k = a; k < b; k++) for (let t = tr.t[k], t1 = tr.t[k + 1]; t < t1; t++) q += Math.pow(valeurMorceau(tr, k, t) / mx, p);
        q += Math.pow(vT / mx, p);
        lp[i] = mx * Math.pow(q, 1 / p);
      }
    }
    return { aires, umax, lp };
  }
  /**
   * Critères d'équité d'un ordonnancement R (ordonnancer, simuler ou rejouer). opts.p : exposant de la norme ℓ^p
   * (défaut 2) ; opts.notion = { val, notion } : la marge de l'onglet Équité (rejeu, coûteux : seulement si demandé) ;
   * opts.seuls : ne calculer que ces critères. Renvoie aussi, par agent, les aires, max u, ‖u‖_p et Σ w_j F_j (wf).
   */
  function equite(inst, R, opts = {}) {
    const n = inst.n, p = opts.p > 0 ? opts.p : 2, out = {}, veut = k => !opts.seuls || opts.seuls.includes(k);
    if (ETAT.some(veut)) {
      const E = critEtat(R, veut("lp") ? p : 0);
      out.frustMax = maxDe(E.umax); out.aireMax = maxDe(E.aires); out.ecartAire = maxDe(E.aires) - Math.min(...E.aires);
      if (veut("lp")) out.lp = maxDe(E.lp);
      out.aires = E.aires; out.umax = E.umax; out.lpA = E.lp;
    }
    const wf = new Float64Array(n);
    let l2 = 0, fmax = 0;
    inst.taches.forEach((x, j) => { const f = R.C[j] - x.r; wf[x.a] += x.w * f; l2 += x.w * f * f; if (f > fmax) fmax = f; });
    out.wfMax = maxDe(wf); out.l2F = Math.sqrt(l2); out.fMax = fmax; out.wf = wf;
    if (opts.notion && veut("notion")) { const M = marges(inst, R, opts.notion.val, opts.notion.notion); out.notion = -M.pire; out.marges = M; }
    return out;
  }

  /* ---------- Mesures complémentaires (campagnes) ---------- */
  /**
   * Mesures d'un ordonnancement R qui ne sont pas dans efficacite() ni equite() (n_i : nombre de tâches de i ; les
   * agents sans tâche sont ignorés dans les max sur les agents) :
   *   sumWT            Σ_j w_j T_j, T_j = max(0, C_j − d_j)
   *   attenteMax       max_j W_j, W_j = S_j − r_j
   *   etirementMax     max_j F_j / p_j
   *   etirementMoyMax  max_i (1/n_i) Σ_{j de i} F_j / p_j
   *   aireParTacheMax  max_i Σ_t u_i(t) / n_i              (u du mode de R, sur t = 0 … C_max, comme aireMax)
   *   partDueMax       max_{i,t} u_i(t) en mode « part due », rancunière (δ = 1), quel que soit le mode de R :
   *                    le retard réel sur la part due (rejeu de l'ordonnancement)
   *   fSurP            max_j F_j / max_j p_j               (diagnostic : 1 = le plus long séjour n'est que la plus longue tâche)
   */
  function complements(inst, R) {
    const L = inst.taches, n = inst.n, nb = new Int32Array(n), et = new Float64Array(n);
    let sumWT = 0, wmax = 0, emax = 0, fmax = 0, pmax = 0;
    L.forEach((x, j) => {
      const c = R.C[j], f = c - x.r, w = c - x.p - x.r, e = f / x.p;
      sumWT += x.w * Math.max(0, c - x.d);
      if (w > wmax) wmax = w; if (e > emax) emax = e; if (f > fmax) fmax = f; if (x.p > pmax) pmax = x.p;
      nb[x.a]++; et[x.a] += e;
    });
    const aires = critEtat(R, 0).aires;
    let emoy = 0, apt = 0;
    for (let i = 0; i < n; i++) if (nb[i]) { emoy = Math.max(emoy, et[i] / nb[i]); apt = Math.max(apt, aires[i] / nb[i]); }
    const G = R.regle || regle(R.mode, inst);
    const Rp = G.mode === "partdue" && !G.mem ? R : rejouer(inst, R.C, regle("partdue", inst), null, machinesDe(inst) > 1 ? R.Mj : null, { garde: false });
    return { sumWT, attenteMax: wmax, etirementMax: emax, etirementMoyMax: emoy, aireParTacheMax: apt, partDueMax: maxDe(critEtat(Rp, 0).umax), fSurP: fmax / pmax };
  }

  /* ---------- Rejeu d'un agent sur un panier (notions de l'onglet Équité) ---------- */
  /**
   * Contexte réel d'un ordonnancement, pour les rejeux des modes relatifs : o[t] = machines occupées en t ;
   * act[i][t] = 1 si J_i(t) ≠ ∅ ; phiAct[t] = Σ φ_i des agents actifs en t.
   */
  const CONTEXTE = new WeakMap();
  function contexte(inst, R) {
    let X = CONTEXTE.get(R);
    if (X) return X;
    const Q = preparer(inst), n = inst.n, T = R.T, o = new Int32Array(T + 1), act = Array.from({ length: n }, () => new Uint8Array(T)), phiAct = new Float64Array(T);
    const cnt = Array.from({ length: n }, () => new Int32Array(T + 1));
    for (let j = 0; j < R.C.length; j++) { o[R.S[j]]++; o[R.C[j]]--; cnt[Q.A[j]][Q.R[j]]++; cnt[Q.A[j]][R.C[j]]--; }
    for (let t = 1; t <= T; t++) o[t] += o[t - 1];
    for (let i = 0; i < n; i++) { let c = 0; for (let t = 0; t < T; t++) { c += cnt[i][t]; if (c > 0) { act[i][t] = 1; phiAct[t] += Q.phi[i]; } } }
    X = { o, act, phiAct };
    CONTEXTE.set(R, X);
    return X;
  }
  /** Données de rejeu de l'agent i : ses tâches dans l'ordre FIFO (r_j, puis indice), λ̄_i, constantes, mémoire */
  function prepRejeu(inst, R, i) {
    const L = inst.taches.map((x, j) => ({ ...x, j })).filter(x => x.a === i).sort((x, y) => x.r - y.r || x.j - y.j), n = inst.n, T = R.T, K = constantes(inst)[i];
    const G = R.regle || regle(R.mode, inst);
    let lb = K.lam;
    if (R.mode !== "constant") {
      lb = 0;
      if (R.lamSum) lb = R.lamSum[i];
      else if (R.traj) { const tr = R.traj; for (let k = tr.off[i]; k < tr.off[i + 1] - 1; k++) lb += R.mode === "travail" ? tr.lam[k] : tr.lam[k] * (tr.t[k + 1] - tr.t[k]); }
      else for (let k = 0; k < T; k++) lb += R.lam[k * n + i];
      lb = T ? lb / T : 0; if (!(lb > 0)) lb = 1;
    }
    const D = { mode: R.mode, T, r: L.map(x => x.r), p: L.map(x => x.p), w: L.map(x => x.w), K, lb };
    if (parEvenements(G)) return D;
    Object.assign(D, { general: true, d: L.map(x => x.d), delta: G.delta[i], gamma: G.gamma });
    if (G.mode === "partdue" || G.mode === "bouchons") {
      const X = contexte(inst, R), phi = preparer(inst).phi[i];
      D.o = X.o; D.phi = phi; D.phiAutres = Float64Array.from(X.phiAct, (v, t) => v - (X.act[i][t] ? phi : 0));
    }
    return D;
  }
  /**
   * Rejeu de l'agent sur un panier : inB[k] = nombre de biens (machine, instant k) du panier à l'instant k (0 … m ;
   * une machine : 0 ou 1). Renvoie { sumU = Σ_{k<T} u^B(k), utiles } (u^B(k) avant le service de k).
   *   constant : u ← u + λ, puis, avec c = inB[k] machines, le service enlève min(u + λ, c σ) (utiles : ce qui a
   *              servi, en unités de σ) ;
   *   tâches   : FIFO préemptif ; avec c machines à l'instant k, les c premières tâches disponibles non finies (ordre
   *              FIFO) avancent chacune d'une unité (une tâche n'est jamais sur deux machines à la fois).
   * Avec une machine (c ≤ 1), mêmes calculs, dans le même ordre, qu'avant. Autres modes, ou mémoire : rejeuGeneral.
   */
  function rejeuAgent(D, inB) {
    if (D.general) return rejeuGeneral(D, inB);
    const T = D.T;
    let sum = 0, V = 0;
    if (D.mode === "constant") {
      const lam = D.K.lam, sig = D.K.sig;
      let u = D.K.u0;
      for (let k = 0; k < T; k++) {
        sum += u;
        const b = u + lam, c = inB[k];
        if (c) { const cap = c === 1 ? sig : c * sig, use = b < cap ? b : cap; V += use / sig; u = b - use; } else u = b;
      }
      return { sumU: sum, utiles: V };
    }
    const r = D.r, p = D.p, w = D.w, m = r.length, age = D.mode === "age", rest = Int32Array.from(p);
    let f = 0, rel = 0, arr = 0, fait = 0;
    for (let k = 0; k < T; k++) {
      if (age) {
        while (rel < m && r[rel] <= k) rel++;
        let u = 0; for (let q = f; q < rel; q++) if (rest[q]) u += w[q] * (k - r[q]);   // âge pondéré des tâches en attente en k
        sum += u;
      } else {
        while (rel < m && r[rel] < k) arr += p[rel++];                    // travail arrivé avant k, moins le travail fait
        sum += arr - fait;
      }
      let c = inB[k];
      for (let q = f; c > 0 && q < m && r[q] <= k; q++) if (rest[q]) { rest[q]--; V++; fait++; c--; }
      while (f < m && !rest[f]) f++;
    }
    return { sumU: sum, utiles: V };
  }
  /**
   * Rejeu, tous modes et mémoire δ (même service FIFO préemptif). Par tâche : c_j comme dans la Machine (δ = 1 : la
   * formule directe). Travail (δ < 1), part due, bouchons : u ← max(0, δ u + λ − (machines utiles)). Les autres agents
   * restent ceux de l'ordonnancement réel : part due, Σ φ des autres agents actifs (D.phiAutres) ; bouchons, une machine
   * sert un autre agent en k si D.o[k] (machines occupées) > inB[k].
   */
  function rejeuGeneral(D, inB) {
    const T = D.T, mode = D.mode, dl = D.delta;
    let sum = 0, V = 0;
    if (mode === "constant") {
      const lam = D.K.lam, sig = D.K.sig;
      let u = D.K.u0;
      for (let k = 0; k < T; k++) {
        sum += u;
        const b = dl * u + lam, c = inB[k];
        if (c) { const cap = c * sig, use = b < cap ? b : cap; V += use / sig; u = b - use; } else u = b;
      }
      return { sumU: sum, utiles: V };
    }
    const r = D.r, p = D.p, w = D.w, dd = D.d, g = D.gamma, nq = r.length, rest = Int32Array.from(p), tache = PAR_TACHE.includes(mode);
    const contrib = (q, k) => {
      const a = k - r[q];
      return mode === "age" ? w[q] * a : mode === "puissance" ? w[q] * (a > 0 ? Math.pow(a, g) : 0) : mode === "etirement" ? a / p[q] : k - dd[q] > 0 ? w[q] * (k - dd[q]) : 0;
    };
    const hausse = (q, k) => {
      const a = k - r[q];
      return mode === "age" ? w[q] : mode === "puissance" ? w[q] * (Math.pow(a + 1, g) - (a > 0 ? Math.pow(a, g) : 0)) : mode === "etirement" ? 1 / p[q] : k >= dd[q] ? w[q] : 0;
    };
    const c = tache && dl !== 1 ? new Float64Array(nq) : null;
    let f = 0, rel = 0, u = 0;
    for (let k = 0; k < T; k++) {
      let arr = 0;
      while (rel < nq && r[rel] <= k) { if (c) c[rel] = contrib(rel, k); arr += p[rel]; rel++; }
      if (tache) { u = 0; for (let q = f; q < rel; q++) if (rest[q]) u += c ? c[q] : contrib(q, k); }
      sum += u;
      let cap = inB[k], servi = 0, att = 0;
      for (let q = f; q < rel; q++) if (rest[q]) { att++; if (cap > 0) { rest[q]--; servi++; cap--; } }
      V += servi;
      if (c) { for (let q = f; q < rel; q++) if (rest[q]) c[q] = dl * c[q] + hausse(q, k); }
      else if (!tache) {
        const lam = mode === "travail" ? arr : mode === "partdue" ? (att ? (D.o[k] * D.phi) / (D.phi + D.phiAutres[k]) : 0) : att > servi && D.o[k] - inB[k] > 0 ? 1 : 0;
        u = dl * u + lam - servi; if (u < 0) u = 0;
      }
      while (f < nq && !rest[f]) f++;
    }
    return { sumU: sum, utiles: V };
  }
  /**
   * Paniers : B[i][t] = nombre de machines qui traitent une tâche de i à l'instant t (0 … m), t < T. Les biens sont
   * les couples (machine, instant) ; les machines étant identiques, deux biens du même instant ont la même valeur
   * pour tout agent, donc seul ce nombre compte. Une machine : B[i][t] = 1 si i est servi en t.
   */
  function paniers(inst, R) {
    const n = inst.n, T = R.T, B = Array.from({ length: n }, () => new Uint8Array(T)), A = preparer(inst).A;
    for (let j = 0; j < R.C.length; j++) { const b = B[A[j]]; for (let t = R.S[j]; t < R.C[j]; t++) b[t]++; }
    return B;
  }
  /**
   * Marges de la notion (EF, EF1, EFX, PROP, droits égaux) à la fin de l'ordonnancement R, valuation val :
   * { m (par agent), pire, agent }. Positive : respectée. Calcul direct : un rejeu par panier et par bien retiré.
   * Biens : les couples (machine, instant) occupés, t < C_max ; B_i = ceux où une tâche de i est traitée (une
   * machine : les instants où i est servi). Retirer un bien de B_j : un couple d'un instant où j est servi (tous ceux
   * d'un même instant se valent). PROP : la part de i est v_i(tous les biens) / n, tous = m machines à chaque instant.
   */
  function marges(inst, R, val, notion) {
    const n = inst.n, T = R.T, M = R.m || machinesDe(inst), cout = val === "delai" || val === "delai_cumul";
    const B = paniers(inst, R), tous = new Uint8Array(T).fill(M), vide = new Uint8Array(T), m = new Float64Array(n);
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
          for (let k = 0; k < T; k++) if (Bj[k]) { Bj[k]--; const x = v(Bj); Bj[k]++; if (x < lo) lo = x; if (x > hi) hi = x; }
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

  /**
   * Coût estimé du calcul d'une notion (nombre de pas de rejeu) : pour chaque agent, un rejeu par instant des paniers
   * des autres (au plus min(m, n − 1) T instants en tout), chacun de T pas ; plus cher en âge pondéré.
   */
  function coutNotion(inst, Tm, mode, val) {
    const n = inst.n, m = machinesDe(inst), k = inst.taches.length / Math.max(1, n), md = regle(mode, inst).mode;
    return (n - 1) * Math.min(m, Math.max(1, n - 1)) * Tm * Tm * (val === "comptage" ? 0.2 : PAR_TACHE.includes(md) ? 1 + Math.min(k, 20) / 4 : 1);
  }
  /**
   * Tout ce qu'affiche l'onglet pour une politique : ordonnancement (simulation par événements), efficacité, équité.
   * opts : { p, notion, notionMax (au-delà de ce coût estimé, la notion n'est pas calculée), progres }.
   * Renvoie { R, eff, equ, notionTrop }.
   */
  function calcul(inst, spec, mode, opts = {}) {
    const R = simuler(inst, spec, mode, { progres: opts.progres });
    const trop = !!opts.notion && coutNotion(inst, R.T, mode, opts.notion.val) > (opts.notionMax ?? Infinity);
    return { R, eff: efficacite(inst, R.C), equ: equite(inst, R, { p: opts.p, notion: trop ? undefined : opts.notion }), notionTrop: trop };
  }

  /* =============================================================================
     8. Politiques testées, points, frontière, prix de l'équité
     ============================================================================= */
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
  /**
   * Tous les critères (efficacité et équité, à plat) de la politique spec sur une instance : simulation par événements,
   * sinon (autres modes, mémoire) le moteur instant par instant sans trajectoire gardée.
   */
  function evaluer(inst, spec, mode, opts = {}) {
    const G = regle(mode, inst);
    const R = parEvenements(G) ? simuler(inst, spec, G) : ordonnancer(inst, spec, G, { garde: false, p: opts.p > 0 ? opts.p : 2 }), e = efficacite(inst, R.C), q = equite(inst, R, opts), o = {};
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

  /* =============================================================================
     9. Énumération exacte (une machine)
     ============================================================================= */
  /** Refus de l'option exacte (clé de texte), ou null */
  function exactRefus(inst, ky) {
    const N = inst.taches.length;
    if (machinesDe(inst) > 1) return "machines";
    if (N > LIM.exact) return "trop";
    if (ky === "notion" && N > LIM.exactNotion) return "notion";
    return null;
  }
  /**
   * Évaluation rapide d'un ordonnancement complet donné par C (énumération exacte), sans allocation : mêmes calculs,
   * dans le même ordre, qu'efficacite(), equite() et la Machine (les valeurs sont identiques bit à bit, voir les tests).
   */
  function evaluateur(inst, mode, p) {
    mode = regle(mode, inst).mode;                  // surEtat : modes du moteur par événements, sans mémoire
    const L = inst.taches, N = L.length, n = inst.n, K = constantes(inst);
    const A = Int32Array.from(L, x => x.a), R = Int32Array.from(L, x => x.r), P = Int32Array.from(L, x => x.p), Dd = Int32Array.from(L, x => x.d), W = Float64Array.from(L, x => x.w);
    const parAgent = Array.from({ length: n }, (_, i) => Int32Array.from(L.keys()).filter(j => A[j] === i).sort((x, y) => R[x] - R[y] || x - y));
    const Tmax = maxDe(R) + P.reduce((a, b) => a + b, 0) + 1;
    const acc = new Float64Array(n), col = new Float64Array(Tmax + 1), s = new Int16Array(Tmax);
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
    const G = regle(mode, inst), p = opts.p > 0 ? opts.p : 2, vite = parEvenements(G);
    // autres modes, mémoire : le moteur de référence sans trajectoire, comme evaluer() (mêmes valeurs, ‖u‖_p compris)
    const C = new Int32Array(N), fait = new Uint8Array(N), xs = [], ys = [], M = new Machine(inst, G, vite ? {} : { garde: false, p });
    const Ev = evaluateur(inst, G, p), etat = ETAT.includes(ky);
    const surEtatM = (C, k) => {
      const E = critEtat(rejouer(inst, C, G, M), 0);
      return k === "frustMax" ? maxDe(E.umax) : k === "aireMax" ? maxDe(E.aires) : k === "ecartAire" ? maxDe(E.aires) - Math.min(...E.aires) : maxDe(E.lp);
    };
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
      ys.push(ky === "notion" ? -marges(inst, rejouer(inst, C, G, M), opts.notion.val, opts.notion.notion).pire : etat ? (vite ? Ev.surEtat(C, ky) : surEtatM(C, ky)) : Ev.surC(C, ky));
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

  return { CLASSIQUES, HYBRIDES, POLITIQUES, MODES, GROUPES_MODES, MODES_EVT, PAR_TACHE, KAPPA, regle, parEvenements, EFFICACITE, ADDITIFS, EQUITE, ETAT, VALS, NOTIONS, LIM, TOL,
    LOIS, ARRIVEES, POIDS, FAMILLES, NOMS_FAMILLES, GEN_DEF,
    idDefaut, agentsDefaut, constantes, idsDe, machinesDe, horizonDe, charge, resume, lireJSON, versJSON, texteJSON, valider,
    BORNES_GEN, normGen, appliqueFamille, familleDe, moyenneDe, cvTheorique, generer, preparer,
    Machine, mieux, choisir, ordonnancer, rejouer, simuler, morceau, valeurU, lecteurU, lamSigK, servis,
    efficacite, borneCmax, normeP, sommeMorceau, critEtat, equite, complements, prepRejeu, rejeuAgent, rejeuGeneral, contexte, paniers, marges, coutNotion, calcul,
    grilleDe, politiquesTestees, evaluer, moyenne, frontiere, prixEquite, exactRefus, evaluateur, exact, exactComplet };
}
const Taches = tachesModule();
if (typeof module === "object" && module && module.exports) module.exports = Taches;   // Node (tests) ; sans effet dans la page
