/* =============================================================================
   Tests de la refonte de l'ordonnancement (simulateur/assets/taches.js) : générateur global, charge, JSON versionné,
   plusieurs machines, simulation par événements.  Lancer :  node --test tests/*.test.js
   Les numéros suivent la liste de la demande :
     1 charge visée à 1 % près ; 2 JSON aller-retour ; 3 non-régression m = 1 ; 4 plusieurs machines (une tâche à la
     fois par machine, jamais de machine inactive quand une tâche attend, pas de préemption) ; 5 borne de C_max ;
     6 exemple à la main (2 machines, 3, 3, 2, 2, 2) ; 7 événements = instant par instant ; 8 validation JSON ;
     9 (en plus) notions de l'onglet Équité avec plusieurs machines (biens = couples machine, instant).
   reference/taches-c164128.js est une copie figée (octet pour octet) de simulateur/assets/taches.js au commit c164128,
   avant la refonte. Ne pas la modifier.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Model = require("../simulateur/assets/model.js");
const Tc = require("../simulateur/assets/taches.js");

/** L'ancien moteur de l'onglet Tâches, chargé tel quel dans un contexte à part */
function chargeAncien() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../simulateur/assets/model.js"), "utf8") + "\n;globalThis.Model = Model;", ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "reference/taches-c164128.js"), "utf8") + "\n;globalThis.Taches = Taches;", ctx);
  return ctx.Taches;
}
const Old = chargeAncien();

/** Instance aléatoire (graine), tâches de durée 1 … pmax ; m machines */
function aleatoire(graine, N, n, { zero = false, H = 20, pmax = 6, wReel = false, m = 1 } = {}) {
  const rnd = Model.mulberry(77 + 31 * graine), ent = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const taches = [];
  for (let j = 0; j < N; j++) {
    const r = zero ? 0 : ent(0, H), p = ent(1, pmax);
    taches.push({ a: ent(0, n - 1), r, p, d: r + p + ent(0, 2 * pmax), w: wReel ? Math.round(rnd() * 400 + 10) / 100 : ent(1, 4) });
  }
  return { n, m, taches };
}
const SPECS = [...Tc.CLASSIQUES.map(pol => ({ pol, graineAlea: 3 })), { pol: "maxetat" }, { pol: "maxetat", norm: "ulam" },
  { pol: "h_spt", alpha: 1.5 }, { pol: "h_wspt", alpha: 0.7 }, { pol: "h_edf", beta: 0.3 }];
