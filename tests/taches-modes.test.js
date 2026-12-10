/* =============================================================================
   Mémoire (oubli géométrique δ) et nouveaux modes de frustration de l'onglet Tâches (simulateur/assets/taches.js).
   Lancer :  node --test tests/*.test.js
   Numéros de la demande : A1 non-régression δ = 1 ; A2 âge pondéré, une tâche ; A3 formule close (constant) ; A4 borne ;
   B1 âge puissance γ = 1 = âge pondéré ; B2 échéance ; B3 étirement ; B4 bouchons ; B5 part due ; ancrages des modes
   existants. reference/taches-090601c.js : copie figée (octet pour octet) de taches.js avant ce changement.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Model = require("../simulateur/assets/model.js");
const Tc = require("../simulateur/assets/taches.js");

function chargeAncien() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../simulateur/assets/model.js"), "utf8") + "\n;globalThis.Model = Model;", ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "reference/taches-090601c.js"), "utf8") + "\n;globalThis.Taches = Taches;", ctx);
  return ctx.Taches;
}
const Old = chargeAncien();

function aleatoire(graine, N, n, { H = 20, pmax = 6, wReel = false, m = 1 } = {}) {
  const rnd = Model.mulberry(77 + 31 * graine), ent = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const taches = [];
  for (let j = 0; j < N; j++) {
    const r = ent(0, H), p = ent(1, pmax);
    taches.push({ a: ent(0, n - 1), r, p, d: r + ent(-2, 2 * pmax), w: wReel ? Math.round(rnd() * 400 + 10) / 100 : ent(1, 4) });
  }
  return { n, m, taches };
}
const SPECS = [...Tc.CLASSIQUES.map(pol => ({ pol, graineAlea: 3 })), { pol: "maxetat" }, { pol: "maxetat", norm: "ulam" },
  { pol: "h_spt", alpha: 1.5 }, { pol: "h_wspt", alpha: 0.7 }, { pol: "h_edf", beta: 0.3 }];
const memes = (A, B, msg) => { assert.equal(A.length, B.length, msg + " (longueur)"); for (let k = 0; k < A.length; k++) assert.ok(Object.is(A[k], B[k]), `${msg} [${k}] : ${A[k]} ≠ ${B[k]}`); };
const proche = (a, b, msg, tol = 1e-9) => assert.ok(a === b || Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
const u = (R, i, t) => R.u[t * R.n + i];
const aire = (R, i) => { let s = 0; for (let t = 0; t <= R.T; t++) s += u(R, i, t); return s; };
const NOTION = { val: "delai", notion: "ef1" };

/* ---------- A1. δ = 1 : identique, bit à bit, au moteur d'avant ---------- */
test("A1. Mémoire rancunière (δ = 1) : résultats identiques bit à bit à l'existant, trois modes, trois instances", () => {
  const insts = [aleatoire(1, 12, 3, { wReel: true }), aleatoire(2, 14, 2, { m: 2 }), aleatoire(3, 9, 4, { H: 6 })];
  insts[0].agents = Tc.agentsDefaut(3).map((a, i) => ({ ...a, u0: 2 * i }));
  for (const [g, inst] of insts.entries()) for (const mode of ["constant", "age", "travail"]) {
    const cfgs = [mode, { mode, demiVie: null }, { mode, delta: 1 }, { mode, demiVie: null, parAgent: true, gamma: 3 }];
    for (const spec of SPECS) {
      const A = Old.ordonnancer(inst, spec, mode), Ea = Old.simuler(inst, spec, mode), Va = Old.evaluer(inst, spec, mode, { p: 3, notion: NOTION });
      for (const cfg of cfgs) {
        const msg = `${g} ${mode} ${JSON.stringify(cfg)} ${spec.pol}`, B = Tc.ordonnancer(inst, spec, cfg), Eb = Tc.simuler(inst, spec, cfg);
        for (const k of ["C", "S", "Mj", "u", "lam", "sig", "K", "occ"]) memes(B[k], A[k], `${msg} ${k}`);
        for (const k of ["t", "u", "sl", "k", "lam", "rel"]) memes(Eb.traj[k], Ea.traj[k], `${msg} traj.${k}`);
        const Vb = Tc.evaluer(inst, spec, cfg, { p: 3, notion: NOTION });
        assert.deepEqual(Object.keys(Vb), Object.keys(Va));
        for (const k of Object.keys(Va)) assert.ok(Object.is(Vb[k], Va[k]), `${msg} ${k} : ${Vb[k]} ≠ ${Va[k]}`);
      }
    }
    if (inst.m === 2) continue;
    const Xa = Old.exactComplet(inst.taches.length > 9 ? { ...inst, taches: inst.taches.slice(0, 8) } : inst, mode, "sumWF", "aireMax", { p: 3 });
    const Xb = Tc.exactComplet(inst.taches.length > 9 ? { ...inst, taches: inst.taches.slice(0, 8) } : inst, { mode, delta: 1 }, "sumWF", "aireMax", { p: 3 });
    memes(Xb.xs, Xa.xs, `${g} ${mode} exact xs`); memes(Xb.ys, Xa.ys, `${g} ${mode} exact ys`);
  }
});

