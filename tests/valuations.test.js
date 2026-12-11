/* =============================================================================
   Valuations de l'onglet Équité (agrégateurs temporels, valuations.js).  Lancer :  node --test tests/*.test.js
     1. exemple à la main : agent A, T = 4, ABAB contre AABB ;
     2. identité des services utiles : v = (u(0) + λT − u^B(T))/σ = |B| − Γ^B, sur 1000 paquets ;
     3. sans gaspillage : aire sous u et aire sous N rangent les paquets en ordre exactement inverse (1000 paires) ;
     4. classes sur T = 7, 40 jeux de paramètres ;
     5. normalisation v(∅) = 0 ;
     6. moteurs incrémentaux = définitions (valeurs, meilleurs retraits et ajouts, préfixe = instant), valuations par agent ;
     7. interface (Playwright, s'il est installé) : menu groupé, badges, réglages affichés, vérification de classe.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");
const V = require("../simulateur/assets/valuations.js");

const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });
const proche = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
/** Les 15 valuations demandées (numéros 1 à 15) : le comptage et la part, existants, en plus */
const NUM = id(16).slice(1).map(k => V.IDS.find(x => V.INFO[x].num === k));
/** Paquet aléatoire de [0, T) */
const paquet = (r, T, p = 0.5) => id(T).filter(() => r() < p);

/* ---------------------------------------------------------------------------------------------------------------
   1. Exemple à la main : agent A (λ = 1, σ = 2, u(0) = 0), T = 4. ABAB : B = {0, 2} ; AABB : B = {0, 1}.
   --------------------------------------------------------------------------------------------------------------- */
