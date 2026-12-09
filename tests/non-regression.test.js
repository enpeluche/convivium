/* =============================================================================
   Non-régression des ajouts à l'onglet Équité et des nouvelles politiques.  Lancer :  node --test tests/*.test.js

   reference/model-fcd12dc.js et reference/equite-fcd12dc.js sont des copies figées (octet pour octet) de
   simulateur/assets/model.js et equite.js au commit fcd12dc, avant ces ajouts. Ne pas les modifier.
   On compare BIT À BIT : les politiques et χ existants, et, pour les valuations, droits, échelles et notions qui
   existaient, toutes les marges, les agents de la pire envie, les instants évalués et la synthèse.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");

/* L'ancien modèle et l'ancien moteur d'équité, chargés tels quels dans un contexte à part */
function loadOld() {
  const rd = f => fs.readFileSync(path.join(__dirname, "reference", f), "utf8");
  const ctx = vm.createContext({});
  vm.runInContext(rd("model-fcd12dc.js") + "\n;globalThis.Model = Model;", ctx);
  vm.runInContext(rd("equite-fcd12dc.js") + "\n;globalThis.Equite = Equite;", ctx);
  return { Model: ctx.Model, E: ctx.Equite };
}
const Old = loadOld();

const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });
const CAS = {
  eq5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]),
  fam5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 4], [0, 3, 10], [0, 2, 5]]),
  abo5: mk([[0, 1, 20], [0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4]], { chi: "rot" }),
  trois: mk([[0, 1, 3], [1, 1, 3], [2, 1, 3]], { chi: "xmax", prio: [2, 0, 1] }),
  rr3: mk([[0, 1, 2], [0, 1, 5], [0, 1, 10]], { policy: "rr", order: [2, 0, 1] }),
  sigma: mk([[3, 2, 7], [0, 1, 3], [5, 3, 5], [1, 1, 9]], { policy: "argmax_sigma", chi: "random", seed: 4 }),
  useul: mk([[0, 1, 4], [2, 2, 5], [0, 1, 6]], { policy: "argmax_u", chi: "xmin" }),
  boosts: mk([[3, 2, 7], [0, 1, 3], [5, 3, 5]], { chi: "rot", boosts: [{ agent: 1, t: 4, q: 6 }, { agent: 2, t: 9, q: 2 }, { agent: 0, t: 9, q: 30 }],
    powers: [{ f: 1.3, t0: 2, t1: 20 }, { f: 0.7, t0: 15, t1: null }] }),
  relatif: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5]], { rel: { mu: [1, 0, 2], beta: 0.9, decision: "U" } }),
};

/** Objets venus de deux contextes vm (prototypes différents) : comparés par leur JSON, qui identifie chaque double */
const memeJSON = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
/** Égalité bit à bit de deux tableaux de nombres (NaN égal à NaN, −0 distinct de +0) */
function memes(a, b, msg) {
  assert.equal(a.length, b.length, `${msg} : longueurs`);
  for (let k = 0; k < a.length; k++) if (!Object.is(a[k], b[k])) assert.fail(`${msg} : indice ${k}, ${a[k]} ≠ ${b[k]}`);
}

test("Politiques et χ existants : trajectoires identiques bit à bit à la copie figée (600 instants)", () => {
  for (const [nom, cfg] of Object.entries(CAS)) {
    const S = new Model.Sim(cfg), O = new Old.Model.Sim(cfg), T = 600;
    S.ensure(T); O.ensure(T);
    memes(S._u.subarray(0, (T + 1) * S.n), O._u.subarray(0, (T + 1) * O.n), `${nom} u`);
    memes(S._N.subarray(0, (T + 1) * S.n), O._N.subarray(0, (T + 1) * O.n), `${nom} N`);
    memes(S._SU.subarray(0, (T + 1) * S.n), O._SU.subarray(0, (T + 1) * O.n), `${nom} Σu`);
    memes(S._GA.subarray(0, (T + 1) * S.n), O._GA.subarray(0, (T + 1) * O.n), `${nom} Γ`);
    memes(S._s.subarray(0, T), O._s.subarray(0, T), `${nom} s`);
    memes(S._t.subarray(0, T), O._t.subarray(0, T), `${nom} ex æquo`);
  }
});

test("Régime asymptotique des politiques existantes : identique à la copie figée", () => {
  for (const [nom, cfg] of Object.entries(CAS)) memeJSON(Model.asymptotic(cfg, 4000), Old.Model.asymptotic(cfg, 4000), nom);
});

test("Équité : valuations, droits, échelles et notions existants identiques bit à bit (marges, pire envie, synthèse)", () => {
  const T = 240, win = 17;
  for (const [nom, cfg] of Object.entries(CAS)) {
    const trN = E.trajectoire(new Model.Sim(cfg), T), trO = Old.E.trajectoire(new Old.Model.Sim(cfg), T);
    const agents = cfg.agents.map(a => ({ lam: a.lam, sig: a.sig }));
    for (const val of Old.E.VALUATIONS) for (const dr of ["egaux", "besoin", "reference"]) {
      const wN = E.droits(dr, agents), wO = Old.E.droits(dr, agents);
      memes(wN, wO, `${nom} droits ${dr}`);
      const paires = [[E.prefixe(trN, val, wN, true), Old.E.prefixe(trO, val, wO, true), "préfixe"],
        [E.fenetres(trN, val, wN, win, 1), Old.E.fenetres(trO, val, wO, win, 1), "fenêtres"],
        [E.fenetres(trN, val, wN, win, 3), Old.E.fenetres(trO, val, wO, win, 3), "fenêtres échantillonnées"]];
      for (const [rN, rO, ech] of paires) {
        const msg = `${nom} ${val} ${dr} ${ech}`;
        memes(rN.times, rO.times, `${msg} instants`);
        for (const k of Object.keys(rO.m)) memes(rN.m[k], rO.m[k], `${msg} ${k}`);
        for (const k of Object.keys(rO.jpire)) memes(rN.jpire[k], rO.jpire[k], `${msg} pire envie ${k}`);
        const sN = E.synthese(rN), sO = Old.E.synthese(rO);
        for (const k of Object.keys(sO)) memeJSON(sN[k], sO[k], `${msg} synthèse ${k}`);
        if (rO.P) memes(rN.P, rO.P, `${msg} valeurs P`);
      }
      for (const [a, t] of [[0, T], [40, 97], [T - 1, T]]) {
        const iN = E.instant(trN, val, wN, a, t), iO = Old.E.instant(trO, val, wO, a, t);
        memes(iN.P, iO.P, `${nom} ${val} ${dr} instant [${a}, ${t}) P`);
        for (const k of Object.keys(iO.marges)) memes(iN.marges[k], iO.marges[k], `${nom} ${val} ${dr} instant ${k}`);
      }
    }
  }
});