const proche = (a, b, msg) => assert.ok(a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
const memes = (A, B, msg) => { assert.equal(A.length, B.length, msg + " (longueur)"); for (let k = 0; k < A.length; k++) assert.ok(Object.is(A[k], B[k]), `${msg} [${k}] : ${A[k]} ≠ ${B[k]}`); };

/* ---------- 1. Charge ---------- */
test("1. Charge : sur 100 instances générées, |charge obtenue − visée| / visée < 1 %", () => {
  let pire = 0;
  for (let q = 0; q < 100; q++) {
    const f = Tc.NOMS_FAMILLES[q % 4], rnd = Model.mulberry(500 + q);
    const g = Tc.appliqueFamille({ ...Tc.GEN_DEF, n: 1 + (q % 9), m: 1 + (q % 4), N: 5 + Math.floor(rnd() * 400), charge: 0.2 + 1.6 * rnd(), graine: q }, f);
    if (q % 5 === 4) { g.reference = "taux"; g.taux = 0.05 + 0.3 * rnd(); }
    if (!Tc.normGen(g).gen) continue;
    const I = Tc.generer(g), R = Tc.resume(I), ecart = Math.abs(R.charge - g.charge) / g.charge;
    assert.equal(R.chargeVisee, g.charge);
    assert.ok(ecart < 0.01, `instance ${q} (${f}) : visée ${g.charge}, obtenue ${R.charge}`);
    pire = Math.max(pire, ecart);
    // la charge relue dans le JSON est la même
    assert.equal(Tc.charge(Tc.lireJSON(JSON.parse(JSON.stringify(Tc.versJSON(I)))).inst), R.charge);
  }
  assert.ok(pire < 1e-12, `écart maximal ${pire}`);
});

test("Générateur : lois des durées (moyenne, CV), parts de travail (Dirichlet), corrélation agent-taille", () => {
  // constante : toutes les durées égales, CV 0 ; uniforme : bornes [a, b] ; bimodale : deux valeurs
  const base = { ...Tc.GEN_DEF, n: 4, N: 4000, graine: 5, concentration: null, correlation: 0 };
  let I = Tc.generer({ ...base, loi: "constante", moyenne: 7 });
  assert.ok(I.taches.every(x => x.p === 7)); assert.equal(Tc.resume(I).cv, 0);
  I = Tc.generer({ ...base, loi: "uniforme", moyenne: 10, etendue: 0.5 });
  assert.ok(I.taches.every(x => x.p >= 5 && x.p <= 15)); assert.ok(Math.abs(Tc.resume(I).mu - 10) < 0.3);
  I = Tc.generer({ ...base, loi: "bimodale", moyenne: 5, partLongues: 0.2, rapport: 10 });
  assert.deepEqual([...new Set(I.taches.map(x => x.p))].sort((a, b) => a - b), [2, 18]);
  I = Tc.generer({ ...base, loi: "exponentielle", moyenne: 20, cv: 1 });
  assert.ok(Math.abs(Tc.resume(I).cv - 1) < 0.1, `CV exponentielle ${Tc.resume(I).cv}`);
  I = Tc.generer({ ...base, loi: "pareto", moyenne: 5, forme: 1.5 });
  assert.ok(Tc.resume(I).cv > 1.5 && Tc.cvTheorique({ ...base, loi: "pareto", forme: 1.5 }) === Infinity);
  // taux d'arrivée à la place de la moyenne : μ = m ρ / ν
  I = Tc.generer({ ...base, m: 2, charge: 0.8, reference: "taux", taux: 0.1, loi: "constante" });
  assert.ok(I.taches.every(x => x.p === 16)); assert.ok(Math.abs(Tc.resume(I).taux - 0.1) < 1e-9);
  // parts égales et c = 0 : chaque agent a environ 1/n du travail ; c = 1 : A n'a que les plus courtes
  const R0 = Tc.resume(Tc.generer({ ...base, loi: "exponentielle" }));
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(R0.travail[i] / R0.S - 0.25) < 0.01, `part ${i}`);
  const I1 = Tc.generer({ ...base, loi: "exponentielle", correlation: 1 });
  const maxA = Math.max(...I1.taches.filter(x => x.a === 0).map(x => x.p)), minD = Math.min(...I1.taches.filter(x => x.a === 3).map(x => x.p));
  assert.ok(maxA <= minD, `c = 1 : A ≤ ${maxA}, D ≥ ${minD}`);
  // concentration faible : parts très inégales ; forte : presque égales
  const ecart = k => { const R = Tc.resume(Tc.generer({ ...base, n: 10, concentration: k })); const s = Array.from(R.travail, x => x / R.S); return Math.max(...s) - Math.min(...s); };
  assert.ok(ecart(0.2) > 0.4 && ecart(1000) < 0.05, `${ecart(0.2)} ${ecart(1000)}`);
  // familles : elles ne remplissent que leurs réglages
  for (const f of Tc.NOMS_FAMILLES) { const g = Tc.appliqueFamille({ ...Tc.GEN_DEF, n: 7, N: 33, graine: 4 }, f); assert.equal(Tc.familleDe(g), f); assert.equal(g.n, 7); assert.equal(g.N, 33); }
  assert.equal(Tc.familleDe({ ...Tc.appliqueFamille(Tc.GEN_DEF, "base"), moyenne: 6 }), "personnalisee");
});