/* ---------- A2. Âge pondéré, une tâche seule, sans service ---------- */
test("A2. Âge pondéré avec mémoire, une tâche sans service : c(a) = w (1 − δ^a) / (1 − δ) à 1e-9 près", () => {
  for (const delta of [0.3, 0.7, 0.95]) for (const w of [1, 2.5, 0.37]) {
    // B occupe la machine de 0 à 60 ; la tâche de A (poids w) attend jusqu'en 60
    const inst = { n: 2, m: 1, taches: [{ a: 1, r: 0, p: 60, d: 99, w: 1 }, { a: 0, r: 0, p: 1, d: 99, w }] };
    const R = Tc.rejouer(inst, Int32Array.from([60, 61]), { mode: "age", delta });
    for (let a = 0; a <= 60; a++) assert.ok(Math.abs(u(R, 0, a) - (w * (1 - Math.pow(delta, a))) / (1 - delta)) <= 1e-9, `δ ${delta} w ${w} a ${a}`);
    assert.equal(u(R, 0, 61), 0, "retirée exactement à la fin");
  }
});

/* ---------- A3. Formule close, mode constant ---------- */
test("A3. Constant avec mémoire : formule close sur 1000 cas aléatoires (δ ∈ {0 ; 0,3 ; 0,7 ; 0,95 ; 1})", () => {
  const rnd = Model.mulberry(4242), D = [0, 0.3, 0.7, 0.95, 1];
  for (let q = 0; q < 1000; q++) {
    const delta = D[q % 5], T = 1 + Math.floor(rnd() * 30), s = Array.from({ length: T }, () => (rnd() < 0.4 ? 1 : 0));
    const lam = Math.round(1 + rnd() * 400) / 100, sig = Math.round(1 + rnd() * 900) / 100, u0 = Math.floor(rnd() * 8);
    // l'agent 0 est servi exactement aux instants k où s(k) = 1 (tâches unitaires) ; l'agent 1 occupe quelques autres instants
    const taches = [];
    for (let k = 0; k < T; k++) if (s[k]) taches.push({ a: 0, r: k, p: 1, d: k + 1, w: 1 }); else if (rnd() < 0.5 || k === T - 1) taches.push({ a: 1, r: k, p: 1, d: k + 1, w: 1 });
    const inst = { n: 2, m: 1, agents: [{ lam, sig, u0 }, { lam: 1, sig: 2, u0: 0 }], taches };
    const R = Tc.rejouer(inst, Int32Array.from(taches, x => x.r + 1), { mode: "constant", delta });
    assert.equal(R.T, T);
    const a = k => lam - sig * s[k], pw = e => Math.pow(delta, e);
    for (let t = 0; t <= T; t++) {
      let libre = pw(t) * u0; for (let k = 0; k < t; k++) libre += pw(t - 1 - k) * a(k);
      let best = libre;
      for (let s0 = 1; s0 <= t; s0++) { let v = 0; for (let k = s0; k < t; k++) v += pw(t - 1 - k) * a(k); if (v > best) best = v; }
      proche(u(R, 0, t), best, `cas ${q} δ ${delta} t ${t}`);
    }
  }
});

