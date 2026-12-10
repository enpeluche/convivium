/* =============================================================================
   Onglet « Tâches » : tests dans le navigateur (Chromium, avec Playwright s'il est installé ; ce n'est pas une
   dépendance du projet : sans lui, les tests sont sautés et le disent). Les calculs eux-mêmes sont testés dans
   taches.test.js et taches-machines.test.js ; ici : l'interface (générateur, résumé, tableau, édition, JSON,
   plusieurs machines, Pareto, grande instance dans le Worker, anglais et petite largeur).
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
async function ouvre(b, lang = "fr", vp = { width: 1440, height: 1000 }) {
  const ctx = await b.newContext({ viewport: vp, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("console : " + m.text()); });
  await p.goto(PAGE + "?lang=" + lang); await p.waitForTimeout(300);
  await p.click("#tab-tasks"); await attendCalcul(p);
  return { ctx, p, errs };
}
const etat = p => p.evaluate(() => ({ mode: TachesUI.state.mode, pol: TachesUI.state.pol, N: TachesUI.instance.taches.length, n: TachesUI.instance.n,
  m: Taches.machinesDe(TachesUI.instance), rmode: TachesUI.calc && TachesUI.calc.R.mode, info: document.getElementById("tkinfo").textContent }));
/** Attend le calcul de la politique choisie (synchrone, ou dans le Worker pour une grande instance) */
async function attendCalcul(p, timeout = 20000) {
  await p.waitForFunction(() => TachesUI.calc && !TachesUI.occupe, null, { timeout });
}
/** Attend la fin des calculs de la vue Pareto (et de l'énumération exacte si elle est lancée) */
async function attendPareto(p, timeout = 30000) {
  await attendCalcul(p, timeout);
  await p.waitForFunction(() => { const P = TachesUI.pareto, X = TachesUI.exact; return P && (P.trop || P.done >= P.total) && (!X || X.refus || X.fini); }, null, { timeout });
  await p.waitForTimeout(100);
}
/** Valeur d'un champ, puis l'événement (input pour les champs texte du générateur, change pour les listes et cases) */
async function regle(p, id, v, ev = "change") {
  await p.evaluate(([id, v, ev]) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [id, v, ev]);
  await p.waitForTimeout(60);
}
/** Instance générée par l'interface : réglages du générateur (champs texte), puis « Générer » */
async function genere(p, champs) {
  for (const [k, v] of Object.entries(champs)) await regle(p, "tkg-" + k, String(v), "input");
  await p.click("#tkgo"); await attendCalcul(p, 60000);
}
/** Attend une autre instance que la version v0 (lecture de fichier : asynchrone), puis son calcul */
async function attendInstance(p, v0) {
  await p.waitForFunction(v0 => TachesUI.instance.v !== v0, v0, { timeout: 20000 });
  await attendCalcul(p);
}
const version = p => p.evaluate(() => TachesUI.instance.v);
const fichierTmp = nom => path.join(os.tmpdir(), `tk-${process.pid}-${nom}`);

