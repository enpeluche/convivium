/* =============================================================================
   Onglet « Tâches » : tests dans le navigateur (Chromium, avec Playwright s'il est installé ; ce n'est pas une
   dépendance du projet : sans lui, les tests sont sautés et le disent). Les calculs eux-mêmes sont testés dans
   taches.test.js et taches-machines.test.js ; ici : l'interface (générateur, résumé, JSON, plusieurs machines, les
   deux graphiques « Frontière de Pareto » et « Prix de l'équité » — zoom, déplacement, survol lié —, grande instance
   dans le Worker, anglais et petite largeur).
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
  await p.click("#tab-tasks"); await attendPareto(p);
  return { ctx, p, errs };
}
const etat = p => p.evaluate(() => ({ mode: TachesUI.state.mode, pol: TachesUI.state.pol, N: TachesUI.instance.taches.length, n: TachesUI.instance.n,
  m: Taches.machinesDe(TachesUI.instance), pmode: TachesUI.pareto && TachesUI.pareto.mode, info: document.getElementById("tkinfo").textContent }));
/** Attend la fin des calculs de la vue Pareto (et de l'énumération exacte si elle est lancée), puis le dessin */
async function attendPareto(p, timeout = 30000) {
  await p.waitForFunction(() => { const P = TachesUI.pareto, X = TachesUI.exact; return P && (P.trop || P.done >= P.total) && (!X || X.refus || X.fini); }, null, { timeout });
  await p.waitForTimeout(120);
}
/** Valeur d'un champ, puis l'événement (input pour les champs texte du générateur, change pour les listes et cases) */
async function regle(p, id, v, ev = "change") {
  await p.evaluate(([id, v, ev]) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [id, v, ev]);
  await p.waitForTimeout(60);
}
/** Instance générée par l'interface : réglages du générateur (champs texte), puis « Générer » */
async function genere(p, champs) {
  for (const [k, v] of Object.entries(champs)) await regle(p, "tkg-" + k, String(v), "input");
  await p.click("#tkgo"); await attendPareto(p, 60000);
}
/** Attend une autre instance que la version v0 (lecture de fichier : asynchrone), puis la vue Pareto */
async function attendInstance(p, v0) {
  await p.waitForFunction(v0 => TachesUI.instance.v !== v0, v0, { timeout: 20000 });
  await attendPareto(p);
}
const version = p => p.evaluate(() => TachesUI.instance.v);
const fichierTmp = nom => path.join(os.tmpdir(), `tk-${process.pid}-${nom}`);

test("UI 1. Onglet Tâches : ouverture, modes, vues retirées absentes, autres onglets inchangés", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } }), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(PAGE + "?lang=fr"); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => state.tab), "sim", "l'onglet par défaut reste la simulation");
    await p.click("#tab-tasks"); await attendPareto(p);
    assert.equal(await p.isVisible("#editor"), false, "les réglages du scénario sont masqués dans l'onglet Tâches");
    let s = await etat(p);
    assert.equal(s.mode, "constant"); assert.equal(s.pmode, "constant"); assert.equal(s.pol, "fifo");
    assert.match(s.info, /famille « base », graine 1/);
    assert.equal(s.m, 1, "une machine par défaut");
    // retirés : Gantt, liste des tâches, paramètres des agents, courbes u_i(t), critères, notes explicatives
    for (const id of ["c-tkgantt", "tkfoldtab", "tkfoldag", "tktable", "c-tku", "c-tkls", "tkcmax", "tkmodenote", "tkpolnote", "tkties",
      "tkreplaynote", "tkparaide", "tkrel", "tkvue"]) assert.equal(await p.$("#" + id), null, `#${id} retiré`);
    assert.equal(await p.$("#v-tasks .tkinfo"), null, "aucune icône (i)");
    assert.equal(await p.locator("#v-tasks .card").count(), 3, "trois cartes : instance, réglages, efficacité vs équité");
    // modes : la vue Pareto est recalculée dans le mode choisi, avec les valeurs du moteur
    await p.selectOption("#tkmode", "age"); await attendPareto(p);
    assert.equal((await etat(p)).pmode, "age");
    await p.selectOption("#tkmode", "travail"); await attendPareto(p);
    assert.equal((await etat(p)).pmode, "travail");
    const r = await p.evaluate(() => { const P = TachesUI.pareto, k = P.pols.findIndex(q => q.id === "fifo"); return { inst: Taches.versJSON(TachesUI.instance), spec: P.pols[k].spec, res: P.res[k][0] }; });
    const att = T.evaluer(T.lireJSON(r.inst).inst, r.spec, "travail");
    assert.equal(r.res.sumWF, att.sumWF); assert.equal(r.res.aireMax, att.aireMax);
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
    await p.click("#tknext"); await attendPareto(p);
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
    await p.click("#tkgo"); await attendPareto(p);
    s = await etat(p); assert.equal(s.N, 120); assert.match(s.info, /queue lourde/);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 3. JSON : export (version 1, réglages et graine), import par bouton et par glisser-déposer, refus précis", { skip }, async () => {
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