/* ---------- 2. JSON ---------- */
test("2. JSON : exporter puis importer redonne exactement la même instance et les mêmes résultats", () => {
  const cas = [Tc.generer({ n: 5, m: 3, N: 300, graine: 11, poids: "reels", poidsMax: 4 }), Tc.generer({ n: 2, N: 40, graine: 2, famille: "contrastee" }),
    { ...aleatoire(3, 25, 3, { wReel: true, m: 2 }), ids: ["Alice", "Bob", "Chloé"], agents: [{ lam: 2, sig: 7, u0: 3 }, { lam: 1, sig: 4, u0: 0 }, { lam: 3, sig: 5, u0: 1 }], horizon: 30.5 }];
  cas[2].taches.forEach((x, j) => { x.id = "t" + (100 - j); });
  for (const I of cas) {
    const txt = JSON.stringify(Tc.versJSON(I), null, 1), L = Tc.lireJSON(JSON.parse(txt));
    assert.ok(L.inst, JSON.stringify(L.erreurs));
    const J = L.inst;
    assert.deepEqual(Tc.versJSON(J), Tc.versJSON(I));
    assert.equal(JSON.stringify(Tc.versJSON(J), null, 1), txt, "deuxième export identique, octet pour octet");
    assert.deepEqual(J.taches.map(({ id, a, r, p, d, w }) => ({ id, a, r, p, d, w })), I.taches.map((x, j) => ({ id: x.id ?? j, a: x.a, r: x.r, p: x.p, d: x.d, w: x.w })));
    assert.equal(J.m, I.m); assert.equal(J.horizon, I.horizon ?? null);
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const A = Tc.simuler(I, spec, mode), B = Tc.simuler(J, spec, mode);
      memes(A.C, B.C, "C"); memes(A.Mj, B.Mj, "machines"); memes(A.traj.u, B.traj.u, "u");
      const ea = Tc.equite(I, A, { p: 3 }), eb = Tc.equite(J, B, { p: 3 });
      for (const k of ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax"]) assert.ok(Object.is(ea[k], eb[k]), k);
    }
    // une instance générée se reproduit à partir des réglages et de la graine exportés
    if (I.gen) assert.deepEqual(Tc.generer(J.gen), I);
  }
});

/* ---------- 3. m = 1 : non-régression complète ---------- */
test("3. m = 1 : non-régression complète contre l'ancien moteur (ordonnancements, trajectoires, critères, notions, Pareto, exact)", () => {
  let nb = 0;
  for (let g = 0; g < 40; g++) for (const wReel of [false, true]) {
    const inst = aleatoire(20 + g, 9 + (g % 8), 1 + (g % 4), { wReel, H: 25 });
    inst.agents = Tc.agentsDefaut(inst.n).map((a, i) => ({ lam: 1 + (i % 2), sig: inst.n + 2 + i, u0: (g + i) % 3 }));
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const A = Old.ordonnancer(inst, spec, mode), B = Tc.ordonnancer(inst, spec, mode), E = Tc.simuler(inst, spec, mode), msg = `${g} ${mode} ${spec.pol}`;
      // moteur de référence : identique bit à bit
      assert.equal(B.T, A.T); assert.deepEqual(B.ordre, Array.from(A.ordre));
      for (const k of ["C", "S", "s", "job", "u", "lam", "sig"]) memes(Array.from(B[k]), Array.from(A[k]), `${msg} ${k}`);
      // moteur par événements : mêmes ordonnancements ; trajectoires identiques bit à bit si les poids sont entiers
      assert.equal(E.T, A.T); memes(Array.from(E.C), Array.from(A.C), msg + " C (événements)"); assert.deepEqual(Array.from(E.ordre), Array.from(A.ordre));
      memes(Array.from(Tc.servis(E, inst)), Array.from(A.s), msg + " s (événements)");
      for (let t = 0; t <= A.T; t++) for (let i = 0; i < inst.n; i++) {
        const a = A.u[t * inst.n + i], e = Tc.valeurU(E, i, t);
        if (wReel && mode === "age") proche(e, a, `${msg} u t=${t}`); else assert.ok(Object.is(e, a), `${msg} u t=${t} i=${i} : ${e} ≠ ${a}`);
      }
      // critères
      const ea = Old.efficacite(inst, A.C), eb = Tc.efficacite(inst, E.C);
      for (const k of Tc.EFFICACITE) assert.ok(Object.is(ea[k], eb[k]), `${msg} ${k}`);
      const qa = Old.equite(inst, A, { p: 3 }), qb = Tc.equite(inst, B, { p: 3 }), qe = Tc.equite(inst, E, { p: 3 });
      for (const k of ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax"]) {
        assert.ok(Object.is(qa[k], qb[k]), `${msg} ${k} (référence)`);
        if (wReel && mode === "age") proche(qe[k], qa[k], `${msg} ${k} (événements)`); else assert.ok(Object.is(qe[k], qa[k]), `${msg} ${k} (événements) : ${qe[k]} ≠ ${qa[k]}`);
      }
      nb++;
    }
    // notions de l'onglet Équité : mêmes marges
    const R = Old.ordonnancer(inst, { pol: "spt" }, Tc.MODES_EVT[g % 3]), E = Tc.simuler(inst, { pol: "spt" }, Tc.MODES_EVT[g % 3]);
    for (const val of Tc.VALS) for (const k of Tc.NOTIONS) {
      const a = Old.marges(inst, R, val, k), b = Tc.marges(inst, Tc.ordonnancer(inst, { pol: "spt" }, Tc.MODES_EVT[g % 3]), val, k), e = Tc.marges(inst, E, val, k);
      memes(Array.from(b.m), Array.from(a.m), `${g} ${val} ${k}`);
      for (let i = 0; i < inst.n; i++) proche(e.m[i], a.m[i], `${g} ${val} ${k} (événements)`);
    }
  }
  assert.ok(nb > 3000);
  // vue Pareto (evaluer) et énumération exacte
  for (let g = 0; g < 8; g++) {
    const inst = aleatoire(900 + g, 7, 2 + (g % 2), { H: 8 }), mode = Tc.MODES_EVT[g % 3];
    for (const P of Tc.politiquesTestees()) {
      const a = Old.evaluer(inst, P.spec, mode, { p: 2 }), b = Tc.evaluer(inst, P.spec, mode, { p: 2 });
      for (const k of Object.keys(a)) assert.ok(Object.is(a[k], b[k]), `${g} ${P.id} ${k}`);
    }
    const xa = Old.exactComplet(inst, mode, "sumWF", "aireMax"), xb = Tc.exactComplet(inst, mode, "sumWF", "aireMax");
    assert.equal(xb.nb, xa.nb); memes(Array.from(xb.xs), Array.from(xa.xs), "exact x"); memes(Array.from(xb.ys), Array.from(xa.ys), "exact y");
  }
  // l'ancien format JSON se lit encore, et donne la même instance
  const vieux = Old.generer({ n: 3, horizon: 40, charge: 0.9, famille: "base", graine: 4 }), o = Old.versJSON(vieux), L = Tc.lireJSON(JSON.parse(JSON.stringify(o)));
  assert.ok(L.inst && L.inst.ancien);
  assert.deepEqual(L.inst.taches.map(({ a, r, p, d, w }) => ({ a, r, p, d, w })), JSON.parse(JSON.stringify(vieux.taches)));
  assert.equal(L.inst.horizon, 40); assert.equal(L.inst.m, 1);
  for (const spec of SPECS) memes(Array.from(Tc.simuler(L.inst, spec, "age").C), Array.from(Old.ordonnancer(vieux, spec, "age").C), "ancien format " + spec.pol);
});