/* ---------- A4. Borne ---------- */
test("A4. Borne : δ < 1 et λ_i(t) ≤ λ_max ⇒ u_i(t) ≤ max(δ^t u_i(0) + λ_max / (1 − δ), λ_max / (1 − δ)), tous les modes", () => {
  for (let g = 0; g < 12; g++) for (const mode of Tc.MODES) {
    const inst = aleatoire(300 + g, 16, 3, { wReel: g % 2 === 0, m: 1 + (g % 2) });
    inst.agents = Tc.agentsDefaut(3).map((a, i) => ({ ...a, u0: 3 * i, phi: 1 + i }));
    const delta = [0, 0.4, 0.9].map((d, i) => [0, 0.4, 0.9][(i + g) % 3]);
    for (const spec of [{ pol: "fifo" }, { pol: "maxetat" }, { pol: "spt" }]) {
      const R = Tc.ordonnancer(inst, spec, { mode, delta, gamma: 0.5 + (g % 3) });
      for (let i = 0; i < 3; i++) {
        let lm = 0; for (let t = 0; t < R.T; t++) lm = Math.max(lm, R.lam[t * 3 + i]);
        const d = delta[i], b = lm / (1 - d);
        for (let t = 0; t <= R.T; t++) assert.ok(u(R, i, t) <= Math.max(Math.pow(d, t) * u(R, i, 0) + b, b) + 1e-9, `${g} ${mode} ${spec.pol} agent ${i} t ${t}`);
      }
    }
  }
});

/* ---------- Cadre commun : u(t+1) = max(0, δ u(t) + λ(t) − k σ(t)) avec les λ, σ rendus ---------- */
test("Cadre commun : chaque mode vérifie u(t+1) = max(0, δ u(t) + λ(t) − k σ(t)) avec les λ, σ qu'il documente", () => {
  for (let g = 0; g < 10; g++) for (const mode of Tc.MODES) for (const d of [1, 0.8]) {
    const inst = aleatoire(500 + g, 14, 3, { wReel: true, m: 1 + (g % 2) });
    const R = Tc.ordonnancer(inst, { pol: "maxetat" }, { mode, delta: d, gamma: 1.7 }), n = 3;
    for (let t = 0; t < R.T; t++) for (let i = 0; i < n; i++) {
      const v = d * u(R, i, t) + R.lam[t * n + i] - R.K[t * n + i] * R.sig[t * n + i];
      proche(u(R, i, t + 1), mode === "constant" && R.K[t * n + i] === 0 ? v : Math.max(0, v), `${g} ${mode} δ ${d} agent ${i} t ${t}`);
    }
  }
});

/* ---------- B1. Âge puissance, γ = 1 ---------- */
test("B1. Âge puissance avec γ = 1 : exactement l'âge pondéré (trajectoires, critères, notions), avec et sans mémoire", () => {
  for (let g = 0; g < 6; g++) {
    const inst = aleatoire(600 + g, 12, 3, { wReel: true, m: 1 + (g % 2) });
    for (const mem of [{}, { delta: 0.8 }, { delta: [1, 0.5, 0.9] }]) for (const spec of SPECS) {
      const A = Tc.ordonnancer(inst, spec, { mode: "age", ...mem }), B = Tc.ordonnancer(inst, spec, { mode: "puissance", gamma: 1, ...mem });
      for (const k of ["C", "u", "lam", "sig"]) memes(B[k], A[k], `${g} ${JSON.stringify(mem)} ${spec.pol} ${k}`);
      const Qa = Tc.equite(inst, A, { p: 3, notion: NOTION }), Qb = Tc.equite(inst, B, { p: 3, notion: NOTION });
      for (const k of Tc.EQUITE) assert.ok(Object.is(Qb[k], Qa[k]), `${g} ${spec.pol} ${k}`);
      // evaluer : sans mémoire, l'âge pondéré passe par le moteur par événements (aires en forme close, égales à 1e-9 près
      // au moteur de référence) ; avec mémoire, les deux passent par le même moteur : bit à bit
      const Va = Tc.evaluer(inst, spec, { mode: "age", ...mem }, { p: 3, notion: NOTION }), Vb = Tc.evaluer(inst, spec, { mode: "puissance", gamma: 1, ...mem }, { p: 3, notion: NOTION });
      for (const k of Object.keys(Va)) if (mem.delta) assert.ok(Object.is(Vb[k], Va[k]), `${g} ${spec.pol} ${k}`); else proche(Vb[k], Va[k], `${g} ${spec.pol} ${k}`);
    }
  }
  // γ = 2 : u = Σ w_j (t − r_j)² ; γ = 0 : nombre pondéré de tâches arrivées avant t (0^γ = 0)
  const inst = { n: 1, m: 1, taches: [{ a: 0, r: 0, p: 4, d: 9, w: 2 }, { a: 0, r: 1, p: 2, d: 9, w: 3 }] };
  const R2 = Tc.rejouer(inst, Int32Array.from([4, 6]), { mode: "puissance", gamma: 2 });
  assert.deepEqual(Array.from(R2.u), [0, 2, 8 + 3, 18 + 12, 3 * 9, 3 * 16, 0]);
  const R0 = Tc.rejouer(inst, Int32Array.from([4, 6]), { mode: "puissance", gamma: 0 });
  assert.deepEqual(Array.from(R0.u), [0, 2, 5, 5, 3, 3, 0]);
});

