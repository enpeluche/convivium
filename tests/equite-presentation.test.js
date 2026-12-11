/* =============================================================================
   Onglet Équité : présentation (aucun calcul ne change).
   1. L'échelle de couleur unique (couleurs-equite.js) : marges et taux de violation, gris sans valeur, contraste du texte.
   2. Frise et matrice d'envie alignées : pour chaque agent, sa ligne a le même haut et la même hauteur des deux côtés,
      à trois largeurs de fenêtre ; les en-têtes ont la même hauteur des deux côtés.
   3. Cases de la matrice carrées (à 1 px près), et aucun nombre ne déborde de sa case.
   4. Non-régression : les valeurs affichées (synthèse, matrice, indicateurs, identité) sont celles d'avant la refonte
      (tests/reference/equite-affichage.json, relevées sur 36 réglages).
   5. Unité des écarts convexes : instants à la puissance p, en exposant (p = 4 : instants⁴, pas instants^4,00).
   6. La matrice suit la notion : pour chaque instant et chaque agent i, la case la plus défavorable de la ligne i est
      l'opposée de la marge de i dans la frise (calcul exact, puis dans la page : valeur écrite et couleur) ; notion
      sans comparaison par paires : matrice masquée ; « envie brute » : l'ancien affichage.
   Lancer :  node --test tests/*.test.js   (2 à 6 : Playwright, s'il est installé ; sinon sautés, et ils le disent)
   ============================================================================= */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const CE = require("../simulateur/assets/couleurs-equite.js");

/* ---------------------------------------------------------------------------------------------------------------
   1. Couleurs
   --------------------------------------------------------------------------------------------------------------- */
const T = CE.TEINTES.clair, rgb = c => `rgb(${c.join(", ")})`;

test("1. Couleur d'une marge : rouge, du rouge vers l'orange, orange, de l'orange vers le vert, vert ; gris sans valeur", () => {
  const cas = [
    [-50, rgb(T.rouge), "violée de plus d'un service : rouge saturé"],
    [-1, rgb(T.rouge), "−1 : rouge saturé"],
    [-0.5, "rgb(248, 196, 164)", "à mi-chemin du rouge et de l'orange"],
    [0, rgb(T.orange), "0 : orange (respectée de justesse)"],
    [0.5, rgb(T.orange), "moins d'un service de marge : orange"],
    [1, rgb(T.orange), "1 : orange, début du dégradé vers le vert"],
    [3, "rgb(215, 220, 167)", "à mi-chemin de l'orange et du vert"],
    [10, rgb(T.vert), "au moins 5 services : vert saturé"],
    [5, rgb(T.vert), "5 : vert saturé"],
    [NaN, rgb(T.gris), "pas de valeur : gris"],
    [null, rgb(T.gris), "pas de valeur : gris"],
  ];
  for (const [m, attendu, quoi] of cas) assert.equal(CE.marge(m), attendu, `marge ${m} : ${quoi}`);
  assert.equal(CE.marge(-Infinity), rgb(T.rouge));
  assert.equal(CE.marge(Infinity), rgb(T.vert));
});

test("1. Couleur d'un taux de violation : 0 % vert, jusqu'à 5 % orange, de 5 à 50 % vers le rouge, au-delà rouge", () => {
  const cas = [
    [0, rgb(T.vert), "jamais violée : vert"],
    [0.003, rgb(T.orange), "0,3 % : orange"],
    [0.05, rgb(T.orange), "5 % : orange"],
    [0.2, "rgb(249, 202, 159)", "20 % : un tiers du chemin de l'orange au rouge"],
    [0.5, rgb(T.rouge), "50 % : rouge"],
    [1, rgb(T.rouge), "100 % : rouge"],
    [NaN, rgb(T.gris), "pas de valeur : gris"],
  ];
  for (const [f, attendu, quoi] of cas) assert.equal(CE.taux(f), attendu, `taux ${f} : ${quoi}`);
});

