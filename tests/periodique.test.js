/* =============================================================================
   Onglet « Périodique » : ordonnancement périodique de tâches unitaires (simulateur/assets/periodique.js).
   Lancer, depuis la racine du dépôt :  node --test
   - pour chaque mesure, u_i revient exactement à 0 dès que i n'a plus de tâche en attente, et le max(0, ·) ne sert
     jamais (sur les simulations des deux politiques et sur des ordonnancements quelconques, machine inactive
     comprise), avec la forme close de chaque mesure ;
   - avec la même graine, Σ (C_j − r_j) est le même pour FIFO et max u ;
   - l'exemple à la main : tâches en r = 0 et r = 1, servies en C = 3 et C = 4, « Âge » : u = 0, 1, 3, 2, 0 ;
   - les quatre valuations, définies comme dans l'onglet Équité (sur le même exemple, et par le rejeu) ;
   - les deux politiques, le tirage des tâches et les CSV.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");
const P = require("../simulateur/assets/periodique.js");

const MESURES = Object.keys(P.MESURES);
/** Formes closes de u_i(t) à partir des tâches { r, C } de l'agent */
const FORME = {
  age: (J, t) => J.filter(j => j.r <= t && t < j.C).reduce((s, j) => s + (t - j.r), 0),
  nombre: (J, t) => J.filter(j => j.r < t && t < j.C).length,
  age2: (J, t) => J.filter(j => j.r <= t && t < j.C).reduce((s, j) => s + (t - j.r) ** 2, 0),
};
const enAttente = (J, t) => J.some(j => j.r <= t && t < j.C);

/** Réglages au hasard : profils tirés (parfois surchargés), mesures et valuations mélangées ou toutes égales */
function cfgs(count, seed) {
  const rnd = Model.mulberry(seed), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), L = [];
  const PRE = Object.keys(P.PROFILS), VALS = Object.keys(P.VALUATIONS);
  for (let c = 0; c < count; c++) {
    const n = int(1, P.MAX_AGENTS), une = rnd() < 0.5 ? MESURES[int(0, MESURES.length - 1)] : null;
    const agents = Array.from({ length: n }, () => ({
      profil: rnd() < 0.5 ? P.profil(PRE[int(0, PRE.length - 1)]) : Array.from({ length: 24 }, () => Math.round(rnd() * (rnd() < 0.3 ? 20 : 8)) / 20),
      mesure: une || MESURES[int(0, MESURES.length - 1)], valuation: VALS[int(0, VALS.length - 1)],
    }));
    L.push({ agents, jours: int(1, 6), graine: int(-50, 1000) });
  }
  return L;
}
const tachesDe = (R, i) => R.taches.filter(j => j.agent === i);

test("chaque mesure : u revient exactement à 0 sans tâche en attente, et le max(0, ·) ne sert jamais (simulations)", () => {
  let vus = 0;
  for (const c of cfgs(60, 7)) for (const politique of Object.keys(P.POLITIQUES)) {
    const R = P.simuler({ ...c, politique });
    assert.equal(R.planchers, 0, "le plancher a servi");
    for (let i = 0; i < R.n; i++) {
      const J = tachesDe(R, i), m = c.agents[i].mesure;
      assert.ok(J.every(j => Number.isFinite(j.C) && j.C > j.r), "une tâche n'est pas servie");
      for (let t = 0; t <= R.T; t++) {
        const u = R.u[i][t];
        assert.equal(u, FORME[m](J, t), `${m}, agent ${i}, t = ${t} : forme close`);
        assert.equal(R.attente[t * R.n + i], J.filter(j => j.r <= t && t < j.C).length);
        if (!enAttente(J, t)) { assert.equal(u, 0, `${m}, agent ${i}, t = ${t} : u ≠ 0 sans tâche en attente`); vus++; }
      }
      assert.equal(R.u[i][R.T], 0, "à la fin, la file est vide et u = 0");
    }
  }
  assert.ok(vus > 1000);
});

test("chaque mesure : mêmes propriétés pour un ordonnancement quelconque (machine inactive, plusieurs fins au même instant)", () => {
  const rnd = Model.mulberry(11), int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  for (let c = 0; c < 300; c++) {
    const J = Array.from({ length: int(0, 12) }, () => { const r = int(0, 20); return { r, C: r + int(1, 12) }; }).sort((a, b) => a.r - b.r);
    const T = J.reduce((s, j) => Math.max(s, j.C), 0) + int(0, 3);
    for (const m of MESURES) {
      const { u, planchers } = P.trajectoire(J, T, m);
      assert.equal(planchers, 0, `${m} : le plancher a servi`);
      for (let t = 0; t <= T; t++) {
        assert.equal(u[t], FORME[m](J, t), `${m}, t = ${t}`);
        if (!enAttente(J, t)) assert.equal(u[t], 0);
      }
    }
  }
});

