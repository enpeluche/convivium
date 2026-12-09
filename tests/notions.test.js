/* =============================================================================
   Notions, valuation et échelle ajoutées à l'onglet Équité.  Lancer :  node --test tests/*.test.js
     part reçue, échelle « en moyenne », PROP, EFX, WEF1, EQ, EQ1, MMS, couverture des besoins, RTV, indicateurs.
   La non-régression des notions existantes est dans non-regression.test.js.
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
const agentsDe = cfg => cfg.agents.map(a => ({ lam: a.lam, sig: a.sig }));
const PRESETS = {
  eq5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]),
  fam5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 4], [0, 3, 10], [0, 2, 5]]),
  abo5: mk([[0, 1, 20], [0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4]]),
  rr3: mk([[0, 1, 2], [0, 1, 5], [0, 1, 10]], { policy: "rr" }),
  boosts: mk([[3, 2, 7], [0, 1, 3], [5, 3, 5]], { chi: "rot", boosts: [{ agent: 1, t: 4, q: 6 }, { agent: 2, t: 9, q: 2 }],
    powers: [{ f: 1.3, t0: 2, t1: 20 }] }),
};

/* 1. Tourniquet, 3 agents, droits égaux, comptage : PROP1 (WPROP1 à droits égaux), EF1, EFX, EQ1 respectées à chaque préfixe */
test("1. Tourniquet, 3 agents, droits égaux, comptage : PROP1, EF1, EFX et EQ1 respectées à chaque préfixe", () => {
  for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) {
    const cfg = mk([[0, 1, 4], [3, 2, 9], [1, 1, 3]], { policy: "rr", order }), T = 600, tr = E.trajectoire(new Model.Sim(cfg), T);
    const res = E.prefixe(tr, "comptage", E.droits("egaux", agentsDe(cfg)));
    for (const k of ["wprop1", "ef1", "efx", "eq1"]) for (let t = 1; t <= T; t++) for (let i = 0; i < 3; i++)
      assert.ok(!E.violee(k, res.m[k][t * 3 + i]), `ordre ${order} ${k} t=${t} agent ${i} : ${res.m[k][t * 3 + i]}`);
  }
});

/* 2. Un agent jamais servi : PROP, EF et couverture des besoins violées dès que t est assez grand */
test("2. Un agent jamais servi : PROP, EF et couverture des besoins violées dès t = 2", () => {
  const cfg = mk([[0, 1, 3], [0, 1, 3], [0, 1, 3]], { word: Array.from({ length: 300 }, (_, k) => k % 2) }), T = 300;
  const tr = E.trajectoire(new Model.Sim(cfg), T);
  for (const val of ["comptage", "part"]) {
    const res = E.prefixe(tr, val, E.droits("egaux", agentsDe(cfg)));
    for (let t = 2; t <= T; t++) for (const k of ["prop", "ef", "couverture"]) assert.ok(E.violee(k, res.m[k][t * 3 + 2]), `${val} ${k} t=${t}`);
  }
  // valuations rejouées : PROP et EF aussi
  for (const val of ["utiles", "delai", "delai_cumul", "aire_n"]) {
    const res = E.prefixe(tr, val, E.droits("egaux", agentsDe(cfg)));
    for (let t = 4; t <= T; t++) for (const k of ["prop", "ef"]) assert.ok(E.violee(k, res.m[k][t * 3 + 2]), `${val} ${k} t=${t}`);
  }
});

/* 3. Part reçue et comptage : mêmes verdicts sur une même échelle (on divise tout par le même L) */
test("3. Part reçue et comptage donnent les mêmes verdicts, à chaque instant, en préfixes et en fenêtres (marges divisées par L)", () => {
  for (const [nom, cfg] of Object.entries(PRESETS)) {
    const T = 400, tr = E.trajectoire(new Model.Sim(cfg), T), n = tr.n;
    for (const dr of ["egaux", "besoin"]) {
      const w = E.droits(dr, agentsDe(cfg)), K = E.notionsPour("part");
      const paires = [[E.prefixe(tr, "comptage", w), E.prefixe(tr, "part", w), t => t], [E.fenetres(tr, "comptage", w, 13), E.fenetres(tr, "part", w, 13), () => 13]];
      for (const [c, p, L] of paires) for (const t of c.times) for (const k of K) for (let i = 0; i < n; i++) {
        const mc = c.m[k][t * n + i], mp = p.m[k][t * n + i];
        assert.equal(E.violee(k, mp), E.violee(k, mc), `${nom} ${dr} ${k} t=${t} agent ${i}`);
        near(mp, mc / L(t), 1e-9, `${nom} ${dr} ${k} t=${t} : marge / L`);
      }
    }
  }
});

