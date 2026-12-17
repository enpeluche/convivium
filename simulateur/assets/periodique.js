/* =============================================================================
   Ordonnancement périodique, tâches unitaires — calcul seul, aucune dépendance au DOM (se charge aussi dans Node,
   pour les tests et les expériences). L'onglet « Périodique » (periodique-ui.js) s'en sert.

   Modèle
     1 machine, temps discret : 1 pas = 1 heure, 24 pas par jour, D jours.
     n agents (n ≤ 6) ; à l'heure t, l'agent i publie une tâche avec la probabilité q_i(t mod 24) (profil journalier
     de 24 valeurs, le même chaque jour) : r_j = t. Un tirage par agent et par heure, dans un flux propre à l'agent :
     la graine fixe les tâches, quelle que soit la politique (et changer le profil d'un agent ne change pas les
     tâches des autres).
     Toutes les tâches durent 1 pas. À chaque pas t : les tâches publiées en t entrent dans la file ; si la file
     n'est pas vide, la politique choisit une tâche et la termine : C_j = t + 1. Les publications s'arrêtent après
     D jours (t = 24 D) ; la machine continue jusqu'à vider la file : horizon T = max(24 D, max C_j).
     Une tâche est en attente en t si r_j ≤ t < C_j (pendant le pas où elle est servie aussi).

   Frustration (mesure choisie par chaque agent)
     u_i(t+1) = max(0, u_i(t) + λ_i(t) − σ_i(t)), u_i(0) = 0. Une mesure donne λ_i(t) et σ_i(t) à partir des tâches
     de i en attente en t ; voir MESURES. Pour les trois mesures, u_i(t) a une forme close (âge, nombre, âge²) et
     u_i(t) + λ_i(t) − σ_i(t) ≥ 0 toujours : le max(0, ·) ne sert jamais (compté dans res.planchers, testé).

   Politiques
     FIFO  : la tâche la plus ancienne (plus petit r_j), tous agents confondus ; à égalité, le plus petit agent.
     max u : l'agent de plus grand u_i(t) (chacun avec sa mesure) parmi ceux qui ont une tâche en attente, puis sa
             tâche la plus ancienne ; à égalité, le plus petit agent.

   Valuations d'équité (choisies par chaque agent) : celles de l'onglet Équité (comptage, part reçue, délai, pic), à
   l'instant t, sur le panier A_i(t) = les heures k < t où la machine a servi i. Voir VALUATIONS.
   ============================================================================= */
"use strict";