/* ---------- B2. Retard sur échéance ---------- */
test("B2. Échéance : une tâche finie avant d_j donne une aire nulle ; après d_j + 1, une aire > 0", () => {
  let nuls = 0, positifs = 0;
  for (let g = 0; g < 40; g++) {
    // une tâche par agent : u_i ne vient que d'elle
    const rnd = Model.mulberry(800 + g), n = 5, taches = [];
    for (let i = 0; i < n; i++) { const r = Math.floor(rnd() * 8), p = 1 + Math.floor(rnd() * 5); taches.push({ a: i, r, p, d: r + p + Math.floor(rnd() * 12) - 2, w: 1 + rnd() }); }
    const inst = { n, m: 1, taches };
    for (const delta of [1, 0.6]) {
      const R = Tc.ordonnancer(inst, { pol: "spt" }, { mode: "echeance", delta });
      taches.forEach((x, j) => {
        if (x.d >= x.r && R.C[j] <= x.d) { assert.equal(aire(R, x.a), 0, `${g} tâche ${j}`); nuls++; }
        if (R.C[j] > x.d + 1) { assert.ok(aire(R, x.a) > 0, `${g} tâche ${j} en retard`); positifs++; }
      });
    }
  }
  assert.ok(nuls > 20 && positifs > 20);
  // la formule, δ = 1 : u(t) = w (t − d)^+ ; arrivée déjà en retard (d < r) : w (r − d) dès r_j
  const inst = { n: 1, m: 1, taches: [{ a: 0, r: 0, p: 5, d: 2, w: 3 }, { a: 0, r: 2, p: 1, d: 0, w: 1 }] };
  const R = Tc.rejouer(inst, Int32Array.from([5, 6]), "echeance");
  assert.deepEqual(Array.from(R.u), [0, 0, 0 + 2, 3 + 3, 6 + 4, 5, 0]);
  assert.equal(R.lam[1], 3 * 0 + 2, "le saut d'arrivée de la seconde tâche est compté dans λ(r_j − 1)");
});

/* ---------- B3. Étirement ---------- */
test("B3. Étirement : durées × 2, même ordre ⇒ la contribution d'attente de chaque tâche est divisée par 2 (exactement) à chaque instant r_j ≤ t ≤ S_j commun", () => {
  for (let g = 0; g < 40; g++) {
    const rnd = Model.mulberry(900 + g), n = 6, rs = [];
    while (rs.length < n) { const r = Math.floor(rnd() * 25); if (!rs.includes(r)) rs.push(r); }
    const taches = rs.map((r, i) => ({ a: i, r, p: 1 + Math.floor(rnd() * 7), d: 99, w: 1 }));        // une tâche par agent, r distincts
    const I1 = { n, m: 1, taches }, I2 = { n, m: 1, taches: taches.map(x => ({ ...x, p: 2 * x.p })) };
    for (const delta of [1, 0.75]) {
      const R1 = Tc.ordonnancer(I1, { pol: "fifo" }, { mode: "etirement", delta }), R2 = Tc.ordonnancer(I2, { pol: "fifo" }, { mode: "etirement", delta });
      assert.deepEqual(Array.from(R2.ordre), Array.from(R1.ordre), "même ordre");
      taches.forEach((x, j) => {
        for (let t = x.r; t <= Math.min(R1.S[j], R2.S[j]); t++) assert.ok(Object.is(u(R2, x.a, t), u(R1, x.a, t) / 2), `${g} δ ${delta} tâche ${j} t ${t} : ${u(R2, x.a, t)} ≠ ${u(R1, x.a, t)} / 2`);
      });
    }
  }
});

