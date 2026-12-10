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
  assert.deepEqual(Array.from(R.s), [1, 1, 1, 0, 0, 0]);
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

test("Générateur : reproductible par la graine, instance valide, rangée par date d'arrivée", () => {
  for (const famille of Tc.NOMS_FAMILLES) for (const graine of [1, 2, 99]) {
    const g = Tc.appliqueFamille({ ...Tc.GEN_DEF, n: 3, N: 80, graine }, famille), A = Tc.generer(g), B = Tc.generer(g);
    assert.deepEqual(A, B);
    const v = Tc.lireJSON(JSON.parse(JSON.stringify(Tc.versJSON(A))));
    assert.ok(v.inst, JSON.stringify(v.erreurs));
    assert.deepEqual(v.inst.taches, A.taches);
    for (let k = 1; k < A.taches.length; k++) assert.ok(A.taches[k - 1].r <= A.taches[k].r);
    for (const x of A.taches) assert.ok(x.r < A.horizon && x.p >= 1 && x.d >= x.r + x.p && x.w > 0);
  }
  assert.notDeepEqual(Tc.generer({ graine: 1 }).taches, Tc.generer({ graine: 2 }).taches);
  assert.equal(Tc.valider({ version: 1, machines: 1, agents: [{ id: "A" }], jobs: [{ agent: "A", r: 0, p: 0, d: 1 }] }).erreur, "p_nul");
});

/* ---------- Étape 2 : modes ---------- */
const SPECS = [...Tc.CLASSIQUES.map(pol => ({ pol })), { pol: "maxetat" }, { pol: "maxetat", norm: "ulam" },
  { pol: "h_spt", alpha: 1.5 }, { pol: "h_wspt", alpha: 0.7 }, { pol: "h_edf", beta: 0.3 }];
const somme = (L, f) => L.reduce((s, x, k) => s + f(x, k), 0);
const proche = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
/** u(t+1) = max(0, u + λ − σ) si i servi, u + λ sinon, pour tout i et tout t (à 10⁻⁹ près) */
function verifieDynamique(R, msg) {
  const n = R.n;
  for (let t = 0; t < R.T; t++) for (let i = 0; i < n; i++) {
    const u = R.u[t * n + i], l = R.lam[t * n + i], s = R.sig[t * n + i];
    proche(R.u[(t + 1) * n + i], R.s[t] === i ? Math.max(0, u + l - s) : u + l, `${msg} t=${t} i=${i}`);
  }
}

test("1. Âge pondéré : Σ_t σ_i(t) = Σ_{j de i} w_j F_j et Σ_t u_i(t) = Σ_{j de i} w_j F_j (F_j − 1)/2, pour chaque agent", () => {
  for (let g = 0; g < 30; g++) for (const wReel of [false, true]) {
    const inst = aleatoire(2000 + g, 10 + (g % 9), 1 + (g % 4), { wReel, H: 25 });
    for (const spec of SPECS) {
      const R = Tc.ordonnancer(inst, spec, "age"), n = inst.n, msg = `${g} ${spec.pol} ${wReel ? "w réels" : ""}`;
      verifieDynamique(R, msg);
      for (let i = 0; i < n; i++) {
        const mine = inst.taches.map((x, j) => ({ ...x, F: R.C[j] - x.r })).filter(x => x.a === i);
        let releve = 0, aire = 0;
        for (let t = 0; t < R.T; t++) releve += R.sig[t * n + i];
        for (let t = 0; t <= R.T; t++) { aire += R.u[t * n + i]; assert.ok(R.u[t * n + i] >= 0); }
        proche(releve, somme(mine, x => x.w * x.F), `${msg} soulagement ${i}`);
        proche(aire, somme(mine, x => x.w * x.F * (x.F - 1) / 2), `${msg} aire ${i}`);
        if (!wReel) { assert.equal(releve, somme(mine, x => x.w * x.F)); assert.equal(aire, somme(mine, x => x.w * x.F * (x.F - 1) / 2)); }
        // la formule directe, recalculée ici, à chaque instant
        for (let t = 0; t <= R.T; t++) proche(R.u[t * n + i], somme(mine, (x, k) => (x.r <= t && t < x.F + x.r ? x.w * (t - x.r) : 0)), `${msg} formule t=${t}`);
      }
    }
  }
});

