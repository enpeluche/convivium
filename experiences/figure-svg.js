/* =============================================================================
   Figure SVG (sans dépendance) d'experiences/frontiere-relative.js : un panneau par réglage, mêmes axes partout.
   Couleur réservée aux politiques de la question (proportionnelle bleu, SPT orange, hybrides aqua entre les deux) ;
   les autres sont grises, distinguées par la forme et une étiquette directe (palette validée en nuage, 3 couleurs).
   ============================================================================= */
"use strict";

const C = { text: "#191919", text2: "#666666", grid: "#e6e6e6", axis: "#b5b5b5", surface: "#ffffff",
  prop: "#257de0", spt: "#f47230", hyb: "#00b894", other: "#6b6b6b", front: "#8a8a8a" };
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fr = (v, d = 2) => v.toFixed(d).replace(".", ",");
const SHORT = { prop: "proportionnelle", propU: "prop. sur U", spt: "SPT", rr: "tourniquet", maxu: "plus frustré" };

/** Pas de graduation « rond » pour une étendue donnée */
function niceStep(span, target) {
  const raw = span / target, p = Math.pow(10, Math.floor(Math.log10(raw)));
  return [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw) || 10 * p;
}

/** Marque d'une politique (forme), centrée en (x, y) */
function mark(id, x, y) {
  const ring = `stroke="${C.surface}" stroke-width="2"`, hollow = `fill="none" stroke="${C.other}" stroke-width="2"`;   // gris : contour, visible par-dessus un disque
  if (id === "prop") return `<circle cx="${x}" cy="${y}" r="7" fill="${C.prop}" ${ring}/>`;
  if (id === "spt") return `<circle cx="${x}" cy="${y}" r="7" fill="${C.spt}" ${ring}/>`;
  if (id === "propU") return `<path d="M${x},${y - 8} L${x + 8},${y} L${x},${y + 8} L${x - 8},${y} Z" ${hollow}/>`;
  if (id === "rr") return `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="1.5" ${hollow}/>`;
  if (id === "maxu") return `<path d="M${x},${y - 8} L${x + 7.5},${y + 5.5} L${x - 7.5},${y + 5.5} Z" ${hollow}/>`;
  return `<circle cx="${x}" cy="${y}" r="4" fill="${C.hyb}" ${ring}/>`;
}

/** Points non dominés (on minimise x et y), triés par x */
function paretoFront(pts) {
  return pts.filter(p => !pts.some(q => q !== p && q.x <= p.x && q.y <= p.y && (q.x < p.x || q.y < p.y))).sort((a, b) => a.x - b.x);
}

