/* =============================================================================
   Onglet Équité : format unique des nombres, et stabilité horizontale de la mise en page.
   Lancer :  node --test tests/*.test.js
   Le test de stabilité ouvre la page dans Chromium avec Playwright, s'il est installé (ce n'est pas une dépendance
   du projet : sans lui, ce test est sauté et le dit).
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const E = require("../simulateur/assets/equite.js");

/* ---------------------------------------------------------------------------------------------------------------
   1. Format : |v| < 10 → 2 décimales ; < 100 → 1 ; < 1000 → 0 ; au-delà, entier sans séparateur.
      La tranche se choisit après l'arrondi ; signe moins U+2212 ; virgule en français, point en anglais.
   --------------------------------------------------------------------------------------------------------------- */
test("1. Format des nombres : les cas demandés, en français et en anglais", () => {
  const cas = [
    [0, "0,00", "0.00"],
    [0.3249, "0,32", "0.32"],
    // 3,245 : arrondi de l'écriture décimale, la moitié vers le haut → 3,25 (toFixed donnerait aussi 3.25 ici, mais
    // 1,005 → 1,00 et 2,675 → 2,67, car il arrondit la valeur binaire ; on écrit 1,01 et 2,68, comme à la main)
    [3.245, "3,25", "3.25"], [1.005, "1,01", "1.01"], [2.675, "2,68", "2.68"],
    [-2.667, "−2,67", "−2.67"],
    [9.996, "10,0", "10.0"],                     // l'arrondi fait changer de tranche
    [15.06, "15,1", "15.1"],
    [99.96, "100", "100"],
    [391.4, "391", "391"],
    [3792.3, "3792", "3792"],                   // pas de séparateur de milliers
    [-0.004, "−0,00", "−0.00"],                 // choix : le signe reste (une marge négative est une violation)
    [-1e-12, "0,00", "0.00"],                   // bruit de calcul : un 0 exact
    [10, "10,0", "10.0"], [100, "100", "100"], [999.5, "1000", "1000"], [123456789.6, "123456790", "123456790"],
    [-Infinity, "−∞", "−∞"], [Infinity, "∞", "∞"], [NaN, "—", "—"],
  ];
  for (const [v, fr, en] of cas) {
    assert.equal(E.format(v, "fr"), fr, `fr ${v}`);
    assert.equal(E.format(v, "en"), en, `en ${v}`);
  }
});

test("2. Format : au plus 5 caractères sous 1000, quel que soit le nombre (largeur réservée suffisante)", () => {
  let x = 0.000123;
  for (let k = 0; k < 4000; k++, x *= 1.0031) {
    for (const v of [x, -x]) {
      const s = E.format(v, "fr");
      if (Math.abs(v) < 999.5) assert.ok(s.length <= 5, `${v} → ${s}`);
      assert.match(s, /^−?\d+(,\d+)?$/);
    }
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   3. Stabilité : rien ne bouge horizontalement quand l'instant t ou la politique change (onglet large et étroit).
      On mesure la position et la largeur des cartes, des colonnes de la synthèse, de la matrice, des indicateurs,
      de l'encart des aires, des tracés et de la légende de la frise.
   --------------------------------------------------------------------------------------------------------------- */
let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }

const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");
const MESURES = [".equite > .card", ".eqset > .eqopt", "#eqsyn thead tr:last-child > *", "#eqsyn tbody tr:first-child > *",
  "#eqmat tbody tr:first-child > *", "#eqind tbody tr:first-child > *", "#eqidtab tr:last-child > *",
  "#c-eqfrise", ".eqscale", "#c-eqcourbe", "#c-eqmoy", "#eqwtab tr:first-child > *"];

async function mesure(p) {
  return p.evaluate(sel => sel.map(s => [s, [...document.querySelectorAll(s)].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x * 2) / 2, Math.round(r.width * 2) / 2]; })]), MESURES);
}
async function aller(p, t) { await p.evaluate(t => { if (playing) document.getElementById("play").click(); jump(t); }, t); await p.waitForTimeout(400); }
async function politique(p, v) {
  await p.evaluate(v => { const s = document.getElementById("pol"); s.value = v; s.dispatchEvent(new Event("change")); }, v);
  await p.waitForTimeout(700);
}
async function valuation(p, v) {
  await p.evaluate(v => { const s = document.getElementById("eqval"); s.value = v; s.dispatchEvent(new Event("change")); }, v);
  await p.waitForTimeout(400);
}

test("3. Stabilité horizontale : t = 40, 300, 3000 et trois politiques, à 1440 et 820 px", { skip: pw ? false : "Playwright n'est pas installé" }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const width of [1440, 820]) {
      for (const val of ["comptage", "aire_n"]) {
        const ctx = await b.newContext({ viewport: { width, height: 1000 } }), p = await ctx.newPage(), errs = [];
        p.on("pageerror", e => errs.push(e.message));
        await p.goto(PAGE + "?scenario=fam5&lang=fr"); await p.waitForTimeout(400);
        await p.click("#tab-eq"); await p.waitForTimeout(200);
        await valuation(p, val);
        await aller(p, 40);
        const ref = await mesure(p);
        const etapes = [["t = 300", () => aller(p, 300)], ["t = 3000", () => aller(p, 3000)],
          ["tourniquet", () => politique(p, "rr")], ["Tijdeman", () => politique(p, "tijdeman")], ["u/λ, t = 40", async () => { await politique(p, "argmax"); await aller(p, 40); }]];
        for (const [nomEtape, faire] of etapes) {
          await faire();
          const m = await mesure(p);
          m.forEach(([s, L], k) => assert.deepEqual(L, ref[k][1], `${width} px, ${val}, ${nomEtape} : ${s} a bougé`));
        }
        assert.deepEqual(errs, []);
        await ctx.close();
      }
    }
  } finally { await b.close(); }
});

test("4. EF pondérée d-périodique : la ligne d* suit l'instant t (trois agents égaux, tourniquet)", { skip: pw ? false : "Playwright n'est pas installé" }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const [lang, aucun] of [["fr", "aucun"], ["en", "none"]]) {
      const p = await b.newPage(), errs = [];
      p.on("pageerror", e => errs.push(e.message));
      await p.goto(PAGE + "?scenario=trois&lang=" + lang); await p.waitForTimeout(400);
      await politique(p, "rr");
      await p.click("#tab-eq"); await p.waitForTimeout(200);
      const d = async () => p.$eval("#eqdper td", e => e.textContent);
      await aller(p, 2);
      assert.equal(await d(), aucun, "sur [0, 2), aucune fenêtre ABC ne tient");
      await aller(p, 30);
      assert.equal(await d(), "2", "mot ABCABC…, w = 1/3 : fenêtres de longueur 3");
      assert.deepEqual(errs, []);
      await p.close();
    }
  } finally { await b.close(); }
});
