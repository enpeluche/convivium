/* =============================================================================
   Mode « Campagne » (simulateur/assets/campagne.js, campagne-figures.js, campagne-ui.js, experiences/campagne.js).
   Lancer :  node --test tests/*.test.js
   Les tests de la demande : une mesure ajoutée = un test sur un exemple fait à la main (M1–M7) ; les trois nombres sur
   un front écrit à la main (N1) ; déterminisme (D1) ; WebWorker et ligne de commande donnent le même brut.csv (W1) ;
   une instance de la campagne rejouée dans l'onglet Tâches donne les mêmes mesures (R1). Plus : générateur (loi
   lognormale, sans échéances, non-régression), lecture du JSON, préréglage, CSV, SHA-256, zip, figures, onglet.
   Les tests dans le navigateur demandent Playwright (pas une dépendance du projet : sans lui, ils sont sautés).
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const T = require("../simulateur/assets/taches.js");
const C = require("../simulateur/assets/campagne.js");
const F = require("../simulateur/assets/campagne-figures.js");

let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const skip = pw ? false : "Playwright n'est pas installé";
const RACINE = path.resolve(__dirname, "..");
const PAGE = "file://" + path.join(RACINE, "simulateur/index.html");
const CLI = path.join(RACINE, "experiences/campagne.js");
const sha = t => crypto.createHash("sha256").update(t).digest("hex");
const tmp = nom => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `cp-${nom}-`)); return d; };

/** Mini-campagne : 2 niveaux (CV 0,5 : exponentielle ; CV 2 : lognormale), 2 graines, toutes les familles */
const MINI = {
  version: 1, nom: "mini",
  base: { n: 3, m: 1, N: 30, charge: 0.9, loi: "exponentielle", moyenne: 5, cv: 1, arrivees: "poisson", poids: "un", echeances: false,
    concentration: 3, correlation: 0, mode: "age", memoire: "rancuniere" },
  graines: [7, 8],
  couples: [["sumF", "attenteMax"], ["sumF", "partDueMax"]],
  politiques: { familles: T.POLITIQUES.slice(), maxetat: ["u", "ulam"], alpha: { grille: "log", de: 0.1, a: 10, points: 5, zero: true },
    beta: { grille: "lineaire", de: 0, a: 1, points: 3 }, graineAlea: 1 },
  experiences: [{ id: "M1", titre: "Mini", question: "Le CV change-t-il les trois nombres ?", facteurs: [{ nom: "cv", niveaux: [0.5, 2] }] }],
};
const campMini = () => { const L = C.lire(MINI); assert.ok(L.camp, JSON.stringify(L.erreurs)); return L.camp; };

/** Lecture d'un CSV (guillemets « " » doublés) → tableau d'objets */
function lisCSV(t) {
  const L = [];
  let ligne = [], champ = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else q = false; } else champ += c; }
    else if (c === '"') q = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ); L.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); L.push(ligne); }
  const [tete, ...corps] = L;
  return corps.map(l => Object.fromEntries(tete.map((k, i) => [k, l[i]])));
}
const nombreCSV = s => (s === "" ? null : s === "inf" ? Infinity : s === "-inf" ? -Infinity : Number(s));

/** Lecture d'un .zip (méthode STORE) : { nom → Buffer }, en vérifiant les CRC et le répertoire central */
function lisZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, "fin du répertoire central");
  const n = buf.readUInt16LE(eocd + 10), taille = buf.readUInt32LE(eocd + 12), debut = buf.readUInt32LE(eocd + 16);
  assert.equal(debut + taille, eocd, "répertoire central contigu");
  const out = {};
  let p = debut;
  for (let k = 0; k < n; k++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, "entrée du répertoire central");
    const crc = buf.readUInt32LE(p + 16), lc = buf.readUInt32LE(p + 20), lnom = buf.readUInt16LE(p + 28), lx = buf.readUInt16LE(p + 30), lcom = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42), nom = buf.toString("utf8", p + 46, p + 46 + lnom);
    assert.equal(buf.readUInt32LE(off), 0x04034b50, `en-tête local de ${nom}`);
    assert.equal(buf.readUInt16LE(off + 8), 0, "méthode STORE");
    const ln = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), d = buf.subarray(off + 30 + ln + lxl, off + 30 + ln + lxl + lc);
    assert.equal(C.crc32(d), crc, `CRC de ${nom}`);
    out[nom] = Buffer.from(d);
    p += 46 + lnom + lx + lcom;
  }
  return out;
}

/* ---------- Mesures ajoutées : un exemple fait à la main ---------- */
/*
   Une machine, deux agents, FIFO (à r égal, l'indice) :
     j0 : agent A, r = 0, p = 3, d = 4, w = 2  → [0, 3)  : S = 0, C = 3, F = 3, F/p = 1,   T = 0
     j1 : agent B, r = 0, p = 1, d = 1, w = 1  → [3, 4)  : S = 3, C = 4, F = 4, F/p = 4,   T = 3
     j2 : agent B, r = 1, p = 2, d = 3, w = 1  → [4, 6)  : S = 4, C = 6, F = 5, F/p = 2,5, T = 3
*/
const MAIN = { n: 2, m: 1, taches: [{ a: 0, r: 0, p: 3, d: 4, w: 2 }, { a: 1, r: 0, p: 1, d: 1, w: 1 }, { a: 1, r: 1, p: 2, d: 3, w: 1 }] };
const fifo = (inst, mode) => T.ordonnancer(inst, { pol: "fifo" }, T.regle(mode, inst), { garde: true });