/* ---------- 4. Plusieurs machines ---------- */
/** Vérifie l'ordonnancement par liste sur m machines (C, S, Mj d'un résultat) */
function verifieListe(inst, R, msg) {
  const L = inst.taches, N = L.length, m = inst.m;
  const parMachine = Array.from({ length: m }, () => []);
  for (let j = 0; j < N; j++) {
    assert.ok(R.Mj[j] >= 0 && R.Mj[j] < m, `${msg} : machine de ${j}`);
    assert.equal(R.C[j] - R.S[j], L[j].p, `${msg} : tâche ${j} traitée d'un seul tenant (pas de préemption)`);
    assert.ok(R.S[j] >= L[j].r, `${msg} : S_${j} ≥ r_${j}`);
    parMachine[R.Mj[j]].push(j);
  }
  // jamais deux tâches en même temps sur une machine
  for (const Q of parMachine) { Q.sort((x, y) => R.S[x] - R.S[y]); for (let q = 1; q < Q.length; q++) assert.ok(R.S[Q[q]] >= R.C[Q[q - 1]], `${msg} : chevauchement sur une machine`); }
  // jamais de machine inactive quand une tâche disponible attend : en tout instant t, si une tâche est disponible
  // (r_j ≤ t < S_j), toutes les machines sont occupées
  const ev = new Set([0]); for (let j = 0; j < N; j++) { ev.add(L[j].r); ev.add(R.S[j]); ev.add(R.C[j]); }
  for (const t of ev) {
    let occupees = 0; for (let j = 0; j < N; j++) if (R.S[j] <= t && t < R.C[j]) occupees++;
    assert.ok(occupees <= m, `${msg} : ${occupees} tâches en t = ${t}`);
    let attend = false; for (let j = 0; j < N; j++) if (L[j].r <= t && t < R.S[j]) attend = true;
    if (attend) assert.equal(occupees, m, `${msg} : machine inactive en t = ${t} alors qu'une tâche attend`);
  }
}
test("4. Plusieurs machines : une tâche à la fois par machine, aucune machine inactive quand une tâche attend, pas de préemption", () => {
  for (let g = 0; g < 60; g++) {
    const m = 2 + (g % 4), inst = aleatoire(3000 + g, 10 + (g % 25), 1 + (g % 5), { H: 10 + (g % 30), m, wReel: g % 2 === 1 });
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const msg = `${g} m=${m} ${mode} ${spec.pol}`;
      verifieListe(inst, Tc.simuler(inst, spec, mode), msg + " (événements)");
      if (mode === "age") verifieListe(inst, Tc.ordonnancer(inst, spec, mode), msg + " (référence)");
    }
  }
  // et sur une grande instance générée
  const G = Tc.generer({ n: 12, m: 4, N: 3000, charge: 1.1, graine: 8, famille: "queue_lourde" });
  for (const pol of ["fifo", "spt", "lpt", "rr", "h_edf"]) verifieListe({ ...G, m: 4 }, Tc.simuler(G, { pol, beta: 0.2 }, "age"), "grande " + pol);
});