test("UI 4. Plusieurs machines : vue Pareto, C_max et sa borne, plusieurs instances, exact et ses refus", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    // une machine : 36 politiques, choix de SPT dans le tableau, exact refusé au-delà de 9 tâches
    assert.equal(await p.evaluate(() => TachesUI.pareto.pols.length), 36);
    await p.click('#tkpts tr[data-id="spt"]'); await p.waitForTimeout(120);
    assert.equal((await etat(p)).pol, "spt");
    assert.match(await p.getAttribute('#tkpts tr[data-id="spt"]', "class"), /\bsel\b/);
    await regle(p, "tkexact", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.exact.refus), "trop");
    assert.equal(await p.isVisible("#tkparmsg"), true);
    // petite instance (8 tâches, une machine) : énumération complète
    // (une seule rafale de 8 tâches arrivées ensemble : beaucoup de choix d'ordre)
    await p.click('#tkg-arrivees button[data-v="rafales"]'); await regle(p, "tkg-rafale", "8", "input"); await regle(p, "tkg-etalement", "0", "input");
    await genere(p, { n: 2, m: 1, N: 8, graine: 9 }); await p.selectOption("#tkmode", "age"); await attendPareto(p);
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
    // trois machines, abscisse C_max : il varie d'une politique à l'autre, jamais sous la borne inférieure
    await genere(p, { n: 5, m: 3, N: 200, graine: 4 });
    await regle(p, "tkpx", "cmax"); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.done), 36);
    assert.match(await p.textContent("#tkpts thead"), /C\s*max/);
    const cm = await p.evaluate(() => ({ b: Taches.borneCmax(TachesUI.instance), bornes: TachesUI.pareto.bornes, xs: TachesUI.pareto.res.map(L => L[0].cmax) }));
    assert.deepEqual(cm.bornes, [cm.b]);
    assert.ok(cm.xs.every(c => c >= cm.b), `${cm.xs} ≥ ${cm.b}`);
    assert.ok(new Set(cm.xs).size > 1, "C_max dépend de la politique");
    // plusieurs instances : N = 3
    await regle(p, "tkN", 3); await regle(p, "tkmulti", true); await attendPareto(p);
    assert.equal(await p.evaluate(() => TachesUI.pareto.nInst), 3);
    assert.match(await p.textContent("#tkparstatus"), /N = 3/);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 5. Grande instance (10 000 tâches, 20 agents, 3 machines) : vue Pareto dans le Worker, page réactive", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    assert.equal(await p.evaluate(() => TachesUI.worker), true);
    for (const [k, v] of Object.entries({ n: 20, m: 3, N: 10000 })) await regle(p, "tkg-" + k, String(v), "input");
    const t0 = Date.now();
    await p.click("#tkgo");
    // le calcul est en cours dans le Worker et la page répond (un aller-retour rapide)
    const t1 = Date.now();
    assert.equal(await p.evaluate(() => TachesUI.pareto.done < TachesUI.pareto.total), true, "les politiques sont évaluées hors de la page");
    assert.ok(Date.now() - t1 < 1000, "la page répond pendant le calcul");
    await attendPareto(p, 120000);
    const duree = Date.now() - t0;
    const s = await etat(p);
    assert.equal(s.N, 10000); assert.equal(s.n, 20); assert.equal(s.m, 3);
    const ch = await p.evaluate(() => { const I = TachesUI.instance; return I.taches.reduce((a, x) => a + x.p, 0) / (3 * I.horizon); });
    assert.ok(Math.abs(ch - 0.9) / 0.9 < 0.01, `charge ${ch}`);
    assert.equal(await p.evaluate(() => TachesUI.pareto.done), 36);
    assert.ok(await p.evaluate(() => TachesUI.graphes.pareto.geo.length > 0 && TachesUI.graphes.pof.geo.length > 0), "les deux graphiques sont dessinés");
    assert.ok(duree < 60000, `${duree} ms`);
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

