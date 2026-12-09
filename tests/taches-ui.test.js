/* =============================================================================
   Onglet « Tâches » : test de fumée dans le navigateur (Chromium, avec Playwright s'il est installé ; ce n'est pas une
   dépendance du projet : sans lui, le test est sauté et le dit). Les calculs eux-mêmes sont testés dans taches.test.js.
   Lancer :  node --test tests/*.test.js
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const T = require("../simulateur/assets/taches.js");

let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");
const skip = pw ? false : "Playwright n'est pas installé";

/** Page neuve (stockage vide), onglet Tâches ouvert ; errs : erreurs de la page */
async function ouvre(b, lang = "fr") {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(PAGE + "?lang=" + lang); await p.waitForTimeout(300);
  await p.click("#tab-tasks"); await p.waitForTimeout(200);
  return { ctx, p, errs };
}
const etat = p => p.evaluate(() => ({ mode: TachesUI.state.mode, pol: TachesUI.state.pol, N: TachesUI.instance.taches.length,
  rmode: TachesUI.calc.R.mode, info: document.getElementById("tkinfo").textContent }));
/** Attend la fin des calculs de la vue Pareto (et de l'énumération exacte si elle est lancée) */
async function attendPareto(p) {
  await p.waitForFunction(() => { const P = TachesUI.pareto, X = TachesUI.exact; return P && (P.trop || P.done >= P.total) && (!X || X.refus || X.fini); }, null, { timeout: 20000 });
  await p.waitForTimeout(100);
}
async function regle(p, id, v, ev = "change") {
  await p.evaluate(([id, v, ev]) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [id, v, ev]);
  await p.waitForTimeout(80);
}

test("UI 1. Onglet Tâches : ouverture, mode constant par défaut, modes, autres onglets inchangés", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(PAGE + "?lang=fr"); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => state.tab), "sim", "l'onglet par défaut reste la simulation");
    await p.click("#tab-tasks"); await p.waitForTimeout(300);
    assert.equal(await p.isVisible("#editor"), false, "les réglages du scénario sont masqués dans l'onglet Tâches");
    let s = await etat(p);
    assert.equal(s.mode, "constant"); assert.equal(s.rmode, "constant"); assert.equal(s.pol, "fifo");
    assert.match(s.info, /graine 1/);
    await p.click('#tkmode button[data-v="age"]'); await p.waitForTimeout(100);
    s = await etat(p); assert.equal(s.rmode, "age");
    await p.click('#tkmode button[data-v="travail"]'); await p.waitForTimeout(100);
    s = await etat(p); assert.equal(s.rmode, "travail");
    // la machine de l'interface donne le même ordonnancement que le moteur
    const inst = await p.evaluate(() => Taches.versJSON(TachesUI.instance));
    const C = await p.evaluate(() => Array.from(TachesUI.calc.R.C));
    assert.deepEqual(C, Array.from(T.ordonnancer(T.valider(inst), { pol: "fifo", alpha: 1, beta: 0.5, norm: "u", graineAlea: 1 }, "travail").C));
    // retour à la simulation : réglages et barre de lecture
    await p.click("#tab-sim"); await p.waitForTimeout(200);
    assert.equal(await p.isVisible("#editor"), true); assert.equal(await p.isVisible("#toolbar"), true);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 2. Instance : édition, refus, ajout, suppression, export et import JSON", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    const N0 = (await etat(p)).N;
    // modification valide : la durée de la tâche 0
    await p.fill('#tktasks tr[data-j="0"] input[data-k="p"]', "5"); await p.press('#tktasks tr[data-j="0"] input[data-k="p"]', "Enter");
    await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => TachesUI.instance.taches[0].p), 5);
    assert.match((await etat(p)).info, /à la main/);
    // modification refusée : p = 0
    await p.fill('#tktasks tr[data-j="1"] input[data-k="p"]', "0"); await p.press('#tktasks tr[data-j="1"] input[data-k="p"]', "Enter");
    await p.waitForTimeout(100);
    assert.equal(await p.isVisible("#tkmsg"), true);
    assert.ok(await p.evaluate(() => TachesUI.instance.taches[1].p >= 1));
    // ajout puis suppression
    await p.click("#tkadd"); await p.waitForTimeout(100);
    assert.equal((await etat(p)).N, N0 + 1);
    await p.click(`#tktasks tr[data-j="${N0}"] .tkdel`); await p.waitForTimeout(100);
    assert.equal((await etat(p)).N, N0);
    // export : le fichier relu redonne l'instance
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#tkexp")]);
    const f = path.join(os.tmpdir(), "tk-export-" + process.pid + ".json");
    await dl.saveAs(f);
    const o = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(o.app, "convivium-taches");
    assert.deepEqual(T.valider(o).taches, await p.evaluate(() => TachesUI.instance.taches));
    // import d'une autre instance
    const autre = T.versJSON(T.generer({ n: 2, horizon: 10, charge: 0.8, famille: "homogene", graine: 7 }));
    fs.writeFileSync(f, JSON.stringify(autre));
    await p.setInputFiles("#tkfile", f); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => TachesUI.instance.n), 2);
    assert.match((await etat(p)).info, /graine 7/);
    fs.unlinkSync(f);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 3. Vue Pareto : points, clic sur une politique, plusieurs instances, exact et ses refus", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.pols.length), 36);
    // clic sur la ligne SPT du tableau des points
    await p.click('#tkpts tr[data-id="spt"]'); await p.waitForTimeout(100);
    assert.equal((await etat(p)).pol, "spt");
    // exact refusé au-delà de 9 tâches
    await regle(p, "tkexact", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "trop");
    assert.equal(await p.isVisible("#tkparmsg"), true);
    // petite instance (8 tâches) : énumération complète, aucun point testé sous la frontière exacte
    await regle(p, "tkgh", 5); await regle(p, "tkgrho", 5); await regle(p, "tkgseed", 9);
    await p.click("#tkgo"); await p.click('#tkmode button[data-v="age"]'); await attendPareto(p);
    const r = await p.evaluate(() => ({ nb: TachesUI.exact.nb, front: TachesUI.exact.res.front.length, N: TachesUI.instance.taches.length }));
    assert.equal(r.N, 8); assert.ok(r.nb > 1000); assert.ok(r.front >= 1);
    // critère « notion » : l'exact est limité à 7 tâches
    await regle(p, "tkpy", "notion"); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "notion");
    // plusieurs instances : N = 3, l'exact est ignoré
    await regle(p, "tkpy", "aireMax"); await regle(p, "tkN", 3); await regle(p, "tkmulti", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.insts.length), 3);
    assert.match(await p.textContent("#tkparstatus"), /N = 3/);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "multi");
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 4. Anglais et petite largeur : textes traduits, pas d'erreur", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b, "en");
    assert.equal(await p.textContent("#tab-tasks"), "Tasks");
    assert.match(await p.textContent("#tkinfo"), /tasks · 3 agents/);
    await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(300);
    await attendPareto(p);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});
