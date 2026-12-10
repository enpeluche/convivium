/* =============================================================================
   Figures d'une campagne, en SVG écrit à la main (aucune dépendance ; page et Node) :
     boîtes      pour chaque expérience et chaque couple, deux rangées alignées par niveau : en haut le gain maximal,
                 en bas le prix à 90 % (boîtes) et le prix maximal (points gris) ; trait = médiane, boîte = quartiles,
                 moustaches = quantiles 10–90 % ;
     chaleur     expérience à deux facteurs : gain maximal médian et prix à 90 % médian, côte à côte, case par case ;
     diagnostic  max F / max p par niveau : meilleure politique de l'instance, et médiane des politiques ;
     matrice     expérience avec ε : une matrice (niveaux comparés × couples) d'ε médians par niveau de l'autre facteur ;
     analyse     une figure par mesure d'équité : paramètre α au coude par expérience (boîtes, échelle log), et famille
                 de la politique la plus équitable, par niveau (barres empilées).
   Une seule teinte (l'accent du site), sauf les familles de politiques (couleurs fixes par famille) ; textes en
   encre de texte ; titre = la question de l'expérience.
   ============================================================================= */
"use strict";

function campagneFiguresModule() {
  const EQ = typeof Equite === "object" && Equite ? Equite : typeof require === "function" ? require("./equite.js") : null;
  const C = { fond: "#ffffff", texte: "#271a38", texte2: "#6c6479", grille: "#eeedf2", axe: "#bdb8c6", accent: "#7451eb", accentClair: "#e7e0fc", fonce: "#3d2794",
    point: "#9a96a3" };
  /** Couleur fixe de chaque famille (palette catégorielle validée, dans l'ordre d'empilement) ; les autres : gris */
  const FAMILLES = [["maxetat", "#257de0"], ["h_spt", "#f47230"], ["h_wspt", "#00b894"], ["h_edf", "#f2a600"], ["rr", "#ee7fac"], ["fifo", "#008a17"], ["hrrn", "#6a4ce2"]];
  const AUTRES = "#9a96a3";
  const FONT = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const TXT = {
    fr: {
      gainMax: "Gain maximal", prix90: "Prix à 90 %", prixMax: "prix maximal", gainY: "gain d'équité (%)", coutY: "surcoût (%)",
      boites: "médiane · boîte 25–75 % · moustaches 10–90 %", graines: k => `${k} graine${k > 1 ? "s" : ""}`,
      gainMed: "Gain maximal médian", prixMed: "Prix à 90 % médian",
      diag: "max F / max p", diagMin: "meilleure politique", diagMed: "médiane des politiques", par: "par", n: k => `n = ${k}`,
      rancuniere: "rancunière", demiVie: h => `demi-vie ${h}`,
      alpha: "α au coude", alphaSous: "coudes atteints par SPT-α ou WSPT-α", plusEq: "Politique la plus équitable", grainesY: "graines", autres: "autres",
      eps: "ε médian (%)", mesureM: "mesure : max des agents de Σₜ uᴹ / nᵢ, mode M",
    },
    en: {
      gainMax: "Maximal gain", prix90: "Price at 90 %", prixMax: "maximal price", gainY: "fairness gain (%)", coutY: "extra cost (%)",
      boites: "median · box 25–75 % · whiskers 10–90 %", graines: k => `${k} seed${k > 1 ? "s" : ""}`,
      gainMed: "Median maximal gain", prixMed: "Median price at 90 %",
      diag: "max F / max p", diagMin: "best policy", diagMed: "median of policies", par: "by", n: k => `n = ${k}`,
      rancuniere: "grudging", demiVie: h => `half-life ${h}`,
      alpha: "α at the knee", alphaSous: "knees reached by SPT-α or WSPT-α", plusEq: "Fairest policy", grainesY: "seeds", autres: "others",
      eps: "median ε (%)", mesureM: "measure: max over agents of Σₜ uᴹ / nᵢ, mode M",
    },
  };
  const MODES = {
    fr: { constant: "constant", age: "âge", puissance: "âge puissance", etirement: "étirement", echeance: "échéance", travail: "travail restant", partdue: "part due", bouchons: "bouchons" },
    en: { constant: "constant", age: "age", puissance: "age power", etirement: "stretch", echeance: "deadline", travail: "remaining work", partdue: "due share", bouchons: "blocking" },
  };
  const MODES_COURTS = {
    fr: { ...MODES.fr, puissance: "puissance", travail: "travail" },
    en: { ...MODES.en, puissance: "power", travail: "work" },
  };
  const FAM = {
    fr: { fifo: "FIFO", spt: "SPT", lpt: "LPT", wspt: "WSPT", edf: "EDF", hrrn: "HRRN", rr: "RR", alea: "Aléa", maxetat: "Max-état", h_spt: "SPT-α", h_wspt: "WSPT-α", h_edf: "EDF-β" },
    en: { fifo: "FIFO", spt: "SPT", lpt: "LPT", wspt: "WSPT", edf: "EDF", hrrn: "HRRN", rr: "RR", alea: "Random", maxetat: "Max-state", h_spt: "SPT-α", h_wspt: "WSPT-α", h_edf: "EDF-β" },
  };
  const MESURES = {
    fr: { cmax: "C_max", sumC: "Σ C", sumWC: "Σ wC", sumF: "Σ F", sumWF: "Σ wF", lmax: "L_max", sumT: "Σ T", sumWT: "Σ wT", sumTn: "Σ T / Σ p", sumWTn: "Σ wT / Σ wp",
      nRetard: "tâches en retard", frustMax: "max u", aireMax: "max Σₜ u", lp: "max ‖u‖₂", ecartAire: "écart des aires", wfMax: "max Σ wF", l2F: "(Σ wF²)^½", fMax: "max F",
      attenteMax: "attente max", etirementMax: "étirement max", etirementMoyMax: "max des agents de l'étirement moyen",
      aireParTacheMax: "max des agents de Σₜ u / nᵢ", partDueMax: "retard max sur la part due", fSurP: "max F / max p" },
    en: { cmax: "C_max", sumC: "Σ C", sumWC: "Σ wC", sumF: "Σ F", sumWF: "Σ wF", lmax: "L_max", sumT: "Σ T", sumWT: "Σ wT", sumTn: "Σ T / Σ p", sumWTn: "Σ wT / Σ wp",
      nRetard: "late jobs", frustMax: "max u", aireMax: "max Σₜ u", lp: "max ‖u‖₂", ecartAire: "area gap", wfMax: "max Σ wF", l2F: "(Σ wF²)^½", fMax: "max F",
      attenteMax: "max wait", etirementMax: "max stretch", etirementMoyMax: "max over agents of mean stretch",
      aireParTacheMax: "max over agents of Σₜ u / nᵢ", partDueMax: "max lag behind due share", fSurP: "max F / max p" },
  };
  const FACTEURS = {
    fr: { cv: ["CV des durées", "CV"], charge: ["charge ρ", "ρ"], m: ["machines m", "m"], n: ["agents n", "n"], N: ["tâches N", "N"],
      concentration: ["concentration κ", "κ"], correlation: ["corrélation agent–taille c", "c"], memoire: ["mémoire", ""], marge: ["marge des échéances", ""],
      mode: ["mode", ""], mode_pilote: ["mode pilote", ""], configuration: ["configuration", ""], memoire_mesure: ["mémoire de la mesure", ""], moyenne: ["durée moyenne μ", "μ"] },
    en: { cv: ["CV of durations", "CV"], charge: ["load ρ", "ρ"], m: ["machines m", "m"], n: ["agents n", "n"], N: ["jobs N", "N"],
      concentration: ["concentration κ", "κ"], correlation: ["agent–size correlation c", "c"], memoire: ["memory", ""], marge: ["deadline slack", ""],
      mode: ["mode", ""], mode_pilote: ["pilot mode", ""], configuration: ["configuration", ""], memoire_mesure: ["memory of the measure", ""], moyenne: ["mean duration μ", "μ"] },
  };
  const nomMesure = (k, lang) => (MESURES[lang][k] || (k.startsWith("aireParTache_") ? `${MESURES[lang].aireParTacheMax} (${MODES[lang][k.slice(13)] || k.slice(13)})` : k));
  const nomFacteur = (f, lang) => f.libelle || (FACTEURS[lang][f.nom] || [f.nom])[0];
  const symbole = (f, lang) => (FACTEURS[lang][f.nom] || ["", ""])[1];
  const nombre = (v, lang) => (lang === "en" ? String(v) : String(v).replace(".", ","));
  /** Étiquette d'un niveau, dans la langue de la figure */
  function niveau(f, v, lang) {
    if (f.nom === "memoire") return v === "rancuniere" ? TXT[lang].rancuniere : typeof v === "number" ? TXT[lang].demiVie(nombre(v, lang)) : String(v);
    if ((f.nom === "mode" || f.nom === "mode_pilote") && MODES[lang][v]) return MODES[lang][v];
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
  const entete = (titre, sousTitre) => txt(16, 26, titre, { size: 16, fill: C.texte, weight: 600 }) + txt(16, 46, sousTitre, { size: 12 });
  /** Décalage horizontal déterministe du k-ième point (dans [−1, 1]) */
  const jitter = k => ((k * 0.6180339887) % 1) * 2 - 1;

  /**
   * Panneau de boîtes : cats = [{ l1, l2 (groupe, facultatif) }], vals = une liste de nombres par catégorie.
   * o = { titre, ylab, pct, ref (ligne horizontale), attendu (nombre de valeurs prévu par boîte), etiquettes (défaut :
   * oui), points (une liste par catégorie : points gris, sans boîte), legendePoints (texte), log ([lo, hi] : échelle
   * logarithmique, valeurs ramenées dans l'intervalle), sousCat (texte sous chaque catégorie), lang }.
   */
  function panneau(X, Y, w, h, cats, vals, o) {
    const lang = o.lang, deux = o.etiquettes !== false && cats.some(c => c.l2 !== undefined);
    const m = { l: 50, r: 8, t: 34, b: o.etiquettes === false ? 6 : deux ? 40 : o.sousCat ? 36 : 22 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
    const R = vals.map(resume), f = o.pct ? 100 : 1, pts = o.points || [];
    const ok = R.filter(r => r.n > 0), autres = pts.flat().filter(Number.isFinite);
    let lo, hi, sy, ticks;
    if (o.log) {
      [lo, hi] = o.log;
      const cl = v => Math.min(hi, Math.max(lo, v));
      sy = v => Y + m.t + ph - ((Math.log(cl(v)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * ph;
      ticks = [];
      for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) { const v = Math.pow(10, e); if (v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)) ticks.push([v, nombre(+v.toPrecision(3), lang)]); }
    } else {
      lo = Math.min(0, ...ok.map(r => r.q10), ...autres); hi = Math.max(...ok.map(r => r.q90), ...autres, o.ref ?? -Infinity);
      if (!ok.length && !autres.length) { lo = 0; hi = 1; }
      if (!(hi > lo)) hi = lo + (o.pct ? 0.01 : 1);
      const st = pas((hi - lo) * f, 4) / f; lo = Math.floor(lo / st + 1e-9) * st; hi = Math.ceil(hi / st - 1e-9) * st;
      sy = v => Y + m.t + ph - ((v - lo) / (hi - lo)) * ph;
      ticks = graduations(lo, hi, st).map(v => [v, texteGrad(v * f, st * f, lang)]);
    }
    const bande = pw / cats.length, cx = k => X + m.l + bande * (k + 0.5);
    let s = txt(X + m.l, Y + 14, o.titre, { size: 13, fill: C.texte, weight: 600 });
    if (o.legendePoints) s += `<circle cx="${X + m.l + pw - 4 - 6.2 * o.legendePoints.length - 8}" cy="${Y + 10}" r="2.5" fill="${C.point}"/>` + txt(X + m.l + pw - 4, Y + 14, o.legendePoints, { size: 11, anchor: "end" });
    for (const [v, t] of ticks) {
      s += `<line x1="${X + m.l}" y1="${sy(v)}" x2="${X + m.l + pw}" y2="${sy(v)}" stroke="${C.grille}"/>`;
      s += txt(X + m.l - 6, sy(v) + 4, t, { size: 11, anchor: "end" });
    }
    if (o.ref !== undefined && o.ref >= lo && o.ref <= hi) s += `<line x1="${X + m.l}" y1="${sy(o.ref)}" x2="${X + m.l + pw}" y2="${sy(o.ref)}" stroke="${C.axe}" stroke-dasharray="3 3"/>`;
    s += `<line x1="${X + m.l}" y1="${Y + m.t + ph}" x2="${X + m.l + pw}" y2="${Y + m.t + ph}" stroke="${C.axe}"/>`;
    s += txt(X + 13, Y + m.t + ph / 2, o.ylab, { size: 11, anchor: "middle", rot: -90 });
    const bw = Math.max(6, Math.min(26, bande * 0.5));
    R.forEach((r, k) => {
      const x = cx(k);
      (pts[k] || []).forEach((v, q) => { if (Number.isFinite(v)) s += `<circle cx="${(x + jitter(q + 1) * bw * 0.6).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="1.8" fill="${C.point}" fill-opacity="0.75"/>`; });
      if (r.n > 0) {
        s += `<line x1="${x}" y1="${sy(r.q10)}" x2="${x}" y2="${sy(r.q90)}" stroke="${C.accent}" stroke-width="1.5"/>`;
        s += `<rect x="${x - bw / 2}" y="${sy(r.q75)}" width="${bw}" height="${Math.max(1, sy(r.q25) - sy(r.q75))}" rx="2" fill="${C.accentClair}" stroke="${C.accent}" stroke-width="1"/>`;
        s += `<line x1="${x - bw / 2}" y1="${sy(r.q50)}" x2="${x + bw / 2}" y2="${sy(r.q50)}" stroke="${C.fonce}" stroke-width="2.5"/>`;
      }
      if (o.attendu && r.n < o.attendu) s += txt(x, Y + m.t - 6, TXT[lang].n(r.n), { size: 10, anchor: "middle" });
      if (o.etiquettes !== false) s += txt(x, Y + m.t + ph + 15, cats[k].l1, { size: 11, anchor: "middle", fill: C.texte });
      if (o.sousCat) s += txt(x, Y + m.t + ph + 30, o.sousCat[k], { size: 10, anchor: "middle" });
    });
    if (deux) s += groupes(X + m.l, Y + m.t, ph, bande, cats);
    return s;
  }
  /** Deuxième ligne d'étiquettes (groupes du premier facteur) et séparateurs */
  function groupes(X0, Yt, ph, bande, cats, dy = 0) {
    let s = "", k0 = 0;
    for (let k = 1; k <= cats.length; k++) if (k === cats.length || cats[k].l2 !== cats[k0].l2) {
      const xa = X0 + bande * k0, xb = X0 + bande * k;
      s += txt((xa + xb) / 2, Yt + ph + 33 + dy, cats[k0].l2, { size: 11, anchor: "middle", fill: C.texte, weight: 600 });
      if (k < cats.length) s += `<line x1="${xb}" y1="${Yt}" x2="${xb}" y2="${Yt + ph + 36 + dy}" stroke="${C.grille}"/>`;
      k0 = k;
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
  /** Étiquette complète de chaque case, dans la langue : « ρ = 0,7 · c = 0 », « rancunière »… */
  function etiquettesCases(A, lang) {
    const un = (f, v) => { const s = symbole(f, lang); return (s ? `${s} = ` : "") + niveau(f, v, lang); };
    const [f1, f2] = A.facteurs;
    return f2 ? f1.valeurs.flatMap(v1 => f2.valeurs.map(v2 => `${un(f1, v1)} · ${un(f2, v2)}`)) : f1.valeurs.map(v => un(f1, v));
  }
  /** B1 : gain maximal (en haut) et prix à 90 % (en bas, avec le prix maximal en points), alignés par niveau */
  function boites(A, c, lang, nGraines) {
    const T = TXT[lang], [cx, cy] = A.couples[c], { cats, axe } = categories(A, lang), deux = A.facteurs.length > 1;
    const W = Math.max(640, Math.min(1200, 120 + 64 * cats.length)), h1 = 190, h2 = 184 + (deux ? 40 : 22), Y1 = 62, Y2 = Y1 + h1 + 8, H = Y2 + h2 + 28;
    const P = A.par[c];
    let s = entete(A.question, `${nomMesure(cx, lang)} × ${nomMesure(cy, lang)} · ${T.boites} · ${T.graines(nGraines)}`);
    s += panneau(8, Y1, W - 16, h1, cats, P.map(b => b.gainMax), { titre: T.gainMax, ylab: T.gainY, pct: true, attendu: nGraines, etiquettes: false, lang });
    s += panneau(8, Y2, W - 16, h2, cats, P.map(b => b.prix90), { titre: T.prix90, ylab: T.coutY, pct: true, points: P.map(b => b.prixMax), legendePoints: T.prixMax, lang });
    s += txt(W / 2, H - 8, axe, { size: 12, anchor: "middle" });
    return svg(W, H, s);
  }
  /** Couleur d'une valeur t ∈ [0, 1] (une teinte, du clair au foncé) */
  function teinte(t) {
    const a = [243, 239, 254], b = [61, 39, 148], u = Math.max(0, Math.min(1, t));
    return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * u)).join(",")})`;
  }
  /** Grille de cases colorées : valeurs v[i][j] (NaN : vide), échelle [0, hi], texte(v) dans chaque case, marque(i, j) : trait fin */
  function grilleCases(X0, Y0, cw, ch, v, hi, texte, marque) {
    let s = "";
    v.forEach((L, i) => L.forEach((x, j) => {
      const t = hi > 0 ? x / hi : 0, X = X0 + j * cw, Y = Y0 + i * ch, okv = Number.isFinite(x);
      s += `<rect x="${X + 1}" y="${Y + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${okv ? teinte(t) : C.grille}"/>`;
      if (marque && marque(i, j)) s += `<rect x="${X + 3}" y="${Y + 3}" width="${cw - 6}" height="${ch - 6}" rx="2" fill="none" stroke="${okv && t > 0.55 ? "#ffffff" : C.texte}" stroke-width="1"/>`;
      s += txt(X + cw / 2, Y + ch / 2 + 5, okv ? texte(x) : "—", { size: 13, anchor: "middle", fill: okv && t > 0.55 ? "#ffffff" : C.texte, weight: 600 });
    }));
    return s;
  }
  /** B2 : gain maximal médian et prix à 90 % médian, côte à côte (lignes : premier facteur ; colonnes : second) */
  function chaleur(A, c, lang, nGraines) {
    const T = TXT[lang], [f1, f2] = A.facteurs, [cx, cy] = A.couples[c], n1 = f1.valeurs.length, n2 = f2.valeurs.length;
    const cw = 84, ch = 46, X0 = 150, gap = 56, Y0 = 122, W = X0 + 2 * n2 * cw + gap + 20, H = Y0 + n1 * ch + 20;
    const grilleDe = k => f1.valeurs.map((_, i) => f2.valeurs.map((_, j) => resume(A.par[c][i * n2 + j][k]).q50));
    let s = entete(A.question, `${nomMesure(cx, lang)} × ${nomMesure(cy, lang)} · ${T.graines(nGraines)}`);
    s += txt(20, Y0 + (n1 * ch) / 2, nomFacteur(f1, lang), { size: 12, anchor: "middle", rot: -90 });
    f1.valeurs.forEach((v1, i) => { s += txt(X0 - 10, Y0 + i * ch + ch / 2 + 4, niveau(f1, v1, lang), { size: 12, anchor: "end", fill: C.texte }); });
    [["gainMax", T.gainMed], ["prix90", T.prixMed]].forEach(([k, titre], q) => {
      const X = X0 + q * (n2 * cw + gap), v = grilleDe(k), hi = Math.max(0, ...v.flat().filter(Number.isFinite));
      s += txt(X, Y0 - 52, titre, { size: 13, fill: C.texte, weight: 600 });
      s += txt(X + (n2 * cw) / 2, Y0 - 28, nomFacteur(f2, lang), { size: 12, anchor: "middle" });
      f2.valeurs.forEach((v2, j) => { s += txt(X + j * cw + cw / 2, Y0 - 8, niveau(f2, v2, lang), { size: 12, anchor: "middle", fill: C.texte }); });
      s += grilleCases(X, Y0, cw, ch, v, hi, x => pct(x, lang));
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
  /** Sans accents ni espaces (noms de fichiers) */
  const slug = v => String(v).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "x";
  /**
   * D4 : matrice des ε médians d'une expérience avec ε, pour le niveau o de l'autre facteur : lignes = niveaux comparés
   * (modes pilotes), colonnes = couples (mesures M) ; échelle commune à toutes les matrices de l'expérience ; la case
   * où le niveau comparé est le mode de la mesure (la diagonale) est marquée d'un trait fin.
   */
  function matrice(A, o, lang, nGraines) {
    const T = TXT[lang], E = A.eps, fE = A.facteurs[E.fe], nL = E.niveaux.length, nC = A.couples.length;
    const med = (oo, l, c) => resume(E.val[oo][l][c]).q50;
    const v = E.niveaux.map((_, l) => A.couples.map((_, c) => med(o, l, c)));
    const hi = Math.max(0, ...E.autres.flatMap((_, oo) => E.niveaux.flatMap((_, l) => A.couples.map((_, c) => med(oo, l, c)))).filter(Number.isFinite));
    const modeCol = c => { const m = A.couples[c][1]; return m.startsWith("aireParTache_") ? m.slice(13) : null; };
    const court = x => ((fE.nom === "mode" || fE.nom === "mode_pilote") && MODES_COURTS[lang][x] ? MODES_COURTS[lang][x] : niveau(fE, x, lang));
    const cw = 74, ch = 38, X0 = 120, Y0 = 104, W = X0 + nC * cw + 24, H = Y0 + nL * ch + 20;
    const autre = E.autreNom ? ` · ${niveau({ nom: E.autreNom }, E.autres[o], lang)}` : "";
    let s = entete(A.question, `${T.eps}${autre} · ${T.graines(nGraines)}`);
    s += txt(X0 + (nC * cw) / 2, Y0 - 32, A.couples.every((_, c) => modeCol(c)) ? T.mesureM : "", { size: 12, anchor: "middle" });
    A.couples.forEach((cp, c) => { s += txt(X0 + c * cw + cw / 2, Y0 - 10, modeCol(c) ? MODES_COURTS[lang][modeCol(c)] || modeCol(c) : nomMesure(cp[1], lang), { size: 11, anchor: "middle", fill: C.texte }); });
    s += txt(20, Y0 + (nL * ch) / 2, nomFacteur(fE, lang), { size: 12, anchor: "middle", rot: -90 });
    E.niveaux.forEach((x, l) => { s += txt(X0 - 10, Y0 + l * ch + ch / 2 + 4, court(x), { size: 11, anchor: "end", fill: C.texte }); });
    s += grilleCases(X0, Y0, cw, ch, v, hi, x => fmt(100 * x, lang), (l, c) => modeCol(c) !== null && modeCol(c) === E.niveaux[l]);
    return svg(W, H, s);
  }
  /** Couleur d'une famille (les familles sans couleur fixe : « autres », en gris) */
  const couleurFamille = f => { const e = FAMILLES.find(x => x[0] === f); return e ? e[1] : AUTRES; };
  const groupeFamille = f => (FAMILLES.some(x => x[0] === f) ? f : "autres");
  /** Barres empilées : cats [{ l1, l2 }], comptes (un { groupe: nombre } par catégorie), ordre (d'empilement), total (graines) */
  function barres(X, Y, w, h, cats, comptes, ordre, total, o) {
    const lang = o.lang, deux = cats.some(c => c.l2 !== undefined), bande = (w - 58) / cats.length;
    // étiquettes trop longues pour leur bande : inclinées
    const lmax = Math.max(...cats.map(c => String(c.l1).length)), incl = lmax * 6.2 > bande - 6, dy = incl ? Math.ceil(lmax * 6.2 * 0.5) : 0;
    const m = { l: 50, r: 8, t: 50, b: (deux ? 40 : 22) + dy }, pw = w - m.l - m.r, ph = h - m.t - m.b;
    const hi = Math.max(1, total || 0, ...comptes.map(q => Object.values(q).reduce((a, b) => a + b, 0)));
    const st = pas(hi, 4), top = Math.ceil(hi / st - 1e-9) * st, sy = v => Y + m.t + ph - (v / top) * ph;
    let s = txt(X + m.l, Y + 14, o.titre, { size: 13, fill: C.texte, weight: 600 });
    // légende : les groupes présents, dans l'ordre d'empilement
    let lx = X + m.l;
    for (const g of ordre.filter(g => comptes.some(q => q[g] > 0))) {
      const nom = g === "autres" ? TXT[lang].autres : FAM[lang][g] || g;
      s += `<rect x="${lx}" y="${Y + 24}" width="10" height="10" rx="2" fill="${couleurFamille(g)}"/>` + txt(lx + 14, Y + 33, nom, { size: 11, fill: C.texte });
      lx += 14 + 6.5 * nom.length + 16;
    }
    for (const v of graduations(0, top, st)) {
      s += `<line x1="${X + m.l}" y1="${sy(v)}" x2="${X + m.l + pw}" y2="${sy(v)}" stroke="${C.grille}"/>`;
      s += txt(X + m.l - 6, sy(v) + 4, texteGrad(v, st, lang), { size: 11, anchor: "end" });
    }
    s += txt(X + 13, Y + m.t + ph / 2, o.ylab, { size: 11, anchor: "middle", rot: -90 });
    const bw = Math.max(6, Math.min(28, bande * 0.62));
    comptes.forEach((q, k) => {
      const x = X + m.l + bande * (k + 0.5) - bw / 2;
      let acc = 0;
      for (const g of ordre) {
        const v = q[g] || 0;
        if (!v) continue;
        const y1 = sy(acc + v), y0 = sy(acc);
        s += `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(0.5, y0 - y1)}" fill="${couleurFamille(g)}" stroke="${C.fond}" stroke-width="1"/>`;
        acc += v;
      }
      const xl = X + m.l + bande * (k + 0.5);
      s += incl ? txt(xl + 4, Y + m.t + ph + 12, cats[k].l1, { size: 11, anchor: "end", fill: C.texte, rot: -30 })
        : txt(xl, Y + m.t + ph + 15, cats[k].l1, { size: 11, anchor: "middle", fill: C.texte });
    });
    s += `<line x1="${X + m.l}" y1="${Y + m.t + ph}" x2="${X + m.l + pw}" y2="${Y + m.t + ph}" stroke="${C.axe}"/>`;
    if (deux) s += groupes(X + m.l, Y + m.t, ph, bande, cats, dy);
    return s;
  }
  /**
   * B3 : figure d'une mesure d'équité cy : α au coude par (expérience, efficacité) (boîtes, échelle log sur la grille
   * des α ; n = nombre de coudes atteints par SPT-α ou WSPT-α) ; famille de la politique la plus équitable par niveau
   * (barres empilées ; pour chaque expérience, son premier couple qui mesure cy).
   */
  function analyse(agregats, cy, lang, nGraines) {
    const T = TXT[lang], aCats = [], aVals = [], aN = [], bCats = [], bComptes = [], ordre = [...FAMILLES.map(x => x[0]), "autres"];
    for (const A of agregats) {
      const mien = A.couples.map((cp, c) => [cp, c]).filter(([cp]) => cp[1] === cy);
      mien.forEach(([[cx], c], q) => {
        const N = A.analyse[c];
        aCats.push({ l1: mien.length > 1 ? `${A.id} · ${nomMesure(cx, lang)}` : A.id }); aVals.push(N.alpha); aN.push(T.n(N.alpha.length));
        if (q > 0) return;
        categories(A, lang).cats.forEach((ct, k) => {
          const cpt = {};
          for (const [f, v] of Object.entries(N.equitable[k])) { const g = groupeFamille(f); cpt[g] = (cpt[g] || 0) + v; }
          bCats.push({ l1: ct.l1, l2: ct.l2 !== undefined ? `${A.id} · ${ct.l2}` : A.id }); bComptes.push(cpt);
        });
      });
    }
    const avecAlpha = agregats.find(A => A.alpha), alpha = avecAlpha ? avecAlpha.alpha : [0.01, 20];
    const W = Math.max(720, Math.min(1400, 120 + 40 * bCats.length)), wA = Math.min(W - 16, 140 + 110 * aCats.length), hA = 230, Y1 = 62, Y2 = Y1 + hA + 16, hB = 330, H = Y2 + hB + 8;
    const seule = agregats.filter(A => A.couples.some(cp => cp[1] === cy)), axe = seule.length === 1 ? categories(seule[0], lang).axe : "";
    let s = entete(nomMesure(cy, lang), `${T.boites} · ${T.graines(nGraines)}`);
    s += panneau(8, Y1, wA, hA, aCats, aVals, { titre: `${T.alpha} · ${T.alphaSous}`, ylab: "α", log: alpha, sousCat: aN, lang });
    s += barres(8, Y2, W - 16, hB, bCats, bComptes, ordre, nGraines, { titre: T.plusEq, ylab: T.grainesY, lang });
    if (axe) s += txt(W / 2, H + 12, axe, { size: 12, anchor: "middle" });
    return svg(W, H + (axe ? 22 : 0), s);
  }
  /**
   * Toutes les figures des agrégats d'une campagne (Campagne.executeur().resultats().agregats) :
   * [{ nom (sans extension), svg }] ; nGraines : graines par case (pour signaler les boîtes incomplètes).
   */
  function figures(agregats, { lang = "fr", nGraines } = {}) {
    const L = [];
    for (const A of agregats) {
      if (A.figures.includes("boites")) A.couples.forEach(([cx, cy], c) => L.push({ nom: `${A.id}-${cx}-${cy}`, svg: boites(A, c, lang, nGraines) }));
      if (A.figures.includes("chaleur") && A.facteurs.length === 2) A.couples.forEach(([cx, cy], c) => L.push({ nom: `${A.id}-chaleur-${cx}-${cy}`, svg: chaleur(A, c, lang, nGraines) }));
      if (A.figures.includes("diagnostic")) L.push({ nom: `${A.id}-diagnostic`, svg: diagnostic(A, lang, nGraines) });
      if (A.figures.includes("matrice") && A.eps && A.eps.val) A.eps.autres.forEach((au, o) => L.push({ nom: `${A.id}-matrice${au === "" ? "" : "-" + slug(au)}`, svg: matrice(A, o, lang, nGraines) }));
    }
    for (const cy of [...new Set(agregats.flatMap(A => A.couples.map(c => c[1])))]) L.push({ nom: `analyse-${cy}`, svg: analyse(agregats, cy, lang, nGraines) });
    return L;
  }
  return { figures, boites, chaleur, diagnostic, matrice, analyse, nomMesure, nomFacteur, etiquettesCases, FAMILLES };
}
const CampagneFigures = campagneFiguresModule();
if (typeof module === "object" && module && module.exports) module.exports = CampagneFigures;