test("1. ABAB contre AABB à la main : comptage égal ; aire sous N 6 contre 7 ; écarts (0, 1, 1) contre (0, 0, 2), Σ g² 2 contre 4, plus grand trou 1 contre 2", () => {
  const ag = { u0: 0, lam: 1, sig: 2 }, ABAB = [0, 2], AABB = [0, 1], v = (s, B) => V.brute(s, ag, B, 0, 4);
  assert.equal(v("comptage", ABAB), 2); assert.equal(v("comptage", AABB), 2);
  assert.equal(v("comptage_pondere", ABAB), v("comptage_pondere", AABB));
  assert.equal(v("aire_n", ABAB), 6); assert.equal(v("aire_n", AABB), 7);           // AABB préféré
  assert.deepEqual(V.ecartsDe(new Set(ABAB), 0, 4), [0, 1, 1]);
  assert.deepEqual(V.ecartsDe(new Set(AABB), 0, 4), [0, 0, 2]);
  // gêne : Σ g² = 2 contre 4, max g = 1 contre 2 ; v = F(∅) − F(B), F(∅) = 4² = 16 et 4 : ABAB préféré
  assert.equal(V.gene(V.spec("ecarts"), ag, new Set(ABAB), 0, 4), 2); assert.equal(V.gene(V.spec("ecarts"), ag, new Set(AABB), 0, 4), 4);
  assert.equal(v("ecarts", ABAB), 14); assert.equal(v("ecarts", AABB), 12);
  assert.equal(V.gene(V.spec("trou"), ag, new Set(ABAB), 0, 4), 1); assert.equal(V.gene(V.spec("trou"), ag, new Set(AABB), 0, 4), 2);
  assert.equal(v("trou", ABAB), 3); assert.equal(v("trou", AABB), 2);
  // les mêmes valeurs par le calcul de l'onglet (moteurs incrémentaux), sur les mots ABAB et AABB
  for (const [mot, attendu] of [[[0, 1, 0, 1], { comptage: 2, aire_n: 6, ecarts: 14, trou: 3 }], [[0, 0, 1, 1], { comptage: 2, aire_n: 7, ecarts: 12, trou: 2 }]]) {
    const cfg = mk([[0, 1, 2], [0, 1, 2]], { word: mot }), tr = E.trajectoire(new Model.Sim(cfg), 4), w = E.droits("egaux", cfg.agents);
    for (const [s, x] of Object.entries(attendu)) assert.equal(E.prefixe(tr, s, w, true).P[4 * 4 + 0], x, `${mot.join("")} ${s}`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   2. Services utiles, δ = 1 : v = (u(0) + λT − u^B(T))/σ (forme « état final ») = |B| − Γ^B, Γ^B le gaspillage en σ.
   --------------------------------------------------------------------------------------------------------------- */
test("2. Services utiles : v = (u(0) + λT − u^B(T))/σ = |B| − Γ^B, sur 1000 paquets aléatoires", () => {
  const r = Model.mulberry(2);
  for (let c = 0; c < 1000; c++) {
    const lam = 1 + Math.floor(r() * 4), sig = lam * (1 + 3 * r()), u0 = 6 * r(), T = 1 + Math.floor(r() * 16), B = paquet(r, T, r());
    const ag = { u0, lam, sig }, u = V.etats(ag, new Set(B), 0, T), v = V.brute("utiles", ag, B, 0, T);
    assert.ok(proche(v, (u0 + lam * T - u[T]) / sig), `état final : ${v}`);
    // gaspillage : en k ∈ B, σ − min(σ, u(k) + λ)
    let G = 0; for (const k of B) G += (sig - Math.min(sig, u[k] + lam)) / sig;
    assert.ok(proche(v, B.length - G), `|B| − Γ : ${v} ≠ ${B.length - G}`);
    // la forme « état final » des nouvelles valuations (δ ≠ 1) coïncide avec l'existante à δ = 1
    assert.ok(proche(v, (V.gene(V.spec("utiles"), ag, new Set(), 0, T) - V.gene(V.spec("utiles"), ag, new Set(B), 0, T))));
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   3. Sans gaspillage, u^B(k) = u(0) + λk − σ N^B(k) pour k < T (u lu avant la décision en k, N(k) = services de [0, k)) :
      Σ_{k<T} u^B(k) = constante − σ Σ_{k<T} N^B(k). L'aire sous u (le délai cumulé, une gêne) range donc les paquets
      dans l'ordre exactement inverse de Σ_{k<T} N^B(k), l'aire sous N de l'identité des aires (sommes sur t < T).
      La valuation « aire sous N » de l'onglet, Σ_{k ∈ B} (T − k) = Σ_{t=1}^{T} N(t), vaut Σ_{k<T} N(k) + |B| : même
      ordre à taille égale, pas forcément sinon (convention de temps : voir le contre-exemple).
   --------------------------------------------------------------------------------------------------------------- */
test("3. Sans gaspillage : aire sous u et aire sous N rangent les paquets dans l'ordre exactement inverse (1000 paires)", () => {
  const r = Model.mulberry(3), aireN = (B, T) => { let s = 0, N = 0; const S = new Set(B); for (let k = 0; k < T; k++) { s += N; if (S.has(k)) N++; } return s; };
  let egales = 0;
  for (let c = 0; c < 1000; c++) {
    const lam = 1 + Math.floor(r() * 4), sig = lam * (1 + 3 * r()), T = 2 + Math.floor(r() * 14), ag = { u0: sig * T, lam, sig };   // u(0) ≥ σT : aucun gaspillage
    const A = paquet(r, T), B = r() < 0.5 ? paquet(r, T) : (() => { const L = id(T).sort(() => r() - 0.5); return L.slice(0, A.length).sort((x, y) => x - y); })();
    const gU = S => V.gene(V.spec("delai_cumul"), ag, new Set(S), 0, T), dU = gU(A) - gU(B), dN = aireN(A, T) - aireN(B, T);
    assert.ok(Math.sign(Math.round(dU * 1e9)) + Math.sign(dN) === 0, `Σu et Σ_{t<T} N : ${A} / ${B}`);
    // valeur exacte : v = F(∅) − F(B) = Σ_{k<T} N(k)/x = (aire sous N de l'onglet − |B|)/x
    for (const S of [A, B]) assert.ok(proche(V.brute("delai_cumul", ag, S, 0, T), (V.brute("aire_n", ag, S, 0, T) - S.length) * sig / lam));
    if (A.length === B.length) { egales++; assert.ok(Math.sign(Math.round(dU * 1e9)) + Math.sign(V.brute("aire_n", ag, A, 0, T) - V.brute("aire_n", ag, B, 0, T)) === 0); }
  }
  assert.ok(egales > 300);
  // contre-exemple à tailles différentes (T = 4, λ = 1, σ = 2) : {3} et ∅ ont la même aire sous u, mais aire sous N 1 contre 0
  const ag = { u0: 8, lam: 1, sig: 2 };
  assert.equal(V.brute("delai_cumul", ag, [3], 0, 4), 0);
  assert.equal(V.brute("aire_n", ag, [3], 0, 4), 1);
});

/* ---------------------------------------------------------------------------------------------------------------
   4. Classes sur T = 7 : 40 jeux de paramètres (λ ∈ {1..4}, σ ∈ [λ, 4λ], u(0) ∈ [0, 6]), réglages par défaut.
   --------------------------------------------------------------------------------------------------------------- */
const JEUX = (() => { const r = Model.mulberry(4); return id(40).map(() => { const lam = 1 + Math.floor(r() * 4); return { lam, sig: lam * (1 + 3 * r()), u0: 6 * r() }; }); })();
const viol = (s, T = 7) => { const t = { mono: 0, add: 0, sousmod: 0, sousadd: 0 }; for (const ag of JEUX) { const c = V.classe(s, ag, T); for (const k in t) t[k] += c.viol[k]; } return t; };

test("4. Classes sur T = 7, 40 jeux de paramètres : 4 à 9 sous-modulaires, 10 à 12 non, 13 à 15 non monotones, 1 à 3 additives", () => {
  const res = {};
  for (const s of [...NUM, "comptage", "part", "delai_cumul"]) res[s] = viol(s);
  for (const s of ["utiles", "delai", "delai_cumul", "ecarts", "exces", "pertes", "deficit"]) {
    assert.equal(res[s].sousmod, 0, `${s} : sous-modularité`); assert.equal(res[s].mono, 0, `${s} : monotonie`);
  }
  for (const s of ["pic", "trou", "pic_fin"]) {
    assert.ok(res[s].sousmod > 0, `${s} : une violation de la sous-modularité au moins`);
    assert.equal(res[s].mono, 0, `${s} : monotone`); assert.equal(res[s].sousadd, 0, `${s} : sous-additive (XOS observé)`);
  }
  for (const s of ["discrepance", "rtv", "seches"]) assert.ok(res[s].mono > 0, `${s} : une violation de la monotonie au moins`);
  for (const s of ["comptage", "part", "comptage_pondere", "aire_n", "recence"]) assert.deepEqual(res[s], { mono: 0, add: 0, sousmod: 0, sousadd: 0 }, `${s} : additive`);
  // badges : la classe affichée est celle qui est observée
  for (const s of NUM) {
    const k = V.classeDe(s), r = res[s];
    if (k === "additive") assert.equal(r.add, 0);
    if (k.startsWith("sousmod")) assert.equal(r.sousmod, 0);
    if (k === "xos") assert.ok(r.sousmod > 0 && r.sousadd === 0);
    if (k === "nonmono") assert.ok(r.mono > 0);
  }
});

test("4 bis. Réglages tirés au hasard : mêmes classes (et, à mémoire δ < 1, pic et pic-fin ne sont plus sous-additifs)", () => {
  const r = Model.mulberry(41);
  for (let c = 0; c < 12; c++) {
    const P = { delta: [0.5, 0.8, 0.95][c % 3], dr: 0.1 + 0.85 * r(), p: 1 + 3 * r(), d: [null, 0, 1, 2, 3][c % 5], alpha: 1 + 2 * r() };
    P.beta = P.alpha * r();
    for (const s of ["utiles", "delai", "delai_cumul", "ecarts", "exces", "pertes", "deficit"]) assert.equal(viol({ id: s, ...P }).sousmod, 0, `${s} ${JSON.stringify(P)}`);
    for (const s of ["comptage_pondere", "recence"]) assert.equal(viol({ id: s, ...P }).add, 0, `${s} ${JSON.stringify(P)}`);
    for (const s of ["pic", "pic_fin"]) { const v = viol({ id: s, ...P }); assert.ok(v.sousmod > 0 && v.sousadd > 0, `${s} δ = ${P.delta}`); assert.equal(V.classeDe({ id: s, ...P }), "non_xos"); }
  }
  // le contre-exemple de la note : { 0 } et { 1, …, 6 }, λ = 1, σ = 2, u(0) = 0, δ = 0,5
  const ag = { u0: 0, lam: 1, sig: 2 }, v = B => V.brute({ id: "pic", delta: 0.5 }, ag, B, 0, 7);
  assert.ok(v([0, 1, 2, 3, 4, 5, 6]) > v([0]) + v([1, 2, 3, 4, 5, 6]) + 0.9);
});

/* ---------------------------------------------------------------------------------------------------------------
   5. Normalisation : v(∅) = 0 pour toutes les valuations, par la définition et par le calcul de l'onglet.
   --------------------------------------------------------------------------------------------------------------- */
test("5. v(∅) = 0 pour les 15 valuations (définition, et moteurs : panier vide d'un agent jamais servi)", () => {
  const r = Model.mulberry(5);
  for (const s of V.IDS) for (let c = 0; c < 20; c++) {
    const lam = 1 + Math.floor(r() * 4), ag = { lam, sig: lam * (1 + 3 * r()), u0: 6 * r() }, a = Math.floor(r() * 4), b = a + 1 + Math.floor(r() * 10);
    const sp = { id: s, delta: [1, 0.7][c % 2], d: [null, 2][c % 2] };
    assert.equal(V.brute(sp, ag, [], a, b), 0, `${s} [${a}, ${b})`);
  }
  // C n'est jamais servi : v_i(B_C) = 0 pour tout i et tout t
  const cfg = mk([[2, 1, 3], [0, 2, 3], [1, 1, 4]], { word: id(30).map(k => (k * 7) % 3 === 2 ? 0 : (k * 7) % 3) }), T = 30;
  const tr = E.trajectoire(new Model.Sim(cfg), T), w = E.droits("egaux", cfg.agents);
  assert.ok(!tr.s.includes(2));
  for (const s of V.IDS) for (const delta of [1, 0.8]) {
    const P = E.prefixe(tr, { id: s, delta }, w, true).P;
    for (let t = 1; t <= T; t++) for (let i = 0; i < 3; i++) assert.ok(Math.abs(P[t * 9 + i * 3 + 2]) < 1e-12, `${s} δ = ${delta} t = ${t} i = ${i}`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   6. Moteurs incrémentaux = définitions directes : v_i(B_j), v_i(M), meilleurs et pires retraits (EF1, EFX), meilleur
      ajout (WPROP1), sur [a, b) ; préfixe = instant ; avec puissance et apports ; valuations par agent.
   --------------------------------------------------------------------------------------------------------------- */
const REGL = r => ({ delta: [1, 1, 0.9, 0.5, 0.75][Math.floor(r() * 5)], dr: [0.8, 0.5, 0.95][Math.floor(r() * 3)], p: [1, 2, 3, 1.5][Math.floor(r() * 4)],
  d: [null, null, 0, 1, 2, 3.5][Math.floor(r() * 6)], alpha: 2, beta: [0.5, 0, 2][Math.floor(r() * 3)] });
function scenario(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(1, 4), T = int(1, 22), agents = id(n).map(() => { const lam = int(1, 4); return [int(0, 8), lam, lam + int(0, 3 * lam)]; });
  const extra = { word: id(T).map(() => int(0, n - 1)) };
  if (r() < 0.25) extra.powers = [{ f: [0.5, 0.8, 1.3, 2][int(0, 3)], t0: int(0, T), t1: r() < 0.5 ? null : int(0, T + 5) }].filter(p => p.t1 === null || p.t1 > p.t0);
  if (r() < 0.25) extra.boosts = [{ agent: int(0, n - 1), t: int(0, Math.max(0, T - 1)), q: int(1, 6) }];
  const tr = E.trajectoire(new Model.Sim(mk(agents, extra)), T), w = E.droits("egaux", agents.map(a => ({ lam: a[1], sig: a[2] })));
  return { n, T, tr, w, int };
}
/** Compare les valeurs de E.instant(tr, val, w, a, b) aux définitions (spécification de l'agent i : specs[i]) */
function compare(tr, val, specs, w, a, b) {
  const n = tr.n, T = tr.T, I = E.instant(tr, val, w, a, b), B = id(n).map(j => id(T).filter(k => tr.s[k] === j && k >= a && k < b));
  let nb = 0;
  const chk = (got, exp, what) => { nb++; assert.ok(proche(got, exp, 1e-7), `${what} : ${got} ≠ ${exp}`); };
  for (let i = 0; i < n; i++) {
    const ag = { u0: tr.u[a * n + i] / tr.D, lam: tr.lam[i], sig: tr.sig[i], sigs: id(T).map(k => tr.sigD[k * n + i] / tr.D), qs: tr.qD ? id(T).map(k => tr.qD[k * n + i] / tr.D) : null };
    const f = S => V.brute(specs[i], ag, S, a, b), quoi = `${specs[i].cle} [${a}, ${b}) i = ${i}`;
    chk(I.PM[i], f(id(T)), `${quoi} v(M)`);
    for (let j = 0; j < n; j++) {
      chk(I.P[i * n + j], f(B[j]), `${quoi} v(B_${j})`);
      if (j !== i) {
        const v = B[j].map(g => f(B[j].filter(k => k !== g)));
        chk(I.P1r[i * n + j], v.length ? Math.min(...v) : 0, `${quoi} EF1 j = ${j}`);
        chk(I.PXr[i * n + j], v.length ? Math.max(...v) : 0, `${quoi} EFX j = ${j}`);
      } else {
        const non = id(T).filter(k => k >= a && k < b && !B[j].includes(k));
        chk(I.P1a[i], non.length ? Math.max(...non.map(g => f([...B[j], g]))) : f(B[j]), `${quoi} WPROP1`);
      }
    }
  }
  return nb;
}

test("6. Moteurs = définitions directes (valeurs, retraits EF1 et EFX, ajout WPROP1), puissance et apports compris ; préfixe = instant", () => {
  const r = Model.mulberry(6);
  let nb = 0;
  for (let c = 0; c < 360; c++) {
    const { n, T, tr, w, int } = scenario(r), s = V.spec({ id: V.IDS[c % V.IDS.length], ...REGL(r) });
    const a = r() < 0.5 ? 0 : int(0, T - 1), b = int(a + 1, T);
    nb += compare(tr, s, id(n).map(() => s), w, a, b);
    const pre = E.prefixe(tr, s, w, true);
    for (const t of [1, int(1, T), T]) { const J = E.instant(tr, s, w, 0, t); for (let o = 0; o < n * n; o++) assert.ok(proche(pre.P[t * n * n + o], J.P[o]), `${s.cle} préfixe ≠ instant à t = ${t}`); }
    const win = int(1, T), fen = E.fenetres(tr, s, w, win);
    for (const t of fen.times) {
      const J = E.instant(tr, s, w, t - win, t);
      for (const k of Object.keys(fen.m)) for (let i = 0; i < n; i++) { const m = J.marges[k][i], x = fen.m[k][t * n + i]; assert.ok(Object.is(m, x) || proche(m, x), `${s.cle} fenêtre [${t - win}, ${t}) ${k}`); }
    }
  }
  assert.ok(nb > 5000, `${nb} vérifications`);
});

test("6 bis. Valuations par agent : chaque ligne est celle de la valuation de l'agent ; EQ, EQ1 et quota ne sont pas calculés", () => {
  const r = Model.mulberry(66);
  let nb = 0;
  for (let c = 0; c < 160; c++) {
    const { n, T, tr, w, int } = scenario(r), specs = id(n).map(() => V.spec({ id: V.IDS[int(0, V.IDS.length - 1)], ...REGL(r) }));
    const a = r() < 0.5 ? 0 : int(0, T - 1), b = int(a + 1, T);
    nb += compare(tr, specs, specs, w, a, b);
    // marges de l'agent i : celles du calcul où tous ont la valuation de i (les notions entre agents lisent la ligne i)
    const mix = E.prefixe(tr, specs, w);
    for (let i = 0; i < n; i++) {
      const seul = E.prefixe(tr, specs[i], w);
      for (const k of Object.keys(mix.m)) for (let t = 1; t <= T; t++) {
        const x = mix.m[k][t * n + i], y = seul.m[k][t * n + i];
        assert.ok(Object.is(x, y) || proche(x, y), `${k} t = ${t} i = ${i} ${specs[i].cle}`);
      }
    }
    if (E.heterogene(specs)) for (const k of ["eq", "eq1", "quota", "mms", "couverture"]) assert.ok(!E.notionsPour(specs).includes(k));
  }
  assert.ok(nb > 2000, `${nb} vérifications`);
  // les mêmes valuations pour tous : comme une valuation commune
  const cfg = mk([[0, 1, 3], [1, 2, 3], [0, 1, 2]]), tr = E.trajectoire(new Model.Sim(cfg), 60), w = E.droits("egaux", cfg.agents);
  assert.ok(!E.heterogene(["aire_n", "aire_n", { id: "aire_n" }]));
  assert.deepEqual(E.notionsPour(["comptage", "comptage", "comptage"]), E.notionsPour("comptage"));
  const x = E.prefixe(tr, ["rtv", "rtv", "rtv"], w), y = E.prefixe(tr, "rtv", w);
  for (const k of Object.keys(y.m)) assert.deepEqual(x.m[k], y.m[k]);
});

test("6 ter. Valuations existantes : une spécification à δ = 1 donne exactement le calcul d'avant ; leur nouveau moteur aussi, sans puissance ni apport", () => {
  const cfg = mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [2, 1, 4]]), tr = E.trajectoire(new Model.Sim(cfg), 200), w = E.droits("besoin", cfg.agents);
  for (const s of V.EXISTANTES) {
    const a = E.prefixe(tr, s, w, true), b = E.prefixe(tr, { id: s, delta: 1 }, w, true);
    for (const k of Object.keys(a.m)) assert.deepEqual(a.m[k], b.m[k], `${s} ${k}`);
    assert.deepEqual(a.P, b.P);
  }
  // services utiles et délai par le moteur des nouvelles valuations (forme état final, rejeu à mémoire δ = 1)
  const V0 = (val, m) => { const n = tr.n, Vb = { P: new Float64Array(n * n), PM: new Float64Array(n), P1a: new Float64Array(n), P1r: new Float64Array(n * n), PXr: new Float64Array(n * n), S1: new Float64Array(n), Nb: new Int32Array(n), L: 0 };
    m.reset(0); for (let k = 0; k < 200; k++) m.step(k); m.lire(Vb, 200); return Vb; };
  for (const s of ["utiles", "delai", "delai_cumul"]) {
    const ref = E.instant(tr, s, w, 0, 200), nv = V0(s, V.moteur(tr, { id: s, delta: 1 }));
    for (let o = 0; o < 16; o++) { assert.ok(proche(ref.P[o], nv.P[o]), `${s} P`); assert.ok(proche(ref.P1r[o], nv.P1r[o]), `${s} P1r`); assert.ok(proche(ref.PXr[o], nv.PXr[o]), `${s} PXr`); }
    for (let i = 0; i < 4; i++) { assert.ok(proche(ref.PM[i], nv.PM[i])); assert.ok(proche(ref.P1a[i], nv.P1a[i]), `${s} P1a`); }
  }
});

test("Horizon : plafonné seulement pour l'aire ou le pic rejoués à mémoire δ proche de 1", () => {
  assert.equal(E.horizonMax("utiles"), Infinity);
  assert.equal(E.horizonMax({ id: "delai_cumul", delta: 0.99 }), Infinity);
  assert.equal(E.horizonMax({ id: "utiles", delta: 0.9999 }), Infinity);
  assert.equal(E.horizonMax({ id: "pic", delta: 0.999 }), 4000);
  assert.equal(E.horizonMax(["comptage", { id: "pic_fin", delta: 0.998 }]), 8000);
});

/* ---------------------------------------------------------------------------------------------------------------
   7. Interface : menu groupé, formule et badge, seuls les réglages utilisés, vérification de classe, par agent.
   --------------------------------------------------------------------------------------------------------------- */
let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");

test("7. Interface : menu groupé, badge, réglages affichés selon la valuation, vérification de classe, par agent", { skip: pw ? false : "Playwright n'est pas installé" }, async () => {
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 1000 } }), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(PAGE + "?scenario=fam5&lang=fr"); await p.waitForTimeout(400);
    await p.click("#tab-eq"); await p.waitForTimeout(200);
    await p.evaluate(() => { if (playing) document.getElementById("play").click(); jump(120); }); await p.waitForTimeout(300);
    const groupes = await p.$$eval("#eqval optgroup", G => G.map(g => [g.label, [...g.children].map(o => o.value)]));
    assert.deepEqual(groupes, [["Additives", ["comptage", "part", "comptage_pondere", "aire_n", "recence"]],
      ["Sous-modulaires", ["utiles", "delai", "ecarts", "exces", "pertes", "deficit"]], ["XOS, non sous-modulaires", ["pic", "trou", "pic_fin"]],
      ["Non monotones (régularité)", ["discrepance", "rtv", "seches"]]]);
    const choisir = async v => { await p.selectOption("#eqval", v); await p.waitForTimeout(150); };
    const lire = () => p.evaluate(() => ({ badge: document.getElementById("eqbadge").textContent, titre: document.getElementById("eqbadge").title,
      params: [...document.querySelectorAll("#eqparams input")].map(i => i.id.slice(4)), tex: !!document.querySelector("#eqvaltex .katex"),
      tip: document.getElementById("eqvalbox").title }));
    const BADGES = { comptage_pondere: "additive · évident", aire_n: "additive · évident", recence: "additive · évident", ecarts: "sous-modulaire · prouvé",
      utiles: "sous-modulaire · observé (T = 7)", delai: "sous-modulaire · observé (T = 7)", exces: "sous-modulaire · observé (T = 7)",
      pertes: "sous-modulaire · observé (T = 7)", deficit: "sous-modulaire · observé (T = 7)", pic: "XOS, non sous-modulaire · observé (T = 7)",
      trou: "XOS, non sous-modulaire · observé (T = 7)", pic_fin: "XOS, non sous-modulaire · observé (T = 7)", discrepance: "non monotone", rtv: "non monotone", seches: "non monotone" };
    const PARAMS = { comptage: [], comptage_pondere: [], aire_n: [], recence: ["dr"], utiles: ["delta"], delai: ["delta"], ecarts: ["p"], exces: ["d"],
      pertes: ["alpha", "beta"], deficit: [], pic: ["delta"], trou: [], pic_fin: ["delta"], discrepance: [], rtv: [], seches: ["d"] };
    for (const [v, bd] of Object.entries(BADGES)) {
      await choisir(v);
      const L = await lire();
      assert.equal(L.badge, bd, v); assert.deepEqual(L.params, PARAMS[v], v); assert.ok(L.tex, v);
    }
    await choisir("aire_n"); assert.equal((await lire()).tip, "Être servi tôt vaut plus.");
    await choisir("recence"); assert.equal((await lire()).tip, "Le récent compte plus.");
    await choisir("rtv"); assert.equal((await lire()).titre, "Non monotone : à lire comme une cible, pas comme une valuation.");
    // un réglage : δ = 0,5 pour le pic (badge : plus XOS), puis un δ hors domaine refusé
    await choisir("pic");
    await p.fill("#eqp-delta", "0.5"); await p.press("#eqp-delta", "Enter"); await p.waitForTimeout(300);
    assert.equal((await lire()).badge, "ni sous-modulaire ni sous-additive · observé (T = 7)");
    await p.fill("#eqp-delta", "2"); await p.press("#eqp-delta", "Enter"); await p.waitForTimeout(150);
    assert.equal(await p.inputValue("#eqp-delta"), "0.5");
    assert.match(await p.textContent("#eqvalmsg"), /0 < δ ≤ 1/);
    // vérification de classe : quatre propriétés, un contre-exemple (deux paquets et l'instant ajouté)
    await p.click("#eqverif"); await p.waitForTimeout(300);
    const verif = await p.$$eval("#eqverifbox tr", R => R.map(r => r.textContent));
    assert.equal(verif.length, 4);
    assert.match(await p.textContent("#eqverifbox .eqvex"), /⊂ B = .*g = \d+/);
    // par agent : avertissement des synthèses entre agents, EQ indisponible
    await p.fill("#eqp-delta", "1"); await p.press("#eqp-delta", "Enter"); await p.waitForTimeout(200);
    await p.check("#eqparagent"); await p.waitForTimeout(200);
    // l'avertissement est dans l'infobulle de l'icône « i » de la synthèse, de la courbe et des indicateurs (teinte d'avertissement)
    const HET = "Valuations hétérogènes : comparaison entre agents non normalisée.";
    const avert = () => p.$$eval("#eqsyninfo, #eqcourbeinfo, #eqindinfo", (L, h) => L.map(e => !e.hidden && e.classList.contains("warn") && e.title.includes(h)), HET);
    assert.deepEqual(await avert(), [false, false, false], "mêmes valuations : pas d'avertissement");
    await p.click("#eqvalagents button[data-agent='2']"); await choisir("comptage"); await p.waitForTimeout(200);
    assert.deepEqual(await avert(), [true, true, true]);
    assert.match(await p.textContent("#eqsyntitle"), /valuations par agent/);
    await p.uncheck("#eqparagent"); await p.waitForTimeout(200);
    assert.deepEqual(await avert(), [false, false, false]);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
