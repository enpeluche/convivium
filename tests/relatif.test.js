/* =============================================================================
   Tests de la frustration relative.  Lancer :  node --test tests/
   (node:test et node:assert sont intégrés à Node ≥ 18 : aucune dépendance.)

   La non-régression compare, bit à bit, le modèle actuel à reference/model-265bf15.js, copie figée (octet pour
   octet) de simulateur/assets/model.js avant la frustration relative (commit 265bf15). Ne pas modifier cette copie.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Model = require("../simulateur/assets/model.js");
const { JobSim } = require("../experiences/jobs.js");

/* L'ancien modèle, chargé tel quel dans un contexte à part */
function loadOld() {
  const src = fs.readFileSync(path.join(__dirname, "reference", "model-265bf15.js"), "utf8");
  const ctx = vm.createContext({});
  vm.runInContext(src + "\n;globalThis.Model = Model;", ctx);
  return ctx.Model;
}
const Old = loadOld();

const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });

/* Les scénarios de la page (PRESETS d'app.js) */
const PRESETS = {
  eq5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]),
  fam5: mk([[0, 1, 10], [0, 3, 20], [0, 1, 4], [0, 3, 10], [0, 2, 5]]),
  abo5: mk([[0, 1, 20], [0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4]]),
  trois: mk([[0, 1, 3], [1, 1, 3], [2, 1, 3]]),
  ties: mk([[0, 1, 4], [0, 1, 4], [0, 1, 4], [0, 1, 4]]),
  deux: mk([[0, 1, 3], [0, 2, 4]]),
  deuxf: mk([[0, 2, 3], [0, 3, 5]]),
  phase: mk([[2, 1, 2], [0, 1, 2]], { prio: [1, 0], boosts: [{ agent: 0, t: 6, q: 1 }] }),
  rr3: mk([[0, 1, 2], [0, 1, 5], [0, 1, 10]], { policy: "rr" }),
  pfam: mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]], { powers: [{ f: 0.8, t0: 40, t1: 100 }] }),
  acte1: mk([[0, 2, 10], [0, 3, 6], [0, 1, 4]], { policy: "rr" }),
  acte2: mk([[0, 2, 10], [0, 3, 6], [0, 1, 4]]),
  acte3: mk([[0, 2, 8], [0, 3, 5], [0, 1, 3]]),
};
/* Réglages tirés au hasard (graine fixe) : politique, χ, ordres, apports, puissances, suite imposée */
function randomCfgs(count, seed) {
  const r = Model.mulberry(seed), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const shuffle = L => { for (let i = L.length - 1; i > 0; i--) { const j = int(0, i); [L[i], L[j]] = [L[j], L[i]]; } return L; };
  const out = [];
  for (let c = 0; c < count; c++) {
    const n = int(1, 8), agents = id(n).map(() => { const lam = int(1, 6); return [int(0, 6), lam, lam + int(1, 12)]; });
    const cfg = mk(agents, { policy: r() < 0.25 ? "rr" : "argmax", chi: Model.CHIS[int(0, 2)], seed: int(1, 50),
      order: shuffle(id(n)), prio: shuffle(id(n)) });
    for (let k = int(0, 3); k > 0; k--) cfg.boosts.push({ agent: int(0, n - 1), t: int(0, 300), q: int(1, 8) });
    for (let k = int(0, 3); k > 0; k--) { const t0 = int(0, 400); cfg.powers.push({ f: int(5, 20) / 10, t0, t1: r() < 0.3 ? null : t0 + int(1, 300) }); }
    if (r() < 0.1) cfg.word = id(600).map(() => int(0, n - 1));
    out.push(cfg);
  }
  return out;
}
const INSTANCES = [...Object.entries(PRESETS), ...randomCfgs(60, 20261205).map((c, k) => ["hasard" + k, c])];
const T = 2500;