test("4 bis. Dynamique avec k_i(t) : u_i(t+1) = max(0, u_i(t) + λ_i(t) − k_i(t) σ_i(t)), et k_i(t) compte les machines de i", () => {
  for (let g = 0; g < 30; g++) {
    const m = 1 + (g % 4), inst = aleatoire(4000 + g, 14, 1 + (g % 3), { H: 8, m, wReel: g % 2 === 1 });
    inst.agents = Tc.agentsDefaut(inst.n).map((a, i) => ({ lam: 1 + i, sig: 3 + 2 * i, u0: i }));
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const R = Tc.ordonnancer(inst, spec, mode), n = inst.n;
      for (let t = 0; t < R.T; t++) {
        const k = new Array(n).fill(0);
        for (let q = 0; q < m; q++) { const j = R.occ[t * m + q]; if (j >= 0) k[inst.taches[j].a]++; }
        for (let i = 0; i < n; i++) {
          assert.equal(R.K[t * n + i], k[i]);
          const u = R.u[t * n + i], l = R.lam[t * n + i], s = R.sig[t * n + i];
          proche(R.u[(t + 1) * n + i], Math.max(0, u + l - k[i] * s), `${g} m=${m} ${mode} ${spec.pol} t=${t} i=${i}`);
        }
      }
    }
  }
});

/* ---------- 5. Bornes ---------- */
test("5. Bornes : C_max ≥ max(Σ p_j / m, max_j (r_j + p_j)) pour toutes les politiques", () => {
  for (let g = 0; g < 80; g++) {
    const m = 1 + (g % 5), inst = aleatoire(5000 + g, 6 + (g % 30), 1 + (g % 4), { H: g % 3 === 0 ? 0 : 5 + g, m, pmax: 2 + (g % 9) });
    let S = 0, b = 0; for (const x of inst.taches) { S += x.p; b = Math.max(b, x.r + x.p); }
    assert.equal(Tc.borneCmax(inst), Math.max(S / m, b));
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const c = Tc.efficacite(inst, Tc.simuler(inst, spec, mode).C).cmax;
      assert.ok(c >= Math.max(S / m, b), `${g} m=${m} ${spec.pol} : C_max = ${c} < ${Math.max(S / m, b)}`);
    }
  }
});

