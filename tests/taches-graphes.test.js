/* =============================================================================
   Graphiques de l'onglet Tâches (simulateur/assets/taches-graphes.js) : présentation seulement.
   Prix de l'équité (gain, surcoût, escalier, tuiles) sur un exemple écrit à la main, non-régression des calculs de la
   frontière et du PoF contre l'ancien moteur figé, cadrage de la vue Pareto, marqueurs de bord, regroupement des
   points quasi confondus, étiquettes sans chevauchement.   Lancer :  node --test tests/*.test.js
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Model = require("../simulateur/assets/model.js");
const T = require("../simulateur/assets/taches.js");
const G = require("../simulateur/assets/taches-graphes.js");

const proche = (a, b, msg, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), `${msg} : ${a} ≠ ${b}`);
/** L'ancien moteur (copie figée, avant les refontes), chargé tel quel dans un contexte à part */
function chargeAncien() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../simulateur/assets/model.js"), "utf8") + "\n;globalThis.Model = Model;", ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "reference/taches-c164128.js"), "utf8") + "\n;globalThis.Taches = Taches;", ctx);
  return ctx.Taches;
}

/* ---------- Prix de l'équité : exemple à la main ---------- */
// Quatre politiques, toutes sur la frontière (efficacité x, équité y, les deux à minimiser) :
//   A (100, 50) la plus efficace (référence, U_ref = 50) ; B (100,5 ; 40) ; C (104, 25) ; D (130, 20) la plus équitable.
// gain g = (50 − y) / 50 : 0, 20 %, 50 %, 60 % ; surcoût s = x / 100 − 1 : 0, 0,5 %, 4 %, 30 %.
const A = { id: "A", x: 100, y: 50 }, B = { id: "B", x: 100.5, y: 40 }, C = { id: "C", x: 104, y: 25 }, D = { id: "D", x: 130, y: 20 };

test("Prix de l'équité : coordonnées des points et escalier, exemple à 4 politiques", () => {
  const pts = [C, A, D, B], F = T.frontiere(pts);
  assert.deepEqual(F.map(q => q.id), ["A", "B", "C", "D"]);
  const V = G.vuePrix(F, pts);
  assert.equal(V.ref.id, "A"); assert.equal(V.relatif, true);
  const att = [["A", 0, 0], ["B", 0.2, 0.005], ["C", 0.5, 0.04], ["D", 0.6, 0.3]];
  assert.equal(V.pts.length, 4);
  V.pts.forEach((p, k) => { assert.equal(p.q.id, att[k][0]); proche(p.g, att[k][1], `g ${p.q.id}`); proche(p.s, att[k][2], `s ${p.q.id}`); });
  // escalier : un gain dans ]g_{i−1}, g_i] coûte s_i
  const E = [[0, 0], [0, 0.005], [0.2, 0.005], [0.2, 0.04], [0.5, 0.04], [0.5, 0.3], [0.6, 0.3]];
  assert.equal(V.escalier.length, E.length);
  V.escalier.forEach((v, k) => { proche(v.g, E[k][0], `escalier g ${k}`); proche(v.s, E[k][1], `escalier s ${k}`); });
  // le surcoût est exactement PoF − 1 de taches.js, au seuil d'équité de chaque point de la frontière
  const P = T.prixEquite(pts);
  for (const p of V.pts) proche(p.s, P.marches.find(m => m.U === p.q.y).pof - 1, `PoF ${p.q.id}`);
});

test("Prix de l'équité : les trois tuiles, exemple à 4 politiques", () => {
  const pts = [A, B, C, D], V = G.vuePrix(T.frontiere(pts), pts), { gratuit, coude, max } = V.tuiles;
  // gain gratuit : surcoût < 1 % → A (0 %) et B (0,5 %) ; le plus grand gain est celui de B, 20 %
  assert.equal(gratuit.q.id, "B"); proche(gratuit.g, 0.2, "gain gratuit"); proche(gratuit.s, 0.005, "surcoût du gain gratuit");
  // coude : axes ramenés à [0, 1] entre A (0, 0) et D (0,6 ; 0,3) ; distance à la diagonale |g/0,6 − s/0,3| / √2
  //   B : |1/3 − 1/60| / √2 = 0,2239 ; C : |5/6 − 2/15| / √2 = 0,7 / √2 = 0,4950 → C, surcoût 4 %
  assert.equal(coude.q.id, "C"); proche(coude.s, 0.04, "coût au coude"); proche(coude.d, 0.7 / Math.SQRT2, "distance au coude", 1e-12);
  // prix maximal : la politique la plus équitable, D, surcoût 30 % (gain 60 %)
  assert.equal(max.q.id, "D"); proche(max.s, 0.3, "prix maximal"); proche(max.g, 0.6, "gain maximal");
});