test("UI 1. Onglet Tâches : ouverture, mode constant par défaut, modes, autres onglets inchangés", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(PAGE + "?lang=fr"); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => state.tab), "sim", "l'onglet par défaut reste la simulation");
    await p.click("#tab-tasks"); await attendCalcul(p);
    assert.equal(await p.isVisible("#editor"), false, "les réglages du scénario sont masqués dans l'onglet Tâches");
    let s = await etat(p);
    assert.equal(s.mode, "constant"); assert.equal(s.rmode, "constant"); assert.equal(s.pol, "fifo");
    assert.match(s.info, /famille « base », graine 1/);
    assert.equal(s.m, 1, "une machine par défaut");
    await p.click('#tkmode button[data-v="age"]'); await attendCalcul(p);
    s = await etat(p); assert.equal(s.rmode, "age");
    await p.click('#tkmode button[data-v="travail"]'); await attendCalcul(p);
    s = await etat(p); assert.equal(s.rmode, "travail");
    // l'interface donne le même ordonnancement que le moteur instant par instant
    const inst = await p.evaluate(() => Taches.versJSON(TachesUI.instance));
    const C = await p.evaluate(() => Array.from(TachesUI.calc.R.C));
    assert.deepEqual(C, Array.from(T.ordonnancer(T.valider(inst), { pol: "fifo", alpha: 1, beta: 0.5, norm: "u", graineAlea: 1 }, "travail").C));
    // une machine : pas de tableau de C_max par politique, la note l'explique
    assert.match(await p.textContent("#tkcmax"), /même pour toutes les politiques/);
    // retour à la simulation : réglages et barre de lecture
    await p.click("#tab-sim"); await p.waitForTimeout(200);
    assert.equal(await p.isVisible("#editor"), true); assert.equal(await p.isVisible("#toolbar"), true);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 2. Générateur : réglages, charge visée et obtenue, graine suivante, familles, champ refusé", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    await genere(p, { n: 4, m: 2, N: 300, charge: "0,8" });
    let s = await etat(p);
    assert.equal(s.n, 4); assert.equal(s.m, 2); assert.equal(s.N, 300);
    // charge obtenue Σ p / (m H) à 1 % de la visée, et affichée à côté d'elle (même formatage que l'onglet Équité)
    const ch = await p.evaluate(() => { const I = TachesUI.instance; return I.taches.reduce((a, x) => a + x.p, 0) / (Taches.machinesDe(I) * I.horizon); });
    assert.ok(Math.abs(ch - 0.8) / 0.8 < 0.01, `charge obtenue ${ch}`);
    const stats = await p.textContent("#tkstats");
    assert.match(stats, /visée\s*0,80/); assert.match(stats, /obtenue\s*0,80/);
    // trois histogrammes dessinés
    for (const id of ["c-tkhp", "c-tkhr", "c-tkha"]) assert.ok(await p.evaluate(id => document.getElementById(id).width > 0, id), id);
    // graine suivante : graine 2, une autre instance
    const avant = await p.evaluate(() => TachesUI.instance.taches.map(x => x.p).join());
    await p.click("#tknext"); await attendCalcul(p);
    s = await etat(p);
    assert.match(s.info, /graine 2/);
    assert.notEqual(await p.evaluate(() => TachesUI.instance.taches.map(x => x.p).join()), avant);
    assert.equal(await p.inputValue("#tkg-graine"), "2");
    // une famille ne fait que remplir les réglages (n, m, N et la charge restent)
    await regle(p, "tkg-famille", "queue_lourde");
    assert.equal(await p.inputValue("#tkg-loi"), "pareto");
    assert.equal(await p.inputValue("#tkg-n"), "4");
    // champ refusé : marqué, message, et « Générer » ne fait rien
    const v0 = await p.evaluate(() => TachesUI.instance.v);
    await regle(p, "tkg-N", "abc", "input");
    assert.equal(await p.getAttribute("#tkg-N", "aria-invalid"), "true");
    assert.equal(await p.isVisible("#tkgenmsg"), true);
    await p.click("#tkgo"); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => TachesUI.instance.v), v0, "rien n'est généré tant qu'un champ est refusé");
    await regle(p, "tkg-N", "0", "input");
    assert.match(await p.textContent("#tkgenmsg"), /1/, "le message donne la borne");
    await regle(p, "tkg-N", "120", "input");
    assert.equal(await p.getAttribute("#tkg-N", "aria-invalid"), null);
    await p.click("#tkgo"); await attendCalcul(p);
    s = await etat(p); assert.equal(s.N, 120); assert.match(s.info, /queue lourde/);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 3. Liste des tâches : repliée, virtualisée, tri, filtre, édition, refus, ajout, suppression", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    await genere(p, { n: 3, m: 1, N: 800 });
    assert.equal(await p.evaluate(() => document.getElementById("tkfoldtab").open), false, "repliée par défaut");
    await p.click("#tkfoldtab > summary"); await p.waitForTimeout(150);
    const lignes = await p.locator("#tktable .vtrow").count();
    assert.ok(lignes > 5 && lignes < 100, `${lignes} lignes dans le DOM pour 800 tâches`);
    // tri par durée, décroissante au second clic
    await p.click('#tktable button[data-col="p"]'); await p.click('#tktable button[data-col="p"]'); await p.waitForTimeout(100);
    const pmax = await p.evaluate(() => Math.max(...TachesUI.instance.taches.map(x => x.p)));
    const j0 = +(await p.getAttribute("#tktable .vtrow >> nth=0", "data-j"));
    assert.equal(await p.evaluate(j => TachesUI.instance.taches[j].p, j0), pmax);
    // filtre par agent
    await regle(p, "tkfiltre", "1");
    const ag = await p.evaluate(() => Array.from(TachesUI.vue.table.idx, j => TachesUI.instance.taches[j].a));
    assert.ok(ag.length > 0 && ag.every(a => a === 1));
    await regle(p, "tkfiltre", "-1");
    await p.click('#tktable button[data-col="j"]'); await p.waitForTimeout(80);
    if (await p.evaluate(() => TachesUI.state.sens) < 0) { await p.click('#tktable button[data-col="j"]'); await p.waitForTimeout(80); }
    // édition valide : la durée de la tâche 0 ; l'instance ne sort plus du générateur
    await p.click('#tktable button[data-edit="0"]');
    assert.equal(await p.isVisible("#tkedit"), true);
    await p.fill("#tke-p", "5"); await p.fill("#tke-d", "999"); await p.press("#tke-p", "Enter"); await attendCalcul(p);
    assert.equal(await p.evaluate(() => TachesUI.instance.taches[0].p), 5);
    assert.match((await etat(p)).info, /à la main/);
    assert.equal(await p.isVisible("#tkedit"), false);
    // édition refusée : p = 0, message précis, rien ne change
    await p.click('#tktable button[data-edit="1"]');
    const p1 = await p.evaluate(() => TachesUI.instance.taches[1].p);
    await p.fill("#tke-p", "0"); await p.press("#tke-p", "Enter"); await p.waitForTimeout(100);
    assert.equal(await p.isVisible("#tkerr"), true);
    assert.match(await p.textContent("#tkerr"), /jobs\[1\]\.p/);
    assert.equal(await p.evaluate(() => TachesUI.instance.taches[1].p), p1);
    await p.click("#tke-annule");
    // ajout puis suppression
    const N0 = (await etat(p)).N;
    await p.click("#tkadd"); await p.fill("#tke-r", "3"); await p.fill("#tke-p", "2"); await p.fill("#tke-d", "9"); await p.fill("#tke-w", "1,5");
    await p.press("#tke-p", "Enter"); await attendCalcul(p);
    assert.equal((await etat(p)).N, N0 + 1);
    assert.equal(await p.evaluate(() => TachesUI.instance.taches.at(-1).w), 1.5, "virgule décimale acceptée");
    await p.evaluate(n => { TachesUI.vue.table.montre(n); }, N0); await p.waitForTimeout(80);
    await p.click(`#tktable button[data-edit="${N0}"]`); await p.click("#tke-suppr"); await attendCalcul(p);
    assert.equal((await etat(p)).N, N0);
    // paramètres des agents : « appliquer à tous »
    await p.click("#tkfoldag > summary"); await p.waitForTimeout(80);
    await p.fill("#tka-sig", "7"); await p.click("#tka-go"); await attendCalcul(p);
    assert.deepEqual(await p.evaluate(() => Taches.constantes(TachesUI.instance).map(a => a.sig)), [7, 7, 7]);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 4. JSON : export (version 1, réglages et graine), import par bouton et par glisser-déposer, refus précis", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    await genere(p, { n: 3, m: 2, N: 90, graine: 5 });
    // export : version 1, machines, réglages du générateur et graine ; relu, il redonne l'instance
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#tkexp")]);
    const f = fichierTmp("export.json");
    await dl.saveAs(f);
    const o = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(o.version, 1); assert.equal(o.machines, 2);
    assert.equal(o.meta.graine, 5); assert.equal(o.meta.generateur.N, 90); assert.equal(o.meta.generateur.m, 2);
    const ici = await p.evaluate(() => Taches.versJSON(TachesUI.instance));
    assert.deepEqual(o, ici);
    assert.deepEqual(T.versJSON(T.lireJSON(o).inst), o);
    // import (bouton) d'une autre instance
    const autre = T.versJSON(T.generer({ n: 2, m: 3, N: 40, famille: "homogene", graine: 7 }));
    const f2 = fichierTmp("autre.json");
    fs.writeFileSync(f2, T.texteJSON(autre));
    let v0 = await version(p);
    await p.setInputFiles("#tkfile", f2); await attendInstance(p, v0);
    let s = await etat(p);
    assert.equal(s.n, 2); assert.equal(s.m, 3); assert.equal(s.N, 40);
    assert.match(s.info, /importée de/); assert.match(s.info, /graine 7/);
    assert.equal(await p.inputValue("#tkg-m"), "3", "les réglages du fichier reviennent dans le générateur");
    // import refusé : erreurs précises (chemin, valeur), l'instance affichée ne change pas
    const mauvais = JSON.parse(JSON.stringify(autre)); mauvais.jobs[0].p = 0; mauvais.jobs[1].agent = "Z"; mauvais.machines = 0;
    const f3 = fichierTmp("mauvais.json");
    fs.writeFileSync(f3, JSON.stringify(mauvais));
    await p.setInputFiles("#tkfile", f3); await p.waitForSelector("#tkerr", { state: "visible" });
    const txt = await p.textContent("#tkerr");
    assert.match(txt, /machines/); assert.match(txt, /jobs\[0\]\.p/); assert.match(txt, /jobs\[1\]\.agent/); assert.match(txt, /"Z"/);
    assert.equal((await etat(p)).N, 40, "rien n'est chargé");
    // pas du JSON du tout
    fs.writeFileSync(f3, "{ pas du json");
    await p.setInputFiles("#tkfile", f3);
    await p.waitForFunction(() => /JSON/.test(document.getElementById("tkerr").textContent) && !/jobs\[0\]/.test(document.getElementById("tkerr").textContent));
    await p.click("#tkerr button.x"); assert.equal(await p.isVisible("#tkerr"), false);
    // glisser-déposer : un exemple du dépôt
    const ex = fs.readFileSync(path.join(__dirname, "../simulateur/exemples/graham-2-machines.json"), "utf8");
    v0 = await version(p);
    await p.evaluate(texte => {
      const dt = new DataTransfer(); dt.items.add(new File([texte], "graham-2-machines.json", { type: "application/json" }));
      const z = document.getElementById("v-tasks");
      for (const type of ["dragenter", "dragover", "drop"]) z.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, ex);
    await attendInstance(p, v0);
    s = await etat(p);
    assert.equal(s.N, 5); assert.equal(s.m, 2); assert.match(s.info, /graham-2-machines\.json/);
    assert.equal(await p.isVisible("#tkdrop"), false);
    for (const x of [f, f2, f3]) fs.unlinkSync(x);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 5. Plusieurs machines : Gantt, C_max selon la politique, vue Pareto, exact et ses refus", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    // une machine : 36 politiques, clic sur SPT, exact refusé au-delà de 9 tâches
    await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.pols.length), 36);
    await p.click('#tkpts tr[data-id="spt"]'); await attendCalcul(p);
    assert.equal((await etat(p)).pol, "spt");
    await regle(p, "tkexact", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "trop");
    assert.equal(await p.isVisible("#tkparmsg"), true);
    // petite instance (8 tâches, une machine) : énumération complète
    // (une seule rafale de 8 tâches arrivées ensemble : beaucoup de choix d'ordre)
    await p.click('#tkg-arrivees button[data-v="rafales"]'); await regle(p, "tkg-rafale", "8", "input"); await regle(p, "tkg-etalement", "0", "input");
    await genere(p, { n: 2, m: 1, N: 8, graine: 9 }); await p.click('#tkmode button[data-v="age"]'); await attendPareto(p);
    const r = await p.evaluate(() => ({ nb: TachesUI.exact.nb, front: TachesUI.exact.res.front.length }));
    assert.ok(r.nb > 1000, `${r.nb} ordonnancements`); assert.ok(r.front >= 1);
    // critère « notion » : l'exact est limité à 7 tâches
    await regle(p, "tkpy", "notion"); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "notion");
    await regle(p, "tkpy", "aireMax");
    // plusieurs machines : l'exact est refusé, avec un message
    await genere(p, { m: 2 }); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "machines");
    assert.match(await p.textContent("#tkparmsg"), /machine/);
    await regle(p, "tkexact", false);
    // trois machines : Gantt à trois lignes, tableau de C_max par politique, aucune sous la borne
    await genere(p, { n: 5, m: 3, N: 200, graine: 4 }); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.vue.gantt.d.m), 3);
    assert.match(await p.textContent("#tkgtitle"), /3 machines/);
    const cm = await p.evaluate(() => Array.from(document.querySelectorAll("#tkcmax tbody tr"), tr => +tr.children[1].textContent.replace(/\s/g, "").replace(",", ".")));
    assert.equal(cm.length, 9);
    const borne = await p.evaluate(() => Taches.borneCmax(TachesUI.instance));
    assert.ok(cm.every(c => c >= borne), `${cm} ≥ ${borne}`);
    assert.match(await p.textContent("#tkcmax"), /Borne inférieure/);
    // le Gantt : zoom et « tout voir »
    const v0 = await p.evaluate(() => [TachesUI.vue.gantt.v.t0, TachesUI.vue.gantt.v.t1]);
    await p.click("#tkgzplus"); await p.waitForTimeout(50);
    const v1 = await p.evaluate(() => [TachesUI.vue.gantt.v.t0, TachesUI.vue.gantt.v.t1]);
    assert.ok(v1[1] - v1[0] < v0[1] - v0[0], "zoom avant");
    await p.click("#tkgz0"); await p.waitForTimeout(50);
    assert.deepEqual(await p.evaluate(() => [TachesUI.vue.gantt.v.t0, TachesUI.vue.gantt.v.t1]), v0);
    // abscisse C_max : il varie d'une politique à l'autre
    await regle(p, "tkpx", "cmax"); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.done), 36);
    assert.match(await p.textContent("#tkpts thead"), /C\s*max/);
    // plusieurs instances : N = 3
    await regle(p, "tkN", 3); await regle(p, "tkmulti", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.nInst), 3);
    assert.match(await p.textContent("#tkparstatus"), /N = 3/);
    // l'équité avec plusieurs machines : la notion est calculée (biens = couples machine, instant), la note le dit
    assert.match(await p.textContent("#tkreplaynote"), /couples \(machine, instant\)/);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 6. Grande instance (10 000 tâches, 20 agents, 3 machines) : calcul dans le Worker, page réactive", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    assert.equal(await p.evaluate(() => TachesUI.worker), true);
    for (const [k, v] of Object.entries({ n: 20, m: 3, N: 10000 })) await regle(p, "tkg-" + k, String(v), "input");
    const t0 = Date.now();
    await p.click("#tkgo");
    // le calcul est en cours dans le Worker et la page répond (un aller-retour rapide)
    const t1 = Date.now();
    assert.equal(await p.evaluate(() => TachesUI.occupe), true, "la politique est calculée hors de la page");
    assert.ok(Date.now() - t1 < 1000, "la page répond pendant le calcul");
    await attendPareto(p, 120000);
    const duree = Date.now() - t0;
    const s = await etat(p);
    assert.equal(s.N, 10000); assert.equal(s.n, 20); assert.equal(s.m, 3);
    const ch = await p.evaluate(() => { const I = TachesUI.instance; return I.taches.reduce((a, x) => a + x.p, 0) / (3 * I.horizon); });
    assert.ok(Math.abs(ch - 0.9) / 0.9 < 0.01, `charge ${ch}`);
    assert.equal(await p.evaluate(() => TachesUI.pareto.done), 36);
    // tableau : quelques dizaines de lignes dans le DOM, pas 10 000
    await p.click("#tkfoldtab > summary"); await p.waitForTimeout(150);
    assert.ok(await p.locator("#tktable .vtrow").count() < 100);
    // la notion de l'onglet Équité est coupée proprement (coût trop élevé), avec un message
    assert.match(await p.textContent("#tkreplaynote"), /non calculée/);
    assert.ok(duree < 60000, `${duree} ms`);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