/* ---------- 6. Exemple à la main ---------- */
/** Diagramme de Gantt texte : une ligne par machine, l'indice de la tâche à chaque instant (· : libre) */
function ganttTexte(inst, R) {
  const L = [];
  for (let k = 0; k < inst.m; k++) {
    let s = `M${k + 1} |`;
    for (let t = 0; t < R.T; t++) { let c = "·"; for (let j = 0; j < inst.taches.length; j++) if (R.Mj[j] === k && R.S[j] <= t && t < R.C[j]) c = String(j); s += c; }
    L.push(s + "|");
  }
  return L.join("\n");
}
test("6. À la main : 2 machines, durées 3, 3, 2, 2, 2 disponibles en 0 — LPT, SPT et l'optimum", () => {
  const inst = { n: 1, m: 2, taches: [3, 3, 2, 2, 2].map((p, j) => ({ a: 0, r: 0, p, d: 99, w: 1 })) };
  const lpt = Tc.simuler(inst, { pol: "lpt" }, "constant"), spt = Tc.simuler(inst, { pol: "spt" }, "constant");
  // LPT : 3 et 3 en [0, 3), puis 2 et 2 en [3, 5), puis le dernier 2 en [5, 7) : C_max = 7 (et non 6 : c'est
  // l'exemple où la garantie de Graham, 4/3 − 1/(3m) = 7/6 de l'optimum, est atteinte).
  assert.deepEqual(Array.from(lpt.C), [3, 3, 5, 5, 7]);
  assert.equal(Tc.efficacite(inst, lpt.C).cmax, 7);
  assert.equal(ganttTexte(inst, lpt), "M1 |0002244|\nM2 |11133··|");
  // SPT : 2 et 2 en [0, 2), puis 2 et 3 en [2, 4) et [2, 5), puis 3 en [4, 7) : C_max = 7
  assert.deepEqual(Array.from(spt.C), [5, 7, 2, 2, 4]);
  assert.equal(Tc.efficacite(inst, spt.C).cmax, 7);
  assert.equal(ganttTexte(inst, spt), "M1 |2244111|\nM2 |33000··|");
  // l'optimum, 6 (3 + 3 sur une machine, 2 + 2 + 2 sur l'autre), est atteint par une autre liste de priorité
  let best = Infinity;
  const perm = (a, k) => { if (k === a.length) { const R = Tc.ordonnancer({ ...inst, taches: a.map(j => inst.taches[j]) }, { pol: "fifo" }); best = Math.min(best, R.T); return; }
    for (let q = k; q < a.length; q++) { [a[k], a[q]] = [a[q], a[k]]; perm(a, k + 1); [a[k], a[q]] = [a[q], a[k]]; } };
  perm([0, 1, 2, 3, 4], 0);
  assert.equal(best, 6);
  assert.equal(Tc.borneCmax(inst), 6);
  // les deux moteurs sont d'accord
  memes(Array.from(Tc.ordonnancer(inst, { pol: "lpt" }).C), Array.from(lpt.C), "LPT référence");
  memes(Array.from(Tc.ordonnancer(inst, { pol: "spt" }).C), Array.from(spt.C), "SPT référence");
});

/* ---------- 7. Événements contre instant par instant ---------- */
test("7. Simulation par événements : mêmes résultats, à 10⁻⁹ près, que la simulation instant par instant (50 instances)", () => {
  let nb = 0;
  for (let g = 0; g < 50; g++) {
    const m = 1 + (g % 4), inst = aleatoire(7000 + g, 8 + (g % 20), 1 + (g % 5), { H: 6 + (g % 25), m, wReel: g % 2 === 0, pmax: 2 + (g % 8) });
    inst.agents = Tc.agentsDefaut(inst.n).map((a, i) => ({ lam: 1 + (i % 3), sig: 4 + i, u0: (i * g) % 5 }));
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const A = Tc.ordonnancer(inst, spec, mode), B = Tc.simuler(inst, spec, mode), n = inst.n, msg = `${g} m=${m} ${mode} ${spec.pol}`;
      assert.equal(B.T, A.T, msg);
      memes(Array.from(B.C), Array.from(A.C), msg + " C"); memes(Array.from(B.S), Array.from(A.S), msg + " S");
      memes(Array.from(B.Mj), Array.from(A.Mj), msg + " machines"); assert.deepEqual(Array.from(B.ordre), A.ordre, msg + " ordre");
      for (let i = 0; i < n; i++) {
        const lit = Tc.lecteurU(B, i);
        for (let t = 0; t <= A.T; t++) {
          proche(lit(t), A.u[t * n + i], `${msg} u_${i}(${t})`);
          if (t < A.T) {
            const x = Tc.lamSigK(B, i, t);
            proche(x.lam, A.lam[t * n + i], `${msg} λ_${i}(${t})`); proche(x.sig, A.sig[t * n + i], `${msg} σ_${i}(${t})`); assert.equal(x.k, A.K[t * n + i], `${msg} k_${i}(${t})`);
          }
        }
      }
      const qa = Tc.equite(inst, A, { p: 2.5 }), qb = Tc.equite(inst, B, { p: 2.5 }), ea = Tc.efficacite(inst, A.C), eb = Tc.efficacite(inst, B.C);
      for (const k of ["frustMax", "aireMax", "lp", "ecartAire", "wfMax", "l2F", "fMax"]) proche(qb[k], qa[k], `${msg} ${k}`);
      for (const k of Tc.EFFICACITE) proche(eb[k], ea[k], `${msg} ${k}`);
      nb++;
    }
  }
  assert.equal(nb, 50 * 3 * SPECS.length);
});