/* Égalité bit à bit de deux tableaux (Object.is : distingue 0 et −0, NaN égal à NaN) */
function sameBits(a, b, what) {
  assert.equal(a.length, b.length, what + " : longueurs");
  for (let k = 0; k < a.length; k++) if (!Object.is(a[k], b[k])) assert.fail(`${what} : indice ${k}, ${a[k]} ≠ ${b[k]}`);
}
function compareSims(S, O, label) {
  const rows = (T + 1) * S.n;
  sameBits(S._u.subarray(0, rows), O._u.subarray(0, rows), label + " u");
  sameBits(S._N.subarray(0, rows), O._N.subarray(0, rows), label + " N");
  sameBits(S._SU.subarray(0, rows), O._SU.subarray(0, rows), label + " Σu");
  sameBits(S._GA.subarray(0, rows), O._GA.subarray(0, rows), label + " Γ");
  sameBits(S._s.subarray(0, T), O._s.subarray(0, T), label + " servis");
  sameBits(S._t.subarray(0, T), O._t.subarray(0, T), label + " ex æquo");
  sameBits(S._g.subarray(0, T), O._g.subarray(0, T), label + " gaspillage");
  // mesures dérivées, avec la grandeur par défaut et avec "U" (μ = 0 : U ≡ u)
  for (const t of [0, 1, 7, 100, T - 1]) for (let i = 0; i < S.n; i++) {
    assert.ok(Object.is(S.meanU(t, i), O.meanU(t, i)) && Object.is(S.meanVal(t, i), O.meanU(t, i)) && Object.is(S.y(t, i), O.y(t, i)), label + " moyennes");
    assert.ok(Object.is(S.val(t, i), O.U(t, i)) && Object.is(S.R(t, i), 0), label + " val");
  }
  for (const t of [0, 50, T]) assert.ok(Object.is(S.gamma(t), O.gamma(t)), label + " Γ(t)");
}

/* =============================================================================
   1. Non-régression : μ = 0 donne exactement l'ancienne simulation
   ============================================================================= */
test("1. μ = 0 : trajectoires et mesures identiques bit à bit à l'ancienne version (scénarios + 60 réglages au hasard)", () => {
  for (const [name, cfg] of INSTANCES) {
    const O = new Old.Sim(cfg); O.ensure(T);
    const S = new Model.Sim(cfg); S.ensure(T);
    compareSims(S, O, name);
    // réglages relatifs présents mais tous les μ nuls (et options non par défaut) : rien ne change
    const Z = new Model.Sim({ ...cfg, rel: { mu: cfg.agents.map(() => 0), beta: 0.5, agregat: "max", comparaison_si_attente: true, decision: "U" } });
    Z.ensure(T); compareSims(Z, O, name + " (μ = 0, options)");
    assert.equal(Z.rel.on, false);
    assert.equal(S.U(T, 0), Z.Utot(T, 0));
  }
});

test("1. μ = 0 : régime asymptotique identique à l'ancienne version", () => {
  for (const [name, cfg] of INSTANCES.slice(0, 40)) {
    const a = Model.asymptotic(cfg), b = Old.asymptotic(cfg);
    assert.equal(JSON.stringify(a), JSON.stringify(b), name);
    const z = Model.asymptotic({ ...cfg, rel: { mu: cfg.agents.map(() => 0), decision: "U" } });
    assert.equal(JSON.stringify(z), JSON.stringify(b), name + " (μ = 0, décision U)");
  }
});

test("1 bis. μ > 0 mais politique sur u : la trajectoire de u ne change pas (P et R ne font qu'observer)", () => {
  for (const [name, cfg] of INSTANCES) {
    const O = new Old.Sim(cfg); O.ensure(T);
    const S = new Model.Sim({ ...cfg, rel: { mu: cfg.agents.map((_, i) => 0.5 + i), beta: 0.97, comparaison_si_attente: true } });
    S.ensure(T); compareSims2(S, O, name);
  }
  function compareSims2(S, O, label) {
    const rows = (T + 1) * S.n;
    sameBits(S._u.subarray(0, rows), O._u.subarray(0, rows), label + " u");
    sameBits(S._s.subarray(0, T), O._s.subarray(0, T), label + " servis");
  }
});

