/* =============================================================================
   Onglet Équité : le graphe d'envie (graphe-envie.js), à partir des marges de la matrice d'envie affichée.
   1. Sur un exemple à 3 agents écrit à la main, les arêtes sont exactement les marges négatives (calcul, puis page :
      les arêtes affichées sont les cases positives de la matrice, à chaque instant).
   2. Le cycle A → B → C → A est détecté (le plus court, ses arêtes surlignées) et affiché sous le titre.
   3. Aucune arête quand toutes les marges sont ≥ 0.
   4. Les positions des nœuds ne changent pas d'un instant à l'autre.
   Et : cas de justesse, plus de MAX_N agents, graphe masqué avec la matrice, à côté de la matrice et de la même hauteur
   (dessous quand la place manque), instant de la frise et du curseur.
   Lancer :  node --test tests/*.test.js   (tests de page : Playwright, s'il est installé ; sinon sautés, et ils le disent)
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const GE = require("../simulateur/assets/graphe-envie.js");
const CE = require("../simulateur/assets/couleurs-equite.js");
const E = require("../simulateur/assets/equite.js");
const Model = require("../simulateur/assets/model.js");

const viol = m => E.violee("ef", m);
/** Marges à partir d'une matrice d'envie M (comme la page : marge de i envers j = −M[i][j], diagonale sans valeur) */
const marges = M => M.map((L, i) => L.map((v, j) => (i === j ? NaN : -v)));
const cles = A => A.map(a => `${a.i}>${a.j}`).sort();
const svgDe = (A, n = 3, sur = new Set()) => GE.svg({ n, W: 300, H: 280, A, sur, theme: "clair", noms: ["A", "B", "C", "D", "E", "F", "G", "H", "I"].slice(0, n),
  couleurs: Array(n).fill("red"), titres: Array(n).fill("x"), libelle: a => `${a.i}>${a.j}` });
const aretesSvg = s => [...s.matchAll(/<g class="arete ([a-z ]+)" data-i="(\d+)" data-j="(\d+)" data-m="([^"]+)">/g)]
  .map(([, c, i, j, m]) => ({ c, i: +i, j: +j, m: +m }));

/* ---------------------------------------------------------------------------------------------------------------
   Calcul (graphe-envie.js seul)
   --------------------------------------------------------------------------------------------------------------- */
test("1. Exemple à 3 agents écrit à la main : les arêtes sont exactement les marges négatives", () => {
  // case (i, j) : l'envie de i envers j (la matrice affichée) ; marge = −case
  const M = [[NaN, 2.5, -1],
             [-3, NaN, 0.25],
             [-4, 1e-12, NaN]];          // 1e-12 : un arrondi, pas une violation (Equite.EPS)
  const A = GE.aretes(marges(M), viol);
  assert.deepEqual(cles(A), ["0>1", "1>2"]);
  for (const a of A) { assert.equal(a.type, "viol"); assert.equal(a.m, -M[a.i][a.j]); }
  // toutes les paires, une à une : arête ⇔ marge négative (au-delà de l'arrondi)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j)
    assert.equal(A.some(a => a.i === i && a.j === j), -M[i][j] < -E.EPS, `${i} → ${j}`);
  // l'image : les mêmes arêtes, et rien d'autre
  const S = aretesSvg(svgDe(A));
  assert.deepEqual(S.map(a => `${a.i}>${a.j}`).sort(), ["0>1", "1>2"]);
  assert.deepEqual(S.map(a => a.m).sort((x, y) => x - y), [-2.5, -0.25]);
  // sans cycle ; résumé : 2 envieux, B et C enviés une fois chacun
  const c = GE.cycles(3, A);
  assert.equal(c.plusCourt, null); assert.equal(c.sur.size, 0);
  assert.deepEqual(GE.resume(3, A, c), { envieux: 2, degre: 1, plusEnvies: [1, 2], cycle: false });
});

