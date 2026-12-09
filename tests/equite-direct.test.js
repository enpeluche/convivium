/* =============================================================================
   Tests de l'onglet Équité en direct.  Lancer :  node --test tests/*.test.js
   L'onglet calcule une fois jusqu'à un horizon T, puis lit les résultats à l'instant courant t ≤ T :
     - causalité : les marges à l'instant t d'un calcul jusqu'à T sont celles d'un calcul jusqu'à t ;
     - syntheseJusqua(indexSynthese(res), t) = synthese() du calcul jusqu'à t ;
     - envie(res, t) (valeurs gardées par prefixe) = instant(…, 0, t).envie, sans rejeu.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");

const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });

const CAS = {
  equilibre: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]),
  famine: mk([[0, 2, 3], [0, 3, 5]]),
  tourniquet: mk([[0, 2, 10], [0, 3, 6], [0, 1, 4]], { policy: "rr" }),
  apport_puissance: mk([[2, 1, 2], [0, 1, 2], [1, 1, 3]], { boosts: [{ agent: 0, t: 6, q: 1 }], powers: [{ f: 0.8, t0: 10, t1: 40 }] }),
};
const T = 120, INSTANTS = [1, 2, 7, 33, 60, 119, 120];
const memes = (a, b, msg) => {             // égalité exacte, NaN compris
  assert.equal(a.length, b.length, msg);
  for (let k = 0; k < a.length; k++) assert.ok(Object.is(a[k], b[k]) || a[k] === b[k], `${msg} [${k}] ${a[k]} ≠ ${b[k]}`);
};

for (const [nom, cfg] of Object.entries(CAS)) {
  for (const val of E.VALUATIONS) {
    test(`${nom}, ${val} : un calcul jusqu'à T = ${T} donne, à chaque t, le calcul jusqu'à t (préfixe, fenêtres, synthèse, envie)`, () => {
      const sim = new Model.Sim(cfg), n = sim.n, w = E.droits("besoin", cfg.agents);
      const tr = E.trajectoire(sim, T), pre = E.prefixe(tr, val, w, true), fen = E.fenetres(tr, val, w, 10);
      const ipre = E.indexSynthese(pre), ifen = E.indexSynthese(fen);
      assert.deepEqual(E.syntheseJusqua(ipre, T), E.synthese(pre));
      assert.deepEqual(E.syntheseJusqua(ifen, T), E.synthese(fen));
      for (const t of INSTANTS) {
        const trt = E.trajectoire(new Model.Sim(cfg), t), pret = E.prefixe(trt, val, w), fent = E.fenetres(trt, val, w, 10);
        for (const k of Object.keys(pre.m)) memes(pre.m[k].subarray(0, (t + 1) * n), pret.m[k], `${k} préfixe t = ${t}`);
        assert.deepEqual(E.syntheseJusqua(ipre, t), E.synthese(pret), `synthèse préfixe t = ${t}`);
        assert.deepEqual(E.syntheseJusqua(ifen, t), E.synthese(fent), `synthèse fenêtres t = ${t}`);
        const a = E.envie(pre, t), b = E.instant(tr, val, w, 0, t).envie;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) assert.ok(Math.abs(a[i][j] - b[i][j]) < 1e-9, `envie ${i},${j} t = ${t}`);
      }
    });
  }
}

test("syntheseJusqua : avant le premier instant évalué, rien n'est compté", () => {
  const cfg = CAS.equilibre, tr = E.trajectoire(new Model.Sim(cfg), 50), w = E.droits("egaux", cfg.agents);
  const S = E.syntheseJusqua(E.indexSynthese(E.fenetres(tr, "comptage", w, 20)), 19);
  for (const k of Object.keys(S)) { assert.equal(S[k].nb, 0); assert.ok(Number.isNaN(S[k].frac)); assert.ok(Number.isNaN(S[k].pire)); assert.equal(S[k].agent, -1); }
});

test("nbJusqua : nombre d'instants ≤ t", () => {
  const L = [3, 5, 5, 8];
  assert.deepEqual([0, 3, 4, 5, 7, 8, 9].map(t => E.nbJusqua(L, t)), [0, 1, 1, 3, 3, 4, 4]);
});