test("1. Les seuils sont des constantes ; thème sombre ; légende ; contraste du texte d'au moins 7:1 partout", () => {
  assert.deepEqual(CE.MARGE, { rouge: -1, zero: 0, un: 1, vert: 5 });
  assert.deepEqual(CE.TAUX, { orange: 0.05, rouge: 0.5 });
  const S = CE.TEINTES.sombre;
  assert.equal(CE.marge(-50, "sombre"), rgb(S.rouge));
  assert.equal(CE.marge(0.5, "sombre"), rgb(S.orange));
  assert.equal(CE.marge(10, "sombre"), rgb(S.vert));
  assert.equal(CE.taux(0, "sombre"), rgb(S.vert));
  assert.equal(CE.marge(NaN, "sombre"), rgb(S.gris));
  // repères de la légende, dans l'ordre, et les trois mots qui couvrent la barre
  assert.deepEqual(CE.REPERES, [-1, 0, 1, 5]);
  const P = CE.REPERES.map(CE.position);
  assert.deepEqual(P, [0.14, 0.32, 0.5, 0.86]);
  assert.deepEqual(CE.MOTS.map(m => m[0]), ["eq_viol", "eq_justesse", "eq_resp"]);
  assert.equal(CE.MOTS[0][1], 0); assert.equal(CE.MOTS[2][2], 1);
  assert.match(CE.degrade(), /^linear-gradient\(90deg, rgb\(244, 178, 178\) 0\.0%, .* rgb\(178, 226, 184\) 100\.0%\)$/);
  // contraste (WCAG) du texte normal sur tout le dégradé, dans les deux thèmes
  const lum = c => { const l = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((u, v) => v - u); return (x + 0.05) / (y + 0.05); };
  const lire = s => s.match(/\d+/g).map(Number);
  for (const [theme, texte] of [["clair", [0x27, 0x1a, 0x38]], ["sombre", [0xec, 0xe8, 0xf5]]]) {
    for (let m = -3; m <= 7; m += 0.05) assert.ok(contraste(lire(CE.marge(m, theme)), texte) >= 7, `${theme}, marge ${m.toFixed(2)}`);
    for (let f = 0; f <= 1; f += 0.01) assert.ok(contraste(lire(CE.taux(f, theme)), texte) >= 7, `${theme}, taux ${f.toFixed(2)}`);
    assert.ok(contraste(lire(CE.marge(NaN, theme)), texte) >= 7, `${theme}, gris`);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
   2 à 4 : dans la page
   --------------------------------------------------------------------------------------------------------------- */
let pw = null;
try { pw = require("playwright"); } catch (e) { pw = null; }
const PAGE = "file://" + path.resolve(__dirname, "../simulateur/index.html");
const skip = pw ? false : "Playwright n'est pas installé";

async function ouvrir(b, scenario, width) {
  const p = await b.newPage({ viewport: { width, height: 1000 } }), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.goto(PAGE + "?scenario=" + scenario + "&lang=fr"); await p.waitForTimeout(400);
  await p.click("#tab-eq"); await p.waitForTimeout(200);
  return { p, errs };
}
/** Une valuation, une échelle et un instant (lecture arrêtée) */
/** Une valuation, une échelle, une notion, l'envie brute ou non, et un instant (lecture arrêtée) */
async function regler(p, { val, ech, t, notion = "ef1", brute = false }) {
  await p.evaluate(c => {
    if (playing) document.getElementById("play").click();
    if (c.val) { const s = document.getElementById("eqval"); s.value = c.val; s.dispatchEvent(new Event("change")); }
    if (c.ech) { const e = document.getElementById("eqech"); e.value = c.ech; e.dispatchEvent(new Event("change")); }
    const k = document.getElementById("eqnotion"); k.value = c.notion; k.dispatchEvent(new Event("change"));
    const b = document.getElementById("eqbrute"); if (b.checked !== c.brute) b.click();
    jump(c.t);
  }, { val, ech, t, notion, brute });
  await p.waitForTimeout(350);
}
/** Positions (haut, hauteur) des lignes de la frise et de la matrice, des en-têtes, et les cases de la matrice */
const geometrie = p => p.evaluate(() => {
  const R = e => e.getBoundingClientRect();
  const frise = [...document.querySelectorAll("#eqfchips .eqfrow")].map(e => [+e.dataset.agent, R(e).top, R(e).height]);
  const mat = [...document.querySelectorAll("#eqmat tbody tr")].map(e => [+e.dataset.agent, R(e).top, R(e).height]);
  const cases = [...document.querySelectorAll("#eqmat tbody td")].map(e => ({ w: R(e).width, h: R(e).height, deborde: e.scrollWidth > e.clientWidth, txt: e.textContent }));
  const H = parseFloat(getComputedStyle(document.getElementById("eqfm")).getPropertyValue("--eqh"));
  return { frise, mat, cases, H, canvas: R(document.getElementById("c-eqfrise")).top, geo: EqUI.frise,
    legende: [R(document.querySelector(".eqscale")).top, R(document.querySelector(".eqscale")).height],
    lettres: [R(document.querySelector("#eqmat thead tr")).top, R(document.querySelector("#eqmat thead tr")).height],
    titres: [R(document.querySelector(".eqfhead")).bottom, R(document.querySelector(".eqmhead")).bottom] };
});

const LARGEURS = [[700, "étroite"], [1100, "moyenne"], [1600, "large"]];
const REGLAGES = [{ sc: "fam5", val: "comptage", ech: "prefixe", t: 300 }, { sc: "trois", val: "comptage", ech: "fenetre", t: 37 },
  { sc: "fam5", val: "aire_n", ech: "prefixe", t: 3000 }];

test("2. Frise et matrice alignées : même haut et même hauteur pour chaque agent, à trois largeurs de fenêtre", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const [width, nom] of LARGEURS) {
      for (const r of REGLAGES) {
        const { p, errs } = await ouvrir(b, r.sc, width);
        await regler(p, r);
        const G = await geometrie(p), qui = `${nom} (${width} px), ${r.sc}, ${r.val}`;
        assert.ok(G.frise.length >= 3 && G.frise.length === G.mat.length, `${qui} : une ligne par agent des deux côtés`);
        for (let k = 0; k < G.frise.length; k++) {
          const [i, top, h] = G.frise[k], [j, topM, hM] = G.mat[k];
          assert.equal(i, j);
          assert.ok(Math.abs(top - topM) < 1, `${qui}, agent ${i} : haut ${top} (frise) contre ${topM} (matrice)`);
          assert.ok(Math.abs(h - hM) < 1 && Math.abs(h - G.H) < 1, `${qui}, agent ${i} : hauteur ${h} (frise) contre ${hM} (matrice), H = ${G.H}`);
        }
        // les cases dessinées de la frise : ligne i de i·H à (i + 1)·H depuis le haut du tracé, qui est celui de la ligne A
        assert.ok(Math.abs(G.canvas - G.frise[0][1]) < 1, `${qui} : le tracé commence à la ligne A`);
        assert.ok(G.geo && Math.abs(G.geo.rh - G.H) < 1e-9 && G.geo.T0 === 0, `${qui} : lignes du tracé de hauteur H`);
        // en-têtes : la légende a le haut et la hauteur de la ligne des lettres ; les titres finissent à la même hauteur
        assert.ok(Math.abs(G.legende[0] - G.lettres[0]) < 1 && Math.abs(G.legende[1] - G.lettres[1]) < 1, `${qui} : légende ${G.legende} contre lettres ${G.lettres}`);
        assert.ok(Math.abs(G.titres[0] - G.titres[1]) < 1, `${qui} : titres ${G.titres}`);
        assert.deepEqual(errs, []);
        await p.close();
      }
    }
  } finally { await b.close(); }
});