test("2. Travail restant : u_i ≥ 0, retour à 0 quand l'agent n'a plus de tâche, Σ des services reçus = Σ p_j", () => {
  for (let g = 0; g < 30; g++) {
    const inst = aleatoire(3000 + g, 12, 1 + (g % 4), { H: 30 });
    for (const spec of SPECS) {
      const R = Tc.ordonnancer(inst, spec, "travail"), n = inst.n, msg = `${g} ${spec.pol}`;
      verifieDynamique(R, msg);
      for (let i = 0; i < n; i++) {
        const mine = inst.taches.map((x, j) => ({ ...x, C: R.C[j] })).filter(x => x.a === i);
        let serv = 0, servis = 0;
        for (let t = 0; t < R.T; t++) { serv += R.sig[t * n + i]; if (R.s[t] === i) servis++; }
        assert.equal(serv, somme(mine, x => x.p), `${msg} Σσ ${i}`);
        assert.equal(servis, somme(mine, x => x.p), `${msg} instants servis ${i}`);
        for (let t = 0; t <= R.T; t++) {
          const u = R.u[t * n + i];
          assert.ok(u >= 0, `${msg} u ≥ 0`);
          // aucune tâche de i arrivée avant t et pas finie : u_i(t) = 0 (en particulier après sa dernière tâche)
          if (!mine.some(x => x.r < t && t < x.C)) assert.equal(u, 0, `${msg} retour à 0 en t=${t}`);
        }
        const fin = Math.max(0, ...mine.map(x => x.C));
        for (let t = fin; t <= R.T; t++) assert.equal(R.u[t * n + i], 0);
      }
    }
  }
});

test("5. Hybrides : α = 0 donne exactement SPT et WSPT, β = 0 exactement EDF (tous les modes)", () => {
  for (let g = 0; g < 60; g++) {
    const inst = aleatoire(4000 + g, 14, 1 + (g % 5), { wReel: g % 2 === 1, H: 15 + g % 20 });
    for (const mode of Tc.MODES_EVT) for (const [h, c, k] of [["h_spt", "spt", "alpha"], ["h_wspt", "wspt", "alpha"], ["h_edf", "edf", "beta"]]) {
      const A = Tc.ordonnancer(inst, { pol: h, [k]: 0 }, mode), B = Tc.ordonnancer(inst, { pol: c }, mode);
      assert.deepEqual(A.ordre, B.ordre, `${g} ${mode} ${h}`);
      assert.deepEqual(A.C, B.C); assert.deepEqual(A.u, B.u);
    }
  }
});

test("6. Mode constant : la trajectoire est celle du simulateur actuel (Model.Sim, suite imposée), bit à bit", () => {
  for (let g = 0; g < 30; g++) {
    const inst = aleatoire(5000 + g, 10, 1 + (g % 4), { H: 30 }), rnd = Model.mulberry(g + 1);
    inst.agents = Array.from({ length: inst.n }, () => { const lam = 1 + Math.floor(rnd() * 4); return { lam, sig: lam + 1 + Math.floor(rnd() * 8), u0: Math.floor(rnd() * 5) }; });
    for (const spec of SPECS) {
      const R = Tc.ordonnancer(inst, spec, "constant"), n = inst.n;
      const S = new Model.Sim({ agents: inst.agents, word: Array.from(R.s) });   // −1 : personne servie
      S.ensure(R.T);
      for (let t = 0; t <= R.T; t++) for (let i = 0; i < n; i++) assert.ok(Object.is(S.U(t, i), R.u[t * n + i]), `${g} ${spec.pol} t=${t} i=${i}`);
      verifieDynamique(R, `${g} ${spec.pol}`);
    }
  }
});

test("Rejouer un ordonnancement par ses dates de fin redonne la même trajectoire (tous les modes)", () => {
  for (let g = 0; g < 20; g++) {
    const inst = aleatoire(6000 + g, 11, 3, { wReel: true });
    for (const mode of Tc.MODES_EVT) for (const spec of SPECS) {
      const A = Tc.ordonnancer(inst, spec, mode), B = Tc.rejouer(inst, A.C, mode);
      for (const k of ["T", "C", "S", "s", "job", "u", "lam", "sig"]) assert.deepEqual(B[k], A[k], `${g} ${mode} ${spec.pol} ${k}`);
    }
  }
});

