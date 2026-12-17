/* =============================================================================
   Onglet « Périodique » : tests dans le navigateur (Chromium, avec Playwright s'il est installé ; sinon sautés).
   Les calculs sont testés dans periodique.test.js ; ici, l'interface : panneau des agents (+ / −, profil à la
   souris, préréglages, mesure, valuation, valeurs en direct), lecture, pas à pas, réglages, exports CSV,
   sauvegarde, anglais.
   Lancer, depuis la racine du dépôt :  node --test
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const P = require("../simulateur/assets/periodique.js");

let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");
const skip = pw ? false : "Playwright n'est pas installé";

async function ouvre(b, lang = "fr", ctx = null) {
  ctx = ctx || await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("console : " + m.text()); });
  await p.goto(PAGE + "?lang=" + lang); await p.waitForTimeout(250);
  await p.click("#tab-perio"); await p.waitForTimeout(150);
  return { ctx, p, errs };
}
/** Attend que l'onglet ait dessiné (il dessine à l'image suivante) */
const image = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const etat = p => p.evaluate(() => ({ t: PeriodiqueUI.t, T: PeriodiqueUI.resultat.T, n: PeriodiqueUI.resultat.n, cfg: PeriodiqueUI.resultat.cfg, playing: PeriodiqueUI.playing,
  cartes: document.querySelectorAll(".pdag").length, add: document.getElementById("pdadd").disabled, del: document.getElementById("pddel").disabled }));

