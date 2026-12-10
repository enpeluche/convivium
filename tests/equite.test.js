/* =============================================================================
   Tests de l'onglet « Équité » (simulateur/assets/equite.js).  Lancer :  node --test tests/
   Valeurs attendues calculées à la main (voir les commentaires) ; aucune dépendance.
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
/** Trajectoire d'une suite imposée : word = "ABAB…" répété jusqu'à T */
const motif = (agents, pat, T) => mk(agents, { word: Array.from({ length: T }, (_, k) => pat.charCodeAt(k % pat.length) - 65) });

/* Les scénarios de la page (PRESETS d'app.js), pour les vérifications générales */
const PRESETS = {
  eq5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]),
  fam5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 4], [0, 3, 10], [0, 2, 5]]),
  abo5: mk([[0, 1, 20], [0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4]]),
  trois: mk([[0, 1, 3], [1, 1, 3], [2, 1, 3]]),
  phase: mk([[2, 1, 2], [0, 1, 2]], { prio: [1, 0], boosts: [{ agent: 0, t: 6, q: 1 }] }),
  rr3: mk([[0, 1, 2], [0, 1, 5], [0, 1, 10]], { policy: "rr" }),
  pfam: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]], { powers: [{ f: 0.8, t0: 40, t1: 100 }] }),
  acte1: mk([[0, 2, 10], [0, 3, 6], [0, 1, 4]], { policy: "rr" }),
  acte3: mk([[0, 2, 8], [0, 3, 5], [0, 1, 3]]),
  boosts: mk([[3, 2, 7], [0, 1, 3], [5, 3, 5]], { chi: "rot", boosts: [{ agent: 1, t: 4, q: 6 }, { agent: 2, t: 9, q: 2 }, { agent: 0, t: 9, q: 30 }],
    powers: [{ f: 1.3, t0: 2, t1: 20 }, { f: 0.7, t0: 15, t1: null }] }),
};

/* ---------------------------------------------------------------------------------------------------------------
   1. Services utiles : λ = 1, σ = 3, u(0) = 0, horizon 6.
      {0,1,2} : servi à u = 0, 0, 0 : chaque service est utile à 1/3 → 1.
      {0,2,4} : u = 0 (utile 1/3), puis u(2) = 1 (2/3), u(4) = 1 (2/3) → 5/3.
      {3,4,5} : u(3) = 3 (1), u(4) = 1 (2/3), u(5) = 0 (1/3) → 2.
      {1,3,5} : u(1) = 1 (2/3), u(3) = 1 (2/3), u(5) = 1 (2/3) → 2.
   --------------------------------------------------------------------------------------------------------------- */
test("1. Services utiles à la main : 1 ; 5/3 ; 2 ; 2, et la formule close donne la même chose que le rejeu", () => {
  const a = { u0: 0, lam: 1, sig: 3 };
  const cas = [[[0, 1, 2], 1], [[0, 2, 4], 5 / 3], [[3, 4, 5], 2], [[1, 3, 5], 2]];
  for (const [B, v] of cas) {
    near(E.rejouer(a, B, 6).utiles, v, 1e-12, `rejeu ${B}`);
    near(E.utilesFormuleClose(a, B, 6), v, 1e-12, `formule close ${B}`);
  }
  near(E.rejouer(a, [0, 2, 4], 6).utiles, 1.667, 5e-4, "valeur arrondie de l'énoncé");
});