/** Étiquettes dessinées (vue Pareto ; le prix de l'équité n'en a pas) : jamais deux qui se recouvrent, toutes dans le cadre, aucune sur la marque d'une politique */
async function verifieEtiquettes(p, quoi) {
  const r = await p.evaluate(() => {
    const G = TachesUI.graphes, TG = TachesGraphes, out = {};
    for (const k of ["pareto"]) {
      const E = G.etiquettes[k], geo = G[k] ? G[k].geo : [], c = G[k] && G[k].L !== undefined ? { x: G[k].L, y: G[k].T0, w: G[k].pw, h: G[k].ph } : null;
      const marques = geo.filter(o => (o.membres && !o.hyb) || o.p).map(o => ({ x: o.px - 3, y: o.py - 3, w: 6, h: 6 }));
      out[k] = { n: E.length, chev: TG.chevauchements(E).length, hors: c ? E.filter(b => !TG.dedans(b, c)).length : 0, surMarque: E.filter(b => marques.some(m => TG.coupe(b, m))).map(b => b.s) };
    }
    return out;
  });
  for (const k of ["pareto"]) {
    assert.equal(r[k].chev, 0, `${quoi} : étiquettes superposées (${k})`);
    assert.equal(r[k].hors, 0, `${quoi} : étiquette hors du cadre (${k})`);
    assert.deepEqual(r[k].surMarque, [], `${quoi} : étiquette sur une marque (${k})`);
  }
  return r;
}
/** Clic sur la marque d'un graphique (coordonnées de geo) */
async function cliqueMarque(p, filtre) {
  await p.locator("#c-tkpar").scrollIntoViewIfNeeded();
  const o = await p.evaluate(f => { const o = TachesUI.graphes.pareto.geo.find(new Function("o", "return " + f)); const r = document.getElementById("c-tkpar").getBoundingClientRect(); return o && { x: r.left + o.px, y: r.top + o.py }; }, filtre);
  assert.ok(o, `marque introuvable : ${filtre}`);
  await p.mouse.click(o.x, o.y); await attendCalcul(p); await p.waitForTimeout(80);
}