/* 4. RTV : servi tous les 3 instants → 0 ; instants {0, 1, 5, 6} : écarts 1, 4, 1 (moyenne 2), RTV = 1 + 4 + 1 = 6 */
test("4. RTV : servi exactement tous les 3 instants → 0 ; {0, 1, 5, 6} → 6 ; et sur une trajectoire", () => {
  assert.equal(E.rtv([2, 5, 8, 11, 14, 17]), 0);
  assert.equal(E.rtv([0, 1, 5, 6]), 6);
  assert.equal(E.rtv([]), 0); assert.equal(E.rtv([4]), 0); assert.equal(E.rtv([4, 9]), 0);
  const word = [0, 0, 1, 2, 1, 0, 0, 1, 2, 1, 2, 0], tr = E.trajectoire(new Model.Sim(mk([[0, 1, 9], [0, 1, 9], [0, 1, 9]], { word })), word.length);
  // A en {0, 1, 5, 6, 11} : écarts 1, 4, 1, 5 (moyenne 11/4) ; sur [0, 7) : {0, 1, 5, 6} → 6
  assert.equal(E.rtvAgents(tr, 0, 7)[0], 6);
  near(E.rtvAgents(tr, 0, 12)[0], [1, 4, 1, 5].reduce((s, g) => s + (g - 11 / 4) ** 2, 0), 1e-12, "A sur [0, 12)");
  const ab = E.trajectoire(new Model.Sim(mk([[0, 1, 9], [0, 1, 9], [0, 1, 9]], { policy: "rr" })), 300);
  assert.deepEqual(E.rtvAgents(ab, 0, 300), [0, 0, 0]);
});

/* Échelle « en moyenne » : (1/t) Σ_{τ ≤ t} m(τ) */
test("En moyenne : la marge moyenne cumulée est (1/t) Σ_{τ=1}^{t} m(τ) des préfixes", () => {
  const cfg = PRESETS.fam5, T = 300, tr = E.trajectoire(new Model.Sim(cfg), T), n = tr.n, w = E.droits("besoin", agentsDe(cfg));
  for (const val of ["comptage", "utiles"]) {
    const pre = E.prefixe(tr, val, w), moy = E.moyenne(pre);
    assert.deepEqual(moy.times, pre.times);
    for (const k of E.notionsPour(val)) for (let i = 0; i < n; i++) {
      let s = 0;
      for (let t = 1; t <= T; t++) { s += pre.m[k][t * n + i]; near(moy.m[k][t * n + i], s / t, 1e-9 * Math.max(1, Math.abs(s / t)), `${val} ${k} t=${t}`); }
    }
  }
});