test("Max-état et hybrides regardent bien l'état : un exemple à la main (âge pondéré)", () => {
  // A : une tâche longue arrivée en 0 ; B : une de durée 3 arrivée en 0, puis une courte en 3. Hybride SPT (α = 2) :
  // en 0, les âges sont nuls, 1/3 > 1/5 → B ; en 3, âge de A = 3 : (1 + 3)²/5 = 3,2 > (1 + 0)²/1 → A, quand SPT prend B.
  // Max-état : en 0, égalité des états (0) → plus petit r, puis plus petit indice : A ; en 5, âge de B 5 contre … → B.
  const inst = { n: 2, taches: [{ a: 0, r: 0, p: 5, d: 9, w: 1 }, { a: 1, r: 0, p: 3, d: 9, w: 1 }, { a: 1, r: 3, p: 1, d: 9, w: 1 }] };
  assert.deepEqual(Tc.ordonnancer(inst, { pol: "spt" }, "age").ordre, [1, 2, 0]);
  assert.deepEqual(Tc.ordonnancer(inst, { pol: "h_spt", alpha: 2 }, "age").ordre, [1, 0, 2]);   // (1+3)²/5 = 3,2 > (1+0)²/1
  assert.deepEqual(Tc.ordonnancer(inst, { pol: "maxetat" }, "age").ordre, [0, 1, 2]);   // en 5 : tâche 1 (r 0) avant 2 (r 3)
});

/* ---------- Étape 3 : équité, rejeu, frontière, exact ---------- */
const E = require("../simulateur/assets/equite.js");

test("Rejeu des notions, mode constant : mêmes marges que l'onglet Équité (Equite.instant), à 10⁻⁹ près", () => {
  for (let g = 0; g < 12; g++) {
    const inst = aleatoire(7000 + g, 9, 2 + (g % 3), { H: 12 }), rnd = Model.mulberry(g + 9);
    inst.agents = Array.from({ length: inst.n }, () => { const lam = 1 + Math.floor(rnd() * 3); return { lam, sig: lam + 1 + Math.floor(rnd() * 6), u0: Math.floor(rnd() * 4) }; });
    const R = Tc.ordonnancer(inst, { pol: ["spt", "fifo", "rr", "maxetat"][g % 4] }, "constant");
    const sim = new Model.Sim({ agents: inst.agents, word: Array.from(R.s) }), tr = E.trajectoire(sim, R.T);
    const w = E.droits("egaux", inst.agents);
    for (const val of Tc.VALS) {
      const I = E.instant(tr, val, w, 0, R.T);
      for (const k of Tc.NOTIONS) {
        const M = Tc.marges(inst, R, val, k);
        for (let i = 0; i < inst.n; i++) proche(M.m[i], I.marges[k][i], `${g} ${val} ${k} agent ${i}`);
      }
    }
  }
});

test("Rejeu, travail restant : le rejeu de son propre panier redonne la vraie aire sous u (le FIFO préemptif est exact ici)", () => {
  for (let g = 0; g < 20; g++) {
    const inst = aleatoire(7500 + g, 12, 3, { H: 20 });
    for (const pol of ["spt", "lpt", "edf", "rr"]) {
      const R = Tc.ordonnancer(inst, { pol }, "travail"), n = inst.n;
      for (let i = 0; i < n; i++) {
        const B = Uint8Array.from(R.s.subarray(0, R.T), k => (k === i ? 1 : 0)), r = Tc.rejeuAgent(Tc.prepRejeu(inst, R, i), B);
        let aire = 0; for (let t = 0; t < R.T; t++) aire += R.u[t * n + i];
        assert.equal(r.sumU, aire, `${g} ${pol} agent ${i}`);
        assert.equal(r.utiles, inst.taches.filter(x => x.a === i).reduce((s, x) => s + x.p, 0));
      }
    }
  }
});

