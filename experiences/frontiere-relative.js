/* =============================================================================
   Expérience exploratoire : objectif classique contre frustration maximale, avec la frustration relative.
   Lancer :  node experiences/frontiere-relative.js      (écrit experiences/resultats/ et experiences/figures/)

   RECONSTRUCTION. Le dépôt ne contenait pas de scripts de frontière de Pareto : instances, politiques, hybrides
   et axes sont choisis ici (voir experiences/README.md) et ne reproduisent pas des figures antérieures.

   Instances : 300 instances de 5 agents, un job chacun, tous disponibles en t = 0 (comme l'exemple à la main),
   durée p ∈ {1…10}, λ ∈ {1…5}, σ ∈ {λ+1…6λ}, gardées seulement en famine : Σ x_i = Σ λ_i/σ_i > 1.
   Politiques : proportionnelle (argmax u/λ), proportionnelle sur U (argmax U/λ), SPT, tourniquet, plus frustré
   (argmax u), et 9 hybrides entre la proportionnelle et SPT : argmax (1 − α)·u_i/λ_i − α·reste_i, α = 0,1 … 0,9.
   Mesures, sur t = 0 … fin du dernier job (la même pour toutes, aucune ne laisse la ressource oisive) :
     objectif classique  Σ C_j, rapporté à celui de SPT (optimal ici) ;
     frustration         max_{i,t} U_i(t), rapportée à la plus petite des politiques testées sur l'instance ;
                         « comparaison pure » : max_{i,t} R_i(t) (u retiré de la mesure ; λ garde son rôle dans x).
   Réglages : μ ∈ {0 ; 0,5 ; 1 ; 2} (le même pour tous), β ∈ {1 ; 0,99}, agrégat moyenne,
   comparaison_si_attente faux (défaut) et vrai (sensibilité).
   ============================================================================= */
"use strict";

const fs = require("fs");
const path = require("path");
const Model = require("../simulateur/assets/model.js");
const { JobSim } = require("./jobs.js");
const { figure } = require("./figure-svg.js");

const SEED = 20261205, N_INST = 300, N_AG = 5;
const MUS = [0, 0.5, 1, 2], BETAS = [1, 0.99], ATTENTES = [false, true];
const OUT = path.join(__dirname, "resultats"), FIG = path.join(__dirname, "figures");

/* ---------- Instances ---------- */
function instances() {
  const r = Model.mulberry(SEED), int = (a, b) => a + Math.floor(r() * (b - a + 1)), L = [];
  while (L.length < N_INST) {
    const A = Array.from({ length: N_AG }, () => { const lam = int(1, 5); return { lam, sig: int(lam + 1, 6 * lam), jobs: [{ r: 0, p: int(1, 10) }] }; });
    if (A.reduce((s, a) => s + a.lam / a.sig, 0) > 1) L.push(A);
  }
  return L;
}

/* ---------- Politiques ---------- */
const hyb = a => ({ kind: "score", score: (S, i, t) => (1 - a) * S.u[t][i] / S.lam[i] - a * S.rem[i] });
const POLICIES = [
  { id: "prop", label: "proportionnelle", tex: "argmax u/λ", policy: { kind: "argmax" } },
  { id: "propU", label: "proportionnelle sur U", tex: "argmax U/λ", policy: { kind: "argmax" }, onU: true },
  { id: "spt", label: "SPT", tex: "plus petit reste", policy: { kind: "spt" } },
  { id: "rr", label: "tourniquet", tex: "A, B, C…", policy: { kind: "rr" } },
  { id: "maxu", label: "plus frustré", tex: "argmax u", policy: { kind: "score", score: (S, i, t) => S.u[t][i] } },
  ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map(a => ({ id: "h" + a, label: `hybride α = ${a}`, alpha: a, policy: hyb(a) })),
];
const NAMED = ["prop", "propU", "spt", "rr", "maxu"];

/* ---------- Scénarios de mesure ---------- */
const SCEN = [];
for (const attente of ATTENTES) for (const beta of BETAS) {
  for (const mu of MUS) SCEN.push({ key: `U|mu=${mu}|beta=${beta}|att=${attente}`, kind: "U", mu, beta, attente });
  SCEN.push({ key: `R|beta=${beta}|att=${attente}`, kind: "R", mu: 1, beta, attente });
}

