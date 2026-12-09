/* =============================================================================
   Politique « tijdeman » (Tijdeman, « The chairman assignment problem », Discrete Mathematics 31, 1980).
   Lancer :  node --test tests/*.test.js
     éligibles E(t) = { i : w_i (t + 1) − N_i(t) ≥ δ },  δ = 1/(2k − 2) ;
     échéance d_i(t) = le plus petit entier d ≥ t + 1 tel que w_i d − N_i(t) ≥ 1 − δ ;
     s(t) = l'éligible de plus petite échéance (le premier dans l'ordre A, B, C… à égalité).
   Théorème : |N_i(t) − w_i t| ≤ 1 − δ pour tout i et tout t.
   La non-régression des autres politiques est dans non-regression.test.js.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");

const id = n => Array.from({ length: n }, (_, i) => i);
const cfgT = (agents, tij, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "tijdeman", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], tij, ...extra });
const suite = (cfg, T) => { const S = new Model.Sim(cfg); S.ensure(T); return Array.from({ length: T }, (_, t) => S.served(t)); };
const mot = L => L.map(i => Model.NAMES[i]).join("");

/* Implémentation de référence, indépendante du moteur : rationnels exacts { p, q } en BigInt, la définition telle quelle. */
const g = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a || 1n; };
const R = (p, q = 1n) => { if (q < 0n) { p = -p; q = -q; } const d = g(p, q); return { p: p / d, q: q / d }; };
const add = (a, b) => R(a.p * b.q + b.p * a.q, a.q * b.q), sub = (a, b) => R(a.p * b.q - b.p * a.q, a.q * b.q);
const mul = (a, b) => R(a.p * b.p, a.q * b.q), ge = (a, b) => a.p * b.q >= b.p * a.q;
function reference(w, T) {
  const k = w.length, N = Array(k).fill(0n), out = [];
  const delta = k > 1 ? R(1n, BigInt(2 * k - 2)) : null;
  for (let t = 0; t < T; t++) {
    let best = -1, bestD = 0n;
    if (k === 1) best = 0;
    else for (let i = 0; i < k; i++) {
      if (!ge(sub(mul(w[i], R(BigInt(t + 1))), R(N[i])), delta)) continue;     // pas éligible
      let d = BigInt(t + 1);                                                    // échéance : on avance d jusqu'à w_i d − N_i ≥ 1 − δ
      while (!ge(sub(mul(w[i], R(d)), R(N[i])), sub(R(1n), delta))) d++;
      if (best < 0 || d < bestD) { best = i; bestD = d; }
    }
    out.push(best); N[best]++;
  }
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------
   1. Borne de Tijdeman, 200 droits rationnels tirés au hasard (k = 2 … 8), T = 5000, vérifiée en entiers :
      (2k − 2)·|Q·N_i(t) − p_i·t| ≤ (2k − 3)·Q pour w_i = p_i/Q.
      Et le moteur suit la définition : même suite que l'implémentation de référence (sur les 300 premiers instants).
   --------------------------------------------------------------------------------------------------------------- */
test("1. 200 droits aléatoires, k = 2 … 8, T = 5000 : |N_i(t) − w_i t| ≤ 1 − 1/(2k − 2) partout ; même suite que la référence", () => {
  const rnd = Model.mulberry(20260501), T = 5000;
  let pire = 0;
  for (let c = 0; c < 200; c++) {
    const k = 2 + (c % 7), agents = id(k).map(() => { const lam = 1 + Math.floor(rnd() * 6); return [0, lam, lam + 1 + Math.floor(rnd() * 40)]; });
    // droits : contractuels (entiers, ou décimaux à 1 ou 2 chiffres) une fois sur deux, sinon le besoin normalisé
    const tij = c % 2 ? { droits: "besoin" }
      : { droits: "contrat", contrat: id(k).map(() => (c % 4 ? 1 + Math.floor(rnd() * 60) : Math.round((0.01 + rnd() * 3) * 100) / 100)) };
    const W = Model.tijRights(agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), tij), { p, Q } = W;
    assert.equal(p.reduce((s, v) => s + v, 0n), Q, "Σ w_i = 1");
    const S = new Model.Sim(cfgT(agents, tij)); S.ensure(T);
    const K = BigInt(2 * k - 2), borne = BigInt(2 * k - 3) * Q;
    for (let t = 0; t <= T; t++) for (let i = 0; i < k; i++) {
      const e = Q * BigInt(S.Nc(t, i)) - p[i] * BigInt(t), a = e < 0n ? -e : e;
      assert.ok(K * a <= borne, `cas ${c}, k = ${k}, agent ${i}, t = ${t} : |N − w t| = ${Number(a) / Number(Q)} > 1 − 1/${2 * k - 2}`);
      const r = Number(a) / Number(Q) / (1 - 1 / (2 * k - 2)); if (r > pire) pire = r;
    }
    const w = p.map(v => R(v, Q));
    assert.deepEqual(suite(cfgT(agents, tij), 300), reference(w, 300), `cas ${c} : la suite diffère de la définition`);
  }
  assert.ok(pire <= 1 && pire > 0.5, `écart maximal / borne = ${pire}`);
});