/* ---------- 8. Validation JSON ---------- */
test("8. Validation JSON : un fichier invalide est refusé, avec un message précis (code et chemin)", () => {
  const ok = { version: 1, machines: 2, agents: [{ id: "A", lambda: 1, sigma: 9, u0: 0 }, { id: "B" }], jobs: [{ id: 0, agent: "A", r: 0, p: 3, d: 7, w: 1 }, { agent: "B", r: 2, p: 1, d: 4 }] };
  assert.ok(Tc.lireJSON(ok).inst);
  const cas = [
    [o => { delete o.machines; }, "manquant", "machines"],
    [o => { o.jobs[1].p = 0; }, "p_nul", "jobs[1].p"],
    [o => { o.jobs[1].p = 2.5; }, "p", "jobs[1].p"],
    [o => { o.jobs[0].agent = "Z"; }, "agent_inconnu", "jobs[0].agent"],
    [o => { delete o.jobs[0].r; }, "manquant", "jobs[0].r"],
    [o => { o.jobs[0].duree = 3; }, "inconnu", "jobs[0].duree"],
    [o => { o.agents[0].lamda = 2; }, "inconnu", "agents[0].lamda"],
    [o => { o.agents[1].id = "A"; }, "agent_doublon", "agents[1].id"],
    [o => { o.agents[0].sigma = 1; }, "sigma_lambda", "agents[0].sigma"],
    [o => { o.jobs[1].id = 0; }, "job_doublon", "jobs[1].id"],
    [o => { o.jobs[0].w = -1; }, "w", "jobs[0].w"],
    [o => { o.jobs[0].r = "0"; }, "r", "jobs[0].r"],
    [o => { o.machines = 0; }, "machines", "machines"],
    [o => { o.version = 2; }, "version", "version"],
    [o => { o.horizon = 2; }, "horizon_r", "horizon"],
    [o => { o.jobs = []; }, "jobs_vide", "jobs"],
    [o => { o.agents = []; }, "agents_vide", "agents"],
    [o => { o.meta = { generateur: { loi: "normale" } }; }, "generateur", "meta.generateur.loi"],
    [o => { o.meta = { graine: 1.5 }; }, "graine", "meta.graine"],
  ];
  for (const [f, code, chemin] of cas) {
    const o = JSON.parse(JSON.stringify(ok)); f(o);
    const R = Tc.lireJSON(o);
    assert.ok(R.erreurs && !R.inst, `${code} : refusé`);
    assert.ok(R.erreurs.some(e => e.code === code && e.chemin === chemin), `${code} ${chemin} : ${JSON.stringify(R.erreurs)}`);
  }
  // l'agent inconnu est nommé, avec la liste des agents déclarés
  const o = JSON.parse(JSON.stringify(ok)); o.jobs[0].agent = "Z";
  const e = Tc.lireJSON(o).erreurs[0];
  assert.equal(e.valeur, '"Z"'); assert.equal(e.liste, "A, B");
  // plusieurs erreurs à la fois sont toutes signalées (jusqu'à 25)
  const multi = JSON.parse(JSON.stringify(ok)); multi.jobs[0].p = 0; multi.jobs[1].agent = "C";
  assert.deepEqual(Tc.lireJSON(multi).erreurs.map(x => x.code), ["p_nul", "agent_inconnu"]);
  for (const v of [null, [], "x", 3]) assert.equal(Tc.lireJSON(v).erreurs[0].code, "racine");
  // les exemples du dépôt sont valides
  const dir = path.join(__dirname, "../simulateur/exemples");
  const fichiers = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json")) : [];
  for (const f of fichiers) { const R = Tc.lireJSON(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))); assert.ok(R.inst, `${f} : ${JSON.stringify(R.erreurs)}`); }
});