/* ---------- B4. Bouchons ---------- */
test("B4. Bouchons : avec un seul agent, u reste 0 ; λ = 1 seulement si l'agent attend pendant qu'un autre est servi", () => {
  for (let g = 0; g < 20; g++) {
    const inst = aleatoire(1000 + g, 15, 1, { m: 1 + (g % 3) });
    for (const spec of SPECS) for (const delta of [1, 0.5]) {
      const R = Tc.ordonnancer(inst, spec, { mode: "bouchons", delta });
      assert.ok(R.u.every(v => v === 0), `${g} ${spec.pol}`);
    }
  }
  // A : r = 0, p = 3 ; B : b1 (r = 0, p = 1), b2 (r = 1, p = 1) ; ordre a1, b1, b2 : B attend 3 pas, puis b2 attend b1
  const inst = { n: 2, m: 1, taches: [{ a: 0, r: 0, p: 3, d: 9, w: 1 }, { a: 1, r: 0, p: 1, d: 9, w: 1 }, { a: 1, r: 1, p: 1, d: 9, w: 1 }] };
  const R = Tc.rejouer(inst, Int32Array.from([3, 4, 5]), "bouchons");
  assert.deepEqual(Array.from(R.u).filter((_, k) => k % 2 === 1), [0, 1, 2, 3, 2, 1]);
  assert.deepEqual(Array.from(R.u).filter((_, k) => k % 2 === 0), [0, 0, 0, 0, 0, 0]);
});

/* ---------- B5. Retard sur la part due ---------- */
test("B5. Part due : un seul agent actif servi en continu ⇒ u = 0 ; deux agents de même poids servis en alternance ⇒ u ≤ 1", () => {
  for (let g = 0; g < 20; g++) {
    const inst = aleatoire(1100 + g, 12, 1);
    inst.agents = [{ lam: 1, sig: 2, u0: 0, phi: 0.3 + g }];
    const R = Tc.ordonnancer(inst, { pol: "spt" }, { mode: "partdue", delta: g % 2 ? 1 : 0.6 });
    assert.ok(R.u.every(v => v === 0), `${g}`);
  }
  for (const phi of [1, 2.5]) for (const k of [3, 8]) {
    const taches = []; for (let q = 0; q < k; q++) taches.push({ a: 0, r: 0, p: 1, d: 9, w: 1 }, { a: 1, r: 0, p: 1, d: 9, w: 1 });
    const inst = { n: 2, m: 1, agents: [{ lam: 1, sig: 2, u0: 0, phi }, { lam: 1, sig: 2, u0: 0, phi }], taches };
    const R = Tc.ordonnancer(inst, { pol: "rr" }, "partdue");
    assert.deepEqual(Array.from(R.s), Array.from({ length: 2 * k }, (_, t) => t % 2), "alternance A, B, A, B…");
    assert.ok(R.u.every(v => v <= 1), `φ ${phi}, ${k} tâches chacun : ${Array.from(R.u)}`);
    assert.ok(R.u.some(v => v > 0));
  }
});

/* ---------- Ancrages des modes existants ---------- */
test("Ancrages : A = {a1 : r 0, p 3}, B = {b1 : r 0, p 1 ; b2 : r 1, p 1}, poids 1 — aires (u_A ; u_B) selon l'ordre", () => {
  const inst = { n: 2, m: 1, taches: [{ a: 0, r: 0, p: 3, d: 9, w: 1 }, { a: 1, r: 0, p: 1, d: 9, w: 1 }, { a: 1, r: 1, p: 1, d: 9, w: 1 }] };
  // Âge : les valeurs de la demande. Travail restant : convention du moteur, une tâche compte à partir de r_j + 1
  // (u_i(t) = Σ_{r_j < t < C_j} reste_j(t)) ; la demande, qui compte r_j ≤ t < C_j, donnait (12 ; 2), (9 ; 5), (6 ; 8).
  const cas = [["b1, b2, a1", [5, 1, 2], [10, 0], [9, 0]], ["b1, a1, b2", [4, 1, 5], [6, 6], [6, 3]], ["a1, b1, b2", [3, 4, 5], [3, 12], [3, 6]]];
  for (const [nom, C, age, trav] of cas) {
    const E = mode => Array.from(Tc.critEtat(Tc.rejouer(inst, Int32Array.from(C), mode), 0).aires);
    assert.deepEqual(E("age"), age, `${nom} âge`);
    assert.deepEqual(E("travail"), trav, `${nom} travail`);
    assert.deepEqual(E({ mode: "puissance", gamma: 1 }), age, `${nom} puissance γ = 1`);
  }
});