test("3. Cases de la matrice carrées (côté H, à 1 px près) ; aucun nombre ne déborde", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const [width, nom] of LARGEURS) {
      for (const r of [...REGLAGES, { sc: "fam5", val: "comptage", ech: "prefixe", t: 3000 }, { sc: "fam5", val: "ecarts", ech: "prefixe", t: 3000 }]) {
        const { p, errs } = await ouvrir(b, r.sc, width);
        await regler(p, r);
        const G = await geometrie(p), qui = `${nom} (${width} px), ${r.sc}, ${r.val}, t = ${r.t}`;
        assert.ok(G.cases.length > 0);
        for (const c of G.cases) {
          assert.ok(Math.abs(c.w / c.h - 1) * c.h <= 1, `${qui} : case ${c.w} × ${c.h}`);
          assert.ok(Math.abs(c.w - G.H) <= 1, `${qui} : côté ${c.w}, H = ${G.H}`);
          assert.ok(!c.deborde, `${qui} : « ${c.txt} » déborde`);
        }
        assert.deepEqual(errs, []);
        await p.close();
      }
    }
    // « −305 » tient dans une case de 44 px, en 12 px
    const { p } = await ouvrir(b, "fam5", 1100);
    await regler(p, { val: "comptage", ech: "prefixe", t: 300 });
    const m = await p.evaluate(() => { const td = document.querySelector("#eqmat tbody td:not(.diag)"); td.textContent = "−305"; return [td.scrollWidth, td.clientWidth, getComputedStyle(td).fontSize]; });
    assert.ok(m[0] <= m[1], `−305 : ${m[0]} > ${m[1]}`); assert.equal(m[2], "12px");
    await p.close();
  } finally { await b.close(); }
});