/**
 * Prix de l'équité : la molette zoome autour du pointeur, glisser déplace (la vue reste dans le cadre complet), la carte
 * apparaît au survol d'un point, double-clic et « Tout voir » rendent le cadre complet.
 */
async function verifieZoomPof(p) {
  await p.locator("#c-tkpof").scrollIntoViewIfNeeded();
  const lit = () => p.evaluate(() => {
    const G = TachesUI.graphes.pof, r = document.getElementById("c-tkpof").getBoundingClientRect();
    return { L: G.L, T0: G.T0, pw: G.pw, ph: G.ph, c: G.c, v: G.v, rx: r.left, ry: r.top, geo: G.geo.filter(o => !o.exact).map(o => ({ px: o.px, py: o.py, id: o.p.q.id })) };
  });
  const g0 = await lit();
  assert.deepEqual(g0.v, g0.c, "au départ : le cadre complet");
  assert.equal(await p.isDisabled("#tkpz0"), true); assert.equal(await p.isDisabled("#tkpzmoins"), true); assert.equal(await p.isDisabled("#tkpzplus"), false);
  // molette vers le haut sur un point du milieu de la courbe : la vue rétrécit sur les deux axes, autour du pointeur
  const cible = g0.geo[Math.floor(g0.geo.length / 2)], mx = Math.round(g0.rx + cible.px), my = Math.round(g0.ry + cible.py);
  await p.mouse.move(mx, my);
  for (let k = 0; k < 3; k++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(60); }
  await p.waitForTimeout(120);
  const g1 = await lit(), w0 = g0.v.x1 - g0.v.x0, h0 = g0.v.y1 - g0.v.y0, w1 = g1.v.x1 - g1.v.x0, h1 = g1.v.y1 - g1.v.y0;
  assert.ok(w1 < 0.5 * w0 && h1 < 0.5 * h0, `zoom : ${w1} / ${w0}, ${h1} / ${h0}`);
  assert.equal(await p.isDisabled("#tkpz0"), false); assert.equal(await p.isDisabled("#tkpzmoins"), false);
  // ce qui était sous le pointeur y reste (la souris est posée sur un pixel entier, ses coordonnées le sont aussi)
  const ux = mx - g0.rx, uy = my - g0.ry, ax = g0.v.x0 + ((ux - g0.L) / g0.pw) * w0, ay = g0.v.y0 + (1 - (uy - g0.T0) / g0.ph) * h0;
  assert.equal(g1.L, g0.L, "le tracé ne bouge pas");
  assert.ok(Math.abs(g1.L + ((ax - g1.v.x0) / w1) * g1.pw - ux) < 1e-6 && Math.abs(g1.T0 + (1 - (ay - g1.v.y0) / h1) * g1.ph - uy) < 1e-6, "le point visé reste sous le pointeur");
  // la carte au survol du point
  const q = g1.geo.find(o => o.id === cible.id);
  assert.ok(q, "le point visé est toujours visible");
  await p.mouse.move(g1.rx + q.px + 1, g1.ry + q.py); await p.waitForTimeout(100);
  assert.equal(await p.isVisible(".tkpofchart .tip"), true);
  const tip = await p.textContent(".tkpofchart .tip");
  assert.match(tip, /gain d'équité/); assert.match(tip, /surcoût/); assert.match(tip, /Σ wjFj/);
  // glisser : la vue se déplace d'autant (dans le cadre complet), sans changer d'étendue
  const x0 = g1.rx + g1.L + g1.pw / 2, y0 = g1.ry + g1.T0 + g1.ph / 2;
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let k = 1; k <= 6; k++) await p.mouse.move(x0 - 80 * k / 6, y0 + 30 * k / 6);
  await p.mouse.up(); await p.waitForTimeout(120);
  const g2 = await lit(), borne = (v, a, b) => Math.min(b, Math.max(a, v));
  assert.ok(Math.abs(g2.v.x1 - g2.v.x0 - w1) < 1e-9 * w0 && Math.abs(g2.v.y1 - g2.v.y0 - h1) < 1e-9 * h0, "même étendue");
  assert.ok(Math.abs(g2.v.x0 - borne(g1.v.x0 + (80 / g1.pw) * w1, g1.c.x0, g1.c.x1 - w1)) < 1e-9 * w0, "déplacement en x");
  assert.ok(Math.abs(g2.v.y0 - borne(g1.v.y0 + (30 / g1.ph) * h1, g1.c.y0, g1.c.y1 - h1)) < 1e-9 * h0, "déplacement en y");
  // double-clic : le cadre complet
  await p.mouse.dblclick(x0, y0); await p.waitForTimeout(120);
  assert.deepEqual((await lit()).v, g0.c);
  assert.equal(await p.isDisabled("#tkpz0"), true);
  // boutons : « + » zoome au centre, « Tout voir » revient au cadre complet
  await p.click("#tkpzplus"); await p.waitForTimeout(120);
  const g3 = await lit();
  assert.ok(g3.v.x1 - g3.v.x0 < w0 && g3.v.y1 - g3.v.y0 < h0);
  await p.click("#tkpz0"); await p.waitForTimeout(120);
  assert.deepEqual((await lit()).v, g0.c);
  await p.mouse.move(0, 0);
}

