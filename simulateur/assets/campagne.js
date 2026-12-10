/* =============================================================================
   Campagnes : séries d'expériences reproductibles sur des instances générées (onglet « Campagne » et ligne de
   commande experiences/campagne.js). Aucune dépendance au DOM : se charge dans la page, dans un Web Worker (le
   texte de campagneModule y est recopié, comme tachesModule) et dans Node. Ne fait qu'appeler le générateur et
   les moteurs de taches.js : aucun calcul de simulation n'est refait ici.

   Une campagne (JSON, version 1) :
     base         réglages du générateur (ceux de l'onglet Tâches, à plat : n, m, N, charge, loi, moyenne, cv…),
                  mode           le mode de frustration des mesures dérivées de u (et des politiques qui lisent u) ;
                  mode_pilote    facultatif : le mode du u que lisent les politiques (défaut : mode) ;
                  memoire        "rancuniere" ou une demi-vie h > 0 : la mémoire du u que lisent les politiques ;
                  memoire_mesure "rancuniere" (défaut : mesures dérivées de u avec δ = 1) ou "politique" (avec la
                                 mémoire des politiques) ;
                  gamma          (mode puissance) ;
     politiques   familles testées et grilles : alpha (h_spt, h_wspt), beta (h_edf), normes de max-état ;
     couples      paires [efficacité, équité] (deux mesures de MESURES, à minimiser) ;
     graines      liste d'entiers (défaut : 1000 … 1029) ;
     experiences  [{ id, titre, question, facteurs: [1 ou 2 { nom, niveaux }], fixes?, couplesEnPlus?, figures?,
                  epsilon? }] ; figures parmi boites, chaleur, diagnostic, matrice ; epsilon : le nom d'un facteur
                  dont les niveaux sont comparés par l'indicateur ε (ce facteur ne doit pas changer l'instance).
   Un niveau est une valeur du réglage « nom », ou { etiquette, reglages: { … } } (plusieurs réglages à la fois).
   Ordre d'application : base, fixes de l'expérience, niveaux des facteurs. Réglage « cv » : la dispersion des
   durées ; CV ≤ 1 : exponentielle (décalée), CV > 1 : lognormale de même moyenne (l'exponentielle du générateur
   ne dépasse pas CV = 1), noté dans la colonne « note » de brut.csv.

   Règles (T.regle) : pilote = (mode_pilote, memoire) ; mesure = (mode, δ = 1 ou memoire). Une politique qui ne lit
   pas u (FIFO, SPT…, et les hybrides à α = 0 ou β = 0) donne le même ordonnancement quels que soient le mode et la
   mémoire : elle est simulée avec la règle de mesure. Une politique qui lit u est simulée avec la règle pilote ; si
   elle diffère de la règle de mesure, son ordonnancement est rejoué (T.rejouer) avec la règle de mesure. Mesures
   dérivées de u : frustMax, aireMax, lp, ecartAire, aireParTacheMax (règle de mesure) ; partDueMax (toujours δ = 1) ;
   aireParTache_M = max_i Σ_t u^M_i(t) / n_i, u^M du mode M, δ = 1, quelle que soit la politique (calculées seulement
   si un couple de la campagne s'en sert). Tardiveté normalisée : sumTn = Σ T_j / Σ p_j, sumWTn = Σ w_j T_j / Σ w_j p_j.

   Par (instance, couple) : front de Pareto de toutes les politiques testées sur cette instance (T.frontiere), A son
   point le plus efficace (x_A, y_A), B le plus équitable. Surcoût d'un point : (x − x_A) / x_A ; gain d'équité :
   (y_A − y) / y_A. Jamais calculés sur des moyennes entre instances :
     gain gratuit   le plus grand gain d'équité d'un point du front de surcoût < 1 % ;
     coût au coude  le surcoût du point du front le plus éloigné de la corde AB, en coordonnées relatives
                    (surcoût, y / y_A) ; vide si le front a moins de 3 points (pas de point intérieur) ;
     gain maximal   le gain de B ; prix maximal : le surcoût de B ;
     prix à X %     le plus petit surcoût d'un point du front dont le gain atteint X % du gain maximal (X = 50, 90) ;
     surcoûts absolus  x_B − x_A et x_90 − x_A, dans l'unité de la mesure d'efficacité.
   Indicateur ε (expérience avec epsilon = F) : pour chaque (niveau des autres facteurs, graine, couple), G est le
   front de toutes les politiques de tous les niveaux de F (une même instance) ; coordonnées relatives au point le plus
   efficace A de G : ((x − x_A) / x_A, y / y_A) ; pour chaque niveau L de front F_L,
   ε_L = max_{g ∈ G} min_{f ∈ F_L} max(f_x − g_x, f_y − g_y) ≥ 0 (0 : F_L atteint le front global).
   ============================================================================= */
"use strict";