/* EQ, EQ1, MMS, couverture, WEF1, PROP : définitions, sur des valeurs calculées à la main */
test("Comptage : PROP, MMS, couverture, EFX, WEF1, EQ et EQ1 à la main", () => {
  // A, B, A, C, A sur 5 instants : N = (3, 1, 1) ; x = (1/2, 1/4, 1/4) ; droits besoin = x/X avec X = 1
  const word = [0, 1, 0, 2, 0], cfg = mk([[0, 1, 2], [0, 1, 4], [0, 1, 4]], { word }), tr = E.trajectoire(new Model.Sim(cfg), 5);
  const w = E.droits("besoin", agentsDe(cfg)), I = E.instant(tr, "comptage", w, 0, 5), m = I.marges;
  assert.deepEqual(Array.from(m.prop), [3 - 5 / 3, 1 - 5 / 3, 1 - 5 / 3]);
  assert.deepEqual(Array.from(m.mms), [2, 0, 0]);                       // ⌊5/3⌋ = 1
  assert.deepEqual(Array.from(m.couverture), [3 - 2.5, 1 - 1.25, 1 - 1.25]);
  assert.deepEqual(Array.from(m.efx), [3 - 0, 1 - 2, 1 - 2]);           // comptage : EFX = EF1
  assert.deepEqual(Array.from(m.efx), Array.from(m.ef1));
  // WEF1 de B envers A : 1 − (w_B/w_A)(3 − 1) = 1 − (1/2)·2 = 0 ; de B envers C : 1 − 1·0 = 1
  near(m.wef1[1], 0, 1e-12, "WEF1 B");
  assert.deepEqual(Array.from(m.eq), [3 - 1, 1 - 3, 1 - 3]);            // pire marge −(max − min) = −2
  assert.equal(Math.min(...m.eq), -(3 - 1));
  assert.deepEqual(Array.from(m.eq1), [3 - 0, 1 - 2, 1 - 2]);
  // part reçue : tout divisé par 5, MMS ⌊5/3⌋/5
  const P = E.instant(tr, "part", w, 0, 5).marges;
  for (const k of ["prop", "mms", "efx", "eq", "eq1"]) for (let i = 0; i < 3; i++) near(P[k][i], m[k][i] / 5, 1e-12, `part ${k}`);
  near(P.couverture[0], 3 / 5 - 1 / 2, 1e-12, "couverture en part : y − x");
});

test("Disponibilité : EQ, EQ1 pour les valuations directes ; MMS et couverture pour comptage et part ; quota pour le comptage", () => {
  for (const val of E.VALUATIONS) {
    const K = E.notionsPour(val);
    assert.equal(K.includes("eq"), E.DIRECTES.includes(val), val);
    assert.equal(K.includes("mms"), val === "comptage" || val === "part", val);
    assert.equal(K.includes("quota"), val === "comptage", val);
    for (const k of ["wprop", "wprop1", "prop", "ef", "ef1", "efx", "wef", "wef1"]) assert.ok(K.includes(k), `${val} ${k}`);
    for (const k of E.NOTIONS) assert.equal(E.pourquoiPas(val, k) === null, K.includes(k), `${val} ${k}`);
  }
});

/* EFX avec rejeu : le pire retrait (le moins coûteux) par la frontière incrémentale = force brute */
test("EFX, valuations rejouées : le plus petit retrait suivi par la frontière est celui de la force brute (2000 cas, σ variable et apports)", () => {
  const r = Model.mulberry(77), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let c = 0; c < 2000; c++) {
    const lam = int(1, 4), sig = lam + int(1, 6), a = { u0: int(0, 8), lam, sig }, t = int(1, 30);
    const sigs = r() < 0.5 ? null : id(t).map(() => lam + int(1, 8));
    const qs = r() < 0.5 ? null : id(t).map(() => (r() < 0.15 ? int(1, 10) : 0));
    const B = id(t).filter(() => r() < 0.5);
    for (const val of ["utiles", "delai"]) {
      const f = R => E.rejouer(a, R, t, val, sigs, qs)[val], base = E.rejouer(a, B, t, val, sigs, qs);
      if (!B.length) { assert.equal(base.remMin, Infinity); continue; }
      const scores = B.map(g => (val === "utiles" ? base.utiles - f(B.filter(k => k !== g)) : (f(B.filter(k => k !== g)) - base.delai) * t * lam));
      near(base.remMin, Math.min(...scores), 1e-9, `${val} cas ${c}`);
    }
  }
});

test("Indicateurs : utilitariste, égalitaire, Nash (−∞ si une valeur est nulle)", () => {
  const P = Float64Array.from([3, 9, 9, 9, 1, 9, 9, 9, 2]), w = [0.5, 0.25, 0.25];
  const I = E.indicateurs(P, 3, w);
  assert.deepEqual(I.v, [3, 1, 2]); assert.equal(I.util, 6); assert.equal(I.egal, 4);
  near(I.nash, 0.5 * Math.log(3) + 0.25 * Math.log(1) + 0.25 * Math.log(2), 1e-12, "Nash");
  assert.equal(E.indicateurs(Float64Array.from([0, 1, 1, 2]), 2, [0.5, 0.5]).nash, -Infinity);
});