test("4. Non-régression : toutes les valeurs affichées sont celles d'avant la refonte (36 réglages ; matrice : envie brute)", { skip }, async () => {
  const REF = require("./reference/equite-affichage.json");
  const b = await pw.chromium.launch();
  try {
    for (const sc of ["fam5", "trois"]) {
      const { p, errs } = await ouvrir(b, sc, 1440);
      for (const r of REF.filter(r => r.sc === sc)) {
        await regler(p, { ...r, notion: "wprop", brute: true });     // les réglages du relevé : notion par défaut ; l'ancienne matrice
        const v = await p.evaluate(() => {
          const txt = L => [...L].map(e => e.textContent.trim());
          return {
            syn: [...document.querySelectorAll("#eqsyn tbody tr[data-notion]")].map(r => [r.dataset.notion, ...txt(r.querySelectorAll("td")).slice(1)]),
            mat: [...document.querySelectorAll("#eqmat tbody tr")].map(r => txt(r.querySelectorAll("td"))),
            ind: [...document.querySelectorAll("#eqind tbody tr, #eqind tfoot tr")].map(r => txt(r.querySelectorAll("td"))),
            id: txt(document.querySelectorAll("#eqidtab td.num")),
          };
        });
        const qui = `${r.sc}, ${r.val}, ${r.ech}, t = ${r.t}`;
        assert.deepEqual(v.syn, r.syn, `${qui} : synthèse`);
        assert.deepEqual(v.mat, r.mat, `${qui} : matrice`);
        assert.deepEqual(v.ind, r.ind, `${qui} : indicateurs`);
        assert.deepEqual(v.id, r.id, `${qui} : identité`);
      }
      assert.deepEqual(errs, []);
      await p.close();
    }
  } finally { await b.close(); }
});

test("5. Unité des écarts convexes : exposant p écrit en exposant (instants⁴), ^p s'il n'est pas entier", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    for (const [lang, u] of [["fr", "instants"], ["en", "steps"]]) {
      const { p, errs } = await ouvrir(b, "fam5", 1440);
      if (lang === "en") { await p.goto(PAGE + "?scenario=fam5&lang=en"); await p.waitForTimeout(400); await p.click("#tab-eq"); await p.waitForTimeout(200); }
      await regler(p, { val: "ecarts", ech: "prefixe", t: 300 });
      const lire = () => p.evaluate(() => [document.getElementById("eqscaleu").textContent, document.getElementById("eqsyntitle").textContent]);
      for (const [pv, attendu] of [["1", u], ["2", u + "²"], ["4", u + "⁴"], ["12", u + "¹²"], ["2.5", u + (lang === "en" ? "^2.5" : "^2,5")]]) {
        await p.fill("#eqp-p", pv); await p.press("#eqp-p", "Enter"); await p.waitForTimeout(300);
        const [legende, titre] = await lire();
        assert.equal(legende, attendu, `${lang}, p = ${pv} : légende`);
        assert.ok(titre.includes(attendu + ")"), `${lang}, p = ${pv} : titre « ${titre} »`);
      }
      assert.deepEqual(errs, []);
      await p.close();
    }
  } finally { await b.close(); }
});