function panel({ title, agg }, policies, dom, W, H) {
  const m = { l: 58, r: 18, t: 34, b: 52 }, w = W - m.l - m.r, h = H - m.t - m.b;
  const sx = v => m.l + (v - dom.x[0]) / (dom.x[1] - dom.x[0]) * w, sy = v => m.t + h - (v - dom.y[0]) / (dom.y[1] - dom.y[0]) * h;
  const out = [`<text x="${m.l}" y="18" font-size="13" font-weight="600" fill="${C.text}">${esc(title)}</text>`];
  // grille et axes
  const xs = niceStep(dom.x[1] - dom.x[0], 6), ys = niceStep(dom.y[1] - dom.y[0], 6);
  const ticks = (lo, hi, st) => { const L = []; for (let k = Math.ceil(lo / st - 1e-9); k * st <= hi + 1e-9; k++) L.push(+(k * st).toFixed(10)); return L; };   // multiples du pas
  for (const v of ticks(dom.x[0], dom.x[1], xs)) {
    out.push(`<line x1="${sx(v)}" y1="${m.t}" x2="${sx(v)}" y2="${m.t + h}" stroke="${C.grid}"/>`,
      `<text x="${sx(v)}" y="${m.t + h + 16}" font-size="11" fill="${C.text2}" text-anchor="middle">${fr(v, xs < 0.1 ? 2 : 1)}</text>`);
  }
  for (const v of ticks(dom.y[0], dom.y[1], ys)) {
    out.push(`<line x1="${m.l}" y1="${sy(v)}" x2="${m.l + w}" y2="${sy(v)}" stroke="${C.grid}"/>`,
      `<text x="${m.l - 8}" y="${sy(v) + 4}" font-size="11" fill="${C.text2}" text-anchor="end">${fr(v, ys < 0.1 ? 2 : 1)}</text>`);
  }
  out.push(`<line x1="${sx(1)}" y1="${m.t}" x2="${sx(1)}" y2="${m.t + h}" stroke="${C.axis}" stroke-dasharray="2 3"/>`,
    `<line x1="${m.l}" y1="${sy(1)}" x2="${m.l + w}" y2="${sy(1)}" stroke="${C.axis}" stroke-dasharray="2 3"/>`);
  out.push(`<line x1="${m.l}" y1="${m.t + h}" x2="${m.l + w}" y2="${m.t + h}" stroke="${C.axis}"/>`,
    `<line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${m.t + h}" stroke="${C.axis}"/>`,
    `<text x="${m.l + w / 2}" y="${H - 10}" font-size="11.5" fill="${C.text2}" text-anchor="middle">Σ C_j rapporté à SPT (objectif classique ; 1 = optimum)</text>`,
    `<text transform="translate(14 ${m.t + h / 2}) rotate(-90)" font-size="11.5" fill="${C.text2}" text-anchor="middle">frustration max. / meilleure de l'instance</text>`);
  // points
  const pts = Object.entries(agg).map(([id, a]) => ({ id, x: a.x, y: a.y, p: policies.find(P => P.id === id) }));
  const get = id => pts.find(p => p.id === id);
  // frontière de Pareto des moyennes
  const F = paretoFront(pts);
  if (F.length > 1) out.push(`<polyline points="${F.map(p => `${sx(p.x)},${sy(p.y)}`).join(" ")}" fill="none" stroke="${C.front}" stroke-width="1.5" stroke-dasharray="5 4"/>`);
  // chemin des hybrides : proportionnelle (α = 0) → hybrides → SPT (α = 1)
  const path = [get("prop"), ...pts.filter(p => p.p.alpha !== undefined).sort((a, b) => a.p.alpha - b.p.alpha), get("spt")].filter(Boolean);
  out.push(`<polyline points="${path.map(p => `${sx(p.x)},${sy(p.y)}`).join(" ")}" fill="none" stroke="${C.hyb}" stroke-width="2" stroke-linejoin="round"/>`);
  // marques : hybrides, puis bleu et orange, puis les contours gris au-dessus
  const order = p => (p.p.alpha !== undefined ? 0 : p.id === "prop" || p.id === "spt" ? 1 : 2);
  for (const p of pts.slice().sort((a, b) => order(a) - order(b))) out.push(mark(p.id, sx(p.x), sy(p.y)));
  // étiquettes directes, sans chevauchement : 8 directions, de plus en plus loin, avec un trait de rappel au-delà du voisinage
  const boxes = pts.map(p => ({ x0: sx(p.x) - 8, x1: sx(p.x) + 8, y0: sy(p.y) - 8, y1: sy(p.y) + 8 }));
  const hit = b => boxes.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) || b.x0 < m.l + 2 || b.x1 > W - 2 || b.y0 < m.t - 4 || b.y1 > m.t + h - 2;
  const DIRS = [[1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [0, 1], [1, 1], [-1, 1]];
  const lab = (p, text, size, color) => {
    const x = sx(p.x), y = sy(p.y), tw = text.length * size * 0.56;
    for (const r of [12, 24, 38, 54]) for (const [ux, uy] of DIRS) {
      const anchor = ux > 0 ? "start" : ux < 0 ? "end" : "middle";
      const tx = x + ux * r, ty = uy < 0 ? y - r + 2 : uy > 0 ? y + r + size - 2 : y + 4;
      const x0 = anchor === "start" ? tx : anchor === "end" ? tx - tw : tx - tw / 2, b = { x0, x1: x0 + tw, y0: ty - size, y1: ty + 3 };
      if (hit(b)) continue;
      boxes.push(b);
      const lead = r > 12 ? `<line x1="${x + ux * 9}" y1="${y + uy * 9}" x2="${anchor === "middle" ? tx : tx - ux * 2}" y2="${uy < 0 ? ty + 2 : uy > 0 ? ty - size : ty - size / 3}" stroke="${C.text2}" stroke-width="0.75"/>` : "";
      return lead + `<text x="${tx}" y="${ty}" font-size="${size}" fill="${color}" text-anchor="${anchor}">${esc(text)}</text>`;
    }
    return "";
  };
  for (const id of ["prop", "spt", "propU", "rr", "maxu"]) { const p = get(id); if (p) out.push(lab(p, SHORT[id], 11.5, C.text)); }
  for (const a of [0.1, 0.5, 0.9]) { const p = pts.find(q => q.p.alpha === a); if (p) out.push(lab(p, "α = " + fr(a, 1), 10, C.text2)); }
  return out.join("\n");
}