function periodiqueModule() {
  const Mdl = typeof Model === "object" && Model ? Model : typeof require === "function" ? require("./model.js") : null;
  const H = 24;                 // pas par jour
  const MAX_AGENTS = 6;
  const MAX_JOURS = 100;
  const NOMS = "ABCDEF";

  /* ---------- Profils journaliers préréglés : q(h), h = 0 … 23 ---------- */
  const PROFILS = {
    journee: () => 0.25,                                        // toute la journée
    nuit: h => (h >= 22 || h < 6 ? 0.6 : 0.05),                 // de 22 h à 6 h
    creux: h => (h === 12 || h === 13 || h === 19 || h === 20 ? 0.05 : 0.3),   // creux à 12-13 h et 19-20 h
    soir: h => (h >= 18 && h < 22 ? 0.8 : 0.1),                 // de 18 h à 22 h
  };
  const profil = id => Array.from({ length: H }, (_, h) => PROFILS[id](h));
  /** Préréglage dont le profil est exactement q, sinon null */
  const profilDe = q => Object.keys(PROFILS).find(id => profil(id).every((v, h) => v === q[h])) || null;

  /* =============================================================================
     Mesures de frustration. Chacune : (J, t) → { lambda, sigma }, où J est la liste des tâches de l'agent en
     attente en t (r_j ≤ t < C_j), chacune { r, C } ; la tâche servie pendant le pas t a C = t + 1, les autres
     C > t + 1 (Infinity tant qu'elles ne sont pas servies). Pour en ajouter une : une fonction, une entrée de
     MESURES (et son nom dans i18n.js, clé pd_mes_<id>).
     ============================================================================= */
  /** Âge : u_i = somme des âges (t − r_j) des tâches en attente */
  function mesureAge(J, t) {
    let lambda = 0, sigma = 0;
    for (const j of J) {
      lambda += 1;                                              // 1[r_j ≤ t < C_j]
      if (j.C === t + 1) sigma += j.C - j.r;                    // 1[C_j = t+1] (C_j − r_j)
    }
    return { lambda, sigma };
  }
  /** Nombre en attente : u_i = nombre de tâches en attente (publiées avant t, pas encore terminées) */
  function mesureNombre(J, t) {
    let lambda = 0, sigma = 0;
    for (const j of J) {
      if (j.r === t) lambda += 1;                               // 1[r_j = t]
      if (j.C === t + 1) sigma += 1;                            // 1[C_j = t+1]
    }
    return { lambda, sigma };
  }
  /** Âge au carré : u_i = somme des carrés des âges des tâches en attente */
  function mesureAgeCarre(J, t) {
    let lambda = 0, sigma = 0;
    for (const j of J) {
      lambda += 2 * (t - j.r) + 1;                              // 1[r_j ≤ t < C_j] (2(t − r_j) + 1)
      if (j.C === t + 1) sigma += (j.C - j.r) * (j.C - j.r);    // 1[C_j = t+1] (C_j − r_j)²
    }
    return { lambda, sigma };
  }
  const MESURES = { age: mesureAge, nombre: mesureNombre, age2: mesureAgeCarre };

  /**
   * Trajectoire u(0 … T) d'un agent dont les tâches { r, C } sont données (n'importe quel ordonnancement, même
   * avec une machine inactive), pour une mesure. → { u: Float64Array(T + 1), planchers } (planchers : nombre de
   * pas où u + λ − σ < 0).
   */
  function trajectoire(taches, T, mesure) {
    const f = typeof mesure === "function" ? mesure : MESURES[mesure], u = new Float64Array(T + 1);
    let planchers = 0;
    for (let t = 0; t < T; t++) {
      const J = taches.filter(j => j.r <= t && t < j.C), { lambda, sigma } = f(J, t);
      let v = u[t] + lambda - sigma;
      if (v < 0) { planchers++; v = 0; }
      u[t + 1] = v;
    }
    return { u, planchers };
  }

  /* =============================================================================
     Politiques. Chacune : (files, u) → indice de l'agent servi, files[i] = tâches de i en attente, de la plus
     ancienne à la plus récente (au moins une file non vide) ; la tâche servie est files[i][0].
     ============================================================================= */
  function fifo(files) {
    let best = -1;
    for (let i = 0; i < files.length; i++) if (files[i].length && (best < 0 || files[i][0].r < files[best][0].r)) best = i;
    return best;
  }
  function maxU(files, u) {
    let best = -1;
    for (let i = 0; i < files.length; i++) if (files[i].length && (best < 0 || u[i] > u[best])) best = i;
    return best;
  }
  const POLITIQUES = { fifo, maxu: maxU };

  /* =============================================================================
     Valuations d'équité : celles de l'onglet Équité (equite.js, valuations.js), sur l'échelle [0, t) (L = t).
     Chaque heure k est un bien, donné à l'agent servi ; le panier de i est A_i(t) = { k < t : la machine sert i en k }
     (ses tâches terminées, C_j ≤ t). Comme dans l'onglet Équité : v_i(∅) = 0, plus grand = mieux, et une gêne F
     (plus petit = mieux) devient la valuation v_i(B) = F(∅) − F(B), u^B étant la trajectoire de i servi exactement
     aux heures de B (sa tâche la plus ancienne à chaque fois), avec sa mesure ; u^{A_i} est sa trajectoire réelle
     (les deux politiques servent la tâche la plus ancienne de l'agent choisi), u^∅ celle où il n'est jamais servi.
     Comme dans l'onglet Équité, u est lu avant la décision : les agrégats de u portent sur u(0 … t − 1).
     Chacune : (ag) → Float64Array(T + 1), la valeur en t = 0 … T (en t = 0, A_i = ∅ : 0), avec
     ag = { J : toutes les tâches de l'agent { r, C } (r croissants), u : sa trajectoire, T, lam : λ̄_i, son nombre
     moyen de tâches par heure (moyenne de q_i), vide : u^∅ (calculée à la demande) }.
     ============================================================================= */
  /** Comptage : v_i(A) = |A|, chaque heure reçue vaut 1 (le nombre de tâches terminées) */
  function valComptage(ag) {
    const v = new Float64Array(ag.T + 1);
    for (const j of ag.J) if (j.C <= ag.T) v[j.C]++;
    for (let t = 1; t <= ag.T; t++) v[t] += v[t - 1];
    return v;
  }
  /** Proportion (la part reçue) : v_i(A) = |A| / t, la fraction des heures de [0, t) que i reçoit */
  function valProportion(ag) {
    const v = valComptage(ag);
    for (let t = 1; t <= ag.T; t++) v[t] /= t;
    return v;
  }
  /**
   * Retard (le délai) : coût c_i(B) = (1/t) Σ_{k < t} u^B(k) / λ̄_i, l'attente moyenne (loi de Little ; en heures avec
   * la mesure « nombre en attente ») ; valuation : délai évité v_i(A) = c_i(∅) − c_i(A) ≥ 0
   */
  function valRetard(ag) {
    const v = new Float64Array(ag.T + 1), u = ag.u;
    if (!(ag.lam > 0)) return v;                                 // aucune tâche publiée : u = u^∅ = 0
    const u0 = ag.vide;
    let somme = 0;
    for (let t = 1; t <= ag.T; t++) { somme += u0[t - 1] - u[t - 1]; v[t] = somme / (t * ag.lam); }
    return v;
  }
  /** Pic : gêne F(B) = max_{k < t} u^B(k), la pire accumulation ; valuation : pic évité v_i(A) = F(∅) − F(A) ≥ 0 */
  function valPic(ag) {
    const v = new Float64Array(ag.T + 1), u = ag.u, u0 = ag.vide;
    let m = -Infinity, m0 = -Infinity;
    for (let t = 1; t <= ag.T; t++) { m = Math.max(m, u[t - 1]); m0 = Math.max(m0, u0[t - 1]); v[t] = m0 - m; }
    return v;
  }
  /** u^∅ : la trajectoire de l'agent s'il n'était jamais servi (mêmes tâches, aucune ne finit), avec sa mesure */
  function trajectoireVide(J, T, mesure) {
    const f = typeof mesure === "function" ? mesure : MESURES[mesure], u = new Float64Array(T + 1), pub = [];
    let k = 0;
    for (let t = 0; t < T; t++) {
      while (k < J.length && J[k].r === t) pub.push({ r: J[k++].r, C: Infinity });
      const { lambda, sigma } = f(pub, t), x = u[t] + lambda - sigma;
      u[t + 1] = x > 0 ? x : 0;
    }
    return u;
  }
  /** Les données d'un agent pour les valuations (u^∅ n'est calculée que si une valuation la lit) */
  function agentPourValuation(J, u, T, mesure, lam) {
    let vide = null;
    return { J, u, T, lam, get vide() { return vide || (vide = trajectoireVide(J, T, mesure)); } };
  }
  const VALUATIONS = { comptage: valComptage, proportion: valProportion, retard: valRetard, pic: valPic };

  /* =============================================================================
     Tâches, ordonnancement, résultat
     ============================================================================= */
  /** Flux pseudo-aléatoire de l'agent i (le même pour toutes les politiques) */
  const flux = (graine, i) => Mdl.mulberry(1000003 + 7919 * graine + 104729 * i);
  /**
   * Tâches publiées pendant D jours : profils[i] = q_i(0 … 23). → [{ agent, r }], par r croissant puis agent.
   */
  function generer(profils, jours, graine) {
    const n = profils.length, F = profils.map((_, i) => flux(graine, i)), taches = [];
    for (let t = 0; t < H * jours; t++) for (let i = 0; i < n; i++) if (F[i]() < profils[i][t % H]) taches.push({ agent: i, r: t });
    return taches;
  }
  /**
   * Ordonnancement d'une liste de tâches { agent, r } (r croissants) sur la machine, jusqu'à vider la file et au
   * moins jusqu'à horizon. mesures[i] : mesure de l'agent i ; politique : "fifo" ou "maxu".
   * → { n, T, taches: [{ agent, r, C }], servi: Int8Array(T) (agent servi à l'heure t, −1 si la machine est
   *     inactive), u: [Float64Array(T + 1)] par agent, attente: Int32Array((T + 1) n) (tâches de i en attente
   *     en t, r_j ≤ t < C_j : attente[t n + i]), planchers }
   */
  function ordonnancer(n, liste, mesures, politique, horizon = 0) {
    const choisir = POLITIQUES[politique], f = mesures.map(m => MESURES[m]);
    if (!choisir) throw new Error(`Politique inconnue : ${politique}`);
    if (f.some(m => !m)) throw new Error(`Mesure inconnue : ${mesures}`);
    const taches = liste.map(j => ({ agent: j.agent, r: j.r, C: Infinity }));
    const files = Array.from({ length: n }, () => []), uCur = new Float64Array(n);
    const servi = [], U = Array.from({ length: n }, () => [0]), att = [];
    let k = 0, t = 0, enFile = 0, planchers = 0;
    while (t < horizon || k < taches.length || enFile > 0) {
      while (k < taches.length && taches[k].r === t) { files[taches[k].agent].push(taches[k]); k++; enFile++; }
      for (let i = 0; i < n; i++) att.push(files[i].length);
      let s = -1;
      if (enFile > 0) { s = choisir(files, uCur); files[s][0].C = t + 1; }
      servi.push(s);
      for (let i = 0; i < n; i++) {
        const { lambda, sigma } = f[i](files[i], t);
        let v = uCur[i] + lambda - sigma;
        if (v < 0) { planchers++; v = 0; }
        uCur[i] = v; U[i].push(v);
      }
      if (s >= 0) { files[s].shift(); enFile--; }
      t++;
    }
    for (let i = 0; i < n; i++) att.push(0);                   // en T, la file est vide
    return { n, T: t, taches, servi: Int8Array.from(servi), u: U.map(a => Float64Array.from(a)), attente: Int32Array.from(att), planchers };
  }

  /**
   * Simulation complète. cfg = { agents: [{ profil: [24], mesure, valuation }], politique, jours, graine }.
   * → le résultat d'ordonnancer, plus v: [Float64Array(T + 1)] (valuation de chaque agent), et cfg.
   */
  function simuler(cfg) {
    const n = cfg.agents.length;
    const liste = generer(cfg.agents.map(a => a.profil), cfg.jours, cfg.graine);
    const R = ordonnancer(n, liste, cfg.agents.map(a => a.mesure), cfg.politique, H * cfg.jours);
    const parAgent = Array.from({ length: n }, () => []);
    for (const j of R.taches) parAgent[j.agent].push(j);
    R.v = cfg.agents.map((a, i) => VALUATIONS[a.valuation](agentPourValuation(parAgent[i], R.u[i], R.T, a.mesure, a.profil.reduce((s, q) => s + q, 0) / H)));
    R.cfg = cfg;
    return R;
  }

  /** Charge par heure : Σ_i q_i(h), h = 0 … 23 */
  const charge = profils => Array.from({ length: H }, (_, h) => profils.reduce((s, q) => s + q[h], 0));
  /** Somme des temps de séjour Σ (C_j − r_j) */
  const sommeSejours = taches => taches.reduce((s, j) => s + (j.C - j.r), 0);

  /* ---------- Exports CSV ---------- */
  const entete = R => `# politique=${R.cfg.politique} ; jours=${R.cfg.jours} ; graine=${R.cfg.graine} ; mesures=${R.cfg.agents.map(a => a.mesure).join(" ")} ; T=${R.T}\n`;
  /** Tâches : agent, r_j, C_j (une ligne par tâche, par r croissant) */
  const csvTaches = R => entete(R) + "agent,r_j,C_j\n" + R.taches.map(j => `${NOMS[j.agent]},${j.r},${j.C}`).join("\n") + "\n";
  /** u_i(t) par agent, t = 0 … T */
  function csvU(R) {
    const L = [["t", ...R.u.map((_, i) => "u_" + NOMS[i])].join(",")];
    for (let t = 0; t <= R.T; t++) L.push([t, ...R.u.map(u => u[t])].join(","));
    return entete(R) + L.join("\n") + "\n";
  }

  return { H, MAX_AGENTS, MAX_JOURS, NOMS, PROFILS, profil, profilDe, MESURES, mesureAge, mesureNombre, mesureAgeCarre, trajectoire,
    POLITIQUES, VALUATIONS, trajectoireVide, agentPourValuation, generer, ordonnancer, simuler, charge, sommeSejours, csvTaches, csvU };
}
const Periodique = periodiqueModule();
if (typeof module === "object" && module && module.exports) module.exports = Periodique;   // Node (tests) ; sans effet dans la page