/* ---------------------------------------------------------------------------------------------------------------
   6. Matrice selon la notion
   --------------------------------------------------------------------------------------------------------------- */
const Model = require("../simulateur/assets/model.js");
const E = require("../simulateur/assets/equite.js");
const id = n => Array.from({ length: n }, (_, i) => i);
const mk = (agents, extra = {}) => ({ agents: agents.map(([u0, lam, sig]) => ({ u0, lam, sig })), policy: "argmax", order: id(agents.length),
  chi: "prio", prio: id(agents.length), seed: 1, boosts: [], powers: [], ...extra });

test("6. Matrice selon la notion (calcul) : à chaque instant, max_j M[i][j] = −marge de i, exactement ; brute = envie()", () => {
  const CAS = [mk([[0, 1, 10], [0, 3, 20], [0, 1, 5], [0, 1, 4], [0, 3, 10]]), mk([[2, 1, 2], [0, 1, 2], [1, 1, 3]], { boosts: [{ agent: 0, t: 6, q: 1 }], powers: [{ f: 0.8, t0: 10, t1: 40 }] })];
  const VALS = ["comptage", "part", "aire_n", "utiles", "delai", "delai_cumul", { id: "ecarts", p: 2 }, { id: "pic", delta: 0.9 }, { id: "utiles", delta: 0.8 }, "rtv", "deficit"];
  let nb = 0;
  for (const cfg of CAS) {
    for (const droits of ["egaux", "besoin"]) {                    // droits inégaux : WEF et WEF1 diffèrent de EF et EF1
      const w = E.droits(droits, cfg.agents);
      for (const val of VALS) {
        const T = 90, tr = E.trajectoire(new Model.Sim(cfg), T), n = tr.n, pre = E.prefixe(tr, val, w, true), fen = E.fenetres(tr, val, w, 12);
        const K = E.notionsPour(val).filter(k => E.PAIRES.includes(k)), qui = `${JSON.stringify(val)}, ${droits}`;
        assert.ok(K.length >= 5, qui);
        for (const t of pre.times) {
          const V = E.valeursEnT(pre, t), I = fen.times.includes(t) ? E.instant(tr, val, w, t - 12, t) : null;
          for (const k of K) {
            for (const [res, vals, ech] of [[pre, V, "préfixe"], [fen, I, "fenêtre"]]) {
              if (!vals) continue;
              const M = E.matricePaires(k, vals, w, n);
              for (let i = 0; i < n; i++) {
                const pire = Math.max(...M[i].filter((_, j) => j !== i)), m = res.m[k][t * n + i];
                assert.ok(pire === -m, `${qui}, ${ech}, ${k}, t = ${t}, agent ${i} : ${pire} ≠ −(${m})`);
                assert.ok(Number.isNaN(M[i][i]));
                nb++;
              }
            }
          }
          // envie brute : l'ancienne matrice, quelle que soit la notion
          const B = E.matricePaires(null, V, w, n), A = E.envie(pre, t);
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (j !== i) assert.equal(B[i][j], A[i][j]);
        }
      }
    }
  }
  assert.ok(nb > 50000, `${nb} vérifications`);
});