test("UI 1. Panneau des agents, lecture, pas à pas, réglages, valeurs en direct", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvre(b);
    let e = await etat(p);
    assert.equal(e.cartes, 3); assert.equal(e.n, 3); assert.equal(e.t, 0); assert.equal(e.cfg.politique, "fifo");
    assert.deepEqual(e.cfg.agents.map(a => P.profilDe(a.profil)), ["journee", "soir", "nuit"]);
    // pas à pas, puis lecture et pause
    for (let k = 0; k < 5; k++) await p.click("#pdstep");
    assert.equal((await etat(p)).t, 5);
    await image(p);
    assert.equal(await p.textContent("#pdt"), "5");
    await p.fill("#pdspeed", "7"); await p.dispatchEvent("#pdspeed", "input");
    await p.click("#pdplay"); await p.waitForTimeout(600); await p.click("#pdplay");
    e = await etat(p);
    assert.ok(e.t > 5 && !e.playing, `t = ${e.t}`);
    // valeurs en direct : celles du calcul à l'instant affiché
    await image(p);
    const live = await p.evaluate(() => [...document.querySelectorAll(".pdag")].map(c => [c.querySelector("[data-u]").textContent, c.querySelector("[data-v]").textContent]));
    const R = P.simuler(e.cfg);
    assert.deepEqual(live.map(x => x[0].replace(/\s/g, "")), R.u.map(u => String(u[e.t])));
    // + agent jusqu'à 6, − agent jusqu'à 1
    for (let k = 0; k < 3; k++) await p.click("#pdadd");
    e = await etat(p); assert.equal(e.cartes, 6); assert.equal(e.n, 6); assert.ok(e.add);
    for (let k = 0; k < 5; k++) await p.click("#pddel");
    e = await etat(p); assert.equal(e.cartes, 1); assert.equal(e.n, 1); assert.ok(e.del && !e.add);
    await p.click("#pdadd"); await p.click("#pdadd");
    // mesure, valuation, préréglage, politique, jours, graine : le calcul suit
    await p.selectOption('.pdag[data-i="1"] select[data-k="mesure"]', "age2");
    await p.selectOption('.pdag[data-i="2"] select[data-k="valuation"]', "retard");
    await p.selectOption('.pdag[data-i="0"] select[data-k="preset"]', "creux");
    await p.selectOption("#pdpol", "maxu");
    await p.fill("#pdjours", "3"); await p.dispatchEvent("#pdjours", "change");
    await p.fill("#pdgraine", "17"); await p.dispatchEvent("#pdgraine", "change");
    e = await etat(p);
    assert.deepEqual(e.cfg.agents.map(a => [P.profilDe(a.profil), a.mesure, a.valuation]), [["creux", "age", "comptage"], ["soir", "age2", "comptage"], ["nuit", "age", "retard"]]);
    assert.equal(e.cfg.politique, "maxu"); assert.equal(e.cfg.jours, 3); assert.equal(e.cfg.graine, 17);
    assert.ok(e.T >= 72);
    assert.deepEqual(await p.evaluate(() => Array.from(PeriodiqueUI.resultat.servi)), Array.from(P.simuler(e.cfg).servi));
    // jours hors bornes : ramenés dans [1, 100]
    await p.fill("#pdjours", "1000"); await p.dispatchEvent("#pdjours", "change");
    assert.equal((await etat(p)).cfg.jours, P.MAX_JOURS);
    assert.equal(await p.inputValue("#pdjours"), String(P.MAX_JOURS));
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("UI 2. Profil modifié à la souris : « personnalisé », charge et calcul suivent ; un préréglage le remplace", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvre(b);
    const cv = p.locator('canvas[data-mini="0"]'), box = await cv.boundingBox();
    // glisser de 0 h à 23 h tout en haut : q = 1 partout
    await p.mouse.move(box.x + 1, box.y + 1); await p.mouse.down();
    await p.mouse.move(box.x + box.width / 2, box.y + 1, { steps: 3 });
    await p.mouse.move(box.x + box.width - 1, box.y + 1, { steps: 3 }); await p.mouse.up();
    let cfg = (await etat(p)).cfg;
    assert.deepEqual(cfg.agents[0].profil, Array(24).fill(1));
    assert.equal(await p.inputValue('.pdag[data-i="0"] select[data-k="preset"]'), "");
    assert.equal(await p.evaluate(() => PeriodiqueUI.resultat.taches.filter(j => j.agent === 0).length), 24 * cfg.jours);
    // un clic en bas de la barre de 12 h : q(12) = 0
    await p.mouse.click(box.x + box.width * 12.5 / 24, box.y + box.height - 1);
    cfg = (await etat(p)).cfg;
    assert.equal(cfg.agents[0].profil[12], 0); assert.equal(cfg.agents[0].profil[11], 1);
    // retour à un préréglage
    await p.selectOption('.pdag[data-i="0"] select[data-k="preset"]', "nuit");
    cfg = (await etat(p)).cfg;
    assert.deepEqual(cfg.agents[0].profil, P.profil("nuit"));
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("UI 3. Exports CSV, sauvegarde des réglages, anglais", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const { p, errs } = await ouvre(b, "fr", ctx);
    await p.selectOption("#pdpol", "maxu");
    await p.selectOption('.pdag[data-i="2"] select[data-k="mesure"]', "nombre");
    const R = P.simuler((await etat(p)).cfg);
    for (const [id, attendu, nom] of [["#pdcsvt", P.csvTaches(R), /^taches_maxu_7j_graine1\.csv$/], ["#pdcsvu", P.csvU(R), /^u_maxu_7j_graine1\.csv$/]]) {
      const [dl] = await Promise.all([p.waitForEvent("download"), p.click(id)]);
      assert.match(dl.suggestedFilename(), nom);
      assert.equal(fs.readFileSync(await dl.path(), "utf8"), attendu);
    }
    // les réglages sont gardés d'une visite à l'autre
    const { p: p2, errs: e2 } = await ouvre(b, "en", ctx);
    const e = await etat(p2);
    assert.equal(e.cfg.politique, "maxu"); assert.equal(e.cfg.agents[2].mesure, "nombre");
    assert.equal(await p2.textContent("#tab-perio"), "Periodic");
    assert.equal(await p2.textContent('.pdag[data-i="2"] select[data-k="mesure"] option:checked'), "Number waiting");
    assert.deepEqual([...errs, ...e2], []);
  } finally { await b.close(); }
});