/* =============================================================================
   2. Exemple à la main (variante jobs) : la frustration maximale vaut 9 pour A, C, B et 5 pour A, B, C
   ============================================================================= */
const BIG = 1e6;   // σ très grand : servir remet à zéro
const EX = [{ lam: 1, sig: BIG, jobs: [{ r: 0, p: 1 }] },   // A : durée 1, λ = 1
  { lam: 3, sig: BIG, jobs: [{ r: 0, p: 4 }] },              // B : durée 4, λ = 3
  { lam: 1, sig: BIG, jobs: [{ r: 0, p: 2 }] }];             // C : durée 2, λ = 1

test("2. Exemple à la main : max u = 9 pour l'ordre A, C, B et 5 pour A, B, C (μ = 0)", () => {
  const acb = new JobSim({ agents: EX, policy: { kind: "ordre", ordre: [0, 2, 1] } }).run();
  const abc = new JobSim({ agents: EX, policy: { kind: "ordre", ordre: [0, 1, 2] } }).run();
  assert.equal(acb.maxVal(), 9);
  assert.equal(abc.maxVal(), 5);
  assert.deepEqual(acb.served, [0, 2, 2, 1, 1, 1, 1]);
  assert.deepEqual(abc.served, [0, 1, 1, 1, 1, 2, 2]);
  // détail : B attend 3 instants à λ = 3 dans A, C, B ; C attend 5 instants à λ = 1 dans A, B, C
  assert.deepEqual(Array.from(acb.u[3]), [0, 9, 0]);
  assert.deepEqual(Array.from(abc.u[5]), [0, 0, 5]);
  // objectif classique Σ C_j : 1 + 3 + 7 = 11 (SPT) contre 1 + 5 + 7 = 13
  assert.equal(acb.sumC(), 11); assert.equal(abc.sumC(), 13);
  // SPT donne l'ordre A, C, B ; avec μ = 0, U = u et R = 0
  const spt = new JobSim({ agents: EX, policy: { kind: "spt" } }).run();
  assert.deepEqual(spt.served, acb.served);
  const z = new JobSim({ agents: EX, policy: { kind: "ordre", ordre: [0, 2, 1] }, rel: { mu: [0, 0, 0] } }).run();
  assert.equal(z.maxVal("U"), 9); assert.equal(z.maxVal("R"), 0);
});

test("2 bis. Variante jobs, jobs sans fin : mêmes u, P et R que Model.Sim (règle argmax u/λ et U/λ)", () => {
  const A = [[0, 1, 3], [0, 2, 5], [0, 1, 2], [0, 3, 7]];
  for (const rel of [undefined, { mu: [1, 0.5, 2, 0], beta: 0.9 }, { mu: [1, 1, 1, 1], agregat: "max", decision: "U" }]) {
    const S = new Model.Sim({ ...mk(A), rel }); S.ensure(400);
    const J = new JobSim({ agents: A.map(([u0, lam, sig]) => ({ u0, lam, sig, jobs: [{ r: 0, p: 1e9 }] })), rel });
    for (let t = 0; t < 400; t++) J.step();
    for (let t = 0; t <= 400; t++) for (let i = 0; i < 4; i++) {
      assert.ok(Object.is(S.U(t, i), J.u[t][i]), `u t=${t}`);
      assert.ok(Object.is(S.R(t, i), J.Rv[t][i]), `R t=${t}`);
    }
  }
});

/* =============================================================================
   3. Partage proportionnel en famine, β = 1 : R reste borné
   ============================================================================= */