/** Étiquettes dessinées (frontière de Pareto ; le prix de l'équité n'en a pas) : jamais deux qui se recouvrent, toutes dans le cadre, aucune sur la marque d'une politique */
async function verifieEtiquettes(p, quoi) {
  const r = await p.evaluate(() => {
    const G = TachesUI.graphes.pareto, TG = TachesGraphes, E = TachesUI.graphes.etiquettes.pareto, c = { x: G.L, y: G.T0, w: G.pw, h: G.ph };
    const marques = G.geo.filter(o => o.membres && !o.hyb).map(o => ({ x: o.px - 3, y: o.py - 3, w: 6, h: 6 }));
    return { n: E.length, chev: TG.chevauchements(E).length, hors: E.filter(b => !TG.dedans(b, c)).length, surMarque: E.filter(b => marques.some(m => TG.coupe(b, m))).map(b => b.s) };
  });
  assert.equal(r.chev, 0, `${quoi} : étiquettes superposées`);
  assert.equal(r.hors, 0, `${quoi} : étiquette hors du cadre`);
  assert.deepEqual(r.surMarque, [], `${quoi} : étiquette sur une marque`);
  return r;
}
/** Géométrie d'un graphique (« par » : frontière de Pareto, « pof » : prix de l'équité) et position de son canvas */
const lit = (p, k) => p.evaluate(k => {
  const G = TachesUI.graphes[k === "par" ? "pareto" : "pof"], r = document.getElementById("c-tk" + k).getBoundingClientRect();
  return { L: G.L, T0: G.T0, pw: G.pw, ph: G.ph, c: G.c, v: G.v, init: G.init, rx: r.left, ry: r.top, W: r.width, H: r.height,
    tous: G.geo.map(o => ({ px: o.px, py: o.py })),
    geo: G.geo.filter(o => !o.exact && !o.bord).map(o => ({ px: o.px, py: o.py, r: o.r, hyb: !!o.hyb, ids: o.membres ? o.membres.map(q => q.id) : o.ids })) };
}, k);
/** Texte de l'infobulle d'un graphique, ou null si elle est cachée */
const tipDe = (p, k) => p.evaluate(k => { const el = document.getElementById("c-tk" + k).parentElement.querySelector(".tip"); return el && !el.hidden ? el.textContent : null; }, k);
/** Couleur (r + g + b + a) d'un pixel d'un canvas, en coordonnées CSS (canvas à l'échelle 1) */
const pixel = (p, k, x, y) => p.evaluate(([k, x, y]) => {
  const cv = document.getElementById("c-tk" + k), s = cv.width / cv.clientWidth, d = cv.getContext("2d").getImageData(Math.round(x * s), Math.round(y * s), 1, 1).data;
  return d[0] + d[1] + d[2] + d[3];
}, [k, x, y]);
/** Un endroit du tracé loin de toute marque (pour un double-clic qui ne choisit rien) */
function videDe(g) {
  for (let y = g.T0 + 10; y < g.T0 + g.ph - 10; y += 7) for (let x = g.L + 10; x < g.L + g.pw - 10; x += 7)
    if (g.tous.every(o => Math.hypot(o.px - x, o.py - y) > 24)) return { x: g.rx + x, y: g.ry + y };
  return null;
}
const memeVue = (a, b) => a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;

/**
 * Zoom et déplacement, les mêmes dans les deux graphiques : la molette zoome autour du pointeur (ce qui est dessous y
 * reste), glisser déplace (la vue reste dans le cadre complet), la carte apparaît au survol d'un point, le double-clic
 * rend la vue initiale, « + » zoome au centre, « Tout voir » montre le cadre complet.
 */