test("6. Matrice selon la notion (page) : case la plus défavorable = −marge de la frise, valeur écrite et couleur ; masquée sinon", { skip }, async () => {
  const b = await pw.chromium.launch();
  try {
    const CAS = [{ sc: "fam5", val: "comptage", droits: "egaux", K: ["ef", "ef1", "efx", "wef", "wef1", "eq", "eq1"] },
      { sc: "trois", val: "utiles", droits: "besoin", K: ["ef", "ef1", "efx", "wef", "wef1"] }];
    const INSTANTS = [...Array.from({ length: 24 }, (_, k) => k + 1), 37, 100, 300];
    for (const c of CAS) {
      const { p, errs } = await ouvrir(b, c.sc, 1440);
      await p.evaluate(d => { const s = document.getElementById("eqdroits"); s.value = d; s.dispatchEvent(new Event("change")); }, c.droits);
      for (const ech of ["prefixe", "fenetre", "final"]) {
        for (const k of c.K) {
          await regler(p, { val: c.val, ech, t: 1, notion: k });
          // dans la page : chaque instant, deux images pour le rendu, puis la matrice lue et la marge de la frise
          const R = await p.evaluate(async L => {
            const image = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const nombre = s => Number(s.replace("−", "-").replace(",", "."));
            const out = [];
            for (const t of L) {
              jump(t); await image();
              const F = EqUI.frise;
              if (!F || !F.m || F.t !== t) { out.push({ t, saut: true }); continue; }
              const lignes = [...document.querySelectorAll("#eqmat tbody tr")].map(r => [...r.querySelectorAll("td:not(.diag)")]);
              out.push({ t, k: F.k, m: F.m, titre: document.getElementById("eqmattitle").textContent, cache: document.getElementById("eqmat").hidden,
                pire: lignes.map(L => { let best = null; for (const td of L) { const v = nombre(td.textContent); if (!best || v > best.v) best = { v, bg: td.style.background }; } return best; }),
                attendu: F.m.map(m => ({ v: nombre(Equite.format(-m, "fr")), bg: CouleursEquite.marge(m, CouleursEquite.theme()), nan: Number.isNaN(m) })) });
            }
            return out;
          }, INSTANTS);
          let vus = 0;
          for (const r of R) {
            if (r.saut) continue;
            const qui = `${c.sc}, ${c.val}, ${c.droits}, ${ech}, ${k}, t = ${r.t}`;
            assert.equal(r.k, k, qui); assert.ok(!r.cache, qui);
            assert.equal(r.titre, `Envie de i envers j — ${k.toUpperCase()}`, qui);
            r.attendu.forEach((a, i) => {
              if (a.nan) return;                                    // fenêtres : pas de marge avant la première fenêtre
              assert.equal(r.pire[i].v, a.v, `${qui}, agent ${i} : valeur`);
              assert.equal(r.pire[i].bg, a.bg, `${qui}, agent ${i} : couleur`);
              vus++;
            });
          }
          assert.ok(vus >= (ech === "final" ? 20 : 10), `${c.sc}, ${ech}, ${k} : ${vus} comparaisons`);
        }
      }
      // notions sans comparaison par paires : matrice masquée, la mention à sa place ; « envie brute » la remontre
      for (const k of ["wprop", "wprop1", "prop", "couverture"].filter(k => E.notionsPour(c.val).includes(k))) {   // celles de la valuation
        await regler(p, { val: c.val, ech: "prefixe", t: 300, notion: k });
        const r = await p.evaluate(() => [document.getElementById("eqmat").hidden, document.getElementById("eqmatvide").hidden,
          document.getElementById("eqmatvide").textContent, document.getElementById("eqmattitle").textContent]);
        assert.deepEqual(r, [true, false, "pas de comparaison par paires pour cette notion", `Envie de i envers j — ${k === "couverture" ? "Couverture" : k.toUpperCase()}`]);
        await regler(p, { val: c.val, ech: "prefixe", t: 300, notion: k, brute: true });
        const q = await p.evaluate(() => [document.getElementById("eqmat").hidden, document.getElementById("eqmatvide").hidden, document.getElementById("eqmattitle").textContent]);
        assert.deepEqual(q, [false, true, "Envie brute de i envers j"]);
      }
      assert.deepEqual(errs, []);
      await p.close();
    }
  } finally { await b.close(); }
});