/* ---------- 9. Équité avec plusieurs machines ---------- */
test("9. Équité, m > 1 : rejeu avec k machines à la main, son propre panier redonne la vraie aire, marges en comptage", () => {
  // rejeu, mode constant : avec c machines, la baisse va jusqu'à c σ
  const K = { lam: 1, sig: 3, u0: 0 };
  assert.deepEqual(Tc.rejeuAgent({ mode: "constant", T: 3, K }, [2, 0, 1]), { sumU: 1, utiles: 1 });
  // u0 = 5, λ = 1, σ = 2, deux machines deux fois : 5 + 1 − 4 = 2, puis 2 + 1 − min(3, 4) = 0
  assert.deepEqual(Tc.rejeuAgent({ mode: "constant", T: 2, K: { lam: 1, sig: 2, u0: 5 } }, [2, 2]), { sumU: 7, utiles: 3.5 });
  // rejeu, travail restant : c machines font avancer c tâches différentes d'une unité, jamais une tâche sur deux machines
  const D = { mode: "travail", T: 4, r: [0, 0, 1], p: [2, 1, 1], w: [1, 1, 1], K: { lam: 1, sig: 2, u0: 0 } };
  // (u(k) : travail arrivé avant k, moins le travail fait avant k, comme avec une machine)
  // k = 0 : u = 0, 2 machines font a et b ; k = 1 : u = 3 − 2 = 1, elles font a et c ; ensuite u = 0
  assert.deepEqual(Tc.rejeuAgent(D, [2, 2, 0, 0]), { sumU: 0 + 1 + 0 + 0, utiles: 4 });
  // trois machines en 0 pour deux tâches disponibles : la troisième ne sert à rien (a ne passe pas sur deux machines)
  assert.deepEqual(Tc.rejeuAgent(D, [3, 0, 0, 0]), { sumU: 0 + 1 + 2 + 2, utiles: 2 });

  for (let g = 0; g < 25; g++) {
    const m = 2 + (g % 3), n = 2 + (g % 3), inst = aleatoire(9000 + g, 12 + (g % 10), n, { H: 10, m });
    inst.agents = Tc.agentsDefaut(n).map((a, i) => ({ lam: 1 + (i % 2), sig: 4 + i, u0: i }));
    for (const spec of [{ pol: "fifo" }, { pol: "lpt" }, { pol: "maxetat" }]) {
      const R = Tc.ordonnancer(inst, spec, "constant"), B = Tc.paniers(inst, R), T = R.T, msg = `${g} m=${m} ${spec.pol}`;
      const sp = new Array(n).fill(0); inst.taches.forEach(x => { sp[x.a] += x.p; });
      // panier : B_i(t) = nombre de machines au service de i en t, Σ_t B_i(t) = Σ p_j de i, Σ_i B_i(t) ≤ m
      for (let i = 0; i < n; i++) assert.equal(B[i].reduce((a, b) => a + b, 0), sp[i], msg + " |B_i|");
      for (let t = 0; t < T; t++) { let c = 0; for (let i = 0; i < n; i++) c += B[i][t]; assert.ok(c <= m, msg + " Σ_i B_i(t) ≤ m"); }
      // mode constant : rejouer son propre panier redonne exactement Σ_{t<T} u_i(t) (même dynamique, avec k_i(t) ;
      // le rejeu s'arrête avant T, l'aire de l'onglet compte aussi u_i(T), comme avec une machine)
      for (let i = 0; i < n; i++) {
        let a = 0; for (let t = 0; t < T; t++) a += R.u[t * n + i];
        proche(Tc.rejeuAgent(Tc.prepRejeu(inst, R, i), B[i]).sumU, a, msg + " aire " + i);
      }
      // comptage : formules fermées (tous les biens valent 1)
      const prop = Tc.marges(inst, R, "comptage", "prop"), ef = Tc.marges(inst, R, "comptage", "ef");
      const ef1 = Tc.marges(inst, R, "comptage", "ef1"), efx = Tc.marges(inst, R, "comptage", "efx");
      for (let i = 0; i < n; i++) {
        proche(prop.m[i], sp[i] - (m * T) / n, msg + " PROP : Σ p_i − m T / n");
        let e = Infinity, e1 = Infinity;
        for (let j = 0; j < n; j++) if (j !== i) { e = Math.min(e, sp[i] - sp[j]); e1 = Math.min(e1, sp[i] - Math.max(0, sp[j] - 1)); }
        proche(ef.m[i], e, msg + " EF"); proche(ef1.m[i], e1, msg + " EF1"); proche(efx.m[i], e1, msg + " EFX = EF1 en comptage");
      }
    }
  }
});