test("même graine : Σ (C_j − r_j) identique pour FIFO et max u (et mêmes tâches)", () => {
  let differents = 0;
  for (const c of cfgs(80, 3)) {
    const F = P.simuler({ ...c, politique: "fifo" }), M = P.simuler({ ...c, politique: "maxu" });
    assert.deepEqual(F.taches.map(j => [j.agent, j.r]), M.taches.map(j => [j.agent, j.r]), "les tâches dépendent de la politique");
    assert.equal(P.sommeSejours(F.taches), P.sommeSejours(M.taches));
    assert.equal(F.T, M.T);
    if (F.taches.some((j, k) => j.C !== M.taches[k].C)) differents++;
  }
  assert.ok(differents > 10, "les deux politiques devraient différer sur la plupart des instances");
});

test("exemple : un agent, r = 0 et r = 1, servies en C = 3 et C = 4 → Âge : u = 0, 1, 3, 2, 0", () => {
  const J = [{ r: 0, C: 3 }, { r: 1, C: 4 }];
  const { u, planchers } = P.trajectoire(J, 4, "age");
  assert.deepEqual(Array.from(u), [0, 1, 3, 2, 0]);
  assert.equal(planchers, 0);
  assert.deepEqual(Array.from(P.trajectoire(J, 4, "nombre").u), [0, 1, 2, 1, 0]);
  assert.deepEqual(Array.from(P.trajectoire(J, 4, "age2").u), [0, 1, 5, 4, 0]);
});

test("valuations sur l'exemple, définies comme dans l'onglet Équité (Âge : u = 0, 1, 3, 2, 0 ; jamais servi : u^∅ = 0, 1, 3, 5, 7)", () => {
  const J = [{ r: 0, C: 3 }, { r: 1, C: 4 }], u = P.trajectoire(J, 4, "age").u;
  const v = (id, lam = 1) => Array.from(P.VALUATIONS[id](P.agentPourValuation(J, u, 4, "age", lam)));
  assert.deepEqual(Array.from(P.trajectoireVide(J, 4, "age")), [0, 1, 3, 5, 7]);
  assert.deepEqual(v("comptage"), [0, 0, 0, 1, 2]);                    // |A| : servi en 2 et en 3
  assert.deepEqual(v("proportion"), [0, 0, 0, 1 / 3, 1 / 2]);           // |A| / t
  assert.deepEqual(v("retard"), [0, 0, 0, 0, 3 / 4]);                   // (1/(t λ̄)) Σ_{k<t} (u^∅ − u)(k) : (0 + 0 + 0 + 3)/4
  assert.deepEqual(v("retard", 0.5), [0, 0, 0, 0, 3 / 2]);
  assert.deepEqual(v("pic"), [0, 0, 0, 0, 2]);                          // max_{k<4} u^∅ − max_{k<4} u = 5 − 3
});

/** Rejeu de l'onglet Équité : l'agent (tâches publiées en r) servi exactement aux heures de B, sa plus ancienne tâche
 *  à chaque fois (une heure de B sans tâche en attente est perdue) → ses tâches { r, C } */
function rejoue(rs, B, T) {
  const J = rs.map(r => ({ r, C: Infinity })), file = [];
  let k = 0;
  for (let t = 0; t < T; t++) {
    while (k < J.length && J[k].r === t) file.push(J[k++]);
    if (B.has(t) && file.length) file.shift().C = t + 1;
  }
  return J;
}

test("valuations : u^{A_i} est la trajectoire réelle, u^∅ celle du rejeu sans service ; v(∅) = 0, délai et pic évités ≥ 0", () => {
  for (const c of cfgs(40, 19)) for (const politique of Object.keys(P.POLITIQUES)) {
    const R = P.simuler({ ...c, politique });
    for (let i = 0; i < R.n; i++) {
      const J = tachesDe(R, i), m = c.agents[i].mesure, A = new Set(J.map(j => j.C - 1)), rs = J.map(j => j.r);
      assert.deepEqual(rejoue(rs, A, R.T).map(j => j.C), J.map(j => j.C));
      assert.deepEqual(Array.from(P.trajectoire(rejoue(rs, A, R.T), R.T, m).u), Array.from(R.u[i]));
      const u0 = P.trajectoireVide(J, R.T, m);
      assert.deepEqual(Array.from(P.trajectoire(rejoue(rs, new Set(), R.T), R.T, m).u), Array.from(u0));
      const lam = c.agents[i].profil.reduce((s, q) => s + q, 0) / 24, ag = P.agentPourValuation(J, R.u[i], R.T, m, lam);
      const V = Object.fromEntries(Object.keys(P.VALUATIONS).map(id => [id, P.VALUATIONS[id](ag)]));
      let m1 = -Infinity, m0 = -Infinity, aire = 0;
      for (let t = 0; t <= R.T; t++) {
        for (const id in V) assert.ok(id === "comptage" || id === "proportion" || V[id][t] >= 0, `${id} < 0`);
        if (t === 0) { for (const id in V) assert.equal(V[id][0], 0); continue; }
        m1 = Math.max(m1, R.u[i][t - 1]); m0 = Math.max(m0, u0[t - 1]); aire += u0[t - 1] - R.u[i][t - 1];
        assert.equal(V.comptage[t], J.filter(j => j.C <= t).length);
        assert.equal(V.proportion[t], V.comptage[t] / t);
        assert.equal(V.pic[t], m0 - m1);
        assert.ok(Math.abs(V.retard[t] - (lam > 0 ? aire / (t * lam) : 0)) <= 1e-9 * Math.max(1, V.retard[t]));
      }
    }
  }
});

