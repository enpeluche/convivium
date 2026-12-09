/* =============================================================================
   Tests des politiques argmax u/σ et argmax u, et des départages χ par le besoin (plus petit ou plus grand x).
   Lancer :  node --test tests/
   Chaque cas est comparé à une simulation naïve écrite ici, en fractions exactes (BigInt), sur des réglages tirés
   au hasard avec beaucoup d'égalités. Les politiques et départages existants sont couverts, bit à bit, par
   relatif.test.js (comparaison au modèle figé de tests/reference).
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../simulateur/assets/model.js");

const id = n => Array.from({ length: n }, (_, i) => i);

/** Simulation naïve : u entiers, sans puissance ni apport ; w = poids de la règle, prio = ordre de priorité. */
function naive(agents, policy, chi, prio, T) {
  const n = agents.length, u = agents.map(a => BigInt(a.u0)), out = [];
  const w = i => BigInt(policy === "argmax_sigma" ? agents[i].sig : policy === "argmax_u" ? 1 : agents[i].lam);
  const rank = i => prio.indexOf(i);
  // x_i < x_k  ⇔  λ_i σ_k < λ_k σ_i
  const xcmp = (i, k) => Math.sign(agents[i].lam * agents[k].sig - agents[k].lam * agents[i].sig);
  for (let t = 0; t < T; t++) {
    let best = [];
    for (let i = 0; i < n; i++) {
      if (!best.length) { best = [i]; continue; }
      const b = best[0], c = u[i] * w(b) - u[b] * w(i);
      if (c > 0n) best = [i]; else if (c === 0n) best.push(i);
    }
    const sorted = best.slice().sort((i, k) => {
      if (chi === "xmin" && xcmp(i, k)) return xcmp(i, k);
      if (chi === "xmax" && xcmp(i, k)) return -xcmp(i, k);
      return rank(i) - rank(k);
    });
    const s = sorted[0];
    out.push(s);
    for (let i = 0; i < n; i++) {
      let v = u[i] + BigInt(agents[i].lam) - (i === s ? BigInt(agents[i].sig) : 0n);
      if (v < 0n) v = 0n;
      u[i] = v;
    }
  }
  return out;
}

function served(cfg, T) { const S = new Model.Sim(cfg); S.ensure(T); return Array.from({ length: T }, (_, t) => S.served(t)); }

/* Réglages au hasard : petits λ et σ, beaucoup d'agents identiques ou de même besoin, donc beaucoup d'égalités */
function randomCfgs(count, seed) {
  const rnd = Model.mulberry(seed), int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), L = [];
  for (let c = 0; c < count; c++) {
    const n = int(2, 8), agents = [];
    for (let i = 0; i < n; i++) {
      const k = int(1, 2), lam = int(1, 3) * k, sig = lam + int(1, 4) * k;   // k : même besoin, autres λ et σ
      agents.push({ u0: int(0, 3), lam, sig });
    }
    const prio = id(n); for (let i = n - 1; i > 0; i--) { const j = int(0, i); [prio[i], prio[j]] = [prio[j], prio[i]]; }
    L.push({ agents, prio });
  }
  return L;
}

for (const policy of ["argmax", "argmax_sigma", "argmax_u"]) {
  for (const chi of ["prio", "xmin", "xmax"]) {
    test(`${policy}, χ = ${chi} : mêmes agents servis que la simulation naïve (300 réglages, 400 instants)`, () => {
      for (const { agents, prio } of randomCfgs(300, 17)) {
        const cfg = { agents, policy, chi, prio, order: id(agents.length), seed: 1, boosts: [], powers: [] };
        assert.deepEqual(served(cfg, 400), naive(agents, policy, chi, prio, 400), JSON.stringify({ agents, policy, chi, prio }));
      }
    });
  }
}

test("argmax u/σ : à états égaux, le plus petit σ passe d'abord ; argmax u : le plus grand u, quel que soit λ", () => {
  const A = [{ u0: 6, lam: 1, sig: 3 }, { u0: 6, lam: 2, sig: 4 }];
  assert.equal(served({ agents: A, policy: "argmax_sigma", chi: "prio", prio: [1, 0] }, 1)[0], 0);   // 6/3 > 6/4
  assert.equal(served({ agents: A, policy: "argmax", chi: "prio", prio: [0, 1] }, 1)[0], 0);         // 6/1 > 6/2
  const B = [{ u0: 5, lam: 1, sig: 2 }, { u0: 4, lam: 3, sig: 4 }];
  assert.equal(served({ agents: B, policy: "argmax_u", chi: "prio", prio: [1, 0] }, 1)[0], 0);      // 5 > 4
  assert.equal(served({ agents: B, policy: "argmax", chi: "prio", prio: [0, 1] }, 1)[0], 0);        // 5/1 > 4/3
});

test("χ par le besoin : plus petit ou plus grand x parmi les ex æquo, puis l'ordre de priorité à besoin égal", () => {
  // tous à 0 : égalité générale à t = 0 ; besoins 1/4, 1/2, 1/4, 1/3
  const A = [{ u0: 0, lam: 1, sig: 4 }, { u0: 0, lam: 1, sig: 2 }, { u0: 0, lam: 2, sig: 8 }, { u0: 0, lam: 1, sig: 3 }];
  const first = (chi, prio) => served({ agents: A, policy: "argmax", chi, prio }, 1)[0];
  assert.equal(first("xmax", [0, 1, 2, 3]), 1);
  assert.equal(first("xmin", [0, 1, 2, 3]), 0);   // A et C à 1/4 : A d'abord dans l'ordre de priorité
  assert.equal(first("xmin", [2, 0, 1, 3]), 2);   // C d'abord
  const S = new Model.Sim({ agents: A, policy: "argmax", chi: "xmin", prio: id(4) }); S.ensure(1);
  assert.equal(S.ties(0), 4);
});

test("Valeurs inconnues : politique argmax (u/λ) et départage par priorité", () => {
  const S = new Model.Sim({ agents: [{ u0: 0, lam: 1, sig: 2 }], policy: "nimporte", chi: "quoi" });
  assert.equal(S.policy, "argmax"); assert.equal(S.chi, "prio");
});

test("Régime asymptotique : u/σ et u en famine sont signalés comme tels, et un régime périodique est trouvé en équilibre", () => {
  const fam = { agents: [{ u0: 0, lam: 2, sig: 3 }, { u0: 0, lam: 3, sig: 5 }], policy: "argmax_u", chi: "prio", prio: [0, 1], order: [0, 1], boosts: [], powers: [] };
  assert.equal(Model.asymptotic(fam).status, "famine");
  const eq = { agents: [{ u0: 0, lam: 1, sig: 2 }, { u0: 0, lam: 1, sig: 2 }], policy: "argmax_sigma", chi: "xmin", prio: [0, 1], order: [0, 1], boosts: [], powers: [] };
  const a = Model.asymptotic(eq);
  assert.equal(a.status, "ok"); assert.equal(a.tau, 2);
});
