/* =============================================================================
   Variante « ordonnancement de jobs » du modèle, pour les tests et les expériences (la page ne l'utilise pas).

   Chaque agent i a une liste de jobs { r : date de disponibilité, p : durée en nombre de services }, traités
   dans l'ordre des r. L'agent a un job en attente en t s'il a un job disponible (r ≤ t) et non terminé.
   À chaque instant, la politique sert un agent qui a un job en attente (personne s'il n'y en a aucun) :
     i servi :                    u_i(t+1) = max(0, u_i(t) + λ_i − σ_i), et son job courant avance d'une unité ;
     i en attente, non servi :    u_i(t+1) = u_i(t) + λ_i ;
     i sans job en attente :      u_i(t+1) = u_i(t)            (λ_i n'est ajouté que si un job attend).
   Un job de durée p qui reçoit son dernier service en t se termine en C = t + 1.

   Frustration relative : la même que Model.Sim (Model.relOptions, Model.relative), avec
     P_k(t+1) = β·P_k(t) + 1[s(t) = k]·σ_k/λ_k,   R_i = μ_i · max(0, A_{j≠i} P_j − P_i),   U = u + R ;
   « en attente » (comparaison_si_attente) veut dire ici : a un job en attente en t.

   Politiques (cfg.policy) :
     { kind: "ordre", ordre: [i, j, …] }  le premier agent de la liste qui a un job en attente (ordre de priorité fixe) ;
     { kind: "argmax" }                    argmax u_i/λ_i parmi les agents en attente (U_i/λ_i si rel.decision = "U") ;
     { kind: "spt" }                       le plus petit reste du job courant (SPT / SRPT) ;
     { kind: "rr" }                        tourniquet : le premier agent en attente après le dernier servi (A, B, C…) ;
     { kind: "score", score(sim, i, t) }   argmax d'un score quelconque (hybrides des expériences).
   Ex æquo : le plus petit indice (A, puis B, puis C…).
   ============================================================================= */
"use strict";

const Model = require("../simulateur/assets/model.js");

class JobSim {
  constructor(cfg) {
    const A = cfg.agents, n = this.n = A.length;
    this.lam = A.map(a => a.lam);
    this.sig = A.map(a => a.sig);
    this.jobs = A.map(a => (a.jobs || []).map(j => ({ r: j.r || 0, p: j.p })).sort((x, y) => x.r - y.r));
    this.policy = cfg.policy || { kind: "argmax" };
    this.rel = Model.relOptions(cfg.rel, n);
    this.useU = this.rel.on && this.rel.decision === "U";
    this.cur = new Int32Array(n);                                            // indice du job courant de chaque agent
    this.rem = Float64Array.from(this.jobs, J => (J.length ? J[0].p : 0));  // reste du job courant
    this.C = this.jobs.map(J => J.map(() => null));                         // dates de fin des jobs
    this.u = [Float64Array.from(A, a => a.u0 || 0)];
    this.P = [new Float64Array(n)];
    this.Rv = [new Float64Array(n)];
    this.served = [];
    this.t = 0;
  }

  pending(i, t) { const J = this.jobs[i], k = this.cur[i]; return k < J.length && J[k].r <= t; }
  done() { for (let i = 0; i < this.n; i++) if (this.cur[i] < this.jobs[i].length) return false; return true; }

  choose(t) {
    const n = this.n, P = this.policy, u = this.u[t], R = this.Rv[t];
    let best = -1;
    if (P.kind === "ordre") { for (const i of P.ordre) if (this.pending(i, t)) return i; return -1; }
    if (P.kind === "rr") {
      const last = this.served.length ? this.served[this.served.length - 1] : -1;
      for (let d = 1; d <= n; d++) { const i = (((last + d) % n) + n) % n; if (this.pending(i, t)) return i; }
      return -1;
    }
    for (let i = 0; i < n; i++) {
      if (!this.pending(i, t)) continue;
      if (best < 0) { best = i; continue; }
      const b = best;
      let better;
      if (P.kind === "spt") better = this.rem[i] < this.rem[b];
      else if (P.kind === "score") better = P.score(this, i, t) > P.score(this, b, t);
      else {                                                                  // argmax u/λ (ou U/λ), comparé sans division
        const vi = this.useU ? u[i] + R[i] : u[i], vb = this.useU ? u[b] + R[b] : u[b];
        better = vi * this.lam[b] - vb * this.lam[i] > 0;
      }
      if (better) best = i;
    }
    return best;
  }

  step() {
    const t = this.t, n = this.n, k = this.choose(t), u = this.u[t], nu = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (!this.pending(i, t)) nu[i] = u[i];
      else if (i === k) nu[i] = Math.max(0, u[i] + this.lam[i] - this.sig[i]);
      else nu[i] = u[i] + this.lam[i];
    }
    if (k >= 0 && --this.rem[k] === 0) {
      this.C[k][this.cur[k]] = t + 1;
      const c = ++this.cur[k];
      this.rem[k] = c < this.jobs[k].length ? this.jobs[k][c].p : 0;
    }
    this.u.push(nu); this.served.push(k);
    const P = new Float64Array(n), R = new Float64Array(n);
    if (this.rel.on) {
      const P0 = this.P[t], b = this.rel.beta;
      for (let i = 0; i < n; i++) P[i] = b * P0[i] + (i === k ? this.sig[i] / this.lam[i] : 0);
      const att = this.rel.comparaison_si_attente ? Array.from({ length: n }, (_, i) => this.pending(i, t + 1)) : null;
      Model.relative(P, this.rel.mu, this.rel.agregat, att, R);
    }
    this.P.push(P); this.Rv.push(R);
    this.t = t + 1;
  }

  /** Jusqu'à ce que tous les jobs soient terminés (ou t = limit) */
  run(limit = 1e6) { while (!this.done() && this.t < limit) this.step(); return this; }

  /** Mesure m = "u" (défaut), "R" ou "U" de l'agent i en t */
  val(t, i, m = "u") { return m === "R" ? this.Rv[t][i] : m === "U" ? this.u[t][i] + this.Rv[t][i] : this.u[t][i]; }
  /** Frustration maximale : max sur les agents et sur t = 0 … fin de la mesure m */
  maxVal(m = "u") { let M = -Infinity; for (let t = 0; t <= this.t; t++) for (let i = 0; i < this.n; i++) M = Math.max(M, this.val(t, i, m)); return M; }
  /** Moyenne sur les agents et sur t = 0 … fin de la mesure m */
  meanVal(m = "u") { let s = 0; for (let t = 0; t <= this.t; t++) for (let i = 0; i < this.n; i++) s += this.val(t, i, m); return s / ((this.t + 1) * this.n); }
  /** Somme des dates de fin Σ C_j (objectif classique), et nombre de jobs */
  sumC() { let s = 0; for (const L of this.C) for (const c of L) s += c; return s; }
  nJobs() { return this.C.reduce((s, L) => s + L.length, 0); }
}

module.exports = { JobSim };