test("1. Exemple à 3 agents écrit à la main, depuis les paniers : arêtes = cases positives de Equite.matricePaires", () => {
  // trois agents identiques servis C, B, A, C, B, A… (u0 : 2, 1, 0) ; à t = 1 : C a un service, A et B aucun
  const cfg = { agents: [{ u0: 0, lam: 1, sig: 3 }, { u0: 1, lam: 1, sig: 3 }, { u0: 2, lam: 1, sig: 3 }], policy: "argmax", order: [0, 1, 2],
    chi: "prio", prio: [0, 1, 2], seed: 1, boosts: [], powers: [] };
  const tr = E.trajectoire(new Model.Sim(cfg), 12), w = E.droits("egaux", cfg.agents), pre = E.prefixe(tr, "comptage", w, true);
  const attendu = { 1: ["0>2", "1>2"], 2: ["0>1", "0>2"], 3: [], 4: ["0>2", "1>2"] };
  for (const [t, L] of Object.entries(attendu)) {
    const M = E.matricePaires("ef", E.valeursEnT(pre, +t), w, 3), A = GE.aretes(marges(M), viol);
    assert.deepEqual(cles(A), L, `t = ${t}`);
    for (const a of A) assert.equal(a.m, -1, `t = ${t} : un service d'écart`);
  }
});

test("2. Cycle A → B → C → A : détecté, le plus court, ses arêtes surlignées", () => {
  const M = [[NaN, 3, -2],
             [-1, NaN, 0.5],
             [6, -4, NaN]];
  const A = GE.aretes(marges(M), viol), c = GE.cycles(3, A);
  assert.deepEqual(cles(A), ["0>1", "1>2", "2>0"]);
  assert.deepEqual(c.plusCourt, [0, 1, 2, 0]);
  assert.deepEqual([...c.sur].sort(), ["0>1", "1>2", "2>0"]);
  assert.equal(GE.resume(3, A, c).cycle, true);
  const s = svgDe(A, 3, c.sur), S = aretesSvg(s);
  assert.equal(S.length, 3);
  assert.ok(S.every(a => a.c === "viol cycle"), "les trois arêtes du cycle sont surlignées");
  assert.equal((s.match(/class="halo"/g) || []).length, 3);
  // le plus court : un cycle de longueur 2 l'emporte sur un de longueur 4 ; les arêtes hors cycle ne sont pas surlignées
  const N = [[NaN, 1, NaN, NaN, NaN], [NaN, NaN, 1, NaN, NaN], [NaN, NaN, NaN, 1, 1], [1, NaN, NaN, NaN, NaN], [NaN, NaN, 1, NaN, NaN]]
    .map(L => L.map(v => (Number.isNaN(v) ? -1 : v)));     // A→B→C→D→A et C→E→C ; ailleurs : pas d'envie
  for (let i = 0; i < 5; i++) N[i][i] = NaN;
  const A2 = GE.aretes(marges(N), viol), c2 = GE.cycles(5, A2);
  assert.deepEqual(c2.plusCourt, [2, 4, 2]);
  assert.deepEqual([...c2.sur].sort(), ["0>1", "1>2", "2>3", "2>4", "3>0", "4>2"]);
  N[3][0] = -1;                                             // D n'envie plus A : seul reste C → E → C
  const c3 = GE.cycles(5, GE.aretes(marges(N), viol));
  assert.deepEqual([...c3.sur].sort(), ["2>4", "4>2"]);
});

