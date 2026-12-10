/* =============================================================================
   Figures d'une campagne, en SVG écrit à la main (aucune dépendance ; page et Node) :
     boîtes      pour chaque expérience et chaque couple : les trois nombres (gain gratuit, coût au coude, prix
                 maximal) par niveau du facteur ; trait = médiane, boîte = quartiles, moustaches = quantiles 10–90 % ;
     chaleur     expérience à deux facteurs : prix maximal médian, case par case ;
     diagnostic  max F / max p par niveau : meilleure politique de l'instance, et médiane des politiques.
   Une seule teinte (l'accent du site) ; textes en encre de texte ; titre = la question de l'expérience.
   ============================================================================= */
"use strict";

function campagneFiguresModule() {
  const EQ = typeof Equite === "object" && Equite ? Equite : typeof require === "function" ? require("./equite.js") : null;
  const C = { fond: "#ffffff", texte: "#271a38", texte2: "#6c6479", grille: "#eeedf2", axe: "#bdb8c6", accent: "#7451eb", accentClair: "#e7e0fc", fonce: "#3d2794" };
  const FONT = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const TXT = {
    fr: {
      gain: "Gain gratuit", coude: "Coût au coude", prix: "Prix maximal", gainY: "gain d'équité (%)", coutY: "surcoût (%)",
      boites: "médiane · boîte 25–75 % · moustaches 10–90 %", graines: k => `${k} graine${k > 1 ? "s" : ""}`, chaleur: "prix maximal médian",
      diag: "max F / max p", diagMin: "meilleure politique", diagMed: "médiane des politiques", par: "par", n: k => `n = ${k}`,
      rancuniere: "rancunière", demiVie: h => `demi-vie ${h}`,
    },
    en: {
      gain: "Free gain", coude: "Cost at the knee", prix: "Maximal price", gainY: "fairness gain (%)", coutY: "extra cost (%)",
      boites: "median · box 25–75 % · whiskers 10–90 %", graines: k => `${k} seed${k > 1 ? "s" : ""}`, chaleur: "median maximal price",
      diag: "max F / max p", diagMin: "best policy", diagMed: "median of policies", par: "by", n: k => `n = ${k}`,
      rancuniere: "grudging", demiVie: h => `half-life ${h}`,
    },
  };
  const MESURES = {
    fr: { cmax: "C_max", sumC: "Σ C", sumWC: "Σ wC", sumF: "Σ F", sumWF: "Σ wF", lmax: "L_max", sumT: "Σ T", sumWT: "Σ wT", nRetard: "tâches en retard",
      frustMax: "max u", aireMax: "max Σₜ u", lp: "max ‖u‖₂", ecartAire: "écart des aires", wfMax: "max Σ wF", l2F: "(Σ wF²)^½", fMax: "max F",
      attenteMax: "attente max", etirementMax: "étirement max", etirementMoyMax: "max des agents de l'étirement moyen",
      aireParTacheMax: "max des agents de Σₜ u / nᵢ", partDueMax: "retard max sur la part due", fSurP: "max F / max p" },
    en: { cmax: "C_max", sumC: "Σ C", sumWC: "Σ wC", sumF: "Σ F", sumWF: "Σ wF", lmax: "L_max", sumT: "Σ T", sumWT: "Σ wT", nRetard: "late jobs",
      frustMax: "max u", aireMax: "max Σₜ u", lp: "max ‖u‖₂", ecartAire: "area gap", wfMax: "max Σ wF", l2F: "(Σ wF²)^½", fMax: "max F",
      attenteMax: "max wait", etirementMax: "max stretch", etirementMoyMax: "max over agents of mean stretch",
      aireParTacheMax: "max over agents of Σₜ u / nᵢ", partDueMax: "max lag behind due share", fSurP: "max F / max p" },
  };
  const FACTEURS = {
    fr: { cv: ["CV des durées", "CV"], charge: ["charge ρ", "ρ"], m: ["machines m", "m"], n: ["agents n", "n"], N: ["tâches N", "N"],
      concentration: ["concentration κ", "κ"], correlation: ["corrélation agent–taille c", "c"], memoire: ["mémoire", ""], marge: ["marge des échéances", ""],
      mode: ["mode", ""], moyenne: ["durée moyenne μ", "μ"] },
    en: { cv: ["CV of durations", "CV"], charge: ["load ρ", "ρ"], m: ["machines m", "m"], n: ["agents n", "n"], N: ["jobs N", "N"],
      concentration: ["concentration κ", "κ"], correlation: ["agent–size correlation c", "c"], memoire: ["memory", ""], marge: ["deadline slack", ""],
      mode: ["mode", ""], moyenne: ["mean duration μ", "μ"] },
  };
  const nomMesure = (k, lang) => MESURES[lang][k] || k;
  const nomFacteur = (f, lang) => f.libelle || (FACTEURS[lang][f.nom] || [f.nom])[0];
  const symbole = (f, lang) => (FACTEURS[lang][f.nom] || ["", ""])[1];
  const nombre = (v, lang) => (lang === "en" ? String(v) : String(v).replace(".", ","));
  /** Étiquette d'un niveau, dans la langue de la figure */
  function niveau(f, v, lang) {
    if (f.nom === "memoire") return v === "rancuniere" ? TXT[lang].rancuniere : typeof v === "number" ? TXT[lang].demiVie(nombre(v, lang)) : String(v);
    if (typeof v === "number") return nombre(v, lang);
    if (v === null) return "—";
    return String(v);
  }
  const fmt = (v, lang) => (EQ ? EQ.format(v, lang) : String(Math.round(v * 100) / 100));
  const pct = (v, lang) => `${fmt(100 * v, lang)} %`;
  /** Pas « rond » pour une étendue et un nombre de graduations visé */
  function pas(etendue, cible) {
    const brut = etendue / cible, p = Math.pow(10, Math.floor(Math.log10(brut)));
    return [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= brut) || 10 * p;
  }
  const graduations = (lo, hi, st) => { const L = []; for (let k = Math.ceil(lo / st - 1e-9); k * st <= hi + 1e-9; k++) L.push(+(k * st).toFixed(10)); return L; };
  /** Décimales d'un pas (2,5 : 1 ; 0,25 : 2) */
  const decimales = st => { const t = String(+st.toPrecision(6)); return t.includes(".") ? t.split(".")[1].length : 0; };
  const texteGrad = (v, st, lang) => nombre(+v.toFixed(decimales(st)), lang);
  const quantile = (s, q) => { if (!s.length) return NaN; const h = (s.length - 1) * q, a = Math.floor(h), b = Math.min(s.length - 1, a + 1); return s[a] + (h - a) * (s[b] - s[a]); };
  const resume = L => { const s = L.filter(Number.isFinite).sort((a, b) => a - b); return { n: s.length, q10: quantile(s, 0.1), q25: quantile(s, 0.25), q50: quantile(s, 0.5), q75: quantile(s, 0.75), q90: quantile(s, 0.9) }; };
  const svg = (w, h, corps) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${esc(FONT)}">` +
    `<rect width="${w}" height="${h}" fill="${C.fond}"/>${corps}</svg>`;
  const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 12}" fill="${o.fill || C.texte2}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""}${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ""}>${esc(s)}</text>`;
  const entete = (titre, sousTitre, w) => txt(16, 26, titre, { size: 16, fill: C.texte, weight: 600 }) + txt(16, 46, sousTitre, { size: 12 }) + (w ? "" : "");

  /**
   * Panneau de boîtes : cats = [{ l1, l2 (groupe, facultatif) }], vals = une liste de nombres par catégorie.
   * o = { titre, ylab, pct, ref (ligne horizontale), attendu (nombre de valeurs prévu par boîte), lang }.
   */
  function panneau(X, Y, w, h, cats, vals, o) {
    const lang = o.lang, m = { l: 50, r: 8, t: 34, b: cats.some(c => c.l2 !== undefined) ? 40 : 22 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
    const R = vals.map(resume), f = o.pct ? 100 : 1;
    const ok = R.filter(r => r.n > 0);
    let lo = Math.min(0, ...ok.map(r => r.q10)), hi = Math.max(...ok.map(r => r.q90), o.ref ?? -Infinity);
    if (!ok.length) { lo = 0; hi = 1; }
    if (!(hi > lo)) hi = lo + (o.pct ? 0.01 : 1);
    const st = pas((hi - lo) * f, 4) / f; lo = Math.floor(lo / st + 1e-9) * st; hi = Math.ceil(hi / st - 1e-9) * st;
    const sy = v => Y + m.t + ph - ((v - lo) / (hi - lo)) * ph, bande = pw / cats.length, cx = k => X + m.l + bande * (k + 0.5);
    let s = txt(X + m.l, Y + 14, o.titre, { size: 13, fill: C.texte, weight: 600 });
    for (const v of graduations(lo, hi, st)) {
      s += `<line x1="${X + m.l}" y1="${sy(v)}" x2="${X + m.l + pw}" y2="${sy(v)}" stroke="${C.grille}"/>`;
      s += txt(X + m.l - 6, sy(v) + 4, texteGrad(v * f, st * f, lang), { size: 11, anchor: "end" });
    }
    if (o.ref !== undefined && o.ref >= lo && o.ref <= hi) s += `<line x1="${X + m.l}" y1="${sy(o.ref)}" x2="${X + m.l + pw}" y2="${sy(o.ref)}" stroke="${C.axe}" stroke-dasharray="3 3"/>`;
    s += `<line x1="${X + m.l}" y1="${Y + m.t + ph}" x2="${X + m.l + pw}" y2="${Y + m.t + ph}" stroke="${C.axe}"/>`;
    s += txt(X + 13, Y + m.t + ph / 2, o.ylab, { size: 11, anchor: "middle", rot: -90 });
    const bw = Math.max(6, Math.min(26, bande * 0.5));
    R.forEach((r, k) => {
      const x = cx(k);
      if (r.n > 0) {
        s += `<line x1="${x}" y1="${sy(r.q10)}" x2="${x}" y2="${sy(r.q90)}" stroke="${C.accent}" stroke-width="1.5"/>`;
        s += `<rect x="${x - bw / 2}" y="${sy(r.q75)}" width="${bw}" height="${Math.max(1, sy(r.q25) - sy(r.q75))}" rx="2" fill="${C.accentClair}" stroke="${C.accent}" stroke-width="1"/>`;
        s += `<line x1="${x - bw / 2}" y1="${sy(r.q50)}" x2="${x + bw / 2}" y2="${sy(r.q50)}" stroke="${C.fonce}" stroke-width="2.5"/>`;
      }
      if (o.attendu && r.n < o.attendu) s += txt(x, Y + m.t - 6, TXT[lang].n(r.n), { size: 10, anchor: "middle" });
      s += txt(x, Y + m.t + ph + 15, cats[k].l1, { size: 11, anchor: "middle", fill: C.texte });
    });
    // deuxième ligne : groupes du premier facteur
    if (cats.some(c => c.l2 !== undefined)) {
      let k0 = 0;
      for (let k = 1; k <= cats.length; k++) if (k === cats.length || cats[k].l2 !== cats[k0].l2) {
        const xa = X + m.l + bande * k0, xb = X + m.l + bande * k;
        s += txt((xa + xb) / 2, Y + m.t + ph + 33, cats[k0].l2, { size: 11, anchor: "middle", fill: C.texte, weight: 600 });
        if (k < cats.length) s += `<line x1="${xb}" y1="${Y + m.t}" x2="${xb}" y2="${Y + m.t + ph + 36}" stroke="${C.grille}"/>`;
        k0 = k;
      }
    }
    return s;
  }
  /** Catégories (une par case) et titre de l'axe des niveaux */
  function categories(A, lang) {
    const [f1, f2] = A.facteurs;
    if (!f2) return { cats: f1.valeurs.map(v => ({ l1: niveau(f1, v, lang) })), axe: nomFacteur(f1, lang) };
    const cats = [];
    for (const v1 of f1.valeurs) for (const v2 of f2.valeurs) {
      const s1 = symbole(f1, lang);
      cats.push({ l1: niveau(f2, v2, lang), l2: (s1 ? `${s1} = ` : "") + niveau(f1, v1, lang) });
    }
    return { cats, axe: `${nomFacteur(f2, lang)}, ${TXT[lang].par} ${nomFacteur(f1, lang)}` };
  }
  function boites(A, c, lang, nGraines) {
    const T = TXT[lang], [cx, cy] = A.couples[c], { cats, axe } = categories(A, lang), W = 960, H = 330 + (A.facteurs.length > 1 ? 18 : 0);
    const sous = `${nomMesure(cx, lang)} × ${nomMesure(cy, lang)} · ${T.boites} · ${T.graines(nGraines)}`, pw = (W - 16) / 3, P = A.par[c];
    let s = entete(A.question, sous);
    [["gain", T.gain, T.gainY], ["coude", T.coude, T.coutY], ["prix", T.prix, T.coutY]].forEach(([k, titre, ylab], q) => {
      s += panneau(8 + q * pw, 62, pw, H - 62 - 24, cats, P.map(b => b[k]), { titre, ylab, pct: true, attendu: nGraines, lang });
    });
    s += txt(W / 2, H - 8, axe, { size: 12, anchor: "middle" });
    return svg(W, H, s);
  }
  /** Couleur d'une valeur t ∈ [0, 1] (une teinte, du clair au foncé) */
  function teinte(t) {
    const a = [243, 239, 254], b = [61, 39, 148], u = Math.max(0, Math.min(1, t));
    return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * u)).join(",")})`;
  }
  function chaleur(A, c, lang) {
    const [f1, f2] = A.facteurs, [cx, cy] = A.couples[c], n1 = f1.valeurs.length, n2 = f2.valeurs.length;
    const cw = 110, ch = 54, X0 = 150, Y0 = 108, W = X0 + n2 * cw + 30, H = Y0 + n1 * ch + 20;
    const med = A.par[c].map(b => resume(b.prix).q50), ok = med.filter(Number.isFinite), lo = 0, hi = Math.max(0, ...ok);   // échelle depuis 0
    let s = entete(A.question, `${TXT[lang].chaleur} · ${nomMesure(cx, lang)} × ${nomMesure(cy, lang)}`);
    s += txt(X0 + (n2 * cw) / 2, Y0 - 30, nomFacteur(f2, lang), { size: 12, anchor: "middle" });
    s += txt(20, Y0 + (n1 * ch) / 2, nomFacteur(f1, lang), { size: 12, anchor: "middle", rot: -90 });
    f2.valeurs.forEach((v, j) => { s += txt(X0 + j * cw + cw / 2, Y0 - 8, niveau(f2, v, lang), { size: 12, anchor: "middle", fill: C.texte }); });
    f1.valeurs.forEach((v1, i) => {
      s += txt(X0 - 10, Y0 + i * ch + ch / 2 + 4, niveau(f1, v1, lang), { size: 12, anchor: "end", fill: C.texte });
      f2.valeurs.forEach((v2, j) => {
        const v = med[i * n2 + j], t = hi > lo ? (v - lo) / (hi - lo) : 0.5, x = X0 + j * cw, y = Y0 + i * ch;
        s += `<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${Number.isFinite(v) ? teinte(t) : C.grille}"/>`;
        s += txt(x + cw / 2, y + ch / 2 + 5, Number.isFinite(v) ? pct(v, lang) : "—", { size: 13, anchor: "middle", fill: t > 0.55 ? "#ffffff" : C.texte, weight: 600 });
      });
    });
    return svg(W, H, s);
  }
  function diagnostic(A, lang, nGraines) {
    const T = TXT[lang], { cats, axe } = categories(A, lang), W = 700, H = 330 + (A.facteurs.length > 1 ? 18 : 0), pw = (W - 16) / 2;
    let s = entete(A.question, `${T.diag} · ${T.boites} · ${T.graines(nGraines)}`);
    [["min", T.diagMin], ["med", T.diagMed]].forEach(([k, titre], q) => {
      s += panneau(8 + q * pw, 62, pw, H - 62 - 24, cats, A.diag.map(d => d[k]), { titre, ylab: T.diag, pct: false, ref: 1, attendu: nGraines, lang });
    });
    s += txt(W / 2, H - 8, axe, { size: 12, anchor: "middle" });
    return svg(W, H, s);
  }
  /**
   * Toutes les figures des agrégats d'une campagne (Campagne.executeur().resultats().agregats) :
   * [{ nom (sans extension), svg }] ; nGraines : graines par case (pour signaler les boîtes incomplètes).
   */
  function figures(agregats, { lang = "fr", nGraines } = {}) {
    const L = [];
    for (const A of agregats) {
      if (A.figures.includes("boites")) A.couples.forEach(([cx, cy], c) => L.push({ nom: `${A.id}-${cx}-${cy}`, svg: boites(A, c, lang, nGraines) }));
      if (A.figures.includes("chaleur") && A.facteurs.length === 2) A.couples.forEach(([cx, cy], c) => L.push({ nom: `${A.id}-chaleur-${cx}-${cy}`, svg: chaleur(A, c, lang) }));
      if (A.figures.includes("diagnostic")) L.push({ nom: `${A.id}-diagnostic`, svg: diagnostic(A, lang, nGraines) });
    }
    return L;
  }
  return { figures, boites, chaleur, diagnostic, nomMesure, nomFacteur };
}
const CampagneFigures = campagneFiguresModule();
if (typeof module === "object" && module && module.exports) module.exports = CampagneFigures;