/* ---------------------------------------------------------------------------------------------------------------
   2. Droits égaux : la règle redonne le tourniquet A, B, C… (tous éligibles, mêmes échéances, ordre A, B, C…).
   --------------------------------------------------------------------------------------------------------------- */
test("2. Droits égaux : la même suite que le tourniquet simple A, B, C…, pour n = 1 … 8", () => {
  for (let n = 1; n <= 8; n++) {
    const agents = id(n).map(i => [i, 1, n + 1 + i]);
    const tij = suite(cfgT(agents, { droits: "egaux" }), 1000), rr = suite({ ...cfgT(agents, null), policy: "rr" }, 1000);
    assert.deepEqual(tij, rr, `n = ${n}`);
    // contractuels tous égaux (2,5 pour chacun) : les mêmes droits 1/n
    assert.deepEqual(suite(cfgT(agents, { droits: "contrat", contrat: id(n).map(() => 2.5) }), 1000), rr, `n = ${n}, contrat`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   3. À la main : k = 2, w = (2/5, 3/5), δ = 1/2, dix « années » (t = 0 … 9).
      retard ℓ_i = w_i (t + 1) − N_i(t) ; éligible si ℓ_i ≥ 1/2 (un seul à chaque fois ici).
        t   ℓ_A   ℓ_B   servi   N après
        0   0,4   0,6   B       (0, 1)
        1   0,8   0,2   A       (1, 1)
        2   0,2   0,8   B       (1, 2)
        3   0,6   0,4   A       (2, 2)
        4   0,0   1,0   B       (2, 3)
        5   0,4   0,6   B       (2, 4)
        6   0,8   0,2   A       (3, 4)
        7   0,2   0,8   B       (3, 5)
        8   0,6   0,4   A       (4, 5)
        9   0,0   1,0   B       (4, 6)
      d'où B A B A B B A B A B ; |N_i(t) − w_i t| ≤ 1/2 et la suite est périodique de période 5 (B A B A B).
   --------------------------------------------------------------------------------------------------------------- */
test("3. À la main : k = 2, w = (2/5, 3/5) donne B A B A B B A B A B sur dix ans", () => {
  const agents = [[0, 2, 5], [0, 3, 5]];
  for (const tij of [{ droits: "contrat", contrat: [2, 3] }, { droits: "contrat", contrat: [0.4, 0.6] }, { droits: "besoin" }]) {
    const S = new Model.Sim(cfgT(agents, tij)); S.ensure(10);
    assert.equal(mot(id(10).map(t => S.served(t))), "BABABBABAB", JSON.stringify(tij));
    assert.deepEqual([S.Nc(10, 0), S.Nc(10, 1)], [4, 6]);
    for (let t = 0; t <= 10; t++) {
      assert.ok(Math.abs(S.Nc(t, 0) - 0.4 * t) <= 0.5 + 1e-12);
      assert.ok(Math.abs(S.Nc(t, 1) - 0.6 * t) <= 0.5 + 1e-12);
    }
  }
  assert.deepEqual(Model.tijRights([{ lam: 2, sig: 5 }, { lam: 3, sig: 5 }], { droits: "besoin" }).p, [2n, 3n]);
});

/* ---------------------------------------------------------------------------------------------------------------
   4. Fondée sur les comptes, pas sur l'état : u(0), apports, puissance et frustration relative ne changent pas la suite ;
      la dynamique de u est celle du simulateur pour la suite servie (même résultat qu'en imposant cette suite).
   --------------------------------------------------------------------------------------------------------------- */
test("4. La suite ne dépend pas de l'état ; la dynamique de u est inchangée", () => {
  const agents = [[0, 1, 5], [0, 2, 7], [0, 1, 3]], tij = { droits: "besoin" }, T = 400;
  const base = suite(cfgT(agents, tij), T);
  assert.deepEqual(suite(cfgT([[9, 1, 5], [0, 2, 7], [40, 1, 3]], tij), T), base, "u(0)");
  assert.deepEqual(suite(cfgT(agents, tij, { boosts: [{ agent: 1, t: 10, q: 30 }] }), T), base, "apport");
  assert.deepEqual(suite(cfgT(agents, tij, { powers: [{ f: 0.5, t0: 50, t1: 150 }] }), T), base, "puissance");
  assert.deepEqual(suite(cfgT(agents, tij, { rel: { mu: [1, 0, 2], decision: "U" } }), T), base, "frustration relative");
  // u : comme si la suite était imposée
  const extra = { boosts: [{ agent: 1, t: 10, q: 30 }], powers: [{ f: 0.5, t0: 50, t1: 150 }] };
  const A = new Model.Sim(cfgT(agents, tij, extra)), B = new Model.Sim({ ...cfgT(agents, null, extra), policy: "argmax", word: base });
  A.ensure(T); B.ensure(T);
  for (let t = 0; t <= T; t++) for (let i = 0; i < 3; i++) {
    assert.ok(Object.is(A.U(t, i), B.U(t, i)), `u_${i}(${t})`);
    assert.ok(Object.is(A.GAc(t, i), B.GAc(t, i)), `Γ_${i}(${t})`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   5. Droits exacts = droits de l'onglet Équité (en flottants) ; régime asymptotique : divergence ssi x_i > w_i,
      sinon une période dont les parts sont exactement les w_i.
   --------------------------------------------------------------------------------------------------------------- */
test("5. Droits exacts identiques à ceux de l'onglet Équité ; régime asymptotique cohérent avec x_i ≤ w_i", () => {
  const ag = [{ u0: 0, lam: 1, sig: 5 }, { u0: 0, lam: 2, sig: 9 }, { u0: 0, lam: 1, sig: 6 }, { u0: 0, lam: 3, sig: 40 }];
  for (const [k, c] of [["egaux", null], ["besoin", null], ["rationne", null], ["contrat", [0.3, 2, 1.25, 7]]]) {
    const W = Model.tijRights(ag, { droits: k, contrat: c }), F = E.droits(k, ag, c);
    W.p.forEach((p, i) => assert.ok(Math.abs(Number(p) / Number(W.Q) - F[i]) < 1e-12, `${k}, agent ${i}`));
  }
  // rationné = besoin normalisé, même en famine (le facteur min(1, 1/X) est commun)
  const fam = [{ lam: 2, sig: 5 }, { lam: 3, sig: 5 }, { lam: 1, sig: 3 }];
  assert.deepEqual(Model.tijRights(fam, { droits: "rationne" }).p, Model.tijRights(fam, { droits: "besoin" }).p);
  // abondance (X = 37/60) : avec le besoin normalisé, w_i = x_i/X > x_i, périodique, parts = w_i
  const cfg = cfgT([[0, 1, 5], [0, 1, 4], [0, 1, 6]], { droits: "besoin" }), A = Model.asymptotic(cfg), W = Model.tijRights(cfg.agents, cfg.tij);
  assert.equal(A.status, "ok");
  A.agents.forEach((a, i) => assert.ok(Math.abs(a.y - Number(W.p[i]) / Number(W.Q)) < 1e-12, `part de ${i}`));
  // contractuels (0,1 ; 0,6 ; 0,3) : A reçoit 1/10 < x_A = 1/5, seul A diverge
  const D = Model.asymptotic(cfgT([[0, 1, 5], [0, 1, 4], [0, 1, 6]], { droits: "contrat", contrat: [0.1, 0.6, 0.3] }));
  assert.equal(D.status, "diverge"); assert.deepEqual(D.over, [0]);
  // famine : avec le besoin normalisé, w_i = x_i/X < x_i pour tous
  assert.deepEqual(Model.asymptotic(cfgT([[0, 2, 5], [0, 3, 5], [0, 1, 3]], { droits: "besoin" })).over, [0, 1, 2]);
});