test("3. Aucune arête quand toutes les marges sont ≥ 0 ; cas de justesse (0 ≤ marge < 1) en pointillés, sur demande", () => {
  const M = [[NaN, 0, -0.5],
             [-1, NaN, -7],
             [-3, -0.999, NaN]];         // marges : 0, 0,5, 1, 7, 3, 0,999
  const A = GE.aretes(marges(M), viol);
  assert.equal(A.length, 0);
  assert.equal(GE.cycles(3, A).plusCourt, null);
  assert.deepEqual(GE.resume(3, A, GE.cycles(3, A)), { envieux: 0, degre: 0, plusEnvies: [], cycle: false });
  assert.equal(aretesSvg(svgDe(A)).length, 0);
  // justesse : les marges de 0 (compris) à 1 (exclu), en pointillés fins ; elles ne comptent ni comme envie ni pour les cycles
  const J = GE.aretes(marges(M), viol, true);
  assert.deepEqual(cles(J), ["0>1", "0>2", "2>1"]);
  assert.ok(J.every(a => a.type === "justesse"));
  const s = svgDe(J);
  assert.equal((s.match(/stroke-dasharray="3 3"/g) || []).length, 3);
  assert.ok(aretesSvg(s).every(a => a.c === "justesse"));
  assert.equal(GE.resume(3, J, GE.cycles(3, J)).envieux, 0);
});