test("1 bis. Formule close = rejeu, sur 2000 paniers tirés au hasard (σ constant, sans apport)", () => {
  const r = Model.mulberry(7), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let c = 0; c < 2000; c++) {
    const lam = int(1, 5), a = { u0: int(0, 9), lam, sig: lam + int(1, 9) }, t = int(1, 40);
    const B = id(t).filter(() => r() < 0.4);
    near(E.rejouer(a, B, t).utiles, E.utilesFormuleClose(a, B, t), 1e-9, `λ=${a.lam} σ=${a.sig} u0=${a.u0} B=${B}`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   2. Délai : deux agents, λ = 1, σ = 2. En régime permanent, sur une période :
      ABAB…      u vaut 1, 0                → délai 1/2 ;
      AABB…      u vaut 2, 1, 0, 1          → délai 1 ;
      AAAABBBB…  u vaut 4, 3, 2, 1, 0, 1, 2, 3 → délai 2.
      Chaque service est entièrement utile en régime permanent : 1 service utile tous les 2 instants → 0,5.
   --------------------------------------------------------------------------------------------------------------- */
test("2. Délai : ABAB… 0,5 ; AABB… 1 ; AAAABBBB… 2 pour chaque agent ; services utiles 0,5 par instant dans les trois cas", () => {
  const ag = [[0, 1, 2], [0, 1, 2]];
  for (const [pat, delai] of [["AB", 0.5], ["AABB", 1], ["AAAABBBB", 2]]) {
    const P = pat.length, T = 4000, t1 = T - P;                    // la dernière période : le régime permanent
    const S = new Model.Sim(motif(ag, pat, T)), tr = E.trajectoire(S, T);
    for (let i = 0; i < 2; i++) {
      const B = id(T).filter(k => tr.s[k] === i);
      const fin = E.rejouer({ u0: 0, lam: 1, sig: 2 }, B, T, "delai"), avant = E.rejouer({ u0: 0, lam: 1, sig: 2 }, B.filter(k => k < t1), t1, "delai");
      near((fin.delai * T - avant.delai * t1) / P, delai, 1e-12, `${pat}, agent ${"AB"[i]} : délai sur une période`);
      near(fin.delai, delai, P * delai / T, `${pat}, agent ${"AB"[i]} : délai moyen depuis 0 (transitoire depuis u = 0 : au plus une période)`);
      const vf = E.rejouer({ u0: 0, lam: 1, sig: 2 }, B, T, "utiles").utiles, va = E.rejouer({ u0: 0, lam: 1, sig: 2 }, B.filter(k => k < t1), t1, "utiles").utiles;
      near((vf - va) / P, 0.5, 1e-12, `${pat}, agent ${"AB"[i]} : services utiles par instant`);
      near(vf / T, 0.5, P / T, `${pat}, agent ${"AB"[i]} : services utiles moyens depuis 0`);
      // le moteur de l'onglet donne le même coût : c_i(B_i) = c_i(∅) − G_i(B_i)
      const I = E.instant(tr, "delai", [0.5, 0.5], 0, T), c0 = (T - 1) / 2;
      near(c0 - I.P[i * 2 + i], fin.delai, 1e-9, `${pat} : coût par le moteur`);
    }
  }
});

/* 3. Quota : droits égaux et tourniquet ⇒ |N_i(t) − t/n| < 1 pour tout t, donc une marge strictement positive */
test("3. Quota : droits égaux et tourniquet, marge strictement positive à tout instant (n = 1 … 8, ordres et u(0) variés)", () => {
  const r = Model.mulberry(11), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let n = 1; n <= 8; n++) for (let rep = 0; rep < 3; rep++) {
    const order = id(n).sort(() => r() - 0.5);
    const cfg = mk(id(n).map(() => { const lam = int(1, 4); return [int(0, 5), lam, lam + int(1, 30)]; }), { policy: "rr", order });
    const S = new Model.Sim(cfg), tr = E.trajectoire(S, 300), w = E.droits("egaux", cfg.agents);
    const res = E.prefixe(tr, "comptage", w), Q = res.m.quota;
    for (let t = 1; t <= 300; t++) for (let i = 0; i < n; i++) assert.ok(Q[t * n + i] > 0, `n=${n} t=${t} agent ${i} : marge ${Q[t * n + i]}`);
    assert.equal(E.synthese(res).quota.viol, 0);
    // fenêtres glissantes : le tourniquet sert chacun ⌊w/n⌋ ou ⌈w/n⌉ fois, le quota tient aussi
    for (const win of [1, 2, 3, 7, 50]) {
      const F = E.fenetres(tr, "comptage", w, win);
      for (const t of F.times) for (let i = 0; i < n; i++) assert.ok(F.m.quota[t * n + i] > 0, `fenêtre ${win}, n=${n}, t=${t}`);
    }
  }
});

test("3 bis. Contre-épreuve : la règle argmax u/λ en famine viole le quota à droits égaux", () => {
  const S = new Model.Sim(PRESETS.fam5), tr = E.trajectoire(S, 400);
  const syn = E.synthese(E.prefixe(tr, "comptage", E.droits("egaux", PRESETS.fam5.agents)));
  assert.ok(syn.quota.viol > 0 && syn.quota.pire < 0);
});

/* ---------------------------------------------------------------------------------------------------------------
   4. Non-régression : l'onglet lit s(t) et u(t) sans les modifier.
   --------------------------------------------------------------------------------------------------------------- */
test("4. Non-régression : les calculs de l'onglet ne modifient pas la simulation (comparaison bit à bit à une simulation neuve)", () => {
  const T = 600;
  for (const [nom, cfg] of Object.entries(PRESETS)) {
    const S = new Model.Sim(cfg), ref = new Model.Sim(cfg);
    S.ensure(T); ref.ensure(T);
    const tr = E.trajectoire(S, T);
    for (const val of E.VALUATIONS) {
      const w = E.droits("besoin", cfg.agents);
      E.prefixe(tr, val, w); E.fenetres(tr, val, w, 13, 5); E.instant(tr, val, w, 100, 300);
    }
    const rows = (T + 1) * S.n;
    for (const k of ["_u", "_N", "_SU", "_GA"]) assert.deepEqual(Array.from(S[k].subarray(0, rows)), Array.from(ref[k].subarray(0, rows)), `${nom} ${k}`);
    for (const k of ["_s", "_g", "_t"]) assert.deepEqual(Array.from(S[k].subarray(0, T)), Array.from(ref[k].subarray(0, T)), `${nom} ${k}`);
    assert.equal(S.len, ref.len, nom + " longueur");
  }
});

test("4 bis. Le rejeu du panier réel redonne la trajectoire réelle (puissance et apports compris)", () => {
  const T = 500;
  for (const [nom, cfg] of Object.entries(PRESETS)) {
    const S = new Model.Sim(cfg), tr = E.trajectoire(S, T), n = tr.n;
    for (let i = 0; i < n; i++) for (const val of ["utiles", "delai"]) {
      const r = new E.Rejeu(tr, i, val, false, false).reset(tr.u[i]);
      for (let k = 0; k < T; k++) {
        r.step(k, tr.s[k] === i);
        assert.equal(r.u, tr.u[(k + 1) * n + i], `${nom}, agent ${i}, t=${k + 1}`);
      }
      // sans apport, services utiles = N − Γ (gaspillage normalisé cumulé du simulateur)
      if (!cfg.boosts.length) near(r.V, S.Nc(T, i) - S.GAc(T, i), 1e-9, `${nom} : services utiles = N − Γ`);
    }
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   Exactitude du meilleur bien g (EF1, WPROP1) : comparaison à la force brute, puissance et apports compris.
   --------------------------------------------------------------------------------------------------------------- */
test("Meilleur bien g : la frontière incrémentale donne l'optimum de la force brute (2000 cas, σ variable et apports)", () => {
  const r = Model.mulberry(2026), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let c = 0; c < 2000; c++) {
    const lam = int(1, 4), sig = lam + int(1, 6), a = { u0: int(0, 8), lam, sig }, t = int(1, 30);
    const sigs = r() < 0.5 ? null : id(t).map(() => lam + int(1, 8));
    const qs = r() < 0.5 ? null : id(t).map(() => (r() < 0.15 ? int(1, 10) : 0));
    const B = id(t).filter(() => r() < 0.5), notB = id(t).filter(k => !B.includes(k));
    for (const val of ["utiles", "delai"]) {
      const f = R => E.rejouer(a, R, t, val, sigs, qs)[val];
      const base = E.rejouer(a, B, t, val, sigs, qs);
      // retrait : utiles, on cherche min v(B∖g) (score v(B) − v(B∖g)) ; délai, max c(B∖g) (score t·λ·(c(B∖g) − c(B)))
      if (B.length) {
        const scores = B.map(g => (val === "utiles" ? base.utiles - f(B.filter(k => k !== g)) : (f(B.filter(k => k !== g)) - base.delai) * t * lam));
        near(base.remBest, Math.max(...scores), 1e-9, `retrait ${val} cas ${c}`);
      } else assert.equal(base.remBest, -Infinity);
      if (notB.length) {
        const scores = notB.map(g => { const C = [...B, g].sort((x, y) => x - y); return val === "utiles" ? f(C) - base.utiles : (base.delai - f(C)) * t * lam; });
        near(base.addBest, Math.max(...scores), 1e-9, `ajout ${val} cas ${c}`);
      } else assert.equal(base.addBest, -Infinity);
    }
  }
});

test("Services utiles, σ constant : le meilleur retrait est le dernier service, le meilleur ajout le dernier instant non servi", () => {
  const r = Model.mulberry(5), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let c = 0; c < 1000; c++) {
    const lam = int(1, 4), a = { u0: int(0, 8), lam, sig: lam + int(1, 6) }, t = int(2, 30);
    const B = id(t).filter(() => r() < 0.5), notB = id(t).filter(k => !B.includes(k)), base = E.rejouer(a, B, t);
    if (B.length) near(base.utiles - base.remBest, E.utilesFormuleClose(a, B.slice(0, -1), t), 1e-9, `retrait ${c}`);
    if (notB.length) { const C = [...B, notB[notB.length - 1]].sort((x, y) => x - y); near(base.utiles + base.addBest, E.utilesFormuleClose(a, C, t), 1e-9, `ajout ${c}`); }
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   Cohérence des échelles et des notions
   --------------------------------------------------------------------------------------------------------------- */
test("Pour tout t : le calcul incrémental est égal au calcul direct à chaque instant (trois valuations, droits besoin)", () => {
  for (const nom of ["eq5", "fam5", "abo5", "phase", "pfam", "boosts", "acte1"]) {
    const cfg = PRESETS[nom], S = new Model.Sim(cfg), T = 120, tr = E.trajectoire(S, T), n = tr.n, w = E.droits("besoin", cfg.agents);
    for (const val of E.VALUATIONS) {
      const res = E.prefixe(tr, val, w);
      for (const t of [1, 2, 7, 33, 64, 119, 120]) {
        const I = E.instant(tr, val, w, 0, t);
        for (const k of E.notionsPour(val)) for (let i = 0; i < n; i++) near(res.m[k][t * n + i], I.marges[k][i], 1e-8, `${nom} ${val} ${k} t=${t} i=${i}`);
      }
    }
  }
});

test("Comptage : marges à la main (WPROP, WPROP1, EF, EF1, WEF, quota) et matrice d'envie", () => {
  // A, B, A, C sur 4 instants : N = (2, 1, 1), droits égaux
  const cfg = mk([[0, 1, 4], [0, 1, 4], [0, 1, 4]], { word: [0, 1, 0, 2] });
  const tr = E.trajectoire(new Model.Sim(cfg), 4), w = E.droits("egaux", cfg.agents), I = E.instant(tr, "comptage", w, 0, 4);
  near(I.marges.wprop[1], 1 - 4 / 3); near(I.marges.wprop1[1], 2 - 4 / 3); near(I.marges.quota[1], 1 - 1 / 3);
  near(I.marges.quota[0], 1 - 2 / 3);
  near(I.marges.ef[1], -1); near(I.marges.ef1[1], 0); near(I.marges.wef[1], -1); near(I.marges.ef[0], 1);
  assert.deepEqual(I.envie, [[0, -1, -1], [1, 0, 0], [1, 0, 0]]);
  // fenêtre [1, 4) : B, A, C → chacun 1
  const F = E.instant(tr, "comptage", w, 1, 4);
  for (let i = 0; i < 3; i++) { near(F.marges.ef[i], 0); near(F.marges.wprop[i], 0); near(F.marges.quota[i], 1); }
  // droits contractuels (2, 1, 1) : WEF de B envers A : 1 − (1/4)/(2/4)·2 = 0 ; de A envers B : 2 − 2·1 = 0
  const wc = E.droits("contrat", cfg.agents, [2, 1, 1]);
  const J = E.instant(tr, "comptage", wc, 0, 4);
  near(J.marges.wef[1], 0); near(J.marges.wef[0], 0); near(J.marges.wprop[0], 0); near(J.marges.quota[0], 1);
});

test("Fenêtres : rejeu depuis l'état réel u_i(t − w), et non depuis 0", () => {
  // un agent seul servi tout le temps : depuis 0 le premier service serait gaspillé ; depuis l'état réel il ne l'est pas
  const cfg = mk([[0, 1, 3], [0, 1, 3]], { word: [1, 1, 1, 1, 0, 0, 0, 0] });
  const tr = E.trajectoire(new Model.Sim(cfg), 8), w = E.droits("egaux", cfg.agents);
  // A attend 4 instants (u_A(4) = 4), puis est servi 4 fois : u + λ = 5, 3, 1, 1 → utiles 1 + 1 + 1/3 + 1/3 = 8/3
  const I = E.instant(tr, "utiles", w, 4, 8);
  near(I.P[0], 8 / 3, 1e-12, "v_A(B_A) depuis u_A(4) = 4");
  near(E.rejouer({ u0: 0, lam: 1, sig: 3 }, [0, 1, 2, 3], 4).utiles, 4 / 3, 1e-12, "le même panier rejoué depuis 0");
});

test("Droits : somme 1 ; le besoin rationné renormalisé coïncide avec le besoin normalisé ; parts de référence du modèle", () => {
  for (const nom of ["eq5", "fam5", "abo5", "acte1"]) {
    const A = PRESETS[nom].agents;
    for (const k of ["egaux", "besoin", "rationne", "reference"]) near(E.droits(k, A).reduce((p, q) => p + q, 0), 1, 1e-12, `${nom} ${k}`);
    const b = E.droits("besoin", A), r = E.droits("rationne", A);
    b.forEach((v, i) => near(v, r[i], 1e-12, `${nom} rationné = normalisé`));
    const x = A.map(a => a.lam / a.sig), X = x.reduce((p, q) => p + q, 0), ref = Model.reference(x, X).y;
    E.droits("reference", A).forEach((v, i) => near(v, ref[i], 1e-12));
  }
  assert.equal(E.droits("contrat", PRESETS.eq5.agents, [1, 2, 0, 1, 1]), null, "droit nul refusé");
  assert.equal(E.droits("contrat", PRESETS.eq5.agents, [1, 2]), null, "mauvais nombre");
});

test("Délai : EF équivaut à c_i(B_i) ≤ c_i(B_j), et un agent jamais servi a le délai maximal (t − 1)/2 + u0/λ", () => {
  const cfg = mk([[2, 1, 3], [0, 2, 5], [1, 1, 4]], { word: [0, 1, 1, 0, 1, 0, 1, 1, 0, 1] });
  const tr = E.trajectoire(new Model.Sim(cfg), 10), w = E.droits("egaux", cfg.agents), I = E.instant(tr, "delai", w, 0, 10);
  const c = (i, B) => E.rejouer(cfg.agents[i], B, 10, "delai").delai, Bk = j => id(10).filter(k => tr.s[k] === j);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) near(I.envie[i][j], c(i, Bk(i)) - c(i, Bk(j)), 1e-12, `envie ${i} ${j}`);
  near(c(2, []), 9 / 2 + 1, 1e-12, "C jamais servi");
});

test("Échantillonnage : le pas des fenêtres respecte le budget et la dernière fenêtre est toujours évaluée", () => {
  const S = new Model.Sim(PRESETS.eq5), tr = E.trajectoire(S, 1000);
  const pas = E.pasFenetres(tr, "delai", 100, 2e6);
  assert.ok(pas > 1 && Math.ceil(901 / pas) * E.coutFenetre(tr, "delai", 100) <= 2e6 * 1.01);
  const F = E.fenetres(tr, "comptage", E.droits("egaux", PRESETS.eq5.agents), 100, 7);
  assert.equal(F.times[F.times.length - 1], 1000);
  assert.deepEqual(E.taillesFenetres(10), [1, 2, 3, 4, 6, 8, 10]);
});

/* ---------------------------------------------------------------------------------------------------------------
   EF pondérée d-périodique : L(t) = plus petite longueur L telle que [t, t + L) donne N_i = L·w_i pour tout i ;
   d* = max_t L(t) − 1 (null : « aucun »).
   --------------------------------------------------------------------------------------------------------------- */
/** L(t) par force brute, en rationnels exacts (w_i = p_i / Q) */
/** (Q > T : X.L = null, aucune fenêtre possible, puisque L·w_i entier impose Q | L) */
const fenetresBrutes = (s, p, Q) => s.map((_, t) => {
  const N = p.map(() => 0);
  for (let L = 1; t + L <= s.length; L++) { N[s[t + L - 1]]++; if (N.every((c, i) => c * Q === L * p[i])) return L; }
  return 0;
});
/** Tijdeman en flottants (même définition que tests/tijdeman.test.js), pour des droits irrationnels */
function tijdemanReel(w, T) {
  const k = w.length, N = Array(k).fill(0), del = 1 / (2 * k - 2), out = [];
  for (let t = 0; t < T; t++) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < k; i++) {
      if (w[i] * (t + 1) - N[i] < del) continue;
      let d = t + 1; while (w[i] * d - N[i] < 1 - del) d++;
      if (d < bestD) { best = i; bestD = d; }
    }
    out.push(best); N[best]++;
  }
  return out;
}

test("d-périodique : le mot ABAC (w = 1/2, 1/4, 1/4) donne d* = 3", () => {
  const s = Array.from({ length: 40 }, (_, k) => [0, 1, 0, 2][k % 4]), X = E.fenetresExactes(s, [1 / 2, 1 / 4, 1 / 4]);
  assert.deepEqual(Array.from(X.L), [...Array(37).fill(4), 0, 0, 0]);
  assert.equal(E.dPeriodique(X), 3);
  assert.equal(E.dPeriodique(X, 4), 3, "horizon [0, 4) : seul t = 0 a sa fenêtre, et c'est le premier");
  assert.equal(E.dPeriodique(X, 3), null, "horizon [0, 3) : aucune fenêtre");
});

test("d-périodique : droits irrationnels (√2 − 1, 2 − √2) et politique de Tijdeman donnent « aucun »", () => {
  const w = [Math.SQRT2 - 1, 2 - Math.SQRT2], s = tijdemanReel(w, 2000);
  for (let t = 1; t <= 2000; t++) {                        // la suite est bien celle de Tijdeman : |N_i(t) − w_i t| ≤ 1 − δ = 1/2
    const N0 = s.slice(0, t).filter(i => i === 0).length;
    assert.ok(Math.abs(N0 - w[0] * t) <= 0.5 + 1e-12, `t = ${t}`);
  }
  const X = E.fenetresExactes(s, w);
  assert.equal(X.L, null, "L·w_i n'est jamais entier");
  assert.equal(E.dPeriodique(X), null);
});

test("d-périodique : le calcul en un passage coïncide avec la force brute (300 mots aléatoires)", () => {
  const rnd = Model.mulberry(20261210);
  for (let c = 0; c < 300; c++) {
    const n = 2 + (c % 3), Q = [2, 3, 4, 6, 8, 12][c % 6];
    const p = Array(n).fill(1); for (let r = Q - n; r > 0; r--) p[Math.floor(rnd() * n)]++;   // p_i ≥ 1, Σ p_i = Q (Q ≥ n)
    if (p.reduce((a, b) => a + b, 0) !== Q) continue;
    const T = 5 + Math.floor(rnd() * 60);
    const s = Array.from({ length: T }, () => { let x = rnd() * Q, i = 0; while (x >= p[i]) x -= p[i++]; return i; });
    const X = E.fenetresExactes(s, p.map(v => v / Q));
    assert.deepEqual(X.L ? Array.from(X.L) : Array(T).fill(0), fenetresBrutes(s, p, Q), `cas ${c} : p = ${p}, Q = ${Q}, s = ${s.join("")}`);
    const L = fenetresBrutes(s, p, Q), der = L.findLastIndex(v => v > 0);
    const attendu = der < 0 || L.slice(0, der).some(v => v === 0) ? null : Math.max(...L) - 1;
    assert.equal(E.dPeriodique(X), attendu, `cas ${c}`);
  }
});

test("d-périodique : Tijdeman avec des droits rationnels (contrat 2, 1, 1) est périodique ; d* fini", () => {
  const agents = [[0, 1, 2], [0, 1, 4], [0, 1, 4]];
  const cfg = mk(agents, { policy: "tijdeman", tij: { droits: "contrat", contrat: [2, 1, 1] } });
  const S = new Model.Sim(cfg); S.ensure(200);
  const s = Array.from({ length: 200 }, (_, t) => S.served(t)), d = E.dPeriodique(E.fenetresExactes(s, [1 / 2, 1 / 4, 1 / 4]));
  assert.ok(Number.isInteger(d) && d >= 3 && d <= 7, `d* = ${d}`);
});