test("Évaluateur de l'énumération exacte : identique bit à bit à efficacite() et equite() sur la trajectoire rejouée", () => {
  for (let g = 0; g < 25; g++) {
    const inst = aleatoire(8000 + g, 8, 1 + (g % 3), { H: 10, wReel: true });
    inst.agents = Tc.agentsDefaut(inst.n).map((a, i) => ({ ...a, u0: i }));
    for (const mode of Tc.MODES_EVT) {
      const Ev = Tc.evaluateur(inst, mode, 3);
      for (const spec of SPECS) {
        const R = Tc.ordonnancer(inst, spec, mode), e = Tc.efficacite(inst, R.C), q = Tc.equite(inst, R, { p: 3 });
        for (const k of Tc.EFFICACITE) assert.ok(Object.is(Ev.surC(R.C, k), e[k]), `${g} ${mode} ${spec.pol} ${k}`);
        for (const k of ["wfMax", "l2F", "fMax"]) assert.ok(Object.is(Ev.surC(R.C, k), q[k]), `${g} ${mode} ${k}`);
        for (const k of Tc.ETAT) assert.ok(Object.is(Ev.surEtat(R.C, k), q[k]), `${g} ${mode} ${spec.pol} ${k} : ${Ev.surEtat(R.C, k)} ≠ ${q[k]}`);
      }
    }
  }
});

test("Frontière de Pareto et prix de l'équité : un exemple à la main", () => {
  const pts = [{ x: 10, y: 5 }, { x: 12, y: 3 }, { x: 11, y: 6 }, { x: 15, y: 3 }, { x: 20, y: 1 }, { x: 10, y: 5 }];
  assert.deepEqual(Tc.frontiere(pts).map(q => [q.x, q.y]), [[10, 5], [12, 3], [20, 1]]);
  const P = Tc.prixEquite(pts);
  assert.equal(P.xmin, 10);
  assert.deepEqual(P.marches.map(m => [m.U, m.pof]), [[1, 2], [3, 1.2], [5, 1], [6, 1]]);
  assert.equal(Tc.prixEquite([{ x: 0, y: 1 }, { x: 3, y: 0 }]), null);       // meilleure efficacité nulle : PoF non défini
});

test("7. Option « exact » : sur 20 petites instances, aucun point de politique ne passe strictement sous la frontière exacte", () => {
  const paires = [["sumWF", "aireMax"], ["sumC", "frustMax"], ["lmax", "lp"], ["sumT", "wfMax"], ["sumWC", "ecartAire"], ["cmax", "fMax"]];
  let nbExact = 0;
  for (let g = 0; g < 20; g++) {
    const inst = aleatoire(9000 + g, 5 + (g % 5), 2 + (g % 3), { H: 6 + g % 7, wReel: g % 3 === 0 });
    const mode = Tc.MODES_EVT[g % 3], [kx, ky] = paires[g % paires.length], opts = { p: 3 };
    const X = Tc.exactComplet(inst, mode, kx, ky, opts);
    nbExact += X.nb;
    for (const P of Tc.politiquesTestees({ alpha: Tc.grilleDe(3, 7), beta: Tc.grilleDe(2, 5) })) {
      const v = Tc.evaluer(inst, P.spec, mode, opts), x = v[kx], y = v[ky];
      const tol = a => 1e-9 * Math.max(1, Math.abs(a));
      // la frontière exacte domine (au sens large) le point de la politique
      assert.ok(X.front.some(F => F.x <= x + tol(x) && F.y <= y + tol(y)), `${g} ${mode} ${P.id} (${x}, ${y}) sous la frontière`);
      // et l'ordonnancement de la politique figure dans l'énumération
      let vu = false; for (let k = 0; k < X.nb && !vu; k++) vu = Object.is(X.xs[k], x) && Object.is(X.ys[k], y);
      assert.ok(vu, `${g} ${mode} ${P.id} absent de l'énumération`);
    }
  }
  assert.ok(nbExact > 100);
});

test("Option « exact » : nombre d'ordonnancements (r = 0 : N!), refus au-delà de 9 tâches, notion de l'Équité jusqu'à 7", () => {
  const inst = aleatoire(1, 6, 2, { zero: true });
  assert.equal(Tc.exactComplet(inst, "age", "sumC", "aireMax").nb, 720);
  const X = Tc.exactComplet(inst, "age", "sumC", "notion", { notion: { val: "delai", notion: "ef1" } });
  assert.equal(X.nb, 720);
  assert.equal(Tc.exactRefus(aleatoire(2, 10, 2), "aireMax"), "trop");
  assert.equal(Tc.exactRefus(aleatoire(2, 8, 2), "notion"), "notion");
  assert.equal(Tc.exactRefus(aleatoire(2, 9, 2), "aireMax"), null);
  assert.throws(() => Tc.exactComplet(aleatoire(2, 10, 2), "age", "sumC", "aireMax"));
});