/* ---------- Intégration : moteur sans trajectoire, simuler, exact, notions, JSON ---------- */
test("Nouveaux modes : simuler = ordonnancer ; evaluer (sans trajectoire) = critères de la trajectoire complète", () => {
  for (let g = 0; g < 8; g++) for (const mode of Tc.MODES) {
    const inst = aleatoire(1200 + g, 14, 3, { wReel: true, m: 1 + (g % 2) }), cfg = { mode, delta: g % 2 ? 0.85 : 1, gamma: 1.5 };
    for (const spec of [{ pol: "maxetat", norm: "ulam" }, { pol: "h_wspt", alpha: 1 }, { pol: "rr" }]) {
      const R = Tc.ordonnancer(inst, spec, cfg), evt = Tc.parEvenements(Tc.regle(cfg, inst));
      if (!evt) { const S = Tc.simuler(inst, spec, cfg); memes(S.C, R.C, `${g} ${mode} simuler C`); memes(S.u, R.u, `${g} ${mode} simuler u`); }
      const q = Tc.equite(inst, R, { p: 3, notion: NOTION }), v = Tc.evaluer(inst, spec, cfg, { p: 3, notion: NOTION });
      // sans moteur par événements : mêmes valeurs bit à bit (‖u‖_p : à 1e-12, calculée au fil de l'eau)
      for (const k of ["frustMax", "aireMax", "ecartAire", "wfMax", "l2F", "fMax", "notion"]) if (evt) proche(v[k], q[k], `${g} ${mode} ${k}`); else assert.ok(Object.is(v[k], q[k]), `${g} ${mode} ${spec.pol} ${k} : ${v[k]} ≠ ${q[k]}`);
      proche(v.lp, q.lp, `${g} ${mode} ${spec.pol} lp`, evt ? 1e-9 : 1e-12);
    }
  }
});

test("Nouveaux modes : rejeu du propre panier = vraie aire (travail avec mémoire, bouchons, part due ; une machine)", () => {
  for (let g = 0; g < 15; g++) {
    const inst = aleatoire(1300 + g, 12, 3, { H: 15 });
    inst.agents = Tc.agentsDefaut(3).map((a, i) => ({ ...a, phi: [1, 2, 0.5][i] }));
    for (const [mode, delta] of [["travail", 0.7], ["bouchons", 1], ["bouchons", 0.6], ["partdue", 1], ["partdue", 0.8]]) for (const pol of ["spt", "edf", "rr", "maxetat"]) {
      const R = Tc.ordonnancer(inst, { pol }, { mode, delta });
      for (let i = 0; i < 3; i++) {
        const B = Uint8Array.from(R.s, k => (k === i ? 1 : 0)), r = Tc.rejeuAgent(Tc.prepRejeu(inst, R, i), B);
        let a = 0; for (let t = 0; t < R.T; t++) a += u(R, i, t);
        proche(r.sumU, a, `${g} ${mode} δ ${delta} ${pol} agent ${i}`);
      }
    }
  }
});

test("Nouveaux modes : option « exact » — chaque politique figure dans l'énumération, aucune sous la frontière", () => {
  const paires = [["sumWF", "aireMax"], ["sumC", "frustMax"], ["lmax", "lp"], ["sumWC", "ecartAire"], ["sumF", "notion"]];
  for (let g = 0; g < 10; g++) {
    const inst = aleatoire(1400 + g, 5 + (g % 3), 2 + (g % 2), { H: 6, wReel: g % 2 === 0 });
    const cfg = { mode: Tc.MODES[g % Tc.MODES.length], delta: g % 3 ? 0.8 : 1, gamma: 2 }, [kx, ky] = paires[g % paires.length];
    const opts = { p: 3, notion: ky === "notion" ? NOTION : undefined }, X = Tc.exactComplet(inst, cfg, kx, ky, opts);
    for (const P of Tc.politiquesTestees({ alpha: Tc.grilleDe(2, 3), beta: Tc.grilleDe(1, 3) })) {
      const v = Tc.evaluer(inst, P.spec, cfg, opts), x = v[kx], y = v[ky];
      assert.ok(X.front.some(F => F.x <= x + 1e-9 * Math.max(1, Math.abs(x)) && F.y <= y + 1e-9 * Math.max(1, Math.abs(y))), `${g} ${cfg.mode} ${P.id} sous la frontière`);
      let vu = false; for (let k = 0; k < X.nb && !vu; k++) vu = Object.is(X.xs[k], x) && Object.is(X.ys[k], y);
      assert.ok(vu, `${g} ${cfg.mode} ${P.id} absent de l'énumération`);
    }
  }
});

