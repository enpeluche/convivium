/* =============================================================================
   Valuations « aire sous la courbe » de l'onglet Équité.  Lancer :  node --test tests/*.test.js
     aire sous N (un bien)  v_i(B) = Σ_{k ∈ B ∩ [a, b)} (b − k), directe ;
     aire sous u (un coût)  c_i(B) = Σ_{k ∈ [a, b)} u_i^B(k)/λ_i : la valuation « délai » existante, cumulée
                            (valuation "delai_cumul" = L × "delai").
   Et l'identité Σ_{t<T} u_i(t)/σ_i = T u_i(0)/σ_i + x_i Σ_{t<T} t − Σ_{t<T} N_i(t) + Σ_{t<T} Γ_i(t).
   La non-régression des valuations existantes est dans non-regression.test.js.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");

const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });
const near = (a, b, tol = 1e-9, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b} (tolérance ${tol})`);
/** Suite imposée : pat = "ABAB…" répété jusqu'à T */
const motif = (agents, pat, T) => mk(agents, { word: Array.from({ length: T }, (_, k) => pat.charCodeAt(k % pat.length) - 65) });
const egaux = n => E.droits("egaux", Array.from({ length: n }, () => ({ lam: 1, sig: 2 })));

/* ---------------------------------------------------------------------------------------------------------------
   1. Aire sous N, à la main : horizon 6. {0, 2, 4} → 6 + 4 + 2 = 12 ; {3, 4, 5} → 3 + 2 + 1 = 6.
   --------------------------------------------------------------------------------------------------------------- */
test("1. Aire sous N à la main : {0, 2, 4} vaut 12 et {3, 4, 5} vaut 6 sur l'horizon 6 (formule et moteur)", () => {
  assert.equal(E.aireN([0, 2, 4], 0, 6), 12);
  assert.equal(E.aireN([3, 4, 5], 0, 6), 6);
  // le moteur, sur les paniers réels : ABABAB donne A = {0, 2, 4}, B = {1, 3, 5} (5 + 3 + 1 = 9)
  let tr = E.trajectoire(new Model.Sim(motif([[0, 1, 2], [0, 1, 2]], "AB", 6)), 6), I = E.instant(tr, "aire_n", egaux(2), 0, 6);
  assert.equal(I.P[0], 12); assert.equal(I.P[3], 9); assert.equal(I.PM[0], 21);           // v(M) = 6 + 5 + … + 1
  // BBBAAA : A = {3, 4, 5} vaut 6, B = {0, 1, 2} vaut 6 + 5 + 4 = 15 ; la valuation est la même pour tous les agents
  tr = E.trajectoire(new Model.Sim(motif([[0, 1, 2], [0, 1, 2]], "BBBAAA", 6)), 6); I = E.instant(tr, "aire_n", egaux(2), 0, 6);
  assert.equal(I.P[0], 6); assert.equal(I.P[3], 15); assert.equal(I.P[1], 15); assert.equal(I.P[2], 6);
  // EF1 retire le bien le plus précieux (le premier service : 6), EFX le moins précieux (le dernier : 4)
  assert.equal(I.P1r[0 * 2 + 1], 15 - 6); assert.equal(I.PXr[0 * 2 + 1], 15 - 4);
});

/* ---------------------------------------------------------------------------------------------------------------
   2. Aire sous u, à la main : deux agents, λ = 1, σ = 2, u(0) = 0. En régime permanent, sur une période P :
      ABAB…      u vaut 1, 0                       → moyenne 0,5 ; cumul sur une période 1
      AABB…      u vaut 2, 1, 0, 1                 → moyenne 1   ; cumul 4
      AAAABBBB…  u vaut 4, 3, 2, 1, 0, 1, 2, 3     → moyenne 2   ; cumul 16
      Depuis u(0) = 0, sur ABAB… et 8 instants : u_A = 0,0,1,0,1,0,1,0 (Σ = 3), u_B = 0,1,0,1,0,1,0,1 (Σ = 4).
   --------------------------------------------------------------------------------------------------------------- */
