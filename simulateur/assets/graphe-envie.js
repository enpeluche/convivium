/* =============================================================================
   Onglet Équité : le graphe d'envie, à partir des marges de la matrice d'envie (rien n'est recalculé ici).
   Aucune dépendance au DOM (se charge aussi dans Node, pour les tests) ; la couleur vient de couleurs-equite.js.

   Marge de i envers j : m = −(case (i, j) de la matrice), la notion choisie (droits et retrait du bien compris).
     flèche i → j       si la marge est une violation (Equite.violee : m < 0, à l'arrondi près) ;
     pointillés fins    si l'on montre les cas de justesse : 0 ≤ m < 1 (le seuil « un » de l'échelle commune).
   Épaisseur des flèches de violation : racine de |m| / max |m|, entre EP.min et EP.max ; couleur : l'échelle commune
   (variante « trait »). Nœuds : un badge par agent, sur un cercle, à des positions fixes (elles ne dépendent que du
   nombre d'agents et de la taille du graphe). Cycles orientés (flèches de violation) : les arêtes sur un cycle sont
   surlignées, et le plus court est nommé. Au-delà de MAX_N agents, le graphe n'est pas dessiné.
   ============================================================================= */
"use strict";

const GrapheEnvie = (() => {
  const CE = typeof CouleursEquite === "object" && CouleursEquite ? CouleursEquite : require("./couleurs-equite.js");
  const MAX_N = 8;                       // au-delà : « trop d'agents : voir la matrice »
  const EP = { min: 1.5, max: 6 };       // épaisseur des flèches de violation, en px
  const NOEUD = 11;                      // demi-côté d'un badge
  const COURBE = 0.14;                   // courbure des arêtes (i → j et j → i ne se recouvrent pas)

  /** Arêtes à partir des marges m[i][j] ; viol(m) : la violation, comme dans la frise ; justesse : 0 ≤ m < 1 aussi */
  function aretes(marges, viol, justesse = false) {
    const n = marges.length, out = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const m = marges[i][j];
      if (i === j || typeof m !== "number" || Number.isNaN(m)) continue;
      if (viol(m)) out.push({ i, j, m, type: "viol" });
      else if (justesse && m < CE.MARGE.un) out.push({ i, j, m, type: "justesse" });
    }
    return out;
  }

  /**
   * Cycles orientés des flèches de violation. sur : les arêtes "i>j" sur un cycle (j atteint i) ; plusCourt : le plus
   * court cycle, [a, …, a] (recherche en largeur depuis chaque agent, voisins dans l'ordre ; à longueur égale, celui
   * du premier agent), ou null.
   */
  function cycles(n, A) {
    const adj = Array.from({ length: n }, () => []);
    for (const a of A) if (a.type === "viol") adj[a.i].push(a.j);
    for (const L of adj) L.sort((x, y) => x - y);
    const atteint = Array.from({ length: n }, (_, s) => {            // atteint[s][v] : un chemin de s à v
      const vu = Array(n).fill(false), file = [s];
      while (file.length) { const u = file.shift(); for (const v of adj[u]) if (!vu[v]) { vu[v] = true; file.push(v); } }
      return vu;
    });
    const sur = new Set(A.filter(a => a.type === "viol" && atteint[a.j][a.i]).map(a => `${a.i}>${a.j}`));
    let plusCourt = null;
    for (let s = 0; s < n; s++) {
      const prec = Array(n).fill(-1), dist = Array(n).fill(-1), file = [s];
      dist[s] = 0;
      let fin = -1;
      while (file.length && fin < 0) {
        const u = file.shift();
        for (const v of adj[u]) {
          if (v === s) { fin = u; break; }
          if (dist[v] < 0) { dist[v] = dist[u] + 1; prec[v] = u; file.push(v); }
        }
      }
      if (fin < 0) continue;
      const c = [s];
      for (let u = fin; u !== s; u = prec[u]) c.splice(1, 0, u);
      c.push(s);
      if (!plusCourt || c.length < plusCourt.length) plusCourt = c;
    }
    return { sur, plusCourt };
  }

  /** Résumé : agents envieux (au moins une flèche sortante), les plus enviés (degré entrant maximal), cycle ou non */
  function resume(n, A, cyc) {
    const sort = Array(n).fill(0), entre = Array(n).fill(0);
    for (const a of A) if (a.type === "viol") { sort[a.i]++; entre[a.j]++; }
    const degre = Math.max(0, ...entre);
    return { envieux: sort.filter(d => d > 0).length, degre, plusEnvies: degre > 0 ? entre.map((d, i) => (d === degre ? i : -1)).filter(i => i >= 0) : [],
      cycle: !!(cyc && cyc.plusCourt) };
  }

  /** Positions fixes des agents dans un cadre W × H : un cercle, le premier en haut, dans le sens des aiguilles d'une montre */
  function positions(n, W, H = W) {
    const R = n === 1 ? 0 : Math.max(0, Math.min(W, H) / 2 - NOEUD - 8);
    return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [W / 2 + R * Math.cos(a), H / 2 + R * Math.sin(a)]; });
  }

  const r2 = v => Math.round(v * 100) / 100;
  /** Épaisseur d'une flèche de violation : racine de |m| / max |m| (les plus fortes violations au plus épais) */
  const epaisseur = (m, mx) => (mx > 0 ? EP.min + (EP.max - EP.min) * Math.sqrt(Math.min(1, Math.abs(m) / mx)) : EP.min);
  /** Géométrie d'une arête de p vers q : courbe (à droite du sens de la flèche), raccourcie aux badges, et sa pointe */
  function geometrie(p, q, w) {
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    const c = [(p[0] + q[0]) / 2 - dy / L * COURBE * L, (p[1] + q[1]) / 2 + dx / L * COURBE * L];
    const u = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    const d0 = u(p, c), d1 = u(c, q), r = NOEUD + 3, tl = 5 + 1.6 * w, hw = 2.5 + 0.9 * w;
    const a = [p[0] + d0[0] * r, p[1] + d0[1] * r], tip = [q[0] - d1[0] * r, q[1] - d1[1] * r];
    const base = [tip[0] - d1[0] * tl, tip[1] - d1[1] * tl], fin = [tip[0] - d1[0] * tl * 0.7, tip[1] - d1[1] * tl * 0.7];
    const pt = v => `${r2(v[0])},${r2(v[1])}`;
    return { d: `M${pt(a)} Q${pt(c)} ${pt(fin)}`,
      pointe: `${pt(tip)} ${pt([base[0] - d1[1] * hw, base[1] + d1[0] * hw])} ${pt([base[0] + d1[1] * hw, base[1] - d1[0] * hw])}` };
  }

  /**
   * Le graphe en SVG (une chaîne). o = { n, W, H (cadre, px), A (aretes), sur (cycles().sur), noms[i], couleurs[i] (CSS),
   * titres[i] (infobulle d'un agent), libelle(a) (infobulle d'une arête), theme }.
   * Arêtes : <g class="arete viol|justesse [cycle]" data-i data-j data-m> ; agents : <g class="noeud" data-agent data-x data-y>.
   */
  function svg(o) {
    const { n, W, H, A, sur, theme } = o, P = positions(n, W, H), esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const mx = Math.max(0, ...A.filter(a => a.type === "viol").map(a => Math.abs(a.m)));
    // les cas de justesse d'abord, puis les violations des plus faibles aux plus fortes (les plus épaisses dessus)
    const ordre = [...A].sort((a, b) => (a.type === b.type ? Math.abs(a.m) - Math.abs(b.m) : a.type === "justesse" ? -1 : 1));
    let halos = "", fl = "";
    for (const a of ordre) {
      const v = a.type === "viol", w = v ? epaisseur(a.m, mx) : 1.2, g = geometrie(P[a.i], P[a.j], w), col = CE.marge(a.m, theme, "trait");
      const cyc = v && sur.has(`${a.i}>${a.j}`);
      if (cyc) halos += `<path class="halo" d="${g.d}" stroke-width="${r2(w + 7)}"/>`;
      fl += `<g class="arete ${a.type}${cyc ? " cycle" : ""}" data-i="${a.i}" data-j="${a.j}" data-m="${a.m}"><title>${esc(o.libelle(a))}</title>` +
        `<path d="${g.d}" stroke="${col}" stroke-width="${r2(w)}"${v ? "" : ' stroke-dasharray="3 3"'}/><polygon points="${g.pointe}" fill="${col}"/></g>`;
    }
    const noeuds = P.map(([x, y], i) => `<g class="noeud" data-agent="${i}" data-x="${r2(x)}" data-y="${r2(y)}" transform="translate(${r2(x)} ${r2(y)})">` +
      `<title>${esc(o.titres[i])}</title><rect x="${-NOEUD}" y="${-NOEUD}" width="${2 * NOEUD}" height="${2 * NOEUD}" rx="5" style="fill:${o.couleurs[i]}"/>` +
      `<text text-anchor="middle" dominant-baseline="central">${esc(o.noms[i])}</text></g>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${halos}${fl}${noeuds}</svg>`;
  }

  return { MAX_N, EP, aretes, cycles, resume, positions, epaisseur, svg };
})();
if (typeof module === "object" && module && module.exports) module.exports = GrapheEnvie;   // Node (tests) ; sans effet dans la page