/** max_{i,t} de u + μ·R1 (R1 : R avec μ = 1) ; R est linéaire en μ quand la politique ne regarde pas R */
function maxMix(S, mu, withU) {
  let M = -Infinity;
  for (let t = 0; t <= S.t; t++) for (let i = 0; i < S.n; i++) M = Math.max(M, (withU ? S.u[t][i] : 0) + mu * S.Rv[t][i]);
  return M;
}

function run() {
  const I = instances(), res = [];   // res[k] = { sumC: {pol}, v: { scen: {pol} } }
  for (const A of I) {
    const row = { sumC: {}, v: {} };
    for (const sc of SCEN) row.v[sc.key] = {};
    for (const P of POLICIES) {
      const sims = {};                // une simulation par (β, attente) avec μ = 1, pour les politiques qui ne regardent que u
      for (const sc of SCEN) {
        if (P.onU && sc.kind === "R") continue;   // comparaison pure : U n'a pas de sens sans u
        let val;
        if (P.onU && sc.mu > 0) {
          const S = new JobSim({ agents: A, policy: P.policy, rel: { mu: A.map(() => sc.mu), beta: sc.beta, comparaison_si_attente: sc.attente, decision: "U" } }).run();
          val = S.maxVal("U");
          row.sumC[P.id + "|" + sc.key] = S.sumC();
        } else {
          const k = sc.beta + "|" + sc.attente;
          if (!sims[k]) sims[k] = new JobSim({ agents: A, policy: P.policy, rel: { mu: A.map(() => 1), beta: sc.beta, comparaison_si_attente: sc.attente } }).run();
          val = maxMix(sims[k], sc.mu, sc.kind === "U");
          row.sumC[P.id] = sims[k].sumC();
        }
        row.v[sc.key][P.id] = val;
      }
    }
    res.push(row);
  }
  return { I, res };
}

/* ---------- Agrégats : moyenne des rapports, et qui est le plus / le moins équitable ---------- */
function aggregate(res) {
  const out = {};
  for (const sc of SCEN) {
    const pols = POLICIES.filter(P => !(P.onU && sc.kind === "R"));
    const agg = {};
    for (const P of pols) agg[P.id] = { x: 0, y: 0, best: 0, worst: 0, bestAll: 0, reach: 0, reachWorst: 0 };
    for (const row of res) {
      const v = row.v[sc.key], C = P => row.sumC[P.onU && sc.mu > 0 ? P.id + "|" + sc.key : P.id];
      const minAll = Math.min(...pols.map(P => v[P.id])), cSPT = row.sumC.spt;
      for (const P of pols) { agg[P.id].x += C(P) / cSPT / res.length; agg[P.id].y += (minAll > 0 ? v[P.id] / minAll : 1) / res.length; }
      // parmi les politiques nommées (sans les hybrides) : ex æquo comptés à parts égales
      const named = pols.filter(P => NAMED.includes(P.id)), vals = named.map(P => v[P.id]);
      const lo = Math.min(...vals), hi = Math.max(...vals), eq = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
      const nb = named.filter(P => eq(v[P.id], lo)), nw = named.filter(P => eq(v[P.id], hi));
      for (const P of nb) agg[P.id].best += 1 / nb.length / res.length;
      for (const P of nw) agg[P.id].worst += 1 / nw.length / res.length;
      for (const P of nb) agg[P.id].reach += 1 / res.length;          // atteint le minimum (ex æquo compris)
      for (const P of nw) agg[P.id].reachWorst += 1 / res.length;     // atteint le maximum (ex æquo compris)
      const ab = pols.filter(P => eq(v[P.id], minAll));
      for (const P of ab) agg[P.id].bestAll += 1 / ab.length / res.length;
    }
    out[sc.key] = agg;
  }
  return out;
}