test("Mémoire : demi-vie h ⇒ δ = 2^(−1/h) ; par agent, le h_i de l'agent s'il en a un ; réglages refusés", () => {
  const inst = { n: 3, m: 1, agents: [{ lam: 1, sig: 4, u0: 0, h: 2 }, { lam: 1, sig: 4, u0: 0 }, { lam: 1, sig: 4, u0: 0, h: 0.5 }], taches: [{ a: 0, r: 0, p: 1, d: 1, w: 1 }] };
  const dv = h => Math.pow(2, -1 / h);
  assert.deepEqual(Array.from(Tc.regle({ mode: "age", demiVie: 4 }, inst).delta), [dv(4), dv(4), dv(4)]);
  assert.deepEqual(Array.from(Tc.regle({ mode: "age", demiVie: 4, parAgent: true }, inst).delta), [dv(2), dv(4), 0.25]);
  assert.equal(Tc.regle({ mode: "age", demiVie: null, parAgent: true }, inst).mem, false, "rancunière : h_i ignorés");
  assert.equal(Tc.regle("inconnu", inst).mode, "constant");
  assert.throws(() => Tc.regle({ mode: "age", demiVie: 0 }, inst));
  assert.throws(() => Tc.regle({ mode: "age", delta: 1.5 }, inst));
  // demi-vie : sans service, u (constant, λ = 1) tend vers 1 / (1 − δ)
  const R = Tc.ordonnancer({ n: 2, m: 1, agents: [{ lam: 1, sig: 4, u0: 0 }, { lam: 1, sig: 4, u0: 0 }], taches: [{ a: 1, r: 0, p: 200, d: 1, w: 1 }] }, { pol: "fifo" }, { mode: "constant", demiVie: 3 });
  proche(u(R, 0, 200), 1 / (1 - 2 ** (-1 / 3)), "point fixe", 1e-9);
});

test("JSON : h, phi par agent, d facultatif (d = r + ⌈κ p⌉, κ = kappa ou 2) ; aller-retour exact ; refus précis", () => {
  const o = { version: 1, machines: 1, kappa: 1.5, agents: [{ id: "A", h: 12.5, phi: 2 }, { id: "B" }],
    jobs: [{ agent: "A", r: 3, p: 3 }, { agent: "B", r: 0, p: 2, d: 1 }] };
  const { inst } = Tc.lireJSON(o);
  assert.deepEqual(inst.taches.map(x => x.d), [3 + Math.ceil(4.5), 1]);
  assert.equal(inst.agents[0].h, 12.5); assert.equal(inst.agents[0].phi, 2); assert.equal(inst.agents[1].h, undefined);
  const { inst: I2 } = Tc.lireJSON({ ...o, kappa: undefined });
  assert.equal(I2.taches[0].d, 3 + 2 * 3);
  const back = Tc.lireJSON(JSON.parse(Tc.texteJSON(Tc.versJSON(inst)))).inst;
  assert.deepEqual(back.agents, inst.agents); assert.deepEqual(back.taches, inst.taches);
  const err = f => { const x = JSON.parse(JSON.stringify(o)); f(x); return Tc.lireJSON(x).erreurs.map(e => [e.code, e.chemin]); };
  assert.deepEqual(err(x => { x.kappa = 0.5; }), [["kappa", "kappa"]]);
  assert.deepEqual(err(x => { x.agents[0].h = 0; }), [["h", "agents[0].h"]]);
  assert.deepEqual(err(x => { x.agents[1].phi = -1; }), [["phi", "agents[1].phi"]]);
});