const FAM = mk([[0, 1, 4], [0, 3, 10], [0, 1, 3], [0, 2, 5]]);   // x = 1/4, 3/10, 1/3, 2/5 : X = 77/60 > 1
/** Suite qui sert chaque agent proportionnellement à x_i : crédit c_i += x_i/X, on sert le plus grand crédit, c −= 1 */
function proportionalWord(agents, len) {
  const L = Model.load(agents), c = new Float64Array(agents.length), w = [];
  for (let t = 0; t < len; t++) {
    let k = 0; for (let i = 0; i < agents.length; i++) { c[i] += L.x[i] / L.X; if (c[i] > c[k]) k = i; }
    c[k] -= 1; w.push(k);
  }
  return w;
}
/** Max de R sur chaque tranche de longueur len */
function slices(S, len, m = "R") {
  const out = [];
  for (let a = 0; a + len <= S.len; a += len) { let M = 0; for (let t = a; t < a + len; t++) for (let i = 0; i < S.n; i++) M = Math.max(M, S.val(t, i, m)); out.push(M); }
  return out;
}

test("3. Famine, β = 1 : servir proportionnellement à x_i garde R borné (argmax u/λ et suite proportionnelle)", () => {
  assert.equal(Model.load(FAM.agents).regime, "famine");
  const N = 40000, rel = { mu: [1, 1, 1, 1], beta: 1 };
  for (const cfg of [{ ...FAM, rel }, { ...FAM, rel, word: proportionalWord(FAM.agents, N) }, { ...FAM, rel: { ...rel, agregat: "max" } }]) {
    const S = new Model.Sim(cfg); S.ensure(N);
    const M = slices(S, 4000), first = Math.max(...M.slice(0, 2)), B = Math.max(...M);
    assert.ok(B < 10, `R borné (max ${B})`);
    assert.ok(Math.max(...M.slice(-3)) <= first + 1e-6, `R ne croît pas : ${M.map(v => v.toFixed(3)).join(" ")}`);
  }
});

test("3 bis. Contre-épreuve : le tourniquet (parts 1/n, non proportionnelles) fait croître R linéairement", () => {
  const S = new Model.Sim({ ...FAM, policy: "rr", rel: { mu: [1, 1, 1, 1] } }); S.ensure(40000);
  const M = slices(S, 4000);
  assert.ok(M[M.length - 1] > 8 * M[0], `R croît : ${M.map(v => v.toFixed(1)).join(" ")}`);
});

test("3 ter. β = 1, sans puissance : P_i(t) = t + (u_i(0) − u_i(t) + W_i(t))/λ_i, W = gaspillage cumulé", () => {
  for (const [name, cfg] of INSTANCES.filter(([, c]) => !c.powers.length && !c.boosts.length).slice(0, 25)) {
    const S = new Model.Sim({ ...cfg, rel: { mu: cfg.agents.map(() => 1) } }); S.ensure(3000);
    for (const t of [1, 10, 999, 3000]) for (let i = 0; i < S.n; i++) {
      const a = cfg.agents[i], expect = t + (a.u0 - S.U(t, i) + S.GAc(t, i) * a.sig) / a.lam;
      assert.ok(Math.abs(S.Pp(t, i) - expect) <= 1e-9 * Math.max(1, t), `${name} t=${t} i=${i} : ${S.Pp(t, i)} ≠ ${expect}`);
    }
  }
});

/* =============================================================================
   4. Bouchon : si tous ont le même progrès normalisé, R = 0
   ============================================================================= */
test("4. Bouchon : progrès égaux ⇒ R_i = 0 pour tous (fonction pure, toutes options)", () => {
  for (const p of [0, 0.1, 1 / 3, 7, 1e6 + 0.3])
    for (const n of [1, 2, 3, 5, 8])
      for (const agregat of ["moyenne", "max"]) {
        const R = Model.relative(new Float64Array(n).fill(p), Float64Array.from(id(n), i => 0.5 + i), agregat);
        assert.ok(R.every(v => Object.is(v, 0)), `p=${p} n=${n} ${agregat} : ${Array.from(R)}`);
      }
});