test("Prix de l'équité : points confondus, points dominés, cas limites", () => {
  // une politique dominée n'a pas de point ; une politique confondue avec B partage son point (et sa tuile)
  const E = { id: "E", x: 102, y: 45 }, B2 = { id: "B2", x: 100.5, y: 40 }, pts = [A, B, B2, C, D, E];
  const V = G.vuePrix(T.frontiere(pts), pts);
  assert.deepEqual(V.pts.map(p => p.memes.map(q => q.id).join("·")), ["A", "B·B2", "C", "D"]);
  assert.deepEqual(V.tuiles.gratuit.memes.map(q => q.id), ["B", "B2"]);
  // seuil strict : un surcoût de 1 % exactement n'est pas « gratuit »
  const Q = [{ id: "a", x: 100, y: 10 }, { id: "b", x: 101, y: 5 }];
  assert.equal(G.vuePrix(T.frontiere(Q), Q).tuiles.gratuit.q.id, "a");
  // deux points : pas de coude (aucun point intérieur) ; trois points alignés : pas de coude non plus
  assert.equal(G.vuePrix(T.frontiere(Q), Q).tuiles.coude, null);
  const Al = [{ id: "a", x: 100, y: 30 }, { id: "b", x: 110, y: 20 }, { id: "c", x: 120, y: 10 }];
  assert.equal(G.vuePrix(T.frontiere(Al), Al).tuiles.coude, null);
  // une seule politique : gain et surcoût nuls, toutes les tuiles sur elle (sauf le coude)
  const U1 = G.vuePrix([A]);
  assert.equal(U1.tuiles.max.q.id, "A"); assert.equal(U1.tuiles.max.s, 0); assert.equal(U1.tuiles.coude, null);
  // équité de référence ≤ 0 (critère « notion ») : gain absolu U_ref − U
  const N = [{ id: "a", x: 100, y: -5 }, { id: "b", x: 110, y: -8 }], VN = G.vuePrix(T.frontiere(N), N);
  assert.equal(VN.relatif, false); proche(VN.pts[1].g, 3, "gain absolu");
  // meilleure efficacité ≤ 0 : PoF non défini, comme taches.js
  const Z = [{ id: "a", x: 0, y: 5 }, { id: "b", x: 2, y: 1 }];
  assert.equal(G.vuePrix(T.frontiere(Z), Z), null); assert.equal(T.prixEquite(Z), null);
  assert.equal(G.vuePrix([]), null);
});

test("Non-régression : frontière et prix de l'équité identiques à l'ancien moteur (400 nuages de points)", () => {
  const Old = chargeAncien(), rnd = Model.mulberry(2024);
  for (let k = 0; k < 400; k++) {
    const n = 1 + Math.floor(rnd() * 40), ent = k % 2 === 0;
    const pts = Array.from({ length: n }, (_, i) => ({ id: "p" + i, x: ent ? 1 + Math.floor(rnd() * 12) : 0.5 + rnd() * 50, y: ent ? Math.floor(rnd() * 12) : rnd() * 80 }));
    if (k % 7 === 0) pts.push({ ...pts[0], id: "dup" });                // points confondus
    const F = T.frontiere(pts), Fo = Old.frontiere(pts);
    assert.deepEqual(F.map(q => q.id), JSON.parse(JSON.stringify(Fo.map(q => q.id))), `frontière ${k}`);   // (tableaux d'un autre contexte)
    const P = T.prixEquite(pts), Po = Old.prixEquite(pts);
    assert.deepEqual(JSON.parse(JSON.stringify(P)), JSON.parse(JSON.stringify(Po)), `PoF ${k}`);
    // la vue ne fait que relire ces calculs : surcoût = PoF − 1 aux seuils de la frontière
    const V = G.vuePrix(F, pts);
    if (!P) { assert.equal(V, null); continue; }
    for (const p of V.pts) proche(p.s, P.marches.find(m => G.egal(m.U, p.q.y)).pof - 1, `vue ${k}`);
  }
});