async function verifieZoom(p, k, mots) {
  await p.locator("#c-tk" + k).scrollIntoViewIfNeeded();
  const g0 = await lit(p, k);
  assert.deepEqual(g0.v, g0.init, `${k} : au départ, la vue initiale`);
  const complet = memeVue(g0.v, g0.c);
  assert.equal(await p.isDisabled(`#tk${k}z0`), complet); assert.equal(await p.isDisabled(`#tk${k}zmoins`), complet); assert.equal(await p.isDisabled(`#tk${k}zplus`), false);
  // molette vers le haut sur un point du milieu : la vue rétrécit sur les deux axes, autour du pointeur
  const pts = g0.geo.slice().sort((a, b) => a.px - b.px), cible = pts[Math.floor(pts.length / 2)];
  const mx = Math.round(g0.rx + cible.px), my = Math.round(g0.ry + cible.py);
  await p.mouse.move(mx, my);
  for (let q = 0; q < 3; q++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(60); }
  await p.waitForTimeout(120);
  const g1 = await lit(p, k), w0 = g0.v.x1 - g0.v.x0, h0 = g0.v.y1 - g0.v.y0, w1 = g1.v.x1 - g1.v.x0, h1 = g1.v.y1 - g1.v.y0;
  assert.ok(w1 < 0.5 * w0 && h1 < 0.5 * h0, `${k} : zoom ${w1} / ${w0}, ${h1} / ${h0}`);
  assert.equal(await p.isDisabled(`#tk${k}z0`), false); assert.equal(await p.isDisabled(`#tk${k}zmoins`), false);
  // ce qui était sous le pointeur y reste (la souris est posée sur un pixel entier, ses coordonnées le sont aussi)
  const ux = mx - g0.rx, uy = my - g0.ry, ax = g0.v.x0 + ((ux - g0.L) / g0.pw) * w0, ay = g0.v.y0 + (1 - (uy - g0.T0) / g0.ph) * h0;
  assert.equal(g1.L, g0.L, `${k} : le tracé ne bouge pas`);
  assert.ok(Math.abs(g1.L + ((ax - g1.v.x0) / w1) * g1.pw - ux) < 1e-6 && Math.abs(g1.T0 + (1 - (ay - g1.v.y0) / h1) * g1.ph - uy) < 1e-6, `${k} : le point visé reste sous le pointeur`);
  // la carte au survol du point
  const q = g1.geo.find(o => o.ids.join() === cible.ids.join());
  assert.ok(q, `${k} : le point visé est toujours visible`);
  await p.mouse.move(g1.rx + q.px + 1, g1.ry + q.py); await p.waitForTimeout(100);
  const tip = await tipDe(p, k);
  assert.ok(tip, `${k} : carte au survol`);
  for (const m of mots) assert.match(tip, m);
  // glisser : la vue se déplace d'autant (dans le cadre complet), sans changer d'étendue
  const x0 = g1.rx + g1.L + g1.pw / 2, y0 = g1.ry + g1.T0 + g1.ph / 2;
  await p.mouse.move(x0, y0); await p.mouse.down();
  for (let s = 1; s <= 6; s++) await p.mouse.move(x0 - 80 * s / 6, y0 + 30 * s / 6);
  await p.mouse.up(); await p.waitForTimeout(120);
  const g2 = await lit(p, k), borne = (v, a, b) => Math.min(b, Math.max(a, v));
  assert.ok(Math.abs(g2.v.x1 - g2.v.x0 - w1) < 1e-9 * w0 && Math.abs(g2.v.y1 - g2.v.y0 - h1) < 1e-9 * h0, `${k} : même étendue`);
  assert.ok(Math.abs(g2.v.x0 - borne(g1.v.x0 + (80 / g1.pw) * w1, g1.c.x0, g1.c.x1 - w1)) < 1e-9 * w0, `${k} : déplacement en x`);
  assert.ok(Math.abs(g2.v.y0 - borne(g1.v.y0 + (30 / g1.ph) * h1, g1.c.y0, g1.c.y1 - h1)) < 1e-9 * h0, `${k} : déplacement en y`);
  // double-clic (loin des marques) : la vue initiale
  const vide = videDe(g2);
  assert.ok(vide, `${k} : un endroit vide`);
  await p.mouse.dblclick(vide.x, vide.y); await p.waitForTimeout(120);
  assert.deepEqual((await lit(p, k)).v, g0.init, `${k} : double-clic, vue initiale`);
  // boutons : « + » zoome au centre, « Tout voir » montre le cadre complet
  await p.click(`#tk${k}zplus`); await p.waitForTimeout(120);
  const g3 = await lit(p, k);
  assert.ok(g3.v.x1 - g3.v.x0 < w0 && g3.v.y1 - g3.v.y0 < h0);
  await p.click(`#tk${k}z0`); await p.waitForTimeout(120);
  assert.deepEqual((await lit(p, k)).v, g0.c, `${k} : « Tout voir », le cadre complet`);
  assert.equal(await p.isDisabled(`#tk${k}z0`), true); assert.equal(await p.isDisabled(`#tk${k}zmoins`), true);
  await p.mouse.dblclick(vide.x, vide.y); await p.waitForTimeout(120);
  assert.deepEqual((await lit(p, k)).v, g0.init);
  await p.mouse.move(0, 0); await p.waitForTimeout(60);
}
/** Clic sur une marque de la frontière de Pareto (coordonnées de geo) */
async function cliqueMarque(p, filtre) {
  await p.locator("#c-tkpar").scrollIntoViewIfNeeded();
  const o = await p.evaluate(f => { const o = TachesUI.graphes.pareto.geo.find(new Function("o", "return " + f)); const r = document.getElementById("c-tkpar").getBoundingClientRect(); return o && { x: r.left + o.px, y: r.top + o.py }; }, filtre);
  assert.ok(o, `marque introuvable : ${filtre}`);
  await p.mouse.click(o.x, o.y); await p.waitForTimeout(150);
}