test("4 bis. Bouchon dans la simulation : besoins différents, chacun servi selon son besoin ⇒ R = 0 à chaque fin de cycle", () => {
  // x_A = 1/2, x_B = 1/4 : la suite A, A, B donne P_A = P_B tous les 3 instants (1/x_A = 2, 1/x_B = 4)
  const word = id(300).map(t => (t % 3 === 2 ? 1 : 0));
  for (const agregat of ["moyenne", "max"]) {
    const S = new Model.Sim({ ...mk([[0, 1, 2], [0, 1, 4]]), word, rel: { mu: [1, 3], agregat } }); S.ensure(300);
    for (let t = 0; t <= 300; t += 3) { assert.equal(S.Pp(t, 0), S.Pp(t, 1)); assert.equal(S.R(t, 0), 0); assert.equal(S.R(t, 1), 0); }
    assert.ok(S.R(1, 1) > 0 && S.R(2, 1) > 0, "entre deux, B est en retard");
  }
  // agents identiques au tourniquet : tous égaux à chaque tour
  const S = new Model.Sim({ ...mk([[0, 2, 5], [0, 2, 5], [0, 2, 5], [0, 2, 5]]), policy: "rr", rel: { mu: [1, 1, 1, 1] } }); S.ensure(400);
  for (let t = 0; t <= 400; t += 4) for (let i = 0; i < 4; i++) assert.ok(Object.is(S.R(t, i), 0), `t=${t}`);
});

/* =============================================================================
   5. Monotonie : à progrès des autres fixé, R_i diminue quand P_i augmente
   ============================================================================= */
test("5. Monotonie : R_i décroît quand P_i croît (strictement tant que R_i > 0), puis vaut 0", () => {
  const r = Model.mulberry(5);
  for (let rep = 0; rep < 200; rep++) {
    const n = 2 + Math.floor(r() * 7), i = Math.floor(r() * n), mu = Float64Array.from(id(n), () => 0.1 + 3 * r());
    const P = Float64Array.from(id(n), () => 100 * r());
    for (const agregat of ["moyenne", "max"]) {
      let prev = Infinity;
      for (let k = 0; k <= 400; k++) {
        P[i] = -10 + k * 0.3;
        const R = Model.relative(P, mu, agregat)[i];
        assert.ok(R >= 0 && R <= prev, `n=${n} ${agregat} k=${k}`);
        if (prev > 0 && prev !== Infinity) assert.ok(R < prev || R === 0, "strictement décroissante tant qu'elle est positive");
        prev = R;
      }
      // au-dessus de tous les autres : R_i = 0 ; linéaire en μ_i
      P[i] = 1000; assert.equal(Model.relative(P, mu, agregat)[i], 0);
      P[i] = -5; const a = Model.relative(P, mu, agregat)[i], mu2 = mu.slice(); mu2[i] *= 2;
      assert.ok(Math.abs(Model.relative(P, mu2, agregat)[i] - 2 * a) <= 1e-12 * a);
    }
  }
});

/* =============================================================================
   Options et points de rigueur
   ============================================================================= */
test("R est un niveau : il redescend quand on rattrape son retard, et U = u + R sans plancher sur R", () => {
  const S = new Model.Sim({ ...mk([[0, 1, 2], [0, 1, 4]]), word: [0, 0, 0, 0, 1, 1, 1, 1], rel: { mu: [1, 1] } }); S.ensure(8);
  const RB = id(9).map(t => S.R(t, 1));
  assert.deepEqual(RB, [0, 2, 4, 6, 8, 4, 0, 0, 0]);          // B voit A avancer, puis rattrape (R_B ne s'accumule pas)
  assert.deepEqual(id(9).map(t => S.R(t, 0)), [0, 0, 0, 0, 0, 0, 0, 4, 8]);
  for (let t = 0; t <= 8; t++) for (let i = 0; i < 2; i++) assert.equal(S.Utot(t, i), S.U(t, i) + S.R(t, i));
  assert.equal(S.U(8, 1), 0); assert.equal(S.Utot(8, 1), 0);
  assert.equal(S.U(4, 0), 0); assert.equal(S.Utot(7, 0), S.U(7, 0) + 4);   // u_A peut être nul alors que R_A > 0
});

