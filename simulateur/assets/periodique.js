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

   Valuations d'équité (choisies par chaque agent), à l'instant t, sur A_i(t) = les heures k < t où la machine a
   servi i (ses tâches terminées : C_j ≤ t) ; R_i(t) = ses tâches publiées avant t (r_j < t). Voir VALUATIONS.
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
     Valuations d'équité. Chacune : (J, u, T) → Float64Array(T + 1), la valeur à chaque instant t = 0 … T, où J
     sont toutes les tâches de l'agent { r, C } (r croissants, toutes servies) et u sa trajectoire.
     Comptage et proportion : plus grand = mieux ; retard et pic sont des coûts : plus petit = mieux.
     ============================================================================= */
  /** Comptage : |A_i(t)|, nombre de tâches terminées (C_j ≤ t) */
  function valComptage(J, u, T) {
    const v = new Float64Array(T + 1);
    for (const j of J) if (j.C <= T) v[j.C]++;
    for (let t = 1; t <= T; t++) v[t] += v[t - 1];
    return v;
  }
  /** Proportion : |A_i(t)| / |R_i(t)|, part des tâches publiées avant t déjà terminées (1 si aucune) */
  function valProportion(J, u, T) {
    const fait = valComptage(J, u, T), pub = new Float64Array(T + 1), v = new Float64Array(T + 1);
    for (const j of J) if (j.r + 1 <= T) pub[j.r + 1]++;
    for (let t = 0; t <= T; t++) { if (t) pub[t] += pub[t - 1]; v[t] = pub[t] ? fait[t] / pub[t] : 1; }
    return v;
  }
  /** Retard : (1/|R_i(t)|) Σ_{R_i(t)} (min(C_j, t) − r_j), attente moyenne de ses tâches jusqu'à t, en heures (0 si aucune) */
  function valRetard(J, u, T) {
    const att = new Float64Array(T + 1), pub = new Float64Array(T + 1), v = new Float64Array(T + 1);
    for (const j of J) {                                       // chaque tâche attend une heure de plus à chaque pas r_j … C_j − 1
      if (j.r < T) { att[j.r]++; pub[j.r + 1]++; }
      if (j.C < T) att[j.C]--;
    }
    let enAttente = 0, somme = 0, n = 0;
    for (let t = 0; t <= T; t++) {
      if (t) { somme += enAttente; n += pub[t]; }
      v[t] = n ? somme / n : 0;
      enAttente += att[t];
    }
    return v;
  }
  /** Pic : max_{k ≤ t} u_i(k), le pire état atteint jusqu'à t (avec la mesure de l'agent) */
  function valPic(J, u, T) {
    const v = new Float64Array(T + 1);
    for (let t = 0; t <= T; t++) v[t] = t ? Math.max(v[t - 1], u[t]) : u[0];
    return v;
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
    R.v = cfg.agents.map((a, i) => VALUATIONS[a.valuation](parAgent[i], R.u[i], R.T));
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
    POLITIQUES, VALUATIONS, generer, ordonnancer, simuler, charge, sommeSejours, csvTaches, csvU };
}
const Periodique = periodiqueModule();
if (typeof module === "object" && module && module.exports) module.exports = Periodique;   // Node (tests) ; sans effet dans la page