test("2. Aire sous u à la main : moyennes 0,5 ; 1 ; 2 et cumuls par période 1 ; 4 ; 16, cumul = L × délai moyen", () => {
  const ag = [[0, 1, 2], [0, 1, 2]], a = { u0: 0, lam: 1, sig: 2 };
  for (const [pat, moy] of [["AB", 0.5], ["AABB", 1], ["AAAABBBB", 2]]) {
    const P = pat.length, T = 4000, t1 = T - P, tr = E.trajectoire(new Model.Sim(motif(ag, pat, T)), T);
    for (let i = 0; i < 2; i++) {
      const B = id(T).filter(k => tr.s[k] === i), fin = E.rejouer(a, B, T, "delai"), avant = E.rejouer(a, B.filter(k => k < t1), t1, "delai");
      near(fin.delaiCumul - avant.delaiCumul, moy * P, 1e-9, `${pat} ${"AB"[i]} : cumul sur une période`);
      near(fin.delaiCumul, T * fin.delai, 1e-6, `${pat} ${"AB"[i]} : cumul = T × moyenne`);
      near(fin.delaiCumul / T, moy, P * moy / T, `${pat} ${"AB"[i]} : moyenne depuis 0 (transitoire d'au plus une période)`);
    }
    // le moteur : mêmes verdicts, marges multipliées par L = T
    const w = egaux(2), Im = E.instant(tr, "delai", w, 0, T), Ic = E.instant(tr, "delai_cumul", w, 0, T);
    for (let k = 0; k < 4; k++) near(Ic.P[k], T * Im.P[k], 1e-6 * T, `${pat} : G cumulé = T × G moyen`);
    for (const k of E.notionsPour("delai")) for (let i = 0; i < 2; i++)
      assert.equal(E.violee(k, Ic.marges[k][i]), E.violee(k, Im.marges[k][i]), `${pat} ${k} : même verdict`);
  }
  // à la main, ABAB… sur 8 instants : c_A = 3, c_B = 4 ; c(∅) = Σ_{k<8} k = 28, donc G_A = 25, G_B = 24
  const tr = E.trajectoire(new Model.Sim(motif(ag, "AB", 8)), 8), I = E.instant(tr, "delai_cumul", egaux(2), 0, 8);
  assert.equal(E.rejouer(a, [0, 2, 4, 6], 8, "delai").delaiCumul, 3);
  assert.equal(E.rejouer(a, [1, 3, 5, 7], 8, "delai").delaiCumul, 4);
  near(I.P[0], 25, 1e-12, "G_A"); near(I.P[3], 24, 1e-12, "G_B");
});

/* ---------------------------------------------------------------------------------------------------------------
   3. Identité, sur des instances et des politiques aléatoires :
        Σ_{t<T} u_i(t)/σ_i = T u_i(0)/σ_i + x_i Σ_{t<T} t − Σ_{t<T} N_i(t) + Σ_{t<T} Γ_i(t).
      Vérifiée exactement en entiers (multipliée par σ_i : Σ u = T u0 + λ T(T−1)/2 − σ Σ N + Σ W, W le gaspillage
      cumulé), et en flottants (airesIdentite, qui lit le Γ cumulé du simulateur) à 1e-9 près, rapporté au plus grand
      des termes (ils croissent comme T², et l'aire sous u peut être bien plus petite qu'eux).
   --------------------------------------------------------------------------------------------------------------- */
test("3. Identité des aires : exacte en entiers, et à 1e-9 près en flottants, sur 300 instances et politiques aléatoires", () => {
  const r = Model.mulberry(31), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const POL = ["argmax", "argmax_sigma", "argmax_u", "rr", "mot"];
  for (let c = 0; c < 300; c++) {
    const n = int(1, 6), T = int(1, 2500), agents = id(n).map(() => { const lam = int(1, 6); return [int(0, 12), lam, lam + int(1, 15)]; });
    const pol = POL[int(0, POL.length - 1)], extra = pol === "mot" ? { word: id(T).map(() => int(0, n - 1)) }
      : { policy: pol, chi: Model.CHIS[int(0, 4)], seed: int(1, 99), order: id(n).sort(() => r() - 0.5), prio: id(n).sort(() => r() - 0.5) };
    const S = new Model.Sim(mk(agents, extra));
    S.ensure(T);
    for (let i = 0; i < n; i++) {
      const [u0, lam, sig] = agents[i];
      let su = 0, sN = 0, sW = 0, W = 0;
      for (let t = 0; t < T; t++) {
        su += S.U(t, i); sN += S.Nc(t, i); sW += W;
        W += S.U(t + 1, i) - S.U(t, i) - lam + (S.served(t) === i ? sig : 0);   // gaspillage de i en t, entier ≥ 0
      }
      assert.equal(su, T * u0 + lam * T * (T - 1) / 2 - sig * sN + sW, `cas ${c} (${pol}), agent ${i} : identité en entiers`);
      const A = E.airesIdentite(S, i, T);
      assert.ok(A.applicable);
      near(A.ecart, 0, 1e-9 * Math.max(1, A.aireU, A.constante, A.aireN, A.aireG), `cas ${c} (${pol}), agent ${i} : écart en flottants`);
      near(A.aireU, su / sig, 1e-9 * Math.max(1, su / sig), "aire sous u");
    }
  }
});

