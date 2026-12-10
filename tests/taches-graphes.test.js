/* =============================================================================
   Graphiques de l'onglet Tâches (simulateur/assets/taches-graphes.js) : présentation seulement.
   Prix de l'équité (gain, surcoût, escalier) sur un exemple écrit à la main, non-régression des calculs de la
   frontière et du PoF contre l'ancien moteur figé, zoom et déplacement dans le prix de l'équité, cadrage de la vue
   Pareto, marqueurs de bord, regroupement des points quasi confondus, étiquettes sans chevauchement.   Lancer :  node --test tests/*.test.js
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

test("Prix de l'équité : points confondus, points dominés, cas limites", () => {
  // une politique dominée n'a pas de point ; une politique confondue avec B partage son point
  const E = { id: "E", x: 102, y: 45 }, B2 = { id: "B2", x: 100.5, y: 40 }, pts = [A, B, B2, C, D, E];
  const V = G.vuePrix(T.frontiere(pts), pts);
  assert.deepEqual(V.pts.map(p => p.memes.map(q => q.id).join("·")), ["A", "B·B2", "C", "D"]);
  // une seule politique : gain et surcoût nuls, un escalier réduit à son point
  const U1 = G.vuePrix([A]);
  assert.equal(U1.pts.length, 1); assert.equal(U1.pts[0].g, 0); assert.equal(U1.pts[0].s, 0); assert.deepEqual(U1.escalier, [{ g: 0, s: 0 }]);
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

/* ---------- Zoom et déplacement (prix de l'équité) ---------- */
test("Zoom et déplacement : le point visé reste en place, la vue reste dans le cadre", () => {
  const c = { x0: -2, x1: 62, y0: -4, y1: 32 };
  // zoom ×2 autour de (30, 10) : x ∈ [30 − 32/2, 30 + 32/2], y ∈ [10 − 14/2, 10 + 22/2]
  const z = G.zoomVue(c, c, 0.5, 30, 10);
  assert.deepEqual(z, { x0: 14, x1: 46, y0: 3, y1: 21 });
  assert.equal(G.vueComplete(z, c), false);
  // le point visé garde sa place relative dans la vue (ici 1/2 en x, 7/18 en y)
  proche((30 - z.x0) / (z.x1 - z.x0), 32 / 64, "position relative x"); proche((10 - z.y0) / (z.y1 - z.y0), 14 / 36, "position relative y");
  // dézoomer au-delà du cadre : le cadre exact (et vueComplete le reconnaît)
  const t = G.zoomVue(z, c, 10, 30, 10);
  assert.deepEqual(t, c); assert.equal(G.vueComplete(t, c), true);
  // zoom au bord : la vue est ramenée dans le cadre, sans changer d'étendue
  const b = G.zoomVue(c, c, 0.25, 62, 32);
  assert.deepEqual(b, { x0: 46, x1: 62, y0: 23, y1: 32 });
  // étendue minimale : on ne s'approche pas plus que min, toujours autour du point visé
  const m = G.zoomVue(c, c, 1e-6, 30, 10, { x: 4, y: 2 });
  proche(m.x1 - m.x0, 4, "étendue min x"); proche(m.y1 - m.y0, 2, "étendue min y");
  proche((30 - m.x0) / 4, 0.5, "point visé x"); proche((10 - m.y0) / 2, 14 / 36, "point visé y");
  // déplacement : borneVue garde l'étendue et arrête la vue au bord du cadre
  assert.deepEqual(G.borneVue({ x0: 50, x1: 70, y0: -10, y1: 0 }, c), { x0: 42, x1: 62, y0: -4, y1: 6 });
  assert.deepEqual(G.borneVue({ x0: 10, x1: 20, y0: 5, y1: 8 }, c), { x0: 10, x1: 20, y0: 5, y1: 8 });
  // une étendue plus grande que le cadre, ou plus petite que min, est ramenée dans [min, cadre]
  assert.deepEqual(G.borneVue({ x0: -50, x1: 100, y0: 0, y1: 1 }, c, { x: 1, y: 3 }), { x0: -2, x1: 62, y0: 0, y1: 3 });
  // min plus grand que le cadre : le cadre
  assert.deepEqual(G.borneVue({ x0: 0, x1: 1, y0: 0, y1: 1 }, c, { x: 100, y: 100 }), c);
  // invariants sur 500 suites aléatoires de zooms et de déplacements
  const rnd = Model.mulberry(77), min = { x: 0.5, y: 0.25 };
  let v = c;
  for (let k = 0; k < 500; k++) {
    if (rnd() < 0.6) v = G.zoomVue(v, c, Math.exp((rnd() - 0.6) * 2), c.x0 + rnd() * 64, c.y0 + rnd() * 36, min);
    else { const dx = (rnd() - 0.5) * 40, dy = (rnd() - 0.5) * 20; v = G.borneVue({ x0: v.x0 + dx, x1: v.x1 + dx, y0: v.y0 + dy, y1: v.y1 + dy }, c, min); }
    const eps = 1e-9;
    assert.ok(v.x0 >= c.x0 - eps && v.x1 <= c.x1 + eps && v.y0 >= c.y0 - eps && v.y1 <= c.y1 + eps, `dans le cadre ${k}`);
    assert.ok(v.x1 - v.x0 >= min.x - eps && v.y1 - v.y0 >= min.y - eps, `étendue ≥ min ${k}`);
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