test("M0. L'exemple à la main est bien ordonnancé comme écrit", () => {
  assert.deepEqual(Array.from(fifo(MAIN, "age").C), [3, 4, 6]);
});
test("M1. Attente max : max_j (S_j − r_j) = max(0, 3, 3) = 3", () => {
  assert.equal(T.complements(MAIN, fifo(MAIN, "age")).attenteMax, 3);
});
test("M2. Étirement max : max_j F_j / p_j = max(1, 4, 2,5) = 4", () => {
  assert.equal(T.complements(MAIN, fifo(MAIN, "age")).etirementMax, 4);
});
test("M3. Max des agents de l'étirement moyen : A = 1, B = (4 + 2,5) / 2 = 3,25", () => {
  assert.equal(T.complements(MAIN, fifo(MAIN, "age")).etirementMoyMax, 3.25);
});
test("M4. Max des agents de Σ_t u_i / nombre de tâches de i (mode âge pondéré)", () => {
  // u_i(t) = Σ_{j de i, r_j ≤ t < C_j} w_j (t − r_j) :
  //   A : j0 en t = 0, 1, 2 → 2 · (0 + 1 + 2) = 6, une tâche → 6
  //   B : j1 en t = 0 … 3 → 0 + 1 + 2 + 3 = 6 ; j2 en t = 1 … 5 → 0 + 1 + 2 + 3 + 4 = 10 ; deux tâches → 16 / 2 = 8
  const R = fifo(MAIN, "age");
  assert.deepEqual(Array.from(T.critEtat(R, 0).aires), [6, 16]);
  assert.equal(T.complements(MAIN, R).aireParTacheMax, 8);
  // le mode de la campagne compte : échéance, c_j(t) = w_j (t − d_j)^+ : B = (0 + 0 + 1 + 2) + (0 + 0 + 0 + 1 + 2) = 6 → 3 ; A = 0
  assert.equal(T.complements(MAIN, fifo(MAIN, "echeance")).aireParTacheMax, 3);
});
test("M5. Retard max sur la part due : 1,5 (l'agent B, de t = 0 à 3), quel que soit le mode de la campagne", () => {
  // part due : u_i(t+1) = max(0, u_i(t) + λ_i(t) − k_i(t)), λ_i(t) = 1 / (nombre d'agents actifs) si i est actif ;
  // t = 0, 1, 2 : A et B actifs, A servi → u_B = 0,5 ; 1 ; 1,5 ; ensuite B seul, servi → u_B reste 1,5 ; u_A reste 0
  for (const mode of ["age", "constant", "partdue", "echeance"]) assert.equal(T.complements(MAIN, fifo(MAIN, mode)).partDueMax, 1.5, mode);
  // avec une mémoire dans la campagne, la mesure reste celle sans mémoire (δ = 1)
  const G = T.regle({ mode: "partdue", demiVie: 2 }, MAIN), R = T.ordonnancer(MAIN, { pol: "fifo" }, G, { garde: true });
  assert.equal(T.complements(MAIN, R).partDueMax, 1.5);
});
test("M6. Σ w_j T_j = 2 · 0 + 1 · 3 + 1 · 3 = 6", () => {
  assert.equal(T.complements(MAIN, fifo(MAIN, "age")).sumWT, 6);
});
test("M7. Diagnostic max_j F_j / max_j p_j = 5 / 3", () => {
  assert.equal(T.complements(MAIN, fifo(MAIN, "age")).fSurP, 5 / 3);
});
test("M8. Part due : la mesure rejouée = l'état d'une exécution en mode part due (même ordonnancement, m = 1 et m = 2)", () => {
  for (let g = 0; g < 6; g++) {
    const inst = T.generer({ ...T.GEN_DEF, n: 3, N: 40, m: 1 + (g % 2), graine: 50 + g });
    for (const pol of ["fifo", "spt", "edf"]) {
      const Ra = T.ordonnancer(inst, { pol }, T.regle("age", inst), { garde: true }), Rp = T.ordonnancer(inst, { pol }, T.regle("partdue", inst), { garde: true });
      assert.deepEqual(Array.from(Ra.C), Array.from(Rp.C), "les politiques classiques ne dépendent pas du mode");
      assert.equal(T.complements(inst, Ra).partDueMax, Math.max(...T.critEtat(Rp, 0).umax), `${pol}, graine ${50 + g}`);
    }
  }
});
test("M9. Les mesures de la campagne = celles de l'onglet Tâches (evaluer) + les compléments, sur les deux moteurs", () => {
  const inst = T.generer({ ...T.GEN_DEF, n: 4, N: 60, graine: 3 });
  for (const regle of [{ mode: "age" }, { mode: "age", demiVie: 20 }, { mode: "constant" }, { mode: "etirement" }]) {
    const G = T.regle(regle, inst);
    for (const spec of [{ pol: "fifo" }, { pol: "maxetat", norm: "ulam" }, { pol: "h_spt", alpha: 2 }]) {
      const o = C.mesurer(inst, spec, G, true), e = T.evaluer(inst, spec, regle, { p: 2 });
      for (const k of Object.keys(e)) if (C.MESURES.includes(k)) assert.equal(o[k], e[k], `${JSON.stringify(regle)} ${spec.pol} ${k}`);
      const R = T.ordonnancer(inst, spec, G, { garde: true, p: 2 }), c = T.complements(inst, R);
      for (const k of Object.keys(c)) assert.equal(o[k], c[k], `${JSON.stringify(regle)} ${spec.pol} ${k}`);
    }
  }
  // sans échéances : les mesures d'échéances sont vides
  const o = C.mesurer(inst, { pol: "fifo" }, T.regle("age", inst), false);
  for (const k of C.AVEC_ECHEANCES) assert.equal(o[k], null, k);
});