test("3 bis. L'aire sous N de l'identité est celle de la valuation, moins N_i(T) : Σ_{t<T} N_i(t) = v_i(B_i) − N_i(T)", () => {
  const S = new Model.Sim(mk([[0, 1, 10], [0, 3, 20], [0, 1, 5]])), T = 500, tr = E.trajectoire(S, T), I = E.instant(tr, "aire_n", egaux(3), 0, T);
  for (let i = 0; i < 3; i++) assert.equal(E.airesIdentite(S, i, T).aireN, I.P[i * 3 + i] - S.Nc(T, i));
});

/* ---------------------------------------------------------------------------------------------------------------
   4. Ordre : à nombre de services égal, servir plus tôt donne une aire sous N au moins aussi grande.
      Deux paniers triés X et Y de même taille donnent min(X, Y) et max(X, Y) (terme à terme), deux paniers valides,
      le premier servi plus tôt à chaque rang.
   --------------------------------------------------------------------------------------------------------------- */
test("4. Ordre : servir plus tôt, à nombre de services égal, donne une aire sous N au moins aussi grande (strictement si un service avance)", () => {
  const r = Model.mulberry(47), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const tire = (m, T) => { const S = new Set(); while (S.size < m) S.add(int(0, T - 1)); return [...S].sort((x, y) => x - y); };
  for (let c = 0; c < 3000; c++) {
    // une échelle [a, b) (préfixe si a = 0), deux paniers de m services dans [a, b)
    const b = int(1, 60), a = r() < 0.5 ? 0 : int(0, b - 1), m = int(0, b - a);
    const X = tire(m, b - a).map(k => k + a), Y = tire(m, b - a).map(k => k + a);
    const tot = X.map((x, k) => Math.min(x, Y[k])), tard = X.map((x, k) => Math.max(x, Y[k]));
    assert.ok(E.aireN(tot, a, b) >= E.aireN(tard, a, b), `cas ${c}`);
    if (tot.some((x, k) => x < tard[k])) assert.ok(E.aireN(tot, a, b) > E.aireN(tard, a, b), `cas ${c} : strict`);
  }
});

test("Aire sous N : le moteur (préfixes et fenêtres) donne la formule Σ (b − k), et les marges sont celles d'un calcul direct", () => {
  const r = Model.mulberry(3), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let c = 0; c < 40; c++) {
    const n = int(1, 5), T = int(5, 80), word = id(T).map(() => int(0, n - 1)), tr = E.trajectoire(new Model.Sim(mk(id(n).map(() => [0, 1, 9]), { word })), T);
    const w = egaux(n), B = id(n).map(j => id(T).filter(k => word[k] === j)), pre = E.prefixe(tr, "aire_n", w, true), win = int(1, T), fen = E.fenetres(tr, "aire_n", w, win);
    for (const t of [1, int(1, T), T]) for (let j = 0; j < n; j++) assert.equal(pre.P[t * n * n + j], E.aireN(B[j], 0, t), `préfixe t=${t}`);
    for (const t of fen.times) {
      const I = E.instant(tr, "aire_n", w, t - win, t);
      for (let j = 0; j < n; j++) assert.equal(I.P[j], E.aireN(B[j], t - win, t), `fenêtre [${t - win}, ${t})`);
      for (const k of E.notionsPour("aire_n")) for (let i = 0; i < n; i++) assert.equal(fen.m[k][t * n + i], I.marges[k][i], `${k}`);
    }
  }
});
