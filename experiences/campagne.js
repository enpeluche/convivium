#!/usr/bin/env node
/* =============================================================================
   Campagne en ligne de commande : le même cœur que l'onglet « Campagne » (simulateur/assets/campagne.js), les
   mêmes fichiers.

     node campagne.js campagne_reference.json --sortie resultats/ [--essai] [--lang en]
     (préréglages : campagne_reference.json, campagne_c1.json, campagne_c2.json)

   --essai  3 graines au lieu de toutes (pour vérifier une campagne avant de la lancer)
   --lang   langue des figures (fr par défaut)
   Écrit dans le dossier de sortie : brut.csv, synthese.csv, analyse.csv, epsilon.csv (expériences avec ε),
   campagne.json et figures/*.svg ; figures/*.png aussi si
   Playwright est installé (rendu des SVG par Chromium ; sinon les PNG sont sautés, avec un message).
   Avant de lancer, mesure une instance de chaque expérience et affiche une estimation du temps total.
   Aucune dépendance (Node ≥ 18) ; Playwright est facultatif.
   ============================================================================= */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const RACINE = path.resolve(__dirname, "..");
const Campagne = require(path.join(RACINE, "simulateur/assets/campagne.js"));
const Figures = require(path.join(RACINE, "simulateur/assets/campagne-figures.js"));
const Model = require(path.join(RACINE, "simulateur/assets/model.js"));

/** Durée lisible : « 42 s », « 3 min 05 s » */
function duree(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${Math.max(1, s)} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
/** Texte d'une fonction de module, tel que Function.prototype.toString le donne dans la page */
function sourceFonction(fichier, nom) {
  const t = fs.readFileSync(path.join(RACINE, fichier), "utf8").replace(/\r\n/g, "\n"), a = t.indexOf(`function ${nom}()`), b = t.indexOf("\nconst ", a);
  return t.slice(a, b);
}
/** Empreinte du code de calcul, la même que dans la page (voir campagne-ui.js) */
const empreinteCode = () => Campagne.empreinteCode([Model.mulberry.toString(), sourceFonction("simulateur/assets/taches.js", "tachesModule"),
  sourceFonction("simulateur/assets/campagne.js", "campagneModule")]);
/** Hash git du dépôt (+ « -modifie » si l'arbre de travail a des changements), ou null */
function hashGit() {
  try {
    const h = execFileSync("git", ["rev-parse", "HEAD"], { cwd: RACINE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const sale = execFileSync("git", ["status", "--porcelain"], { cwd: RACINE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() !== "";
    return h + (sale ? "-modifie" : "");
  } catch (e) { return null; }
}
/** PNG des figures, par Chromium (Playwright), s'il est installé ; renvoie le nombre de PNG écrits, ou un message */
async function pngs(figs, dossier) {
  let pw;
  try { pw = require("playwright"); } catch (e) { return "Playwright absent : PNG non écrits (les SVG sont là)"; }
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage({ deviceScaleFactor: 2 });
    for (const f of figs) {
      const [, w, h] = f.svg.match(/width="(\d+)" height="(\d+)"/).map(Number);
      await p.setViewportSize({ width: w, height: h });
      await p.setContent(`<!DOCTYPE html><html><body style="margin:0">${f.svg}</body></html>`);
      await p.screenshot({ path: path.join(dossier, f.nom + ".png"), clip: { x: 0, y: 0, width: w, height: h } });
    }
  } finally { await b.close(); }
  return figs.length;
}

async function main(argv) {
  const args = argv.slice(2), opt = { essai: false, lang: "fr", sortie: "resultats" }, fichiers = [];
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    if (a === "--essai") opt.essai = true;
    else if (a === "--sortie") opt.sortie = args[++k];
    else if (a === "--lang") opt.lang = args[++k] === "en" ? "en" : "fr";
    else if (a === "-h" || a === "--aide") { console.log("node campagne.js campagne.json --sortie dossier/ [--essai] [--lang en]"); return 0; }
    else fichiers.push(a);
  }
  if (fichiers.length !== 1 || !opt.sortie) { console.error("usage : node campagne.js campagne.json --sortie dossier/ [--essai] [--lang en]"); return 2; }
  let o;
  try { o = JSON.parse(fs.readFileSync(fichiers[0], "utf8")); } catch (e) { console.error(`${fichiers[0]} : ${e.message}`); return 1; }
  const L = Campagne.lire(o);
  if (L.erreurs) { console.error(`${fichiers[0]} : campagne refusée`); for (const e of L.erreurs) console.error(`  ${e.chemin || "(racine)"} : ${e.message}`); return 1; }
  const camp = L.camp;

  const est = Campagne.estimer(camp, opt.essai, () => performance.now());
  console.log(`${camp.nom || fichiers[0]}${opt.essai ? " (essai, 3 graines)" : ""} : ${est.n} instances × ${Campagne.politiques(camp).length} politiques`);
  console.log(`temps d'une instance : ${Math.round(est.parInstance)} ms ; estimation : ${duree(est.total)}`);

  const t0 = performance.now(), tty = process.stderr.isTTY;
  let dernier = 0;
  const R = Campagne.executer(camp, { essai: opt.essai, progres: (fait, total) => {
    const t = performance.now();
    if (fait < total && t - dernier < 500) return;
    dernier = t;
    const reste = ((t - t0) / fait) * (total - fait), ligne = `${fait} / ${total} instances · reste ${duree(reste)}`;
    if (tty) process.stderr.write(`\r${ligne}   `); else if (fait === total) process.stderr.write(ligne + "\n");
  } });
  if (tty) process.stderr.write("\n");
  const ms = performance.now() - t0;

  const dossier = path.resolve(opt.sortie), dfig = path.join(dossier, "figures");
  fs.mkdirSync(dfig, { recursive: true });
  fs.writeFileSync(path.join(dossier, "brut.csv"), R.brut);
  fs.writeFileSync(path.join(dossier, "synthese.csv"), R.synthese);
  fs.writeFileSync(path.join(dossier, "analyse.csv"), R.analyse);
  if (R.epsilon) fs.writeFileSync(path.join(dossier, "epsilon.csv"), R.epsilon);
  const desc = Campagne.descriptif(camp, { date: new Date().toISOString(), git: hashGit(), code: empreinteCode(), essai: opt.essai });
  desc.execution = { environnement: `node ${process.version}`, duree_ms: Math.round(ms), instances: R.n, instances_calculees: R.uniques };
  fs.writeFileSync(path.join(dossier, "campagne.json"), Campagne.texteJSON(desc) + "\n");
  const figs = Figures.figures(R.agregats, { lang: opt.lang, nGraines: opt.essai ? Math.min(3, camp.graines.length) : camp.graines.length });
  for (const f of figs) fs.writeFileSync(path.join(dfig, f.nom + ".svg"), f.svg);
  const p = await pngs(figs, dfig);
  console.log(`fini en ${duree(ms)} (${R.uniques} instances calculées, ${R.n - R.uniques} reprises d'une autre expérience)`);
  console.log(`écrit dans ${dossier} : brut.csv, synthese.csv, analyse.csv, ${R.epsilon ? "epsilon.csv, " : ""}campagne.json, ${figs.length} figures SVG${typeof p === "number" ? ` et ${p} PNG` : ""}`);
  if (typeof p === "string") console.log(p);
  return 0;
}

if (require.main === module) main(process.argv).then(c => { process.exitCode = c; }, e => { console.error(e); process.exitCode = 1; });
module.exports = { main, empreinteCode, hashGit };