test("UI 8. Efficacité vs équité et prix de l'équité : cadrage, marqueurs de bord, regroupement, étiquettes, zoom, infobulles", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    await attendPareto(p); await p.waitForTimeout(150);
    // titre court, aide dans l'icône (i), aucun paragraphe ni légende sous les graphiques
    assert.equal((await p.textContent(".tkpareto .chead .label")).trim(), "Efficacité vs équité");
    assert.match(await p.innerHTML("#tkparaide"), /frontière de Pareto/);
    assert.equal(await p.$("#tkparlegend"), null); assert.equal(await p.$("#tkparnote"), null); assert.equal(await p.$("#tkpofnote"), null);
    assert.equal(await p.isVisible("#tkparaide"), false, "l'aide n'apparaît qu'au survol");
    await p.hover(".tkpareto .chead .tkinfo"); await p.waitForTimeout(250);
    assert.equal(await p.isVisible("#tkparaide"), true);
    await p.mouse.move(0, 0);
    // prix de l'équité : titre, sous-titre ; ni icône (i), ni tuiles, ni étiquettes de points ; zoom, déplacement, carte au survol
    assert.equal((await p.textContent(".tkpofhead .label")).trim(), "Prix de l'équité");
    assert.equal(await p.$(".tkpofhead .tkinfo"), null); assert.equal(await p.$("#tkpofaide"), null); assert.equal(await p.$("#tkpoftuiles"), null);
    assert.equal(await p.evaluate(() => "pof" in TachesUI.graphes.etiquettes), false, "aucune étiquette de point");
    const nF = await p.evaluate(() => { const F = TachesUI.graphes.pareto.F; return TachesGraphes.vuePrix(F, F).pts.length; });
    assert.equal(await p.evaluate(() => TachesUI.graphes.pof.geo.filter(o => !o.exact).length), nF, "un point par politique de la frontière");
    await verifieZoomPof(p);
    assert.equal(await p.isVisible("#tkpofexact"), false);
    // vue zoomée par défaut ; la bascule
    assert.equal(await p.evaluate(() => TachesUI.state.vue), "zoom");
    assert.equal((await p.textContent("#tkvue")).trim(), "vue complète");
    await verifieEtiquettes(p, "instance par défaut, zoomée");
    // regroupement : EDF et HRRN, à quelques pixels, partagent une marque et une étiquette ; le clic les fait défiler
    const etq = await p.evaluate(() => TachesUI.graphes.etiquettes.pareto.map(b => b.s));
    assert.ok(etq.includes("EDF · HRRN"), etq.join(" | "));
    await cliqueMarque(p, "o.membres && o.membres.length === 2 && o.membres[0].id === 'edf'");
    assert.equal((await etat(p)).pol, "edf");
    await cliqueMarque(p, "o.membres && o.membres.length === 2 && o.membres[0].id === 'edf'");
    assert.equal((await etat(p)).pol, "hrrn");
    // infobulle : nom, les deux critères, sur la frontière ou non
    await p.locator("#c-tkpar").scrollIntoViewIfNeeded();
    const o = await p.evaluate(() => { const o = TachesUI.graphes.pareto.geo.find(o => o.membres && o.membres[0].id === "lpt"); const r = document.getElementById("c-tkpar").getBoundingClientRect(); return { x: r.left + o.px, y: r.top + o.py }; });
    await p.mouse.move(o.x, o.y); await p.waitForTimeout(100);
    const tip = await p.textContent(".tkparchart .tip");
    assert.match(tip, /LPT/); assert.match(tip, /Σ wjFj/); assert.match(tip, /frustration max/); assert.match(tip, /sur la frontière de Pareto|dominée/);
    await p.mouse.move(0, 0);
    await p.click("#tkvue"); await p.waitForTimeout(100);
    assert.equal(await p.evaluate(() => TachesUI.state.vue), "complete");
    assert.equal(await p.evaluate(() => TachesUI.graphes.pareto.geo.some(o => o.bord)), false, "vue complète : aucun marqueur de bord");
    await verifieEtiquettes(p, "instance par défaut, complète");
    await p.click("#tkvue"); await p.waitForTimeout(100);
    // trois machines : des politiques hors cadre, posées au bord avec une flèche ; un clic sur le marqueur les choisit
    await regle(p, "tkg-famille", "queue_lourde");
    await genere(p, { n: 5, m: 3, N: 200, charge: "1,2", graine: 3 }); await attendPareto(p, 60000); await p.waitForTimeout(150);
    const bords = await p.evaluate(() => TachesUI.graphes.pareto.geo.filter(o => o.bord).map(o => ({ ids: o.membres.map(q => q.id), ...o.bord })));
    assert.ok(bords.length >= 1, "au moins une politique hors cadre");
    assert.ok(bords.every(o => o.dx >= 0 && o.dy >= 0), "hors cadre : à droite ou au-dessus seulement");
    const lb = await p.evaluate(() => TachesUI.graphes.etiquettes.pareto.map(b => b.s).filter(s => /[→↑↗]/.test(s)));
    assert.ok(lb.length >= 1, "étiquettes des marqueurs de bord, avec une flèche");
    await verifieEtiquettes(p, "trois machines, zoomée");
    const cible = bords.find(o => o.ids.length === 1) || bords[0];
    await cliqueMarque(p, `o.bord && o.membres[0].id === '${cible.ids[0]}'`);
    assert.equal((await etat(p)).pol, cible.ids[0]);
    assert.equal(await p.evaluate(() => TachesUI.graphes.pareto.geo.some(o => o.bord && o.membres.some(q => q.id === TachesUI.state.pol))), true, "le marqueur reste au bord, choisi");
    await p.click("#tkvue"); await p.waitForTimeout(100);
    await verifieEtiquettes(p, "trois machines, complète");
    await p.click("#tkvue"); await p.waitForTimeout(100);
    // axes en écart relatif au meilleur (case, non cochée par défaut) : origine au point idéal
    assert.equal(await p.isChecked("#tkrel"), false);
    await regle(p, "tkrel", true); await p.waitForTimeout(100);
    const I = await p.evaluate(() => TachesUI.graphes.pareto.I);
    assert.ok(I && I.x > 0 && I.y > 0);
    await verifieEtiquettes(p, "écart relatif");
    await regle(p, "tkrel", false);
    // exact (petite instance) : la mention « trait plein : exact » apparaît ; le zoom d'avant est oublié (autres points)
    await p.click("#tkpzplus"); await p.waitForTimeout(100);
    assert.equal(await p.isDisabled("#tkpz0"), false);
    await regle(p, "tkg-famille", "base");
    await genere(p, { n: 3, m: 1, N: 8, graine: 1 }); await regle(p, "tkexact", true); await attendPareto(p); await p.waitForTimeout(150);
    assert.equal(await p.isVisible("#tkpofexact"), true);
    assert.match(await p.textContent("#tkpofexact"), /Trait plein : exact/);
    assert.equal(await p.isDisabled("#tkpz0"), true, "zoom oublié");
    assert.deepEqual(await p.evaluate(() => TachesUI.graphes.pof.v), await p.evaluate(() => TachesUI.graphes.pof.c));
    assert.ok(await p.evaluate(() => TachesUI.graphes.pof.geo.some(o => o.exact)), "points exacts au survol");
    await verifieZoomPof(p);
    await verifieEtiquettes(p, "exact");
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 7. Anglais et petite largeur : textes traduits, pas d'erreur", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b, "en");
    assert.equal(await p.textContent("#tab-tasks"), "Tasks");
    assert.match(await p.textContent("#tkinfo"), /generated: “base” family, seed 1/);
    assert.match(await p.textContent("#tkstats"), /target\s*0\.90/);
    await genere(p, { m: 2 }); await attendPareto(p);
    assert.match(await p.textContent("#tkgtitle"), /2 machines/);
    await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(300);
    await attendPareto(p);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});