test("politiques : FIFO (plus ancienne, puis plus petit agent) et max u (plus grand u, puis plus petit agent)", () => {
  const f = (...rs) => rs.map(r => (r === null ? [] : [{ r }]));
  assert.equal(P.POLITIQUES.fifo(f(3, 1, 1)), 1);
  assert.equal(P.POLITIQUES.fifo(f(null, 4, 2)), 2);
  assert.equal(P.POLITIQUES.maxu(f(0, null, 5, 2), [2, 9, 4, 4]), 2);   // l'agent 1 n'a rien en attente
  assert.equal(P.POLITIQUES.maxu(f(7, 0), [0, 0]), 0);
  // A (Âge) publie en 0, 1, 2 ; B (Nombre en attente) en 0, 1. Tâches dans l'ordre A0, B0, A1, B1, A2.
  // FIFO : A0, B0, A1, B1 (r = 1, plus ancienne que A2), A2.
  // max u : t = 0, u = (0, 0) → A0 ; t = 1, u = (0, 1) → B0 ; t = 2, u = (1, 1) → A1 ;
  //         t = 3, u_A = 1 + 2 − 2 = 1 (λ : A1 et A2 ; σ : A1, C − r = 2), u_B = 1 → A2 ; t = 4 → B1.
  const L = [{ agent: 0, r: 0 }, { agent: 1, r: 0 }, { agent: 0, r: 1 }, { agent: 1, r: 1 }, { agent: 0, r: 2 }];
  const R = pol => P.ordonnancer(2, L, ["age", "nombre"], pol);
  assert.deepEqual(R("fifo").taches.map(j => j.C), [1, 2, 3, 4, 5]);
  assert.deepEqual(R("maxu").taches.map(j => j.C), [1, 2, 3, 5, 4]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(t => [R("maxu").u[0][t], R("maxu").u[1][t]]), [[0, 0], [0, 1], [1, 1], [1, 1], [0, 1], [0, 0]]);
  assert.deepEqual(Array.from(R("maxu").servi), [0, 1, 0, 0, 1]);
});

test("tirage des tâches : reproductible, un flux par agent, q = 0 et q = 1", () => {
  const q = v => Array(24).fill(v);
  const a = P.generer([P.profil("soir"), P.profil("nuit")], 5, 42), b = P.generer([P.profil("soir"), P.profil("nuit")], 5, 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, P.generer([P.profil("soir"), P.profil("nuit")], 5, 43));
  const c = P.generer([P.profil("soir"), q(0.5), P.profil("journee")], 5, 42);   // changer B, ajouter C : A ne change pas
  assert.deepEqual(c.filter(j => j.agent === 0), a.filter(j => j.agent === 0));
  assert.equal(P.generer([q(0)], 3, 1).length, 0);
  assert.deepEqual(P.generer([q(1)], 2, 1).map(j => j.r), Array.from({ length: 48 }, (_, t) => t));
  for (let k = 1; k < a.length; k++) assert.ok(a[k - 1].r < a[k].r || (a[k - 1].r === a[k].r && a[k - 1].agent < a[k].agent));
});

test("CSV : une ligne par tâche (agent, r_j, C_j) ; u_i(t) pour t = 0 … T", () => {
  const R = P.simuler({ agents: [{ profil: P.profil("journee"), mesure: "age", valuation: "comptage" }, { profil: P.profil("soir"), mesure: "age2", valuation: "pic" }], politique: "maxu", jours: 2, graine: 5 });
  const T = P.csvTaches(R).trim().split("\n"), U = P.csvU(R).trim().split("\n");
  assert.match(T[0], /^# politique=maxu ; jours=2 ; graine=5/);
  assert.equal(T[1], "agent,r_j,C_j");
  assert.deepEqual(T.slice(2), R.taches.map(j => `${"AB"[j.agent]},${j.r},${j.C}`));
  assert.equal(U[1], "t,u_A,u_B");
  assert.equal(U.length, 2 + R.T + 1);
  assert.equal(U[2 + 7], `7,${R.u[0][7]},${R.u[1][7]}`);
});