function figure({ title, sub, panels, dom, policies, note }) {
  const PW = 470, PH = 390, cols = 2, rows = Math.ceil(panels.length / cols);   // même largeur pour toutes les figures
  const head = 104, W = cols * PW + 40, H = head + rows * PH + 12;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">`,
    `<rect width="${W}" height="${H}" fill="${C.surface}"/>`,
    `<text x="20" y="28" font-size="16" font-weight="650" fill="${C.text}">${esc(title)}</text>`,
    `<text x="20" y="48" font-size="11.5" fill="${C.text2}">${esc(sub)}</text>`];
  // légende
  const L = [["circ", C.prop, "proportionnelle (argmax u/λ)"], ["circ", C.spt, "SPT (plus petit reste)"], ["line", C.hyb, "hybrides α = 0,1 … 0,9, de la proportionnelle vers SPT"],
    ["gray", C.other, "autres politiques (étiquetées)"], ["dash", C.front, "frontière de Pareto des moyennes"]];
  let x = 20, y = 76;
  for (const [k, col, text] of L) {
    const tw = text.length * 6.3;
    if (x + tw + 30 > W - 10) { x = 20; y += 20; }
    if (k === "circ") out.push(`<circle cx="${x + 6}" cy="${y - 4}" r="6" fill="${col}"/>`);
    else if (k === "line") out.push(`<line x1="${x}" y1="${y - 4}" x2="${x + 14}" y2="${y - 4}" stroke="${col}" stroke-width="2"/><circle cx="${x + 7}" cy="${y - 4}" r="3.5" fill="${col}"/>`);
    else if (k === "gray") out.push(`<rect x="${x + 1}" y="${y - 9}" width="11" height="11" rx="1.5" fill="none" stroke="${col}" stroke-width="2"/>`);
    else out.push(`<line x1="${x}" y1="${y - 4}" x2="${x + 16}" y2="${y - 4}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5 4"/>`);
    out.push(`<text x="${x + 20}" y="${y}" font-size="12" fill="${C.text}">${esc(text)}</text>`);
    x += tw + 44;
  }
  panels.forEach((P, k) => {
    const px = 20 + (k % cols) * PW, py = head + Math.floor(k / cols) * PH;
    out.push(`<g transform="translate(${px} ${py})">`, panel(P, policies, dom, PW - 10, PH - 10), `</g>`);
  });
  if (note && panels.length % 2) {                         // un panneau seul : la note occupe la place du second
    const nx = 20 + PW + 30, ny = head + 60;
    note.forEach((line, k) => out.push(`<text x="${nx}" y="${ny + k * 20}" font-size="12.5" fill="${C.text2}">${esc(line)}</text>`));
  }
  out.push(`</svg>`);
  return out.join("\n");
}

module.exports = { figure, paretoFront };