/* ---------- Les trois nombres ---------- */
test("N1. Trois nombres sur un front écrit à la main (4 politiques, plus une dominée)", () => {
  const pts = [{ id: "P1", x: 100, y: 50 }, { id: "P2", x: 100.5, y: 40 }, { id: "P3", x: 110, y: 20 }, { id: "P4", x: 150, y: 10 }, { id: "P5", x: 120, y: 30 }];
  const r = C.troisNombres(pts), pres = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-12, `${m} : ${a} ≠ ${b}`);
  assert.equal(r.taille, 4, "P5 est dominée par P3");
  assert.equal(r.xRef, 100); assert.equal(r.yRef, 50);
  // gain gratuit : P2 coûte 0,5 % (< 1 %) et gagne (50 − 40) / 50 = 20 %
  pres(r.gainGratuit, 0.2, "gain gratuit"); assert.equal(r.polGain, "P2");
  // coude, en coordonnées relatives (surcoût, y / y_A) : corde de (0, 1) à (0,5 ; 0,2) ; distance ∝ |0,5 (y/y_A − 1) + 0,8 surcoût|
  //   P2 : |0,5 · (−0,2) + 0,8 · 0,005| = 0,096 ; P3 : |0,5 · (−0,6) + 0,8 · 0,1| = 0,22 → P3 : surcoût 10 %, gain 60 %
  pres(r.coude, 0.1, "coût au coude"); pres(r.gainCoude, 0.6, "gain au coude"); assert.equal(r.polCoude, "P3");
  // prix maximal : la politique la plus équitable, P4 : surcoût 50 %, gain 80 %
  pres(r.prixMax, 0.5, "prix maximal"); pres(r.gainMax, 0.8, "gain maximal"); assert.equal(r.polPrix, "P4");
  // l'ordre des points ne compte pas
  assert.deepEqual(C.troisNombres(pts.slice().reverse()), r);
});
test("N2. Trois nombres : cas limites (un point, deux points, aucun gain gratuit, x_A = 0)", () => {
  const un = C.troisNombres([{ id: "a", x: 5, y: 3 }, { id: "b", x: 6, y: 3 }]);
  assert.equal(un.taille, 1); assert.equal(un.gainGratuit, 0); assert.equal(un.polGain, "a"); assert.equal(un.prixMax, 0); assert.ok(Number.isNaN(un.coude)); assert.equal(un.polCoude, "");
  const deux = C.troisNombres([{ id: "a", x: 10, y: 4 }, { id: "b", x: 12, y: 1 }]);
  assert.ok(Number.isNaN(deux.coude), "pas de coude sur deux points"); assert.equal(deux.gainGratuit, 0); assert.ok(Math.abs(deux.prixMax - 0.2) < 1e-12);
  const juste = C.troisNombres([{ id: "a", x: 100, y: 4 }, { id: "b", x: 101, y: 2 }]);
  assert.equal(juste.gainGratuit, 0, "un surcoût de 1 % exactement n'est pas « < 1 % »");
  const zero = C.troisNombres([{ id: "a", x: 0, y: 4 }, { id: "b", x: 1, y: 2 }]);
  assert.equal(zero.prixMax, Infinity);
  assert.equal(C.troisNombres([{ id: "a", x: NaN, y: 1 }]), null);
});
test("N3. synthese.csv : une ligne par (expérience, niveau, graine, couple), recalculée depuis brut.csv de CETTE instance", () => {
  const camp = campMini(), R = C.executer(camp), B = lisCSV(R.brut), S = lisCSV(R.synthese);
  assert.equal(S.length, 2 * 2 * 2, "2 niveaux × 2 graines × 2 couples");
  for (const s of S) {
    const L = B.filter(b => b.experience === s.experience && b.niveau === s.niveau && b.graine === s.graine);
    assert.equal(L.length, C.politiques(camp).length);
    const r = C.troisNombres(L.map(b => ({ id: b.politique, x: nombreCSV(b[s.efficacite]), y: nombreCSV(b[s.equite]) })));
    assert.equal(nombreCSV(s.gain_gratuit), r.gainGratuit); assert.equal(s.politique_gain_gratuit, r.polGain);
    assert.equal(nombreCSV(s.prix_max), r.prixMax); assert.equal(s.politique_prix_max, r.polPrix);
    assert.equal(nombreCSV(s.cout_coude), Number.isNaN(r.coude) ? null : r.coude); assert.equal(s.politique_coude, r.polCoude);
    assert.equal(+s.taille_front, r.taille);
  }
});
test("N4. Quantiles (type 7) et médiane", () => {
  assert.equal(C.quantile([1, 2, 3, 4, 5], 0.5), 3);
  assert.ok(Math.abs(C.quantile([1, 2, 3, 4], 0.1) - 1.3) < 1e-12);
  assert.equal(C.mediane([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(C.quantile([], 0.5)));
});

/* ---------- Déterminisme, ligne de commande ---------- */
let sortieCLI = null;
/** La mini-campagne par la ligne de commande (une fois par dossier) → { brut, synthese, json, dossier, sortie } */
function lanceCLI(dossier, args = []) {
  const f = path.join(dossier, "mini.json");
  fs.writeFileSync(f, JSON.stringify(MINI));
  const sortie = execFileSync(process.execPath, [CLI, f, "--sortie", path.join(dossier, "res"), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const lis = n => fs.readFileSync(path.join(dossier, "res", n), "utf8");
  return { brut: lis("brut.csv"), synthese: lis("synthese.csv"), json: JSON.parse(lis("campagne.json")), dossier: path.join(dossier, "res"), sortie };
}
test("D1. Déterminisme : la même campagne lancée deux fois (deux processus) donne le même brut.csv (hash)", () => {
  const a = lanceCLI(tmp("d1a")), b = lanceCLI(tmp("d1b"));
  assert.equal(sha(a.brut), sha(b.brut));
  assert.equal(sha(a.synthese), sha(b.synthese));
  // et dans ce processus, deux fois de suite, le même texte
  const camp = campMini(), r1 = C.executer(camp), r2 = C.executer(camp);
  assert.equal(sha(r1.brut), sha(a.brut)); assert.equal(sha(r2.brut), sha(a.brut));
  sortieCLI = a;
});
test("D2. Ligne de commande : estimation affichée, fichiers écrits, campagne.json complet", () => {
  const a = sortieCLI || lanceCLI(tmp("d2"));
  assert.match(a.sortie, /temps d'une instance : \d+ ms ; estimation : \d+ s/);
  assert.match(a.sortie, /fini en/);
  const B = lisCSV(a.brut), camp = campMini(), nPol = C.politiques(camp).length;
  assert.equal(B.length, 2 * 2 * nPol, "une ligne par (expérience, niveau, graine, politique)");
  for (const k of C.COL_BRUT) assert.ok(k in B[0], `colonne ${k}`);
  // CV 2 : lognormale de même moyenne, notée dans le CSV
  const ln = B.filter(b => b.niveau === "2"), ex = B.filter(b => b.niveau === "0.5");
  assert.ok(ln.every(b => b.loi === "lognormale" && b.cvLog === "2" && b.cv_vise === "2" && /lognormale/.test(b.note)));
  assert.ok(ex.every(b => b.loi === "exponentielle" && b.cv === "0.5" && b.cv_vise === "0.5" && b.note === ""));
  assert.ok(B.every(b => b.sumT === "" && b.lmax === "" && b.echeances === "false"), "sans échéances : mesures d'échéances vides");
  const J = a.json;
  assert.deepEqual(J.campagne, camp);
  assert.match(J.git || "", /^[0-9a-f]{40}(-modifie)?$/);
  assert.match(J.code, /^[0-9a-f]{64}$/);
  assert.ok(!Number.isNaN(Date.parse(J.date)));
  assert.equal(J.politiques.length, nPol);
  assert.equal(J.cases[0].cases[1].reglages.loi, "lognormale");
  const figs = fs.readdirSync(path.join(a.dossier, "figures"));
  assert.ok(figs.includes("M1-sumF-attenteMax.svg") && figs.includes("M1-sumF-partDueMax.svg"), figs.join(", "));
  if (pw) assert.ok(figs.includes("M1-sumF-attenteMax.png"), "PNG écrits par Chromium");
});
test("D3. Ligne de commande : campagne refusée → code 1 et les chemins des erreurs", () => {
  const d = tmp("d3"), f = path.join(d, "x.json");
  fs.writeFileSync(f, JSON.stringify({ ...MINI, couples: [["sumF", "pasUneMesure"]] }));
  let err = null;
  try { execFileSync(process.execPath, [CLI, f, "--sortie", path.join(d, "r")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { err = e; }
  assert.ok(err && err.status === 1);
  assert.match(err.stderr, /couples\[0\]\[1\] : mesure inconnue/);
});
test("D4. Empreinte du code : la même pour la ligne de commande et la page (textes des fonctions de module)", () => {
  const cli = require(CLI).empreinteCode();
  const Model = require("../simulateur/assets/model.js");
  // les textes tels que la page les voit : Function.prototype.toString des fonctions chargées par un <script>
  const ctx = vm.createContext({});
  for (const f of ["model.js", "taches.js", "campagne.js"]) vm.runInContext(fs.readFileSync(path.join(RACINE, "simulateur/assets", f), "utf8"), ctx, { filename: f });
  const page = C.empreinteCode([Model.mulberry.toString(), vm.runInContext("tachesModule.toString()", ctx), vm.runInContext("campagneModule.toString()", ctx)]);
  assert.equal(cli, page);
});

/* ---------- Lecture du JSON, préréglage ---------- */
test("J1. experiences/campagne_reference.json = le préréglage intégré, et il est accepté", () => {
  const o = JSON.parse(fs.readFileSync(path.join(RACINE, "experiences/campagne_reference.json"), "utf8"));
  assert.deepEqual(o, C.REFERENCE);
  const L = C.lire(o);
  assert.ok(L.camp, JSON.stringify(L.erreurs));
});
test("J2. Le préréglage : réglages, expériences, couples, politiques, graines", () => {
  const camp = C.lire(C.REFERENCE).camp;
  assert.deepEqual(camp.graines, Array.from({ length: 30 }, (_, k) => 1000 + k));
  assert.deepEqual(camp.experiences.map(x => x.id), ["E0", "E1", "E2", "E3", "E4", "E5", "E6"]);
  const R0 = C.resoudre(camp, camp.experiences[1], C.cases(camp.experiences[1])[2]);
  for (const [k, v] of Object.entries({ m: 1, n: 8, N: 200, charge: 0.9, loi: "exponentielle", cv: 1, arrivees: "poisson", poids: "un", echeances: false, concentration: 3, correlation: 0, memoire: "rancuniere" }))
    assert.equal(R0[k], v, k);
  const nb = x => C.cases(x).length;
  assert.deepEqual(camp.experiences.map(nb), [3, 5, 4, 9, 4, 2, 3]);
  assert.equal(C.plan(camp).length, 30 * (3 + 5 + 4 + 9 + 4 + 2 + 3));
  assert.equal(C.plan(camp, true).length, 3 * (3 + 5 + 4 + 9 + 4 + 2 + 3), "essai : 3 graines");
  // E6 : la mémoire sur la case κ = 10, corrélation = 1
  const E6 = camp.experiences[6], m = C.cases(E6).map(c => C.resoudre(camp, E6, c));
  assert.deepEqual(m.map(r => [r.memoire, r.concentration, r.correlation]), [["rancuniere", 10, 1], [500, 10, 1], [50, 10, 1]]);
  // E5 : poids variés, avec échéances, deux marges ; le couple (Σ wT, aire par tâche) en plus
  const E5 = camp.experiences[5], r5 = C.cases(E5).map(c => C.resoudre(camp, E5, c));
  assert.ok(r5.every(r => r.poids === "entiers" && r.poidsMax === 10 && r.echeances));
  assert.ok(r5[0].margeMax < r5[1].margeMin, "serrée < large");
  assert.deepEqual(E5.couplesEnPlus, [["sumWT", "aireParTacheMax"]]);
  assert.deepEqual(camp.couples, [["sumF", "attenteMax"], ["sumF", "etirementMax"], ["sumF", "etirementMoyMax"], ["sumF", "aireParTacheMax"], ["sumF", "partDueMax"]]);
  // E2 : CV 0,25 et 1 en exponentielle, 2 et 3 en lognormale de même moyenne
  const E2 = camp.experiences[2], r2 = C.cases(E2).map(c => C.resoudre(camp, E2, c));
  assert.deepEqual(r2.map(r => r.loi), ["exponentielle", "exponentielle", "lognormale", "lognormale"]);
  assert.deepEqual(r2.map(r => r.cvVise), [0.25, 1, 2, 3]);
  // E4 : ρ fixé, m varie
  const E4 = camp.experiences[4];
  assert.deepEqual(C.cases(E4).map(c => C.resoudre(camp, E4, c)).map(r => [r.m, r.charge]), [[1, 0.9], [2, 0.9], [4, 0.9], [10, 0.9]]);
  // α : grille log de 0 à 20, le 0 compris, 40 points
  const a = C.grille(camp.politiques.alpha);
  assert.equal(a.length, 40); assert.equal(a[0], 0); assert.equal(a[a.length - 1], 20);
  for (let k = 2; k < a.length; k++) assert.ok(Math.abs(a[k] / a[k - 1] - a[2] / a[1]) < 1e-2, "pas logarithmique");
  // toutes les familles
  const P = C.politiques(camp);
  assert.deepEqual([...new Set(P.map(p => p.famille))].sort(), T.POLITIQUES.slice().sort());
  assert.equal(P.filter(p => p.famille === "h_spt").length, 40); assert.equal(P.filter(p => p.famille === "h_wspt").length, 40);
});
test("J3. Campagnes refusées : chaque erreur a un chemin et un message en français", () => {
  const cas = [
    [{ ...MINI, inconnu: 1 }, "inconnu", /champ inconnu/],
    [{ ...MINI, version: 2 }, "version", /version attendue/],
    [{ ...MINI, couples: [["sumF"]] }, "couples[0]", /paire/],
    [{ ...MINI, base: { ...MINI.base, N: 0 } }, "experiences[0] (0.5)", /générateur : N/],
    [{ ...MINI, base: { ...MINI.base, mode: "x" } }, "base.mode", /mode inconnu/],
    [{ ...MINI, couples: [["sumT", "attenteMax"]] }, "experiences[0] (0.5)", /sumT demande des échéances/],
    [{ ...MINI, graines: [1, 1] }, "graines", /double/],
    [{ ...MINI, experiences: [...MINI.experiences, MINI.experiences[0]] }, "experiences[1].id", /double/],
    [{ ...MINI, experiences: [{ ...MINI.experiences[0], facteurs: [] }] }, "experiences[0].facteurs", /un ou deux/],
    [{ ...MINI, experiences: [{ ...MINI.experiences[0], facteurs: [{ nom: "toto", niveaux: [1] }] }] }, "experiences[0].facteurs[0].nom", /réglage inconnu/],
    [{ ...MINI, experiences: [{ ...MINI.experiences[0], figures: ["chaleur"] }] }, "experiences[0].figures", /deux facteurs/],
    [{ ...MINI, politiques: { ...MINI.politiques, familles: ["fifo", "xx"] } }, "politiques.familles[1]", /famille inconnue/],
    [{ ...MINI, politiques: { ...MINI.politiques, alpha: { grille: "log", de: 0, a: 1, points: 3 } } }, "politiques.alpha.de", /de > 0/],
    [[], "", /objet JSON/],
  ];
  for (const [o, chemin, re] of cas) {
    const L = C.lire(o);
    assert.ok(L.erreurs, `refusée : ${chemin}`);
    assert.ok(L.erreurs.some(e => e.chemin === chemin && re.test(e.message)), `${chemin} ${re} : ${JSON.stringify(L.erreurs)}`);
  }
  // graines absentes : 1000 … 1029
  const { graines, ...sans } = MINI;
  assert.deepEqual(C.lire(sans).camp.graines, C.GRAINES_DEF);
});
test("J4. Plan : produit cartésien, premier facteur à l'extérieur ; instances communes calculées une seule fois", () => {
  const x = { facteurs: [{ nom: "concentration", niveaux: [1, 3] }, { nom: "correlation", niveaux: [0, 0.5, 1] }] };
  assert.deepEqual(C.cases(x).map(c => c.valeurs), [[1, 0], [1, 0.5], [1, 1], [3, 0], [3, 0.5], [3, 1]]);
  const camp = C.lire({ ...MINI, experiences: [MINI.experiences[0], { id: "M2", titre: "b", question: "q ?", facteurs: [{ nom: "cv", niveaux: [2, 3] }] }] }).camp;
  const X = C.executeur(camp);
  while (X.fait < X.total) X.suivant();
  const r = X.resultats();
  assert.equal(r.n, 8); assert.equal(r.uniques, 6, "CV 2 : mêmes réglages, mêmes graines dans M1 et M2");
  const B = lisCSV(r.brut), un = b => JSON.stringify(Object.entries(b).filter(([k]) => !["experience"].includes(k)));
  const m1 = B.filter(b => b.experience === "M1" && b.niveau === "2").map(un), m2 = B.filter(b => b.experience === "M2" && b.niveau === "2").map(un);
  assert.deepEqual(m1, m2);
});
test("J5. Estimation avant de lancer : une instance mesurée par expérience, instances reprises non comptées", () => {
  const camp = C.lire({ ...MINI, experiences: [MINI.experiences[0], { id: "M2", titre: "b", question: "q ?", facteurs: [{ nom: "cv", niveaux: [2, 3] }] }] }).camp;
  let t = 0;
  const E = C.estimer(camp, false, () => (t += 5));       // chaque mesure dure 5 « ms »
  assert.equal(E.n, 8); assert.equal(E.uniques, 6); assert.equal(E.parInstance, 5); assert.equal(E.total, 5 * 6);
  assert.equal(C.estimer(camp, true, () => (t += 5)).n, 8, "deux graines : l'essai garde les deux");
});
test("J6. CSV : valeurs vides, infinies, guillemets", () => {
  assert.equal(C.valeurCSV(null), ""); assert.equal(C.valeurCSV(NaN), ""); assert.equal(C.valeurCSV(Infinity), "inf");
  assert.equal(C.valeurCSV("a,b"), '"a,b"'); assert.equal(C.valeurCSV('a"b'), '"a""b"'); assert.equal(C.valeurCSV(0.1 + 0.2), "0.30000000000000004");
  assert.deepEqual(lisCSV("a,b\n\"x,1\",\"y\"\"z\"\n"), [{ a: "x,1", b: 'y"z' }]);
});
test("J7. texteJSON : relu par JSON.parse, il redonne l'objet", () => {
  const o = { a: [1, 2, [3, { b: "x\"y" }]], c: { d: null, e: [], f: {} }, g: "é" };
  assert.deepEqual(JSON.parse(C.texteJSON(o)), o);
  assert.deepEqual(JSON.parse(C.texteJSON(C.REFERENCE)), C.REFERENCE);
});

/* ---------- SHA-256, CRC, zip ---------- */
test("Z1. SHA-256 et CRC-32 : comparés à node:crypto et à la valeur de contrôle", () => {
  for (const s of ["", "abc", "é·≈ 🙂", "x".repeat(55), "y".repeat(56), "z".repeat(64), "w".repeat(1000)]) assert.equal(C.sha256(s), sha(s), JSON.stringify(s.slice(0, 10)));
  const b = crypto.randomBytes(3001);
  assert.equal(C.sha256(new Uint8Array(b)), sha(b));
  assert.equal(C.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});
test("Z2. Archive zip : lisible, noms UTF-8, contenus et CRC exacts", () => {
  const png = new Uint8Array(crypto.randomBytes(500));
  const L = [{ nom: "brut.csv", donnees: "a,b\n1,2\n" }, { nom: "figures/é.svg", donnees: "<svg/>" }, { nom: "figures/x.png", donnees: png }];
  const z = lisZip(Buffer.from(C.zip(L, new Date(2026, 0, 2, 3, 4, 6))));
  assert.deepEqual(Object.keys(z), ["brut.csv", "figures/é.svg", "figures/x.png"]);
  assert.equal(z["brut.csv"].toString(), "a,b\n1,2\n");
  assert.equal(z["figures/é.svg"].toString(), "<svg/>");
  assert.ok(Buffer.from(png).equals(z["figures/x.png"]));
});

/* ---------- Générateur : loi lognormale, sans échéances, rien de changé ailleurs ---------- */
test("G1. Loi lognormale : moyenne et CV visés (arrondis à l'entier près), valeurs ≥ 1", () => {
  for (const cv of [2, 3]) {
    const I = T.generer({ ...T.GEN_DEF, loi: "lognormale", cvLog: cv, moyenne: 20, N: 20000, n: 4, graine: 11 }), p = I.taches.map(t => t.p);
    const m = p.reduce((s, x) => s + x, 0) / p.length, sd = Math.sqrt(p.reduce((s, x) => s + (x - m) ** 2, 0) / p.length);
    assert.ok(Math.abs(m / 20 - 1) < 0.08, `moyenne ${m}`);
    assert.ok(Math.abs(sd / m / cv - 1) < 0.15, `CV ${sd / m} pour ${cv}`);
    assert.ok(p.every(x => Number.isInteger(x) && x >= 1));
  }
  assert.ok(T.normGen({ ...T.GEN_DEF, loi: "lognormale", cvLog: 0 }, true).erreur, "CV hors bornes refusé");
});
test("G2. Sans échéances : d_j = LIM.d, EDF = FIFO ; avec échéances, rien ne change", () => {
  const g = { ...T.GEN_DEF, n: 3, N: 80, graine: 5 }, A = T.generer(g), B = T.generer({ ...g, echeances: false });
  assert.ok(B.taches.every(t => t.d === T.LIM.d));
  assert.deepEqual(B.taches.map(t => [t.a, t.r, t.p, t.w]), A.taches.map(t => [t.a, t.r, t.p, t.w]), "seules les échéances changent");
  const G = T.regle("constant", B);
  assert.deepEqual(Array.from(T.simuler(B, { pol: "edf" }, G).C), Array.from(T.simuler(B, { pol: "fifo" }, G).C));
});
/** taches.js tel qu'il était avant ce changement (main, 438b3a9), lu dans git ; null si git n'est pas là */
function tachesAvant() {
  let src;
  try { src = execFileSync("git", ["show", "438b3a9:simulateur/assets/taches.js"], { cwd: RACINE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch (e) { return null; }
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(RACINE, "simulateur/assets/model.js"), "utf8") + "\n;globalThis.Model = Model;", ctx);
  vm.runInContext(src + "\n;globalThis.Taches = Taches;", ctx);
  return ctx.Taches;
}
const Avant = tachesAvant();
test("G3. Rien de changé : mêmes instances et mêmes mesures qu'avant (main, 438b3a9), toutes familles et lois existantes", { skip: Avant ? false : "git ou le commit 438b3a9 absent" }, () => {
  for (const fam of T.NOMS_FAMILLES) for (const graine of [1, 2, 3]) for (const m of [1, 3]) {
    const g = { ...T.appliqueFamille(T.GEN_DEF, fam), graine, m, N: 60, n: 5 };
    const gAvant = { ...g }; delete gAvant.cvLog; delete gAvant.echeances;
    const a = T.generer(g), b = Avant.generer(gAvant);
    assert.equal(JSON.stringify(a.taches), JSON.stringify(b.taches), `${fam} ${graine} m=${m}`);        // (objets d'un autre contexte vm : comparés en texte)
    if (graine > 1) continue;
    for (const mode of [{ mode: "constant" }, { mode: "age", demiVie: 8 }, { mode: "partdue" }])
      for (const spec of [{ pol: "fifo" }, { pol: "maxetat" }, { pol: "h_wspt", alpha: 1.5 }, { pol: "alea", graineAlea: 2 }]) {
        const x = T.evaluer(a, spec, mode, { p: 2 }), y = Avant.evaluer(b, spec, mode, { p: 2 });
        assert.equal(JSON.stringify(x), JSON.stringify(y), `${fam} m=${m} ${mode.mode} ${spec.pol}`);
      }
  }
});

/* ---------- Figures ---------- */
test("F1. Figures : boîtes par couple, carte de chaleur à deux facteurs, diagnostic ; SVG bien formés", () => {
  const o = { ...MINI, experiences: [
    { ...MINI.experiences[0], figures: ["boites", "diagnostic"] },
    { id: "M3", titre: "c", question: "Deux facteurs ?", facteurs: [{ nom: "concentration", niveaux: [1, 10] }, { nom: "correlation", niveaux: [0, 1] }], figures: ["boites", "chaleur"] }] };
  const camp = C.lire(o).camp, R = C.executer(camp), L = F.figures(R.agregats, { lang: "fr", nGraines: 2 });
  assert.deepEqual(L.map(f => f.nom), ["M1-sumF-attenteMax", "M1-sumF-partDueMax", "M1-diagnostic", "M3-sumF-attenteMax", "M3-sumF-partDueMax",
    "M3-chaleur-sumF-attenteMax", "M3-chaleur-sumF-partDueMax"]);
  for (const f of L) {
    assert.match(f.svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="\d+" height="\d+"/);
    assert.ok(!/NaN|undefined|Infinity/.test(f.svg), `${f.nom} : valeur non finie dans le SVG`);
    assert.equal((f.svg.match(/<text/g) || []).length, (f.svg.match(/<\/text>/g) || []).length);
  }
  const boites = L[0].svg;
  assert.ok(boites.includes("Le CV change-t-il les trois nombres ?"), "titre = la question");
  for (const t of ["Gain gratuit", "Coût au coude", "Prix maximal", "CV des durées", "moustaches 10–90 %"]) assert.ok(boites.includes(t), t);
  const en = F.figures(R.agregats, { lang: "en", nGraines: 2 })[0].svg;
  for (const t of ["Free gain", "Cost at the knee", "Maximal price"]) assert.ok(en.includes(t), t);
});

/* ---------- Dans le navigateur ---------- */
/** Page neuve (stockage vide) ; errs : erreurs de la page */
async function ouvre(b, onglet = "#tab-camp") {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("console : " + m.text()); });
  await p.goto(PAGE + "?lang=fr"); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(200);
  await p.click(onglet);
  return { ctx, p, errs };
}

test("W1. WebWorker et ligne de commande : même brut.csv (et même synthese.csv) sur la mini-campagne", { skip }, async () => {
  const cli = sortieCLI || lanceCLI(tmp("w1"));
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvre(b), d = tmp("w1p"), f = path.join(d, "mini.json");
    fs.writeFileSync(f, JSON.stringify(MINI));
    await p.setInputFiles("#cpfile", f);
    await p.waitForFunction(() => CampagneUI.state.choix === "importe" && CampagneUI.estimation && CampagneUI.estimation.total !== undefined, null, { timeout: 30000 });
    assert.match(await p.textContent("#cpest"), /^4 instances · une instance ≈ \d+ ms · total ≈ \d+ m?s$/);
    await p.uncheck("#cpessai");
    await p.click("#cpgo");
    await p.waitForFunction(() => CampagneUI.resultats, null, { timeout: 60000 });
    assert.equal(await p.evaluate(() => CampagneUI.worker), true, "calcul dans un Worker");
    const r = await p.evaluate(() => ({ brut: CampagneUI.resultats.brut, synthese: CampagneUI.resultats.synthese }));
    assert.equal(sha(r.brut), sha(cli.brut), "brut.csv : Worker = ligne de commande");
    assert.equal(sha(r.synthese), sha(cli.synthese), "synthese.csv : Worker = ligne de commande");
    assert.equal(await p.$$eval("#cpfigs .cpfig svg", L => L.length), 2);
    // l'archive : les mêmes fichiers, PNG compris, et la même empreinte de code que la ligne de commande
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#cpdl")]);
    assert.match(dl.suggestedFilename(), /^campagne-\d{8}-\d{4}\.zip$/);
    const zf = path.join(d, "a.zip"); await dl.saveAs(zf);
    const z = lisZip(fs.readFileSync(zf));
    assert.deepEqual(Object.keys(z).sort(), ["brut.csv", "campagne.json", "figures/M1-sumF-attenteMax.png", "figures/M1-sumF-attenteMax.svg",
      "figures/M1-sumF-partDueMax.png", "figures/M1-sumF-partDueMax.svg", "synthese.csv"]);
    assert.equal(sha(z["brut.csv"]), sha(cli.brut));
    const J = JSON.parse(z["campagne.json"].toString());
    assert.equal(J.code, cli.json.code, "même empreinte du code de calcul");
    assert.deepEqual(J.campagne, cli.json.campagne);
    assert.equal(J.git, null);
    assert.ok(z["figures/M1-sumF-attenteMax.png"].subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "PNG");
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("R1. Une instance de la campagne, rejouée dans l'onglet Tâches (mêmes réglages, même graine), donne les mêmes mesures", { skip }, async () => {
  const camp = campMini(), R = C.executer(camp), B = lisCSV(R.brut).filter(b => b.niveau === "2" && b.graine === "8");
  const run = C.plan(camp).find(r => r.cell.etiquette === "2" && r.graine === 8), inst = T.generer({ ...Object.fromEntries(C.CLES_GEN.map(k => [k, run.R[k]])), graine: 8 });
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvre(b, "#tab-tasks");
    await p.waitForFunction(() => TachesUI.pareto && TachesUI.pareto.done >= TachesUI.pareto.total, null, { timeout: 30000 });
    // les réglages de la case « CV = 2 », saisis dans le générateur de l'onglet, puis « Générer »
    const regle = (id, v, ev) => p.evaluate(([id, v, ev]) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [id, v, ev]);
    await regle("tkg-loi", "lognormale", "change");
    for (const [k, v] of [["n", "3"], ["m", "1"], ["N", "30"], ["charge", "0,9"], ["moyenne", "5"], ["cvLog", "2"], ["graine", "8"]]) await regle("tkg-" + k, v, "input");
    await p.click('#tkg-arrivees button[data-v="poisson"]');
    await regle("tkg-echeances", false, "change");
    await regle("tkg-poids", "un", "change");
    await regle("tkg-concentration", String(await p.evaluate(() => [null, 100, 50, 20, 10, 5, 3, 2, 1.5, 1, 0.7, 0.5, 0.3, 0.2, 0.1].indexOf(3))), "input");
    await regle("tkg-correlation", "0", "input");
    await p.selectOption("#tkmode", "age");
    await p.click("#tkgo");
    await p.waitForFunction(() => TachesUI.instance.taches.length === 30 && TachesUI.pareto && TachesUI.pareto.mode === "age" && TachesUI.pareto.done >= TachesUI.pareto.total, null, { timeout: 30000 });
    const ui = await p.evaluate(() => ({ taches: TachesUI.instance.taches.map(t => [t.a, t.r, t.p, t.d, t.w]), gen: TachesUI.state.gen,
      res: TachesUI.pareto.pols.map((q, k) => ({ id: q.id === "maxetat" ? `maxetat:${q.spec.norm}` : q.id, m: TachesUI.pareto.res[k][0] })) }));
    assert.deepEqual(ui.taches, inst.taches.map(t => [t.a, t.r, t.p, t.d, t.w]), "même instance");
    const communs = ui.res.filter(q => B.some(b => b.politique === q.id));
    assert.ok(communs.length >= T.CLASSIQUES.length + 1, `politiques communes : ${communs.map(q => q.id).join(", ")}`);
    let n = 0;
    for (const q of communs) {
      const b = B.find(b => b.politique === q.id);
      for (const k of Object.keys(q.m)) {
        if (!C.MESURES.includes(k) || C.AVEC_ECHEANCES.includes(k)) continue;
        assert.ok(Object.is(nombreCSV(b[k]), q.m[k]), `${q.id} ${k} : campagne ${b[k]} ≠ onglet ${q.m[k]}`);
        n++;
      }
    }
    assert.ok(n >= 9 * communs.length, `${n} mesures comparées`);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});

test("U1. Onglet Campagne : préréglage, estimation, essai, Annuler, import refusé, anglais", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const { p, errs } = await ouvre(b);
    await p.waitForFunction(() => CampagneUI.estimation && CampagneUI.estimation.total !== undefined, null, { timeout: 30000 });
    assert.equal(await p.inputValue("#cpchoix"), "reference");
    assert.equal(await p.isChecked("#cpessai"), true, "essai coché par défaut");
    assert.match(await p.textContent("#cpest"), /^90 instances · une instance ≈ \d+ ms · total ≈ \d+ s$/);
    await p.uncheck("#cpessai");
    await p.waitForFunction(() => /^900 instances · une instance/.test(document.getElementById("cpest").textContent), null, { timeout: 30000 });
    await p.check("#cpessai");
    // Lancer, puis Annuler
    await p.click("#cpgo"); await p.waitForTimeout(600);
    assert.equal(await p.isVisible("#cpstop"), true); assert.equal(await p.isVisible("#cpgo"), false);
    assert.match(await p.textContent("#cpprogt"), /^\d+ \/ 90 instances · reste ≈ /);
    assert.equal(await p.isDisabled("#cpchoix"), true, "réglages bloqués pendant le calcul");
    await p.click("#cpstop");
    assert.equal(await p.evaluate(() => CampagneUI.enCours), false);
    assert.equal(await p.isVisible("#cpgo"), true); assert.equal(await p.isVisible("#cpprog"), false); assert.equal(await p.isVisible("#cpdl"), false);
    // l'estimation, interrompue par « Lancer », est refaite
    await p.waitForFunction(() => /^90 instances · une instance ≈ \d+ ms/.test(document.getElementById("cpest").textContent), null, { timeout: 30000 });
    // import : pas du JSON, puis une campagne refusée
    const d = tmp("u1"), f1 = path.join(d, "casse.json"), f2 = path.join(d, "faux.json");
    fs.writeFileSync(f1, "{"); fs.writeFileSync(f2, JSON.stringify({ ...MINI, couples: [["sumF", "xx"]] }));
    await p.setInputFiles("#cpfile", f1); await p.waitForTimeout(200);
    assert.match(await p.textContent("#cpmsg"), /casse\.json : ce n'est pas du JSON lisible/);
    await p.setInputFiles("#cpfile", f2); await p.waitForTimeout(200);
    assert.match(await p.textContent("#cpmsg"), /Campagne refusée : couples\[0\]\[1\] mesure inconnue/);
    assert.equal(await p.inputValue("#cpchoix"), "reference", "le préréglage reste choisi");
    // anglais
    await p.click('button[data-lang="en"]');
    await p.waitForTimeout(200);
    assert.equal((await p.textContent("#cpgo")).trim(), "Run");
    assert.match(await p.textContent("#cpest"), /^90 instances · one instance ≈ \d+ ms · total ≈ \d+ s$/);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