/* ---------- Cadrage de la vue Pareto ---------- */
test("Cadrage : bornes sur un exemple à la main, politiques hors cadre détectées", () => {
  // frontière (10, 50), (20, 30), (40, 20) ; courbes hybrides (12, 45), (25, 35), (30, 60)
  // boîte x ∈ [10, 40], y ∈ [20, 60] ; marge 10 % de l'étendue (30 et 40) de chaque côté
  const F = [{ x: 10, y: 50 }, { x: 20, y: 30 }, { x: 40, y: 20 }], H = [{ x: 12, y: 45 }, { x: 25, y: 35 }, { x: 30, y: 60 }];
  const c = G.cadrage(F, H);
  proche(c.x0, 7, "x0"); proche(c.x1, 43, "x1"); proche(c.y0, 16, "y0"); proche(c.y1, 64, "y1");
  assert.deepEqual(G.cadrage(F, H, 0.25), { x0: 2.5, x1: 47.5, y0: 10, y1: 70 });
  // LPT à droite, RR en haut à droite, FIFO dedans, un point au-dessus
  assert.deepEqual(G.horsCadre({ x: 90, y: 25 }, c), { dx: 1, dy: 0 });
  assert.deepEqual(G.horsCadre({ x: 50, y: 80 }, c), { dx: 1, dy: 1 });
  assert.deepEqual(G.horsCadre({ x: 15, y: 70 }, c), { dx: 0, dy: 1 });
  assert.equal(G.horsCadre({ x: 30, y: 50 }, c), null);
  assert.equal(G.horsCadre({ x: 43, y: 64 }, c), null, "sur le bord : dedans");
  assert.equal(G.texteBord("LPT", 1, 0), "LPT →"); assert.equal(G.texteBord("RR", 1, 1), "RR ↗"); assert.equal(G.texteBord("X", 0, 1), "↑ X");
  assert.equal(G.positionsBord(1, 0)[0], "w"); assert.equal(G.positionsBord(0, 1)[0], "s");
  // intervalle réduit à une valeur : marge de 10 % de |valeur| (1 en 0)
  assert.deepEqual(G.cadrage([{ x: 5, y: 0 }]), { x0: 4.5, x1: 5.5, y0: -0.1, y1: 0.1 });
  assert.equal(G.cadrage([]), null);
});

test("Cadrage : la frontière et les courbes sont dedans ; hors cadre seulement à droite ou au-dessus (300 nuages)", () => {
  const rnd = Model.mulberry(7);
  for (let k = 0; k < 300; k++) {
    const pts = Array.from({ length: 5 + Math.floor(rnd() * 30) }, (_, i) => ({ id: i, x: rnd() * 1000, y: rnd() * 500, h: i % 3 === 0 }));
    const F = T.frontiere(pts), H = pts.filter(q => q.h), c = G.cadrage(F, H);
    for (const q of [...F, ...H]) assert.equal(G.horsCadre(q, c), null);
    for (const q of pts) { const o = G.horsCadre(q, c); if (o) assert.ok(o.dx >= 0 && o.dy >= 0 && (o.dx || o.dy), `${k} : ${JSON.stringify(o)}`); }
  }
});

/* ---------- Points quasi confondus ---------- */
test("Regroupement : deux politiques à moins de quelques pixels → un seul point, une seule étiquette", () => {
  const M = [{ id: "EDF", px: 100, py: 100 }, { id: "HRRN", px: 103, py: 102 }, { id: "RR", px: 120, py: 100 }, { id: "FIFO", px: 100, py: 106.5 },
    { id: "SPT", px: 50, py: 50 }, { id: "WSPT", px: 50, py: 50 }];
  const Gr = G.regroupe(M, 6);
  assert.deepEqual(Gr.map(g => g.membres.map(m => m.id).join(" · ")), ["EDF · HRRN", "RR", "FIFO", "SPT · WSPT"]);
  assert.deepEqual([Gr[0].px, Gr[0].py], [100, 100], "le groupe garde la position de sa première marque");
  // seuil : 6 px compris, au-delà séparés
  assert.equal(G.regroupe([{ px: 0, py: 0 }, { px: 6, py: 0 }], 6).length, 1);
  assert.equal(G.regroupe([{ px: 0, py: 0 }, { px: 6.01, py: 0 }], 6).length, 2);
  // seuil par défaut, celui du graphique : 8 px
  assert.equal(G.regroupe([{ px: 0, py: 0 }, { px: 8, py: 0 }]).length, 1);
  assert.equal(G.regroupe([{ px: 0, py: 0 }, { px: 8.01, py: 0 }]).length, 2);
});