/* ---------- Sorties ---------- */
function main() {
  const t0 = Date.now(), { I, res } = run(), agg = aggregate(res);
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(FIG, { recursive: true });
  // tableau : une ligne par (scénario, politique)
  const lines = ["mesure,mu,beta,comparaison_si_attente,politique,sumC_sur_SPT,frustration_max_sur_meilleure,part_plus_equitable_nommees,part_moins_equitable_nommees,part_plus_equitable_toutes,part_atteint_le_minimum_nommees,part_atteint_le_maximum_nommees"];
  for (const sc of SCEN) for (const [id, a] of Object.entries(agg[sc.key]))
    lines.push([sc.kind === "R" ? "R (comparaison pure)" : "U", sc.mu, sc.beta, sc.attente, id, a.x.toFixed(4), a.y.toFixed(4), a.best.toFixed(3), a.worst.toFixed(3), a.bestAll.toFixed(3), a.reach.toFixed(3), a.reachWorst.toFixed(3)].join(","));
  fs.writeFileSync(path.join(OUT, "frontiere-relative.csv"), lines.join("\n") + "\n");
  const X = I.map(A => A.reduce((s, a) => s + a.lam / a.sig, 0));
  fs.writeFileSync(path.join(OUT, "instances.json"), JSON.stringify({ seed: SEED, n: N_AG, count: I.length, X_min: Math.min(...X), X_max: Math.max(...X),
    X_moyen: X.reduce((s, v) => s + v, 0) / X.length, instances: I.map(A => A.map(a => [a.lam, a.sig, a.jobs[0].p])) }));

  // figures : une par μ (et une pour la comparaison pure), panneaux β × comparaison si attente, mêmes axes partout
  const panelsOf = sel => {
    const P = [];
    for (const attente of ATTENTES) for (const beta of BETAS) {
      const sc = SCEN.find(s => sel(s) && s.beta === beta && s.attente === attente);
      P.push({ title: `β = ${String(beta).replace(".", ",")} · ${attente ? "comparaison seulement si l'on attend" : "comparaison permanente"}`, agg: agg[sc.key] });
    }
    return P;
  };
  const figs = [
    ...MUS.map(mu => ({ file: `frontiere-mu-${String(mu).replace(".", "_")}`, mu,
      title: `μ = ${String(mu).replace(".", ",")} : objectif classique contre frustration maximale totale U = u + R`,
      panels: mu === 0 ? [{ title: "μ = 0 : U = u (frustration absolue seule)", agg: agg[`U|mu=0|beta=1|att=false`] }] : panelsOf(s => s.kind === "U" && s.mu === mu),
      note: mu === 0 ? ["Avec μ = 0, R = 0 et U = u : β et l'option", "« comparaison seulement si l'on attend » n'ont", "aucun effet. Les quatre panneaux des autres", "figures seraient tous identiques à celui-ci.", "", "C'est la situation de référence, sans", "comparaison aux autres."] : null })),
    { file: "frontiere-comparaison-pure", mu: null, title: "Comparaison pure : objectif classique contre frustration relative maximale R (u retiré)", panels: panelsOf(s => s.kind === "R") },
  ];
  let xmax = 1, ymax = 1;
  for (const F of figs) for (const P of F.panels) for (const a of Object.values(P.agg)) { xmax = Math.max(xmax, a.x); ymax = Math.max(ymax, a.y); }
  const dom = { x: [0.95, Math.ceil(xmax * 20) / 20 + 0.1], y: [0.8, Math.ceil(ymax * 10) / 10] };   // de la place pour les étiquettes
  for (const F of figs) {
    const svg = figure({ ...F, dom, policies: POLICIES, sub: `Simulation : ${I.length} instances tirées au hasard, 5 jobs chacune, en famine (Σ λ/σ entre ${Math.min(...X).toFixed(2).replace(".", ",")} et ${Math.max(...X).toFixed(2).replace(".", ",")}). Reconstruction exploratoire, voir experiences/README.md.` });
    fs.writeFileSync(path.join(FIG, F.file + ".svg"), svg);
  }
  console.log(`${I.length} instances, ${POLICIES.length} politiques, ${SCEN.length} mesures, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // résumé : qui est le plus / le moins équitable, parmi les politiques nommées
  const name = id => POLICIES.find(P => P.id === id).label;
  for (const sc of SCEN) {
    const a = agg[sc.key], ids = Object.keys(a).filter(id => NAMED.includes(id));
    const best = ids.slice().sort((p, q) => a[q].reach - a[p].reach)[0], worst = ids.slice().sort((p, q) => a[q].reachWorst - a[p].reachWorst)[0];
    const byY = ids.slice().sort((p, q) => a[p].y - a[q].y);
    console.log(`${sc.kind === "R" ? "R pur      " : "U, μ = " + String(sc.mu).padEnd(4)} β = ${String(sc.beta).padEnd(4)} attente = ${String(sc.attente).padEnd(5)} | ` +
      `atteint le min. le plus souvent : ${name(best)} (${(100 * a[best].reach).toFixed(0)} %) | atteint le max. : ${name(worst)} (${(100 * a[worst].reachWorst).toFixed(0)} %) | ` +
      `rapport moyen : ${byY.map(id => `${id} ${a[id].y.toFixed(2)}`).join(", ")}`);
  }
}

if (require.main === module) main();
module.exports = { instances, POLICIES, SCEN, run, aggregate };