test("4. Positions des nœuds : fixes (cercle, le premier en haut), elles ne dépendent que du nombre d'agents et du cadre", () => {
  for (let n = 1; n <= GE.MAX_N; n++) {
    const P = GE.positions(n, 300, 280);
    assert.equal(P.length, n);
    assert.deepEqual(P, GE.positions(n, 300, 280));
    const R = Math.hypot(P[0][0] - 150, P[0][1] - 140);
    for (const [x, y] of P) {
      assert.ok(Math.abs(Math.hypot(x - 150, y - 140) - R) < 1e-9, "sur un cercle");
      assert.ok(x >= 11 && x <= 289 && y >= 11 && y <= 269, "dans le cadre");
    }
    if (n > 1) assert.ok(Math.abs(P[0][0] - 150) < 1e-9 && P[0][1] < 140, "le premier en haut");
  }
  // l'image place chaque agent à sa position, quelles que soient les arêtes
  const pos = s => [...s.matchAll(/class="noeud" data-agent="(\d+)" data-x="([^"]+)" data-y="([^"]+)"/g)].map(m => [+m[2], +m[3]]);
  const a = pos(svgDe([], 3)), b = pos(svgDe(GE.aretes(marges([[NaN, 5, 5], [5, NaN, 5], [5, 5, NaN]]), viol), 3));
  assert.deepEqual(a, b);
  assert.deepEqual(a, GE.positions(3, 300, 280).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
});

test("Épaisseur (racine de |marge|, bornée) et couleur (échelle commune, variante trait)", () => {
  assert.equal(GE.epaisseur(-10, 10), GE.EP.max);
  assert.equal(GE.epaisseur(-2.5, 10), GE.EP.min + (GE.EP.max - GE.EP.min) * 0.5);
  assert.ok(GE.epaisseur(-1e-6, 10) >= GE.EP.min);
  // couleur d'une arête : celle de l'échelle commune pour sa marge (mêmes seuils que les fonds)
  const T = CE.TRAITS.clair, rgb = c => `rgb(${c.join(", ")})`;
  assert.equal(CE.marge(-3, "clair", "trait"), rgb(T.rouge));
  assert.equal(CE.marge(0.5, "clair", "trait"), rgb(T.orange));
  assert.equal(CE.marge(9, "clair", "trait"), rgb(T.vert));
  assert.equal(CE.marge(-3), rgb(CE.TEINTES.clair.rouge), "le fond ne change pas");
  const s = svgDe(GE.aretes(marges([[NaN, 3, -2], [-1, NaN, 0.5], [6, -4, NaN]]), viol));
  for (const [, m, col] of s.matchAll(/data-m="([^"]+)">.*?stroke="([^"]+)"/g)) assert.equal(col, CE.marge(+m, "clair", "trait"));
  // contraste d'au moins 3:1 pour un trait, sur le panneau de chaque thème
  const lum = c => { const l = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((u, v) => v - u); return (x + 0.05) / (y + 0.05); };
  for (const [theme, fond] of [["clair", [255, 255, 255]], ["sombre", [0x1d, 0x17, 0x24]]])
    for (let m = -3; m <= 1; m += 0.05) assert.ok(contraste(CE.marge(m, theme, "trait").match(/\d+/g).map(Number), fond) >= 3, `${theme}, ${m.toFixed(2)}`);
});

/* ---------------------------------------------------------------------------------------------------------------
   Dans la page
   --------------------------------------------------------------------------------------------------------------- */
let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");
const skip = pw ? false : "Playwright n'est pas installé";

async function ouvrir(b, scenario, width = 1600) {
  const p = await b.newPage({ viewport: { width, height: 1000 } }), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(PAGE + "?scenario=" + scenario + "&lang=fr"); await p.waitForTimeout(400);
  await p.click("#tab-eq"); await p.waitForTimeout(200);
  return { p, errs };
}
/** Valuation, échelle, notion, envie brute, cas de justesse, instant (lecture arrêtée) */
async function regler(p, { val = "comptage", ech = "prefixe", t, notion = "ef", brute = false, justesse = false }) {
  await p.evaluate(c => {
    if (playing) document.getElementById("play").click();
    const s = document.getElementById("eqval"); s.value = c.val; s.dispatchEvent(new Event("change"));
    const e = document.getElementById("eqech"); e.value = c.ech; e.dispatchEvent(new Event("change"));
    const k = document.getElementById("eqnotion"); k.value = c.notion; k.dispatchEvent(new Event("change"));
    const b = document.getElementById("eqbrute"); if (b.checked !== c.brute) b.click();
    const j = document.getElementById("eqjust"); if (j.checked !== c.justesse) j.click();
    jump(c.t);
  }, { val, ech, t, notion, brute, justesse });
  await p.waitForTimeout(300);
}
/** Le graphe affiché : arêtes (data-*), nœuds (position), ligne du cycle, résumé, instant */
const lire = p => p.evaluate(() => {
  const R = e => e.getBoundingClientRect();
  return {
    aretes: [...document.querySelectorAll("#eqgbox .arete")].map(e => ({ i: +e.dataset.i, j: +e.dataset.j, m: +e.dataset.m, c: e.getAttribute("class"),
      col: e.querySelector("path").getAttribute("stroke"), pointilles: e.querySelector("path").hasAttribute("stroke-dasharray") })),
    noeuds: [...document.querySelectorAll("#eqgbox .noeud")].map(e => { const r = R(e.querySelector("rect")); return [+e.dataset.agent, r.left, r.top]; }),
    halos: document.querySelectorAll("#eqgbox .halo").length,
    cycle: document.getElementById("eqgcycle").textContent, resume: document.getElementById("eqgres").textContent,
    tv: document.getElementById("eqgtv").textContent, curseur: +document.getElementById("eqgt").value, G: EqUI.graphe,
  };
});

test("1. Page : les arêtes affichées sont exactement les cases positives de la matrice affichée, à chaque instant", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    // trois agents, servis C, B, A, C… : t = 1, A et B envient C ; t = 2, A envie B et C
    let { p, errs } = await ouvrir(b, "trois");
    for (const [t, L] of [[1, ["0>2", "1>2"]], [2, ["0>1", "0>2"]], [4, ["0>2", "1>2"]]]) {
      await regler(p, { t });
      const g = await lire(p);
      assert.deepEqual(g.aretes.map(a => `${a.i}>${a.j}`).sort(), L, `t = ${t}`);
      assert.ok(g.aretes.every(a => a.m === -1 && a.c === "arete viol"));
      // les cases de la matrice affichée : positives (1 service d'envie) exactement là où il y a une arête
      const cases = await p.evaluate(() => [...document.querySelectorAll("#eqmat tbody tr")].map(r => [...r.querySelectorAll("td")].map(td => td.textContent)));
      const nombre = s => Number(s.replace("−", "-").replace(",", "."));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) assert.equal(nombre(cases[i][j]) > 0, L.includes(`${i}>${j}`), `t = ${t}, ${i} → ${j} : ${cases[i][j]}`);
    }
    assert.deepEqual(errs, []);
    await p.close();
    // famine, aversion aux pertes, WEF1 (droits, retrait du bien) : à chaque instant, arêtes = marges négatives de la matrice
    // recalculée à part depuis les calculs de l'onglet, valeur exacte ; couleur : l'échelle commune (trait)
    ({ p, errs } = await ouvrir(b, "fam5"));
    for (const [notion, brute, ech] of [["wef1", false, "prefixe"], ["ef1", false, "fenetre"], ["efx", false, "prefixe"], ["wef1", true, "prefixe"]]) {
      await regler(p, { val: "pertes", ech, t: 1, notion, brute });
      const R = await p.evaluate(async L => {
        const image = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const out = [];
        for (const t of L) {
          jump(t); await image();
          const C = EqUI.calc, st = EqUI.state, n = C.traj.n, fen = st.echelle === "fenetre";
          const V = fen ? Equite.instant(C.traj, C.v, C.w, Math.max(0, t - C.win), t) : Equite.valeursEnT(C.pre, t);
          const M = Equite.matricePaires(st.brute ? null : st.notion, V, C.w, n), attendu = [];
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && Equite.violee("ef", -M[i][j])) attendu.push(`${i}>${j}:${-M[i][j]}`);
          const vu = [...document.querySelectorAll("#eqgbox .arete")].map(e => `${e.dataset.i}>${e.dataset.j}:${e.dataset.m}`);
          const cols = [...document.querySelectorAll("#eqgbox .arete")].every(e => e.querySelector("path").getAttribute("stroke") === CouleursEquite.marge(+e.dataset.m, CouleursEquite.theme(), "trait"));
          out.push({ t, attendu: attendu.sort(), vu: vu.sort(), cols, gt: EqUI.graphe && EqUI.graphe.t });
        }
        return out;
      }, [5, 28, 30, 33, 37, 45, 53, 64, 90, 120]);
      let nb = 0;
      for (const r of R) {
        assert.deepEqual(r.vu, r.attendu, `${notion}${brute ? " brute" : ""}, ${ech}, t = ${r.t}`);
        assert.ok(r.cols, `couleurs, t = ${r.t}`);
        assert.equal(r.gt, r.t);
        nb += r.vu.length;
      }
      assert.ok(nb > 20, `${notion} : ${nb} arêtes vérifiées`);
    }
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("2. Page : le cycle A → B → C → A est détecté, surligné et écrit sous le titre", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvrir(b, "trois");
    await regler(p, { t: 5 });
    // la matrice de l'exemple écrit à la main, à la place de celle du calcul (la page n'en recalcule rien)
    await p.evaluate(() => {
      window.__mp = Equite.matricePaires;
      Equite.matricePaires = () => [[NaN, 3, -2], [-1, NaN, 0.5], [6, -4, NaN]];
      jump(6);
    });
    await p.waitForTimeout(300);
    const g = await lire(p);
    assert.deepEqual(g.aretes.map(a => `${a.i}>${a.j}`).sort(), ["0>1", "1>2", "2>0"]);
    assert.ok(g.aretes.every(a => a.c === "arete viol cycle"), "arêtes du cycle surlignées");
    assert.equal(g.halos, 3);
    assert.equal(g.cycle, "cycle : A → B → C → A");
    assert.match(g.resume, /^3 envieux sur 3 · plus envié : A, B, C \(par 1\) · cycle$/);
    assert.deepEqual(g.G.cycle, [0, 1, 2, 0]);
    // la ligne du cycle est réservée : le graphe ne bouge pas quand le cycle disparaît
    const haut = await p.evaluate(() => document.getElementById("eqgbox").getBoundingClientRect().top);
    await p.evaluate(() => { Equite.matricePaires = window.__mp; jump(7); });
    await p.waitForTimeout(300);
    const g2 = await lire(p);
    assert.equal(g2.cycle, "");
    assert.match(g2.resume, /sans cycle$/);
    assert.equal(await p.evaluate(() => document.getElementById("eqgbox").getBoundingClientRect().top), haut);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("3. Page : aucune arête quand toutes les marges sont ≥ 0 ; les cas de justesse sur demande", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvrir(b, "trois");
    await regler(p, { t: 3 });                                  // un service chacun
    let g = await lire(p);
    assert.equal(g.aretes.length, 0);
    assert.equal(g.cycle, "");
    assert.equal(g.resume, "aucun agent envieux");
    // cas de justesse : marge 0 entre tous, en pointillés fins, couleur de la justesse
    await regler(p, { t: 3, justesse: true });
    g = await lire(p);
    assert.equal(g.aretes.length, 6);
    assert.ok(g.aretes.every(a => a.c === "arete justesse" && a.pointilles && a.m === 0));
    assert.equal(g.resume, "aucun agent envieux");
    // à t = 4 : deux violations, en trait plein, et les justesses (marge 0) entre A et B
    await regler(p, { t: 4, justesse: true });
    g = await lire(p);
    assert.deepEqual(g.aretes.filter(a => !a.pointilles).map(a => `${a.i}>${a.j}`).sort(), ["0>2", "1>2"]);
    assert.deepEqual(g.aretes.filter(a => a.pointilles).map(a => `${a.i}>${a.j}`).sort(), ["0>1", "1>0"]);
    await regler(p, { t: 4, justesse: false });
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("4. Page : les positions des nœuds ne changent pas d'un instant à l'autre (ni avec les réglages d'affichage)", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvrir(b, "fam5");
    await regler(p, { val: "pertes", notion: "wef1", t: 1 });
    const ref = (await lire(p)).noeuds;
    assert.equal(ref.length, 5);
    for (const [t, justesse, brute] of [[28, false, false], [45, false, false], [64, true, false], [120, false, true], [300, true, true], [2, false, false]]) {
      await regler(p, { val: "pertes", notion: "wef1", t, justesse, brute });
      const g = await lire(p);
      assert.equal(g.G.t, t);
      assert.deepEqual(g.noeuds, ref, `t = ${t}`);
    }
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("Page : l'instant est celui de la frise et de la matrice (clic sur la frise, curseur du graphe)", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvrir(b, "fam5");
    await regler(p, { val: "pertes", notion: "wef1", t: 60 });
    // clic sur la frise, au milieu de la ligne de A, aux trois quarts de la fenêtre
    const cv = await p.$("#c-eqfrise"), r = await cv.boundingBox(), F = await p.evaluate(() => EqUI.frise);
    await p.mouse.move(r.x + r.width * 0.6, r.y + F.T0 + F.rh / 2);
    await p.mouse.click(r.x + r.width * 0.6, r.y + F.T0 + F.rh / 2);
    await p.waitForTimeout(300);
    let g = await lire(p);
    const t = await p.evaluate(() => Math.floor(tc));
    assert.ok(t > 0 && t < 60, `t = ${t}`);
    assert.equal(g.G.t, t); assert.equal((await p.evaluate(() => EqUI.frise.t)), t);
    assert.equal(g.tv, `t = ${t}`); assert.equal(g.curseur, t);
    // le curseur déplace l'instant de toute la page
    await p.evaluate(() => { const c = document.getElementById("eqgt"); c.value = 33; c.dispatchEvent(new Event("input")); });
    await p.waitForTimeout(300);
    g = await lire(p);
    assert.equal(await p.evaluate(() => Math.floor(tc)), 33);
    assert.equal(g.G.t, 33); assert.equal(await p.evaluate(() => EqUI.frise.t), 33);
    assert.equal(g.tv, "t = 33");
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("Page : à côté de la matrice et de la même hauteur ; dessous quand la place manque ; masqué avec la matrice ; trop d'agents", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const [W, val, sous] of [[1600, "comptage", false], [1600, "pertes", false], [1100, "comptage", true], [700, "comptage", true]]) {
      const { p, errs } = await ouvrir(b, "fam5", W);
      await regler(p, { val, notion: "wef1", t: 64 });
      const G = await p.evaluate(() => {
        const R = s => document.querySelector(s).getBoundingClientRect();
        const m = R("#eqmat"), g = R(".eqgraphe"), box = R("#eqgbox"), cy = R("#eqgcycle");
        return { sous: document.getElementById("eqfm").classList.contains("eqgsous"), m: [m.left, m.top, m.right, m.bottom],
          g: [g.left, g.top, g.right, g.bottom], box: [box.left, box.top, box.right, box.bottom], cy: [cy.top, cy.bottom],
          titres: [R(".eqmhead").bottom, R(".eqghead").bottom], ech: R(".eqscale").top };
      });
      const qui = `${W} px, ${val}`;
      assert.equal(G.sous, sous, qui);
      if (!sous) {
        assert.ok(G.g[0] >= G.m[2] + 10, `${qui} : à droite de la matrice`);
        assert.ok(Math.abs(G.cy[0] - G.m[1]) <= 1, `${qui} : même haut que la matrice (la ligne du cycle, puis le graphe)`);
        assert.ok(Math.abs(G.box[3] - G.m[3]) <= 1, `${qui} : même bas que la matrice (${G.box[3]} / ${G.m[3]})`);
        assert.ok(Math.abs(G.titres[0] - G.titres[1]) <= 1, `${qui} : titres alignés`);
      } else {
        assert.ok(G.g[1] >= G.m[3] + 10, `${qui} : sous la matrice`);
        assert.ok(Math.abs((G.box[3] - G.cy[0]) - (G.m[3] - G.m[1])) <= 1, `${qui} : même hauteur que la matrice`);
      }
      assert.deepEqual(errs, []);
      await p.close();
    }
    const { p, errs } = await ouvrir(b, "fam5", 1600);
    // notion sans comparaison par paires : masqué avec la matrice ; sa place reste, la frise ne bouge pas
    await regler(p, { notion: "ef1", t: 64 });
    const largeur = () => p.evaluate(() => document.getElementById("c-eqfrise").getBoundingClientRect().width);
    const w0 = await largeur();
    await regler(p, { notion: "wprop", t: 64 });
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".eqgraphe")).visibility), "hidden");
    assert.equal(await p.evaluate(() => EqUI.graphe), null);
    assert.equal(await largeur(), w0);
    // « envie brute » : le graphe revient, sur l'envie brute
    await regler(p, { notion: "wprop", brute: true, t: 64 });
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".eqgraphe")).visibility), "visible");
    assert.equal(await p.evaluate(() => document.getElementById("eqgtitle").textContent), "Graphe d'envie brute");
    assert.ok((await lire(p)).aretes.length > 0);
    // au-delà de MAX_N agents (8 ; ici abaissé à 4) : graphe masqué, et la mention
    await p.evaluate(() => { GrapheEnvie.MAX_N = 4; jump(65); });
    await p.waitForTimeout(300);
    const t = await p.evaluate(() => ({ vide: !document.getElementById("eqgvide").hidden, txt: document.getElementById("eqgvide").textContent,
      box: document.getElementById("eqgbox").hidden, res: document.getElementById("eqgres").hidden }));
    assert.deepEqual(t, { vide: true, txt: "trop d'agents : voir la matrice", box: true, res: true });
    assert.equal(GE.MAX_N, 8);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