/* ---------- Étiquettes ---------- */
test("Étiquettes : jamais de chevauchement, dans le cadre, hors des marques ; masquées s'il n'y a pas de place", () => {
  const cadre = { x: 0, y: 0, w: 300, h: 200 };
  // deux points voisins : la première étiquette à droite, la seconde ailleurs
  const P = G.placeEtiquettes([{ ax: 100, ay: 100, w: 40, h: 14 }, { ax: 100, ay: 104, w: 40, h: 14 }], [], cadre);
  assert.equal(P[0].pos, "e"); assert.notEqual(P[1].pos, "e"); assert.deepEqual(G.chevauchements(P), []);
  // pas de place dans un cadre minuscule : masquée
  assert.equal(G.placeEtiquettes([{ ax: 5, ay: 5, w: 40, h: 14 }], [], { x: 0, y: 0, w: 20, h: 20 })[0], null);
  // un obstacle « doux » est évité si possible, traversé sinon ; un obstacle dur, jamais
  const doux = [{ x: 104, y: 90, w: 60, h: 20, doux: true }];
  assert.notEqual(G.placeEtiquettes([{ ax: 100, ay: 100, w: 40, h: 14 }], doux, cadre)[0].pos, "e");
  const partout = G.POSITIONS.map(pos => ({ ...G.boiteEtiquette(pos, { ax: 100, ay: 100, w: 40, h: 14 }), doux: true }));
  assert.ok(G.placeEtiquettes([{ ax: 100, ay: 100, w: 40, h: 14 }], partout, cadre)[0]);
  assert.equal(G.placeEtiquettes([{ ax: 100, ay: 100, w: 40, h: 14 }], partout.map(o => ({ ...o, doux: false })), cadre)[0], null);
  // faute de position libre, celle qui touche le moins d'obstacles doux (ici : la seule qui n'en touche qu'un)
  const presque = partout.flatMap(o => (o.pos === "s" ? [o] : [o, { ...o }]));
  assert.equal(G.placeEtiquettes([{ ax: 100, ay: 100, w: 40, h: 14 }], presque, cadre)[0].pos, "s");
  // nuages denses au hasard : aucune étiquette placée ne recouvre une autre, une marque ou le bord
  const rnd = Model.mulberry(11);
  for (let k = 0; k < 200; k++) {
    const E = Array.from({ length: 4 + Math.floor(rnd() * 30) }, () => ({ ax: rnd() * 300, ay: rnd() * 200, w: 20 + rnd() * 60, h: 14, r: 4 }));
    const marques = E.map(e => ({ x: e.ax - 4, y: e.ay - 4, w: 8, h: 8 }));
    const R = G.placeEtiquettes(E, marques, cadre);
    assert.deepEqual(G.chevauchements(R), [], `${k}`);
    for (const b of R) if (b) { assert.ok(G.dedans(b, cadre)); assert.ok(!marques.some(m => G.coupe(b, m)), `${k} : marque recouverte`); }
  }
});

test("Axes en écart relatif : point idéal et écart en %", () => {
  const L = [{ x: 200, y: 10 }, { x: 250, y: 8 }, { x: 400, y: 5 }];
  assert.deepEqual(G.ideal(L), { x: 200, y: 5 });
  proche(G.ecart(250, 200), 25, "écart"); proche(G.ecart(10, 5), 100, "écart y");
  assert.equal(G.ideal([{ x: 0, y: 3 }, { x: 2, y: 1 }]), null, "meilleure valeur nulle : écart relatif non défini");
  assert.equal(G.ideal([{ x: 3, y: -1 }]), null);
});
