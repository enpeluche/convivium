/* =============================================================================
   Tests du mode « instance de tâches » (simulateur/assets/taches.js).  Lancer :  node --test tests/*.test.js
   Les numéros suivent la liste de la demande : 1 âge pondéré, 2 travail restant, 3 C_max, 4 SPT et EDF optimaux,
   5 hybrides, 6 non-régression du mode constant, 7 option « exact ». Les tests sans numéro vérifient la machine
   et le rejeu des notions de l'onglet Équité.
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");
const Tc = require("../simulateur/assets/taches.js");

/** Instance aléatoire (graine), tâches de durée 1 … pmax, toutes disponibles en 0 si zero */
function aleatoire(graine, N, n, { zero = false, H = 20, pmax = 6, wReel = false } = {}) {
  const rnd = Model.mulberry(77 + 31 * graine), ent = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const taches = [];
  for (let j = 0; j < N; j++) {
    const r = zero ? 0 : ent(0, H), p = ent(1, pmax);
    taches.push({ a: ent(0, n - 1), r, p, d: r + p + ent(0, 2 * pmax), w: wReel ? Math.round(rnd() * 400 + 10) / 100 : ent(1, 4) });
  }
  return { n, taches };
}
/** Toutes les permutations de 0 … N−1 (N petit) */
function* permutations(N) {
  const a = Array.from({ length: N }, (_, i) => i), c = new Array(N).fill(0);
  yield a.slice();
  for (let i = 0; i < N;) {
    if (c[i] < i) { const k = i % 2 ? c[i] : 0; [a[k], a[i]] = [a[i], a[k]]; yield a.slice(); c[i]++; i = 0; } else c[i++] = 0;
  }
}

/* ---------- Machine ---------- */
test("Machine : non préemptive, conservative, agent servi = propriétaire de la tâche en cours", () => {
  for (let g = 0; g < 40; g++) {
    const inst = aleatoire(g, 12, 3);
    for (const pol of Tc.CLASSIQUES) {
      const R = Tc.ordonnancer(inst, { pol });
      inst.taches.forEach((x, j) => {
        assert.equal(R.C[j] - R.S[j], x.p, `${pol} : p_${j}`);
        assert.ok(R.S[j] >= x.r, `${pol} : S_${j} ≥ r_${j}`);
        for (let t = R.S[j]; t < R.C[j]; t++) { assert.equal(R.job[t], j); assert.equal(R.s[t], x.a); }
      });
      // conservative : machine vide en t ⇒ aucune tâche disponible (r_j ≤ t < S_j)
      for (let t = 0; t < R.T; t++) if (R.job[t] < 0) for (let j = 0; j < inst.taches.length; j++) assert.ok(!(inst.taches[j].r <= t && t < R.S[j]), `${pol} : vide en ${t}`);
      assert.equal(R.T, Math.max(...R.C));
    }
  }
});

/* ---------- 3. C_max identique ---------- */
test("3. C_max identique pour toutes les politiques, sur 50 instances aléatoires", () => {
  for (let g = 0; g < 50; g++) {
    const inst = aleatoire(1000 + g, 4 + (g % 20), 1 + (g % 5), { H: 40 });
    const vals = Tc.POLITIQUES.map(pol => Tc.efficacite(inst, Tc.ordonnancer(inst, { pol, graineAlea: g }).C).cmax);
    assert.ok(vals.every(v => v === vals[0]), `instance ${g} : ${vals}`);
  }
});