test("Options : β < 1 oublie, agrégat max, comparaison si attente, moyennes de R et U", () => {
  // β = 1/2 : P_A = 2 après un service, puis 1, 1/2…
  const S = new Model.Sim({ ...mk([[0, 1, 2], [0, 1, 4]]), word: [0, 1, 1, 1], rel: { mu: [1, 1], beta: 0.5 } }); S.ensure(4);
  assert.deepEqual(id(5).map(t => S.Pp(t, 0)), [0, 2, 1, 0.5, 0.25]);
  assert.deepEqual(id(5).map(t => S.Pp(t, 1)), [0, 0, 4, 6, 7]);
  // max contre moyenne
  const P = [0, 1, 4], mu = [1, 1, 1];
  assert.deepEqual(Array.from(Model.relative(P, mu, "moyenne")), [2.5, 1, 0]);
  assert.deepEqual(Array.from(Model.relative(P, mu, "max")), [4, 3, 0]);
  // comparaison si attente : R_i = 0 quand u_i = 0 (en abondance, u revient souvent à 0)
  const cfg = mk([[0, 1, 3], [0, 1, 5], [0, 1, 4]]);
  const A = new Model.Sim({ ...cfg, rel: { mu: [1, 1, 1] } }), B = new Model.Sim({ ...cfg, rel: { mu: [1, 1, 1], comparaison_si_attente: true } });
  A.ensure(500); B.ensure(500);
  let zeroed = 0;
  for (let t = 0; t <= 500; t++) for (let i = 0; i < 3; i++) {
    if (A.U(t, i) > 0) assert.equal(B.R(t, i), A.R(t, i)); else { assert.equal(B.R(t, i), 0); if (A.R(t, i) > 0) zeroed++; }
  }
  assert.ok(zeroed > 0, "l'option a un effet sur cet exemple");
  // moyennes depuis 0
  let sR = 0, sU = 0;
  for (let t = 0; t <= 100; t++) { sR += A.R(t, 1); sU += A.Utot(t, 1); }
  assert.ok(Math.abs(A.meanVal(100, 1, "R") - sR / 101) < 1e-9 && Math.abs(A.meanVal(100, 1, "U") - sU / 101) < 1e-9);
  // réglages invalides : valeurs par défaut
  const o = Model.relOptions({ mu: [-1, NaN, "2"], beta: 0, agregat: "médiane", decision: "x" }, 4);
  assert.deepEqual([...o.mu], [0, 0, 2, 0]);
  assert.equal(o.beta, 1); assert.equal(o.agregat, "moyenne"); assert.equal(o.decision, "u"); assert.equal(o.comparaison_si_attente, false);
});

test("Politique sur U : décide avec u + R (et le régime asymptotique n'est pas cherché)", () => {
  const cfg = mk([[0, 1, 3], [0, 1, 5], [0, 1, 4]]);
  const u = new Model.Sim({ ...cfg, rel: { mu: [2, 2, 2] } }), U = new Model.Sim({ ...cfg, rel: { mu: [2, 2, 2], decision: "U" } });
  u.ensure(300); U.ensure(300);
  assert.notDeepEqual(Array.from(u._s.subarray(0, 300)), Array.from(U._s.subarray(0, 300)), "les décisions changent");
  // en t, U sert bien un argmax de U_i/λ_i
  for (let t = 0; t < 300; t++) {
    const k = U.served(t), v = i => U.Utot(t, i) / U.lam[i];
    for (let i = 0; i < 3; i++) assert.ok(v(k) >= v(i) - 1e-9, `t=${t}`);
  }
  assert.equal(Model.asymptotic({ ...cfg, rel: { mu: [2, 2, 2], decision: "U" } }).status, "relatif");
  assert.equal(Model.asymptotic({ ...cfg, rel: { mu: [2, 2, 2] } }).status, Model.asymptotic(cfg).status);
});