test("UI 6. Frontière de Pareto et prix de l'équité : même repère, zoom et déplacement dans les deux, survol lié, choix", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    // titres courts ; ni icône (i), ni sous-titre, ni « écart au meilleur », ni étiquettes de points dans le prix de l'équité
    assert.equal((await p.textContent(".tkpareto .chead .label")).trim(), "Efficacité vs équité");
    assert.equal((await p.textContent("#tkgpar .tkghead .label")).trim(), "Frontière de Pareto");
    assert.equal((await p.textContent("#tkgpof .tkghead .label")).trim(), "Prix de l'équité");
    assert.equal(await p.$(".tkpofsub"), null); assert.equal(await p.$("#tkrel"), null);
    assert.equal(await p.evaluate(() => "pof" in TachesUI.graphes.etiquettes), false, "aucune étiquette de point");
    assert.match(await p.textContent(".tkpied"), /molette : zoom · glisser : déplacer · double-clic : vue initiale/);
    assert.equal(await p.isVisible("#tkexactleg"), false, "pas de frontière exacte : pas de légende");
    // p, valuation et notion : seulement avec le critère qui s'en sert
    assert.equal(await p.isVisible("#tkpbox"), false); assert.equal(await p.isVisible("#tknvalbox"), false); assert.equal(await p.isVisible("#tknnotionbox"), false);
    await regle(p, "tkpy", "lp");
    assert.equal(await p.isVisible("#tkpbox"), true); assert.equal(await p.isVisible("#tknvalbox"), false);
    await regle(p, "tkpy", "notion");
    assert.equal(await p.isVisible("#tkpbox"), false); assert.equal(await p.isVisible("#tknvalbox"), true); assert.equal(await p.isVisible("#tknnotionbox"), true);
    await regle(p, "tkpy", "aireMax"); await attendPareto(p);
    // même repère : deux graphiques de même taille, tracés à la même hauteur ; un point par politique de la frontière
    const gp = await lit(p, "par"), gf = await lit(p, "pof");
    assert.equal(gp.H, gf.H); assert.ok(Math.abs(gp.W - gf.W) <= 1, `${gp.W} ≈ ${gf.W}`);
    assert.equal(gp.T0, gf.T0); assert.equal(gp.ph, gf.ph); assert.ok(Math.abs(gp.ry - gf.ry) < 0.5, "côte à côte");
    const nF = await p.evaluate(() => { const F = TachesUI.graphes.pareto.F; return TachesGraphes.vuePrix(F, F).pts.length; });
    assert.equal(gf.geo.length, nF, "un point par politique de la frontière");
    // mêmes marques : une politique classique de la frontière a le même rayon dans les deux graphiques
    const cl = gp.geo.find(o => !o.hyb && o.ids.length === 1 && gf.geo.some(f => f.ids.length === 1 && f.ids[0] === o.ids[0]));
    assert.ok(cl, "une politique classique de la frontière");
    const clf = gf.geo.find(f => f.ids.length === 1 && f.ids[0] === cl.ids[0]);
    assert.equal(cl.r, clf.r);
    // survol lié : survolée dans un graphique, la politique est cerclée dans l'autre et sa ligne du tableau s'allume
    const d = o => o.r + 3.5;   // un point de l'anneau, en diagonale (loin des traits horizontaux et verticaux)
    const pf0 = await pixel(p, "pof", clf.px + d(clf) / Math.SQRT2, clf.py - d(clf) / Math.SQRT2);
    await p.locator("#c-tkpar").scrollIntoViewIfNeeded();
    let g = await lit(p, "par"), o = g.geo.find(o => !o.hyb && o.ids[0] === cl.ids[0]);
    await p.mouse.move(g.rx + o.px, g.ry + o.py); await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(() => TachesUI.graphes.lien), cl.ids);
    assert.match(await p.getAttribute(`#tkpts tr[data-id="${cl.ids[0]}"]`, "class"), /\bhov\b/);
    assert.notEqual(await pixel(p, "pof", clf.px + d(clf) / Math.SQRT2, clf.py - d(clf) / Math.SQRT2), pf0, "anneau dans le prix de l'équité");
    await p.mouse.move(0, 0); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => TachesUI.graphes.lien), null);
    assert.equal(await p.locator("#tkpts tr.hov").count(), 0);
    assert.equal(await pixel(p, "pof", clf.px + d(clf) / Math.SQRT2, clf.py - d(clf) / Math.SQRT2), pf0, "anneau effacé");
    const pp0 = await pixel(p, "par", o.px + d(o) / Math.SQRT2, o.py - d(o) / Math.SQRT2);
    g = await lit(p, "pof");
    await p.mouse.move(g.rx + clf.px, g.ry + clf.py); await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(() => TachesUI.graphes.lien), cl.ids);
    assert.notEqual(await pixel(p, "par", o.px + d(o) / Math.SQRT2, o.py - d(o) / Math.SQRT2), pp0, "anneau dans la frontière de Pareto");
    await p.mouse.move(0, 0); await p.waitForTimeout(150);
    await p.hover(`#tkpts tr[data-id="${cl.ids[0]}"]`); await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(() => TachesUI.graphes.lien), cl.ids, "survol d'une ligne du tableau");
    await p.mouse.move(0, 0); await p.waitForTimeout(150);
    // clic dans le prix de l'équité : choisit la politique (tableau et réglages suivent)
    await p.locator("#c-tkpof").scrollIntoViewIfNeeded(); g = await lit(p, "pof");
    await p.mouse.click(g.rx + clf.px, g.ry + clf.py); await p.waitForTimeout(150);
    assert.equal((await etat(p)).pol, cl.ids[0]);
    assert.match(await p.getAttribute(`#tkpts tr[data-id="${cl.ids[0]}"]`, "class"), /\bsel\b/);
    assert.equal(await p.inputValue("#tkpol"), cl.ids[0]);
    await p.mouse.move(0, 0);
    // zoom et déplacement, les mêmes dans les deux graphiques
    await verifieZoom(p, "pof", [/gain d'équité/, /surcoût/, /Σ wjFj/]);
    await verifieZoom(p, "par", [/Σ wjFj/, /frustration max/, /sur la frontière de Pareto|dominée/]);
    await verifieEtiquettes(p, "instance par défaut");
    // regroupement : EDF et HRRN, à quelques pixels, partagent une marque et une étiquette ; le clic les fait défiler
    const etq = await p.evaluate(() => TachesUI.graphes.etiquettes.pareto.map(b => b.s));
    assert.ok(etq.includes("EDF · HRRN"), etq.join(" | "));
    await cliqueMarque(p, "o.membres && o.membres.length === 2 && o.membres[0].id === 'edf'");
    assert.equal((await etat(p)).pol, "edf");
    await cliqueMarque(p, "o.membres && o.membres.length === 2 && o.membres[0].id === 'edf'");
    assert.equal((await etat(p)).pol, "hrrn");
    await p.mouse.move(0, 0);
    // trois machines : des politiques hors de la vue initiale, posées au bord avec une flèche ; un clic sur le marqueur les choisit
    await regle(p, "tkg-famille", "queue_lourde");
    await genere(p, { n: 5, m: 3, N: 200, charge: "1,2", graine: 3 });
    const bords = await p.evaluate(() => TachesUI.graphes.pareto.geo.filter(o => o.bord).map(o => ({ ids: o.membres.map(q => q.id), ...o.bord })));
    assert.ok(bords.length >= 1, "au moins une politique hors de la vue initiale");
    assert.ok(bords.every(o => o.dx >= 0 && o.dy >= 0), "hors de la vue initiale : à droite ou au-dessus seulement");
    const lb = await p.evaluate(() => TachesUI.graphes.etiquettes.pareto.map(b => b.s).filter(s => /[→↑↗]/.test(s)));
    assert.ok(lb.length >= 1, "étiquettes des marqueurs de bord, avec une flèche");
    await verifieEtiquettes(p, "trois machines, vue initiale");
    const cible = bords.find(o => o.ids.length === 1) || bords[0];
    await cliqueMarque(p, `o.bord && o.membres[0].id === '${cible.ids[0]}'`);
    assert.equal((await etat(p)).pol, cible.ids[0]);
    assert.equal(await p.evaluate(() => TachesUI.graphes.pareto.geo.some(o => o.bord && o.membres.some(q => q.id === TachesUI.state.pol))), true, "le marqueur reste au bord, choisi");
    await p.click("#tkparz0"); await p.waitForTimeout(120);
    assert.equal(await p.evaluate(() => TachesUI.graphes.pareto.geo.some(o => o.bord)), false, "cadre complet : aucun marqueur de bord");
    await verifieEtiquettes(p, "trois machines, cadre complet");
    // exact (petite instance) : la légende de la frontière exacte apparaît ; les vues zoomées d'avant sont oubliées
    await p.click("#tkpofzplus"); await p.waitForTimeout(100);
    assert.equal(await p.isDisabled("#tkpofz0"), false);
    await regle(p, "tkg-famille", "base");
    await genere(p, { n: 3, m: 1, N: 8, graine: 1 }); await regle(p, "tkexact", true); await attendPareto(p);
    assert.equal(await p.isVisible("#tkexactleg"), true);
    assert.match(await p.textContent("#tkexactleg"), /frontière exacte/);
    for (const k of ["par", "pof"]) { const G = await lit(p, k); assert.deepEqual(G.v, G.init, `${k} : zoom oublié`); }
    assert.equal(await p.isDisabled("#tkpofz0"), true);
    assert.ok(await p.evaluate(() => TachesUI.graphes.pof.geo.some(o => o.exact)), "points exacts au survol");
    await verifieZoom(p, "pof", [/gain d'équité/, /surcoût/]);
    await verifieZoom(p, "par", [/Σ wjFj/]);
    await verifieEtiquettes(p, "exact");
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 7. Anglais et petite largeur : textes traduits, graphiques l'un sous l'autre, pas d'erreur", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b, "en");
    assert.equal(await p.textContent("#tab-tasks"), "Tasks");
    assert.match(await p.textContent("#tkinfo"), /generated: “base” family, seed 1/);
    assert.match(await p.textContent("#tkstats"), /target\s*0\.90/);
    assert.equal((await p.textContent("#tkgpar .tkghead .label")).trim(), "Pareto frontier");
    assert.equal((await p.textContent("#tkgpof .tkghead .label")).trim(), "Price of fairness");
    assert.equal((await p.textContent("#tkparz0")).trim(), "See all");
    assert.match(await p.textContent(".tkpied"), /wheel: zoom · drag: pan · double-click: initial view/);
    await genere(p, { m: 2 }); await attendPareto(p);
    await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(300);
    await attendPareto(p);
    const [a, c] = await p.evaluate(() => ["c-tkpar", "c-tkpof"].map(id => document.getElementById(id).getBoundingClientRect().toJSON()));
    assert.ok(c.top >= a.bottom, "sous 900 px : l'un sous l'autre");
    assert.ok(await p.evaluate(() => TachesUI.graphes.pareto && TachesUI.graphes.pof), "les deux graphiques sont dessinés");
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});

test("UI 8. Modes et mémoire : liste groupée, formule et infobulle, γ, demi-vie, par agent ; vue Pareto et exact dans le réglage choisi", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { ctx, p, errs } = await ouvre(b);
    // liste déroulante groupée : Impatience, Retard, Relatif
    const groupes = await p.evaluate(() => Array.from(document.querySelectorAll("#tkmode optgroup"), g => [g.label, Array.from(g.children, o => o.value)]));
    assert.deepEqual(groupes, [["Impatience", ["constant", "age", "puissance", "etirement", "echeance"]], ["Retard", ["travail", "partdue"]], ["Relatif", ["bouchons"]]]);
    const vus = () => p.evaluate(() => ["tkgammabox", "tkhbox", "tkparagbox", "tkhag"].filter(id => !document.getElementById(id).hidden && document.getElementById(id).offsetParent));
    assert.deepEqual(await vus(), [], "rancunière, constant : aucun paramètre de plus");
    for (const mode of T.MODES) {
      await p.selectOption("#tkmode", mode); await attendPareto(p);
      const r = await p.evaluate(() => ({ pmode: TachesUI.pareto.mode, err: document.querySelectorAll("#tkmodef .katex-error").length, tex: !!document.querySelector("#tkmodef .katex"), titre: document.getElementById("tkmodef").title }));
      assert.equal(r.pmode, mode); assert.equal(r.err, 0); assert.ok(r.tex, `${mode} : formule`); assert.ok(r.titre.length > 10, `${mode} : infobulle`);
      assert.deepEqual(await vus(), mode === "puissance" ? ["tkgammabox"] : [], `${mode} : paramètres visibles`);
    }
    // demi-vie : h et « par agent » ; par agent : un champ par agent (vide : la demi-vie commune)
    await p.selectOption("#tkmode", "puissance"); await regle(p, "tkgamma", "1.5"); await p.selectOption("#tkmem", "demi"); await attendPareto(p);
    assert.deepEqual(await vus(), ["tkgammabox", "tkhbox", "tkparagbox"]);
    await regle(p, "tkh", "4"); await attendPareto(p);
    await regle(p, "tkparag", true); await attendPareto(p);
    assert.deepEqual(await vus(), ["tkgammabox", "tkhbox", "tkparagbox", "tkhag"]);
    assert.equal(await p.locator("#tkhag input").count(), 3);
    await p.evaluate(() => { const e = document.querySelector('#tkhag input[data-i="1"]'); e.value = "2.5"; e.dispatchEvent(new Event("change", { bubbles: true })); });
    await attendPareto(p);
    const r = await p.evaluate(() => {
      const P = TachesUI.pareto, k = P.pols.findIndex(q => q.id === "maxetat");
      return { inst: Taches.versJSON(TachesUI.instance), spec: P.pols[k].spec, res: P.res[k][0], st: TachesUI.state };
    });
    assert.deepEqual(r.inst.agents.map(a => a.h), [undefined, 2.5, undefined], "la demi-vie de B est dans l'instance (JSON)");
    assert.equal(r.st.gamma, 1.5); assert.equal(r.st.h, 4); assert.equal(r.st.parAgent, true);
    const att = T.evaluer(T.lireJSON(r.inst).inst, r.spec, { mode: "puissance", gamma: 1.5, demiVie: 4, parAgent: true }, { p: 2 });
    assert.equal(r.res.sumWF, att.sumWF); assert.equal(r.res.aireMax, att.aireMax);
    // une valeur refusée est signalée et ne change rien
    await p.evaluate(() => { const e = document.querySelector('#tkhag input[data-i="0"]'); e.value = "-1"; e.dispatchEvent(new Event("change", { bubbles: true })); });
    assert.equal(await p.getAttribute('#tkhag input[data-i="0"]', "aria-invalid"), "true");
    // les réglages sont gardés au rechargement
    await p.reload(); await p.waitForTimeout(300); await p.click("#tab-tasks"); await attendPareto(p);
    const s2 = await p.evaluate(() => ({ mode: TachesUI.state.mode, mem: TachesUI.state.memoire, h: TachesUI.state.h, g: TachesUI.state.gamma, hB: Taches.constantes(TachesUI.instance)[1].h }));
    assert.deepEqual(s2, { mode: "puissance", mem: "demi", h: 4, g: 1.5, hB: 2.5 });
    // exact : petite instance, mode part due avec mémoire
    await p.selectOption("#tkmode", "partdue"); await genere(p, { n: 2, m: 1, N: 7, graine: 3 }); await regle(p, "tkexact", true); await attendPareto(p, 60000);
    const x = await p.evaluate(() => ({ nb: TachesUI.exact.nb, fini: TachesUI.exact.fini, front: TachesUI.exact.res && TachesUI.exact.res.front.length }));
    assert.ok(x.fini && x.nb > 10 && x.front >= 1, JSON.stringify(x));
    assert.deepEqual(errs, []);
    await ctx.close();
  } finally { await b.close(); }
});