/* ---------- 4. SPT et EDF optimaux, toutes les tâches disponibles en 0 ---------- */
test("4. Tâches toutes disponibles en 0 : SPT minimise Σ C_j, EDF minimise L_max (énumération exacte, 7 tâches)", () => {
  for (let g = 0; g < 12; g++) {
    const inst = aleatoire(500 + g, 7, 3, { zero: true });
    let bestC = Infinity, bestL = Infinity;
    for (const ord of permutations(7)) {          // r = 0 : chaque ordre est un ordonnancement sans inactivité
      const C = new Array(7); let t = 0;
      for (const j of ord) { t += inst.taches[j].p; C[j] = t; }
      const e = Tc.efficacite(inst, C);
      bestC = Math.min(bestC, e.sumC); bestL = Math.min(bestL, e.lmax);
    }
    assert.equal(Tc.efficacite(inst, Tc.ordonnancer(inst, { pol: "spt" }).C).sumC, bestC, `instance ${g} : SPT`);
    assert.equal(Tc.efficacite(inst, Tc.ordonnancer(inst, { pol: "edf" }).C).lmax, bestL, `instance ${g} : EDF`);
  }
});

test("Critères d'efficacité : un exemple à la main, et les valeurs par agent somment au total", () => {
  // A : (r 0, p 3, d 3, w 2) ; B : (r 0, p 1, d 1, w 1), (r 1, p 2, d 4, w 1). SPT : B1 [0, 1), puis B2 [1, 3) (p 2 < 3), puis A [3, 6)
  const inst = { n: 2, taches: [{ a: 0, r: 0, p: 3, d: 3, w: 2 }, { a: 1, r: 0, p: 1, d: 1, w: 1 }, { a: 1, r: 1, p: 2, d: 4, w: 1 }] };
  const R = Tc.ordonnancer(inst, { pol: "spt" });
  assert.deepEqual(Array.from(R.C), [6, 1, 3]);
  assert.deepEqual(R.s, [1, 1, 1, 0, 0, 0]);
  const e = Tc.efficacite(inst, R.C);
  assert.equal(e.cmax, 6); assert.equal(e.sumC, 10); assert.equal(e.sumWC, 16); assert.equal(e.sumF, 9); assert.equal(e.sumWF, 15);
  assert.equal(e.lmax, 3); assert.equal(e.sumT, 3); assert.equal(e.nRetard, 1);
  assert.deepEqual(Array.from(e.par.sumWF), [12, 3]);
  for (const k of Tc.ADDITIFS) assert.equal(e.par[k].reduce((a, b) => a + b, 0), e[k], k);
  // FIFO : A et B1 arrivent en 0, A d'abord (plus petit indice), puis B1 (r 0) avant B2 (r 1)
  assert.deepEqual(Array.from(Tc.ordonnancer(inst, { pol: "fifo" }).C), [3, 4, 6]);
  // tourniquet : A, puis B (B1, FIFO), puis A n'a plus rien : B2
  assert.deepEqual(Tc.ordonnancer(inst, { pol: "rr" }).ordre, [0, 1, 2]);
});

test("Générateur : reproductible par la graine, charge visée atteinte par agent, instance valide", () => {
  for (const famille of Tc.FAMILLES) for (const graine of [1, 2, 99]) {
    const g = { n: 3, horizon: 50, charge: 0.9, famille, graine }, A = Tc.generer(g), B = Tc.generer(g);
    assert.deepEqual(A, B);
    const v = Tc.valider(Tc.versJSON(A));
    assert.ok(!v.erreur, JSON.stringify(v));
    assert.deepEqual(v.taches, A.taches);
    for (let i = 0; i < 3; i++) {
      const s = A.taches.filter(t => t.a === i).reduce((x, t) => x + t.p, 0);
      assert.ok(s >= 0.9 * 50 / 3, `${famille} ${graine} agent ${i} : ${s}`);
    }
    for (let k = 1; k < A.taches.length; k++) assert.ok(A.taches[k - 1].r <= A.taches[k].r);
  }
  assert.notDeepEqual(Tc.generer({ graine: 1 }).taches, Tc.generer({ graine: 2 }).taches);
  assert.equal(Tc.valider({ taches: [{ agent: "A", r: 0, p: 0, d: 1, w: 1 }] }).erreur, "tache");
});