function campagneModule() {
  const T = typeof Taches === "object" && Taches ? Taches : typeof require === "function" ? require("./taches.js") : null;
  const VERSION = 1;

  /* ---------- Mesures (une valeur par ordonnancement ; toutes à minimiser) ---------- */
  const mesureMode = M => "aireParTache_" + M;
  const MESURES_PAR_MODE = T.MODES.map(mesureMode);
  const MESURES_EFF = ["cmax", "sumC", "sumWC", "sumF", "sumWF", "lmax", "sumT", "sumWT", "sumTn", "sumWTn", "nRetard"];
  const MESURES_EQU = ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax",
    "attenteMax", "etirementMax", "etirementMoyMax", "aireParTacheMax", "partDueMax", ...MESURES_PAR_MODE];
  const MESURES = [...MESURES_EFF, ...MESURES_EQU, "fSurP"];
  const MESURES_U = ["frustMax", "aireMax", "lp", "ecartAire", "aireParTacheMax"];   // dérivées de u, règle de mesure
  const AVEC_ECHEANCES = ["lmax", "sumT", "sumWT", "sumTn", "sumWTn", "nRetard"];    // vides sans échéances
  const P_NORME = 2;                                                    // lp : ‖u_i‖_2

  /* ---------- Réglages d'une expérience ---------- */
  const CLES_GEN = Object.keys(T.GEN_DEF).filter(k => k !== "famille" && k !== "graine");
  const CLES = [...CLES_GEN, "mode", "mode_pilote", "memoire", "memoire_mesure", "gamma"];
  const GRAINES_DEF = Array.from({ length: 30 }, (_, k) => 1000 + k);
  const FIGURES = ["boites", "chaleur", "diagnostic", "matrice"];

  /* ---------- Préréglages (aussi dans experiences/*.json : les tests vérifient qu'ils sont égaux) ---------- */
  const BASE_REF = { n: 8, m: 1, N: 200, charge: 0.9, loi: "exponentielle", moyenne: 20, cv: 1, arrivees: "poisson", poids: "un",
    echeances: false, concentration: 3, correlation: 0, mode: "age", memoire: "rancuniere", memoire_mesure: "rancuniere" };
  const POLITIQUES_REF = {
    familles: ["fifo", "spt", "lpt", "wspt", "edf", "hrrn", "rr", "alea", "maxetat", "h_spt", "h_wspt", "h_edf"],
    maxetat: ["u", "ulam"],
    alpha: { grille: "log", de: 0.01, a: 20, points: 40, zero: true },
    beta: { grille: "lineaire", de: 0, a: 1, points: 9 },
    graineAlea: 1,
  };
  const REFERENCE = {
    version: 1,
    nom: "Campagne de référence",
    base: { ...BASE_REF },
    graines: GRAINES_DEF.slice(),
    couples: [["sumF", "attenteMax"], ["sumF", "etirementMax"], ["sumF", "etirementMoyMax"], ["sumF", "aireParTacheMax"], ["sumF", "partDueMax"]],
    politiques: POLITIQUES_REF,
    experiences: [
      { id: "E0", titre: "Le plus long séjour est-il dégénéré ?", question: "Le plus long séjour est-il dégénéré ?",
        facteurs: [{ nom: "cv", niveaux: [0.25, 1, 2] }], figures: ["boites", "diagnostic"] },
      { id: "E1", titre: "Effet de la charge", question: "Quel est l'effet de la charge ?", facteurs: [{ nom: "charge", niveaux: [0.5, 0.7, 0.9, 1, 1.1] }] },
      { id: "E2", titre: "Effet de la dispersion", question: "Quel est l'effet de la dispersion des durées ?", facteurs: [{ nom: "cv", niveaux: [0.25, 1, 2, 3] }] },
      { id: "E3", titre: "Désalignement agents–tailles", question: "Quel est l'effet du désalignement agents–tailles ?",
        facteurs: [{ nom: "concentration", niveaux: [1, 3, 10] }, { nom: "correlation", niveaux: [0, 0.5, 1] }], figures: ["boites", "chaleur"] },
      { id: "E4", titre: "Parallélisme", question: "Quel est l'effet du parallélisme, à charge fixée ?", facteurs: [{ nom: "m", niveaux: [1, 2, 4, 10] }] },
      { id: "E5", titre: "Poids et échéances", question: "Que changent les poids et les échéances ?",
        fixes: { poids: "entiers", poidsMax: 10, echeances: true },
        facteurs: [{ nom: "marge", niveaux: [{ etiquette: "serrée", reglages: { margeMin: 0, margeMax: 0.5 } }, { etiquette: "large", reglages: { margeMin: 2, margeMax: 6 } }] }],
        couplesEnPlus: [["sumWTn", "aireParTacheMax"]] },
      { id: "E6", titre: "Mémoire", question: "Quel est l'effet de la mémoire ?", fixes: { concentration: 10, correlation: 1 },
        facteurs: [{ nom: "memoire", niveaux: ["rancuniere", 500, 50] }] },
    ],
  };
  const C1 = {
    version: 1,
    nom: "C1 : désalignement × charge",
    base: { ...BASE_REF, concentration: 3 },
    graines: Array.from({ length: 50 }, (_, k) => 1000 + k),
    couples: [["sumF", "aireParTacheMax"], ["sumF", "etirementMoyMax"], ["sumF", "partDueMax"]],
    politiques: POLITIQUES_REF,
    experiences: [
      { id: "C1", titre: "Désalignement × charge", question: "Le désalignement agents–tailles coûte-t-il plus quand la charge monte ?",
        facteurs: [{ nom: "charge", niveaux: [0.7, 0.9, 1] }, { nom: "correlation", niveaux: [0, 0.25, 0.5, 0.75, 1] }], figures: ["chaleur"] },
    ],
  };
  const C2 = {
    version: 1,
    nom: "C2 : matrice croisée",
    base: { ...BASE_REF, echeances: true },
    graines: GRAINES_DEF.slice(),
    couples: T.MODES.map(M => ["sumF", mesureMode(M)]),
    politiques: POLITIQUES_REF,
    experiences: [
      { id: "C2", titre: "Matrice croisée", question: "Piloter avec un mode atteint-il le front mesuré dans un autre ?",
        facteurs: [{ nom: "mode_pilote", niveaux: T.MODES.slice() },
          { nom: "configuration", niveaux: [{ etiquette: "référence", reglages: {} }, { etiquette: "difficile", reglages: { concentration: 10, correlation: 1 } }] }],
        epsilon: "mode_pilote", figures: ["matrice"] },
    ],
  };
  const PRESETS = { reference: REFERENCE, c1: C1, c2: C2 };

  /* ---------- Lecture d'une campagne : { camp } ou { erreurs: [{ chemin, message }] } ---------- */
  const estObjet = o => o !== null && typeof o === "object" && !Array.isArray(o);
  const court = v => { let s; try { s = JSON.stringify(v); } catch (e) { s = String(v); } return s === undefined ? String(v) : s.length > 40 ? s.slice(0, 39) + "…" : s; };
  /** Grille de paramètres : { grille: "log" | "lineaire", de, a, points, zero } → valeurs (4 chiffres significatifs) */
  function grille(g) {
    const K = g.points - (g.zero ? 1 : 0), L = g.zero ? [0] : [];
    for (let k = 0; k < K; k++) {
      const v = K === 1 ? g.de : g.grille === "log" ? g.de * Math.pow(g.a / g.de, k / (K - 1)) : g.de + (g.a - g.de) * k / (K - 1);
      L.push(Number(v.toPrecision(4)));
    }
    return [...new Set(L)];
  }
  /** Réglage résolu : base, puis fixes, puis les niveaux ; « cv » appliqué en dernier dans chaque objet */
  function applique(R, o) {
    for (const [k, v] of Object.entries(o)) if (k !== "cv") R[k] = v;
    if (o.cv !== undefined) {
      const v = o.cv;
      if (R.loi === "exponentielle" || R.loi === "lognormale") {
        if (v <= 1) { R.loi = "exponentielle"; R.cv = v; R.note = ""; } else { R.loi = "lognormale"; R.cvLog = v; R.note = "lognormale de même moyenne (CV > 1)"; }
      } else R.cv = v;
      R.cvVise = v;
    }
    return R;
  }
  /** Les réglages d'un niveau (valeur simple ou { etiquette, reglages }) */
  const reglagesNiveau = (f, v) => (estObjet(v) ? v.reglages : { [f.nom]: v });
  /** Étiquette d'un niveau (texte court) */
  function etiquette(f, v) {
    if (estObjet(v)) return v.etiquette;
    if (f.nom === "memoire") return v === "rancuniere" ? "rancunière" : `demi-vie ${v}`;
    if (v === null) return "égales";
    return String(v);
  }

  function lire(o) {
    const E = [], err = (chemin, message) => { if (E.length < 25) E.push({ chemin, message }); };
    if (!estObjet(o)) return { erreurs: [{ chemin: "", message: "la campagne doit être un objet JSON" }] };
    for (const k of Object.keys(o)) if (!["version", "nom", "base", "politiques", "couples", "graines", "experiences"].includes(k)) err(k, "champ inconnu");
    if (o.version !== VERSION) err("version", `version attendue : ${VERSION}`);
    if (o.nom !== undefined && typeof o.nom !== "string") err("nom", "texte attendu");
    // réglages : base, fixes, niveaux
    const cleOk = (k, chemin) => { if (!CLES.includes(k) && k !== "cv") { err(chemin, "réglage inconnu"); return false; } return true; };
    const valeurOk = (k, v, chemin) => {
      if (k === "mode") { if (!T.MODES.includes(v)) err(chemin, `mode inconnu (${T.MODES.join(", ")})`); }
      else if (k === "mode_pilote") { if (v !== null && !T.MODES.includes(v)) err(chemin, `mode inconnu (${T.MODES.join(", ")}), ou null`); }
      else if (k === "memoire") { if (v !== "rancuniere" && !(typeof v === "number" && v > 0 && v <= T.LIM.h)) err(chemin, "« rancuniere » ou une demi-vie > 0"); }
      else if (k === "memoire_mesure") { if (v !== "rancuniere" && v !== "politique") err(chemin, "« rancuniere » ou « politique »"); }
      else if (k === "gamma") { if (!(typeof v === "number" && v >= 0 && v <= T.LIM.gamma)) err(chemin, `nombre de 0 à ${T.LIM.gamma}`); }
      else if (k === "cv") { if (!(typeof v === "number" && v >= 0 && v <= 10)) err(chemin, "CV de 0 à 10"); }
    };
    const objetReglages = (x, chemin) => {
      if (!estObjet(x)) { err(chemin, "objet attendu"); return {}; }
      for (const [k, v] of Object.entries(x)) if (cleOk(k, `${chemin}.${k}`)) valeurOk(k, v, `${chemin}.${k}`);
      return x;
    };
    const base = o.base === undefined ? (err("base", "champ manquant"), {}) : objetReglages(o.base, "base");
    // politiques
    const pol = estObjet(o.politiques) ? o.politiques : (err("politiques", o.politiques === undefined ? "champ manquant" : "objet attendu"), {});
    for (const k of Object.keys(pol)) if (!["familles", "maxetat", "alpha", "beta", "graineAlea"].includes(k)) err(`politiques.${k}`, "champ inconnu");
    const familles = Array.isArray(pol.familles) ? pol.familles : (err("politiques.familles", "liste attendue"), []);
    familles.forEach((f, i) => { if (!T.POLITIQUES.includes(f)) err(`politiques.familles[${i}]`, `famille inconnue (${T.POLITIQUES.join(", ")})`); });
    const normes = pol.maxetat === undefined ? ["u"] : pol.maxetat;
    if (!Array.isArray(normes) || !normes.length || !normes.every(x => x === "u" || x === "ulam")) err("politiques.maxetat", "liste de « u », « ulam »");
    const lisGrille = (g, chemin, def) => {
      if (g === undefined) return def;
      if (!estObjet(g)) { err(chemin, "objet attendu"); return def; }
      for (const k of Object.keys(g)) if (!["grille", "de", "a", "points", "zero"].includes(k)) err(`${chemin}.${k}`, "champ inconnu");
      const G = { grille: g.grille ?? "lineaire", de: g.de, a: g.a, points: g.points, zero: !!g.zero };
      if (!["log", "lineaire"].includes(G.grille)) err(`${chemin}.grille`, "« log » ou « lineaire »");
      if (!(typeof G.de === "number" && typeof G.a === "number" && G.de >= 0 && G.a >= G.de && G.a <= 1e6)) err(chemin, "bornes de ≥ 0 et a ≥ de");
      else if (G.grille === "log" && !(G.de > 0)) err(`${chemin}.de`, "grille log : de > 0");
      if (!(Number.isInteger(G.points) && G.points >= (G.zero ? 2 : 1) && G.points <= 200)) err(`${chemin}.points`, "entier de 1 à 200");
      return G;
    };
    const alpha = lisGrille(pol.alpha, "politiques.alpha", { grille: "lineaire", de: 0, a: 2, points: 9, zero: false });
    const beta = lisGrille(pol.beta, "politiques.beta", { grille: "lineaire", de: 0, a: 1, points: 9, zero: false });
    const graineAlea = pol.graineAlea ?? 1;
    if (!Number.isInteger(graineAlea)) err("politiques.graineAlea", "entier attendu");
    // couples
    const lisCouples = (L, chemin) => {
      if (!Array.isArray(L)) { err(chemin, "liste de paires [efficacité, équité]"); return []; }
      L.forEach((c, i) => {
        if (!Array.isArray(c) || c.length !== 2) err(`${chemin}[${i}]`, "paire [efficacité, équité]");
        else c.forEach((m, q) => { if (!MESURES.includes(m)) err(`${chemin}[${i}][${q}]`, `mesure inconnue : ${court(m)}`); });
      });
      return L;
    };
    const couples = o.couples === undefined ? (err("couples", "champ manquant"), []) : lisCouples(o.couples, "couples");
    // graines
    const graines = o.graines === undefined ? GRAINES_DEF.slice() : o.graines;
    if (!Array.isArray(graines) || !graines.length || !graines.every(g => Number.isInteger(g) && Math.abs(g) <= 1e9)) err("graines", "liste d'entiers");
    else if (new Set(graines).size !== graines.length) err("graines", "graines en double");
    // expériences
    const exps = Array.isArray(o.experiences) && o.experiences.length ? o.experiences : (err("experiences", "liste non vide attendue"), []);
    const ids = new Set();
    exps.forEach((x, e) => {
      const c = `experiences[${e}]`;
      if (!estObjet(x)) { err(c, "objet attendu"); return; }
      for (const k of Object.keys(x)) if (!["id", "titre", "question", "facteurs", "fixes", "couplesEnPlus", "figures", "epsilon"].includes(k)) err(`${c}.${k}`, "champ inconnu");
      if (typeof x.id !== "string" || !/^[A-Za-z0-9_-]{1,24}$/.test(x.id)) err(`${c}.id`, "identifiant (lettres, chiffres, - et _)");
      else if (ids.has(x.id)) err(`${c}.id`, "identifiant en double"); else ids.add(x.id);
      for (const k of ["titre", "question"]) if (typeof x[k] !== "string" || !x[k].trim()) err(`${c}.${k}`, "texte attendu");
      if (x.fixes !== undefined) objetReglages(x.fixes, `${c}.fixes`);
      if (x.couplesEnPlus !== undefined) lisCouples(x.couplesEnPlus, `${c}.couplesEnPlus`);
      if (x.figures !== undefined && !(Array.isArray(x.figures) && x.figures.every(f => FIGURES.includes(f)))) err(`${c}.figures`, `liste parmi ${FIGURES.join(", ")}`);
      if (!Array.isArray(x.facteurs) || x.facteurs.length < 1 || x.facteurs.length > 2) { err(`${c}.facteurs`, "un ou deux facteurs"); return; }
      if (x.figures && x.figures.includes("chaleur") && x.facteurs.length !== 2) err(`${c}.figures`, "carte de chaleur : deux facteurs");
      if (x.epsilon !== undefined && !x.facteurs.some(f => estObjet(f) && f.nom === x.epsilon)) err(`${c}.epsilon`, "le nom d'un des facteurs");
      if (x.figures && x.figures.includes("matrice") && x.epsilon === undefined) err(`${c}.figures`, "matrice : il faut epsilon");
      x.facteurs.forEach((f, q) => {
        const cf = `${c}.facteurs[${q}]`;
        if (!estObjet(f)) { err(cf, "objet attendu"); return; }
        for (const k of Object.keys(f)) if (!["nom", "niveaux", "libelle"].includes(k)) err(`${cf}.${k}`, "champ inconnu");
        if (typeof f.nom !== "string" || !f.nom) err(`${cf}.nom`, "texte attendu");
        if (!Array.isArray(f.niveaux) || !f.niveaux.length) { err(`${cf}.niveaux`, "liste non vide"); return; }
        f.niveaux.forEach((v, k) => {
          const cn = `${cf}.niveaux[${k}]`;
          if (estObjet(v)) {
            for (const kk of Object.keys(v)) if (!["etiquette", "reglages"].includes(kk)) err(`${cn}.${kk}`, "champ inconnu");
            if (typeof v.etiquette !== "string" || !v.etiquette) err(`${cn}.etiquette`, "texte attendu");
            objetReglages(v.reglages, `${cn}.reglages`);
          } else if (cleOk(f.nom, `${cf}.nom`)) valeurOk(f.nom, v, cn);
        });
      });
    });
    if (E.length) return { erreurs: E };
    // chaque case doit donner des réglages valides
    const camp = {
      version: VERSION, nom: typeof o.nom === "string" ? o.nom : "", base: { ...base }, graines: graines.slice(), couples: couples.map(c => c.slice()),
      politiques: { familles: familles.slice(), maxetat: normes.slice(), alpha, beta, graineAlea },
      experiences: exps.map(x => ({ id: x.id, titre: x.titre, question: x.question, facteurs: x.facteurs.map(f => ({ ...f, niveaux: f.niveaux.slice() })),
        fixes: x.fixes ? { ...x.fixes } : {}, couplesEnPlus: (x.couplesEnPlus || []).map(c => c.slice()), figures: x.figures ? x.figures.slice() : ["boites"],
        ...(x.epsilon !== undefined ? { epsilon: x.epsilon } : {}) })),
    };
    camp.experiences.forEach((x, e) => {
      const C = cases(x);
      for (const cell of C) {
        const R = resoudre(camp, x, cell), c = `experiences[${e}] (${cell.etiquette})`;
        const ng = T.normGen({ ...gen(R), graine: camp.graines[0] }, true);
        if (ng.erreur) { err(c, `générateur : ${ng.champ} = ${court(ng.valeur)} refusé`); continue; }
        for (const [a, b] of [...camp.couples, ...x.couplesEnPlus])
          for (const m of [a, b]) if (!R.echeances && AVEC_ECHEANCES.includes(m)) err(c, `${m} demande des échéances (echeances = true)`);
      }
      // epsilon : les niveaux comparés doivent partager l'instance (mêmes réglages du générateur)
      if (x.epsilon !== undefined) {
        const fe = x.facteurs.findIndex(f => f.nom === x.epsilon), vus = new Map();
        C.forEach(cell => {
          const autre = cell.valeurs.map((v, q) => (q === fe ? null : etiquette(x.facteurs[q], v))).join("|"), g = JSON.stringify(gen(resoudre(camp, x, cell)));
          if (vus.has(autre) && vus.get(autre) !== g) err(`experiences[${e}].epsilon`, "le facteur comparé ne doit pas changer l'instance (réglages du générateur)");
          vus.set(autre, g);
        });
      }
    });
    return E.length ? { erreurs: E } : { camp };
  }

  /* ---------- Plan : expériences × niveaux × graines ---------- */
  /** Cases d'une expérience : produit cartésien des niveaux (le premier facteur à l'extérieur) ; idx : indices des niveaux */
  function cases(x) {
    const [f1, f2] = x.facteurs, L = [];
    f1.niveaux.forEach((v1, i1) => {
      if (!f2) { L.push({ valeurs: [v1], idx: [i1], etiquette: etiquette(f1, v1), etiquettes: [etiquette(f1, v1)] }); return; }
      f2.niveaux.forEach((v2, i2) => L.push({ valeurs: [v1, v2], idx: [i1, i2], etiquette: `${etiquette(f1, v1)} · ${etiquette(f2, v2)}`, etiquettes: [etiquette(f1, v1), etiquette(f2, v2)] }));
    });
    return L;
  }
  /** Réglage complet d'une case : { …générateur, mode, mode_pilote, memoire, memoire_mesure, gamma, note, cvVise } */
  function resoudre(camp, x, cell) {
    const R = { ...T.GEN_DEF, mode: "constant", mode_pilote: null, memoire: "rancuniere", memoire_mesure: "rancuniere", gamma: 2, note: "", cvVise: null };
    delete R.famille; delete R.graine;
    applique(R, camp.base); applique(R, x.fixes);
    x.facteurs.forEach((f, q) => applique(R, reglagesNiveau(f, cell.valeurs[q])));
    if (R.cvVise === null && (R.loi === "exponentielle" || R.loi === "lognormale")) R.cvVise = R.loi === "exponentielle" ? R.cv : R.cvLog;
    return R;
  }
  const gen = R => { const g = {}; for (const k of CLES_GEN) g[k] = R[k]; return g; };
  const demiVie = R => (R.memoire === "rancuniere" ? null : R.memoire);
  /** Règle des politiques qui lisent u, et règle des mesures dérivées de u (réglages pour T.regle) */
  const reglePilote = R => ({ mode: R.mode_pilote || R.mode, demiVie: demiVie(R), gamma: R.gamma });
  const regleMesure = R => ({ mode: R.mode, demiVie: R.memoire_mesure === "politique" ? demiVie(R) : null, gamma: R.gamma });
  /** Liste des exécutions (une par expérience, case, graine) ; essai : les 3 premières graines */
  function plan(camp, essai = false) {
    const graines = essai ? camp.graines.slice(0, 3) : camp.graines, L = [];
    camp.experiences.forEach((x, e) => cases(x).forEach((cell, k) => {
      const R = resoudre(camp, x, cell);
      graines.forEach((g, s) => L.push({ e, k, s, cell, R, graine: g, cle: JSON.stringify([gen(R), reglePilote(R), regleMesure(R), g]) }));
    }));
    return L;
  }
  /** La politique lit-elle u ? (sinon son ordonnancement ne dépend ni du mode ni de la mémoire) */
  const litU = spec => spec.pol === "maxetat" || ((spec.pol === "h_spt" || spec.pol === "h_wspt") && spec.alpha !== 0) || (spec.pol === "h_edf" && spec.beta !== 0);
  /** Politiques testées : { id, famille, param, spec, litU } */
  function politiques(camp) {
    const P = camp.politiques, L = [], a = grille(P.alpha), b = grille(P.beta);
    for (const f of T.CLASSIQUES) if (P.familles.includes(f)) L.push({ id: f, famille: f, param: "", spec: { pol: f, graineAlea: P.graineAlea } });
    if (P.familles.includes("maxetat")) for (const nm of P.maxetat) L.push({ id: `maxetat:${nm}`, famille: "maxetat", param: nm, spec: { pol: "maxetat", norm: nm } });
    for (const h of T.HYBRIDES) if (P.familles.includes(h))
      for (const v of h === "h_edf" ? b : a) L.push({ id: `${h}:${v}`, famille: h, param: v, spec: { pol: h, [h === "h_edf" ? "beta" : "alpha"]: v } });
    for (const p of L) p.litU = litU(p.spec);
    return L;
  }
  /** Modes M des mesures aireParTache_M dont la campagne se sert */
  function modesMesures(camp) {
    const S = new Set();
    for (const c of [...camp.couples, ...camp.experiences.flatMap(x => x.couplesEnPlus)]) for (const m of c) if (MESURES_PAR_MODE.includes(m)) S.add(m.slice(13));
    return T.MODES.filter(M => S.has(M));
  }
  /** Colonnes de mesures de brut.csv : toutes, sauf les aireParTache_M dont la campagne ne se sert pas */
  const mesuresDe = camp => { const M = modesMesures(camp); return MESURES.filter(k => !MESURES_PAR_MODE.includes(k) || M.includes(k.slice(13))); };

  /* ---------- Évaluation d'une instance ---------- */
  const memeRegle = (a, b) => a === b || (a.mode === b.mode && (a.mode !== "puissance" || a.gamma === b.gamma) && a.delta.every((d, i) => d === b.delta[i]));
  /** Contexte de mesure d'une instance : règles, constantes (Σ p, Σ w p, n_i), machines de rejeu réutilisées */
  function contexteMesure(inst, R, modes = []) {
    const Gp = T.regle(reglePilote(R), inst), Gm = T.regle(regleMesure(R), inst), GM = {}, nb = new Int32Array(inst.n);
    for (const M of modes) GM[M] = T.regle({ mode: M, gamma: R.gamma }, inst);
    let SP = 0, SWP = 0;
    for (const x of inst.taches) { SP += x.p; SWP += x.w * x.p; nb[x.a]++; }
    return { Gp, Gm, GM, modes, echeances: R.echeances, SP, SWP, nb, m: T.machinesDe(inst), machines: new Map() };
  }
  /** Ordonnancement R rejoué avec la règle G (sans trajectoire gardée ; p : norme ℓp tenue au fil du calcul, ou 0) */
  function rejeu(inst, R, G, X, p) {
    const cle = G.mode + "|" + p;
    let L = X.machines.get(G);
    if (!L) X.machines.set(G, (L = {}));
    if (!L[cle]) L[cle] = new T.Machine(inst, G, { garde: false, p });
    return T.rejouer(inst, R.C, G, L[cle], X.m > 1 ? R.Mj : null);
  }
  /**
   * Toutes les mesures d'une politique pol (de politiques()) sur inst, dans le contexte X (contexteMesure) : les
   * calculs de l'onglet Tâches (evaluer : simuler ou ordonnancer, efficacite, equite) et les compléments.
   */
  function mesurer(inst, pol, X) {
    const Grun = pol.litU ? X.Gp : X.Gm;
    const R = T.parEvenements(Grun) ? T.simuler(inst, pol.spec, Grun) : T.ordonnancer(inst, pol.spec, Grun, { garde: false, p: P_NORME });
    const Rm = memeRegle(Grun, X.Gm) ? R : rejeu(inst, R, X.Gm, X, P_NORME);
    const e = T.efficacite(inst, R.C), q = T.equite(inst, Rm, { p: P_NORME }), c = T.complements(inst, Rm), o = {};
    for (const k of T.EFFICACITE) o[k] = e[k];
    for (const k of ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax"]) o[k] = q[k];
    Object.assign(o, c);
    o.sumTn = o.sumT / X.SP; o.sumWTn = o.sumWT / X.SWP;
    for (const M of X.modes) {
      const G = X.GM[M], RM = memeRegle(Grun, G) ? R : memeRegle(X.Gm, G) ? Rm : rejeu(inst, R, G, X, 0), A = T.critEtat(RM, 0).aires;
      let v = 0;
      for (let i = 0; i < inst.n; i++) if (X.nb[i]) v = Math.max(v, A[i] / X.nb[i]);
      o[mesureMode(M)] = v;
    }
    if (!X.echeances) for (const k of AVEC_ECHEANCES) o[k] = null;
    return o;
  }
  function evaluerInstance(run, pols, modes = []) {
    const inst = T.generer({ ...gen(run.R), graine: run.graine }), X = contexteMesure(inst, run.R, modes), r = T.resume(inst);
    return { stats: { charge: r.charge, cv: r.cv, pmax: r.pmax, H: inst.horizon }, mesures: pols.map(p => mesurer(inst, p, X)) };
  }

  /* ---------- Sur le front d'une instance ---------- */
  const egal = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
  /**
   * Nombres d'un front, sur des points { x, y, id } (à minimiser) : { taille (du front), xRef, yRef, gainGratuit, polGain,
   * coude, gainCoude, polCoude, gainMax, prixMax, polPrix, prix50, polPrix50, prix90, polPrix90, surAbsMax, surAbs90 } ;
   * null s'il n'y a aucun point fini. À égalité de points, la première politique de la liste (T.frontiere).
   */
  function troisNombres(pts) {
    const F = T.frontiere(pts);
    if (!F.length) return null;
    const A = F[0], B = F[F.length - 1], x0 = A.x, y0 = A.y;
    const cout = q => (x0 > 0 ? (q.x - x0) / x0 : egal(q.x, x0) ? 0 : Infinity), gain = q => (y0 > 0 ? (y0 - q.y) / y0 : 0);
    let G = A;
    for (const q of F) if (cout(q) < 0.01 && gain(q) > gain(G)) G = q;
    let K = null, dk = 0;
    if (F.length >= 3 && y0 > 0 && Number.isFinite(cout(B))) {
      const XB = cout(B), YB = B.y / y0;                      // corde de A = (0, 1) à B = (XB, YB)
      for (let k = 1; k < F.length - 1; k++) { const q = F[k], d = Math.abs(XB * (q.y / y0 - 1) - (YB - 1) * cout(q)); if (d > dk) { dk = d; K = q; } }
    }
    // prix à X % : le premier point du front (surcoût croissant, gain croissant) dont le gain atteint X % du gain de B
    const gm = gain(B), atteint = X => F.find(q => gain(q) >= X * gm - 1e-12);
    const P50 = atteint(0.5), P90 = atteint(0.9);
    return { taille: F.length, xRef: x0, yRef: y0, gainGratuit: gain(G), polGain: G.id, coude: K ? cout(K) : NaN, gainCoude: K ? gain(K) : NaN,
      polCoude: K ? K.id : "", gainMax: gm, prixMax: cout(B), polPrix: B.id, prix50: cout(P50), polPrix50: P50.id, prix90: cout(P90), polPrix90: P90.id,
      surAbsMax: B.x - x0, surAbs90: P90.x - x0 };
  }
  /** Points sur le front (à égalité près, doublons compris : deux politiques confondues y sont toutes deux) */
  function surLeFront(pts) {
    const F = T.frontiere(pts);
    return pts.map(p => F.some(f => egal(f.x, p.x) && egal(f.y, p.y)));
  }
  /**
   * Indicateur ε additif. niveaux : une liste de points { x, y } par niveau L (même instance). G : front de tous les
   * points ; A, son point le plus efficace ; coordonnées relatives ((x − x_A) / x_A, y / y_A) (sans division si x_A
   * ou y_A ≤ 0). ε_L = max_{g ∈ G} min_{f ∈ F_L} max(f_x − g_x, f_y − g_y) (0 si F_L atteint G ; < 10⁻¹² compté 0).
   * Renvoie { tailleG, eps: [{ eps, taille }] } ou null (aucun point fini).
   */
  function epsilonAdditif(niveaux) {
    const G = T.frontiere(niveaux.flat());
    if (!G.length) return null;
    const A = G[0], rx = v => (A.x > 0 ? (v - A.x) / A.x : v - A.x), ry = v => (A.y > 0 ? v / A.y : v);
    const g = G.map(q => [rx(q.x), ry(q.y)]);
    return { tailleG: G.length, eps: niveaux.map(L => {
      const F = T.frontiere(L).map(q => [rx(q.x), ry(q.y)]);
      if (!F.length) return { eps: NaN, taille: 0 };
      let e = 0;
      for (const [gx, gy] of g) { let mn = Infinity; for (const [fx, fy] of F) { const d = Math.max(fx - gx, fy - gy); if (d < mn) mn = d; } if (mn > e) e = mn; }
      return { eps: e < 1e-12 ? 0 : e, taille: F.length };
    }) };
  }
  /** Quantile q (interpolation linéaire, « type 7 ») d'une liste triée */
  function quantile(s, q) {
    if (!s.length) return NaN;
    const h = (s.length - 1) * q, a = Math.floor(h), b = Math.min(s.length - 1, a + 1);
    return s[a] + (h - a) * (s[b] - s[a]);
  }
  const mediane = L => quantile(L.slice().sort((a, b) => a - b), 0.5);
  /** { n, q10, q25, med, q75, q90 } des valeurs finies de L */
  function resumeStat(L) {
    const s = L.filter(Number.isFinite).sort((a, b) => a - b);
    return { n: s.length, q10: quantile(s, 0.1), q25: quantile(s, 0.25), med: quantile(s, 0.5), q75: quantile(s, 0.75), q90: quantile(s, 0.9) };
  }

  /* ---------- Colonnes des fichiers ---------- */
  const COL_RUN = ["experience", "niveau", "facteur1", "valeur1", "facteur2", "valeur2", "graine"];
  const COL_REG = [...CLES_GEN, "mode", "mode_pilote", "memoire", "memoire_mesure", "gamma", "cv_vise", "note"];
  const COL_INST = ["charge_obtenue", "cv_obtenu", "pmax", "horizon"];
  const colBrut = mesures => [...COL_RUN, ...COL_REG, ...COL_INST, "politique", "famille", "parametre", ...mesures];
  const COL_BRUT = colBrut(MESURES);                                    // (sans les aireParTache_M non utilisées)
  const COL_SYNTH = [...COL_RUN, "efficacite", "equite", "taille_front", "efficacite_ref", "equite_ref", "gain_gratuit", "politique_gain_gratuit",
    "cout_coude", "gain_coude", "politique_coude", "gain_max", "prix_max", "politique_prix_max", "prix_50", "politique_prix_50", "prix_90", "politique_prix_90",
    "surcout_absolu_max", "surcout_absolu_90"];
  const COL_ANALYSE = ["tableau", "experience", "niveau", "efficacite", "equite", "famille", "statistique", "valeur", "n"];
  const COL_EPS = ["experience", "facteur_compare", "niveau_compare", "autre_facteur", "autre_niveau", "graine", "efficacite", "equite",
    "epsilon", "taille_front_global", "taille_front_niveau"];
  const valeurCSV = v => {
    if (v === null || v === undefined || (typeof v === "number" && Number.isNaN(v))) return "";
    if (v === Infinity) return "inf";
    if (v === -Infinity) return "-inf";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const ligneCSV = L => L.map(valeurCSV).join(",");
  const valeurNiveau = (f, v) => (estObjet(v) ? v.etiquette : v);

  /* ---------- Exécution ---------- */
  /**
   * Exécuteur pas à pas (Worker et ligne de commande) : suivant() évalue une exécution du plan ; une instance déjà
   * évaluée (mêmes réglages, même graine, dans une autre expérience) n'est pas recalculée.
   * resultats() : { brut, synthese, analyse, epsilon (textes CSV ; epsilon : null sans indicateur ε), agregats (pour
   * les figures et le résumé), n (instances), uniques }.
   */
  function executeur(camp, essai = false) {
    const P = plan(camp, essai), pols = politiques(camp), modes = modesMesures(camp), mesures = mesuresDe(camp), cache = new Map();
    const parId = new Map(pols.map(p => [p.id, p])), familles = [...new Set(pols.map(p => p.famille))];
    const nG = essai ? Math.min(3, camp.graines.length) : camp.graines.length;
    const brut = [ligneCSV(colBrut(mesures))], synth = [ligneCSV(COL_SYNTH)];
    const ag = grille(camp.politiques.alpha).filter(v => v > 0);
    const agregats = camp.experiences.map(x => {
      const C = cases(x), couples = [...camp.couples, ...x.couplesEnPlus];
      const A = { id: x.id, question: x.question, facteurs: x.facteurs.map(f => ({ nom: f.nom, libelle: f.libelle || null, valeurs: f.niveaux.map(v => valeurNiveau(f, v)) })),
        cases: C.map(c => c.etiquettes), couples, figures: x.figures, familles, alpha: ag.length ? [ag[0], ag[ag.length - 1]] : null,
        par: couples.map(() => C.map(() => ({ gainGratuit: [], coude: [], gainMax: [], prixMax: [], prix50: [], prix90: [] }))), diag: C.map(() => ({ min: [], med: [] })),
        analyse: couples.map(() => ({ n: 0, presence: {}, nCoude: 0, alpha: [], beta: [], equitable: C.map(() => ({})) })) };
      if (x.epsilon !== undefined) {
        const fe = x.facteurs.findIndex(f => f.nom === x.epsilon), fo = x.facteurs.length > 1 ? 1 - fe : -1;
        A.eps = { fe, fo, facteur: x.epsilon, niveaux: x.facteurs[fe].niveaux.map(v => valeurNiveau(x.facteurs[fe], v)),
          autres: fo < 0 ? [""] : x.facteurs[fo].niveaux.map(v => valeurNiveau(x.facteurs[fo], v)), autreNom: fo < 0 ? "" : x.facteurs[fo].nom,
          pts: [], val: null };
      }
      return A;
    });
    let q = 0, uniques = 0;
    function suivant() {
      const run = P[q++], x = camp.experiences[run.e], A = agregats[run.e];
      let ev = cache.get(run.cle);
      if (!ev) { ev = evaluerInstance(run, pols, modes); cache.set(run.cle, ev); uniques++; }
      const [f1, f2] = x.facteurs, R = run.R;
      const runCols = [x.id, run.cell.etiquette, f1.nom, valeurNiveau(f1, run.cell.valeurs[0]), f2 ? f2.nom : "", f2 ? valeurNiveau(f2, run.cell.valeurs[1]) : "", run.graine];
      const regCols = [...CLES_GEN.map(k => R[k]), R.mode, R.mode_pilote || R.mode, R.memoire, R.memoire_mesure, R.mode === "puissance" || R.mode_pilote === "puissance" || modes.includes("puissance") ? R.gamma : "", R.cvVise, R.note];
      const instCols = [ev.stats.charge, ev.stats.cv, ev.stats.pmax, ev.stats.H];
      pols.forEach((p, k) => brut.push(ligneCSV([...runCols, ...regCols, ...instCols, p.id, p.famille, p.param, ...mesures.map(m => ev.mesures[k][m])])));
      const epsPts = A.eps ? [] : null;
      A.couples.forEach(([cx, cy], c) => {
        const pts = pols.map((p, k) => ({ x: ev.mesures[k][cx], y: ev.mesures[k][cy], id: p.id })).filter(o => o.x !== null && o.y !== null);
        if (epsPts) epsPts.push(pts);
        const r = troisNombres(pts);
        if (!r) return;
        synth.push(ligneCSV([...runCols, cx, cy, r.taille, r.xRef, r.yRef, r.gainGratuit, r.polGain, r.coude, r.gainCoude, r.polCoude, r.gainMax, r.prixMax, r.polPrix,
          r.prix50, r.polPrix50, r.prix90, r.polPrix90, r.surAbsMax, r.surAbs90]));
        const B = A.par[c][run.k];
        B.gainGratuit.push(r.gainGratuit); B.coude.push(r.coude); B.gainMax.push(r.gainMax); B.prixMax.push(r.prixMax); B.prix50.push(r.prix50); B.prix90.push(r.prix90);
        // analyse : familles sur le front, paramètre au coude, famille la plus équitable
        const N = A.analyse[c], dans = surLeFront(pts), vues = new Set();
        N.n++;
        pts.forEach((o, k) => { if (dans[k]) vues.add(parId.get(o.id).famille); });
        for (const f of vues) N.presence[f] = (N.presence[f] || 0) + 1;
        if (r.polCoude) {
          N.nCoude++;
          const pk = parId.get(r.polCoude);
          if (pk.famille === "h_spt" || pk.famille === "h_wspt") N.alpha.push(pk.param); else if (pk.famille === "h_edf") N.beta.push(pk.param);
        }
        const fe = parId.get(r.polPrix).famille, Q = N.equitable[run.k];
        Q[fe] = (Q[fe] || 0) + 1;
      });
      if (epsPts) {
        const E = A.eps, o = E.fo < 0 ? 0 : run.cell.idx[E.fo], L = run.cell.idx[E.fe];
        ((E.pts[o] = E.pts[o] || [])[run.s] = E.pts[o][run.s] || [])[L] = epsPts;
      }
      const fp = ev.mesures.map(m => m.fSurP);
      A.diag[run.k].min.push(Math.min(...fp)); A.diag[run.k].med.push(mediane(fp));
      return q < P.length;
    }
    /** analyse.csv (format long) */
    function analyse() {
      const L = [ligneCSV(COL_ANALYSE)];
      camp.experiences.forEach((x, e) => {
        const A = agregats[e];
        A.couples.forEach(([cx, cy], c) => {
          const N = A.analyse[c];
          for (const f of familles) L.push(ligneCSV(["presence", x.id, "", cx, cy, f, "part", N.n ? (N.presence[f] || 0) / N.n : NaN, N.n]));
          for (const [nom, V] of [["h_spt+h_wspt", N.alpha], ["h_edf", N.beta]]) {
            L.push(ligneCSV(["parametre_coude", x.id, "", cx, cy, nom, "coudes", V.length, N.nCoude]));
            const S = resumeStat(V);
            for (const [k, v] of [["q10", S.q10], ["q25", S.q25], ["mediane", S.med], ["q75", S.q75], ["q90", S.q90]]) L.push(ligneCSV(["parametre_coude", x.id, "", cx, cy, nom, k, v, S.n]));
          }
          A.cases.forEach((et, k) => {
            const Q = N.equitable[k], n = Object.values(Q).reduce((s, v) => s + v, 0);
            for (const f of familles) if (Q[f]) L.push(ligneCSV(["plus_equitable", x.id, et.join(" · "), cx, cy, f, "graines", Q[f], n]));
          });
        });
      });
      return L.join("\n") + "\n";
    }
    /** epsilon.csv, et les ε dans les agrégats (val[o][L][c] : liste sur les graines) */
    function epsilons() {
      if (!agregats.some(A => A.eps)) return null;
      const L = [ligneCSV(COL_EPS)];
      camp.experiences.forEach((x, e) => {
        const A = agregats[e], E = A.eps;
        if (!E) return;
        E.val = E.autres.map(() => E.niveaux.map(() => A.couples.map(() => [])));
        E.autres.forEach((au, o) => (E.pts[o] || []).forEach((parNiveau, s) => {
          if (!parNiveau || parNiveau.length < E.niveaux.length || parNiveau.some(v => !v)) return;
          A.couples.forEach(([cx, cy], c) => {
            const r = epsilonAdditif(parNiveau.map(P => P[c]));
            if (!r) return;
            r.eps.forEach((v, l) => {
              E.val[o][l][c].push(v.eps);
              L.push(ligneCSV([x.id, E.facteur, E.niveaux[l], E.autreNom, au, camp.graines[s], cx, cy, v.eps, r.tailleG, v.taille]));
            });
          });
        }));
        E.pts = null;
      });
      return L.join("\n") + "\n";
    }
    let fin = null;
    return {
      total: P.length, politiques: pols.length, suivant,
      get fait() { return q; },
      resultats: () => {
        if (!fin) {
          const eps = epsilons();
          fin = { brut: brut.join("\n") + "\n", synthese: synth.join("\n") + "\n", analyse: analyse(), epsilon: eps, agregats, n: P.length, uniques, essai, nGraines: nG };
        }
        return fin;
      },
    };
  }
  /** Toute la campagne d'un coup (Node, tests) ; progres(fait, total) appelé après chaque instance */
  function executer(camp, { essai = false, progres } = {}) {
    const X = executeur(camp, essai);
    while (X.fait < X.total) { X.suivant(); if (progres) progres(X.fait, X.total); }
    return X.resultats();
  }
  /**
   * Estimation du temps total, avant de lancer : la première instance de chaque expérience est mesurée (now() en ms),
   * puis multipliée par le nombre d'instances de l'expérience qui seront calculées (celles déjà vues dans une
   * expérience précédente sont reprises). { parInstance (moyenne, ms), total (ms), n, uniques }.
   */
  function estimer(camp, essai, now) {
    const P = plan(camp, essai), pols = politiques(camp), modes = modesMesures(camp), vues = new Set();
    let total = 0, somme = 0, k = 0;
    camp.experiences.forEach((x, e) => {
      const L = P.filter(r => r.e === e);
      let neuves = 0;
      for (const r of L) if (!vues.has(r.cle)) { vues.add(r.cle); neuves++; }
      const t0 = now(); evaluerInstance(L[0], pols, modes); const dt = now() - t0;
      total += dt * neuves; somme += dt; k++;
    });
    return { parInstance: somme / k, total, n: P.length, uniques: vues.size };
  }
  /**
   * Tableaux de la page « Résumé » : un par couple (efficacité, équité), une ligne par (expérience, niveau : k, indice
   * de la case), et pour gain maximal, prix à 90 % et gain gratuit : { n, q10, med, q90 } sur les graines.
   */
  function resume(agregats) {
    const T2 = new Map();
    for (const A of agregats) A.couples.forEach(([cx, cy], c) => {
      const cle = cx + "|" + cy;
      if (!T2.has(cle)) T2.set(cle, { couple: [cx, cy], lignes: [] });
      A.cases.forEach((et, k) => {
        const B = A.par[c][k];
        T2.get(cle).lignes.push({ experience: A.id, k, niveau: et, gainMax: resumeStat(B.gainMax), prix90: resumeStat(B.prix90), gainGratuit: resumeStat(B.gainGratuit) });
      });
    });
    return [...T2.values()];
  }
  /** campagne.json : la configuration exacte (réglages résolus de chaque case compris), la date, le code */
  function descriptif(camp, { date, git, code, essai } = {}) {
    return {
      campagne: camp,
      cases: camp.experiences.map(x => ({ id: x.id, cases: cases(x).map(c => {
        const R = resoudre(camp, x, c);
        return { niveau: c.etiquette, reglages: { ...R, mode_pilote: R.mode_pilote || R.mode } };
      }) })),
      graines: essai ? camp.graines.slice(0, 3) : camp.graines, essai: !!essai,
      politiques: politiques(camp).map(p => ({ id: p.id, famille: p.famille, parametre: p.param, lit_u: p.litU })),
      date: date || null, git: git || null, code: code || null,
    };
  }

  /** JSON lisible (indentation de 2, listes de scalaires sur une ligne) ; relu par JSON.parse, il redonne l'objet */
  function texteJSON(v, ind = "") {
    if (Array.isArray(v)) {
      if (v.every(x => x === null || typeof x !== "object")) return "[" + v.map(x => JSON.stringify(x)).join(", ") + "]";
      return "[\n" + v.map(x => ind + "  " + texteJSON(x, ind + "  ")).join(",\n") + "\n" + ind + "]";
    }
    if (v && typeof v === "object") {
      const E = Object.entries(v).filter(([, x]) => x !== undefined);
      if (!E.length) return "{}";
      return "{\n" + E.map(([k, x]) => ind + "  " + JSON.stringify(k) + ": " + texteJSON(x, ind + "  ")).join(",\n") + "\n" + ind + "}";
    }
    return JSON.stringify(v) ?? "null";
  }
  /** Empreinte du code de calcul : SHA-256 des textes de mulberry (model.js), tachesModule et campagneModule */
  const empreinteCode = textes => sha256(textes.join("\n"));

  /* ---------- Empreinte SHA-256 (sans dépendance ; texte en UTF-8 ou octets) ---------- */
  const K256 = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
    0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
    0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138,
    0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624,
    0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f,
    0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const octets = d => (typeof d === "string" ? new TextEncoder().encode(d) : d);
  function sha256(d) {
    const m = octets(d), L = m.length, nb = ((L + 9 + 63) >> 6) << 6, b = new Uint8Array(nb);
    b.set(m); b[L] = 0x80;
    const dv = new DataView(b.buffer), bits = L * 8;
    dv.setUint32(nb - 8, Math.floor(bits / 0x100000000)); dv.setUint32(nb - 4, bits >>> 0);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
    const rot = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < nb; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + 4 * i);
      for (let i = 16; i < 64; i++) {
        const s0 = rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, bb, c, d2, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
        const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
        h = g; g = f; f = e; e = (d2 + t1) >>> 0; d2 = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += bb; H[2] += c; H[3] += d2; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return Array.from(H, x => x.toString(16).padStart(8, "0")).join("");
  }

  /* ---------- Archive ZIP (sans compression, noms en UTF-8) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /** fichiers : [{ nom, donnees (texte ou octets) }] → octets du .zip ; date : Date des fichiers (facultative) */
  function zip(fichiers, date = new Date(1980, 0, 1)) {
    const tm = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const dt = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const parts = [], central = [];
    let off = 0;
    for (const f of fichiers) {
      const nom = octets(f.nom), d = octets(f.donnees), crc = crc32(d), h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, tm, 2], [12, dt, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, nom.length, 2], [28, 0, 2]]
        .forEach(([o, v, n]) => (n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
      const c = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, tm, 2], [14, dt, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4],
        [28, nom.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]]
        .forEach(([o, v, n]) => (n === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true)));
      parts.push(new Uint8Array(h.buffer), nom, d); central.push(new Uint8Array(c.buffer), nom);
      off += 30 + nom.length + d.length;
    }
    const tailleC = central.reduce((s, x) => s + x.length, 0), fin = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, fichiers.length, 2], [10, fichiers.length, 2], [12, tailleC, 4], [16, off, 4], [20, 0, 2]]
      .forEach(([o, v, n]) => (n === 4 ? fin.setUint32(o, v, true) : fin.setUint16(o, v, true)));
    const tout = [...parts, ...central, new Uint8Array(fin.buffer)], out = new Uint8Array(tout.reduce((s, x) => s + x.length, 0));
    let p = 0; for (const x of tout) { out.set(x, p); p += x.length; }
    return out;
  }

  return { VERSION, MESURES, MESURES_EFF, MESURES_EQU, MESURES_U, MESURES_PAR_MODE, AVEC_ECHEANCES, CLES, CLES_GEN, GRAINES_DEF, FIGURES,
    REFERENCE, C1, C2, PRESETS, COL_BRUT, COL_SYNTH, COL_ANALYSE, COL_EPS, colBrut, mesureMode,
    lire, grille, cases, resoudre, reglePilote, regleMesure, plan, litU, politiques, modesMesures, mesuresDe, contexteMesure, mesurer, evaluerInstance,
    troisNombres, surLeFront, epsilonAdditif, quantile, mediane, resumeStat, executeur, executer, estimer, resume, descriptif,
    texteJSON, empreinteCode, sha256, crc32, zip, valeurCSV };
}
const Campagne = campagneModule();
if (typeof module === "object" && module && module.exports) module.exports = Campagne;
