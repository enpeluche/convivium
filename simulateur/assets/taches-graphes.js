/* =============================================================================
   Onglet « Tâches » : géométrie des graphiques « Efficacité vs équité » et « Prix de l'équité ».
   Présentation seulement : aucun critère n'est calculé ici (les valeurs, la frontière et le prix de l'équité
   viennent de taches.js, inchangé). Cadrage, marqueurs de bord, regroupement des points confondus, placement
   d'étiquettes sans collision, gain et surcoût du prix de l'équité, tuiles. Fonctions pures, sans DOM : se charge
   aussi dans Node, pour les tests.
   ============================================================================= */
"use strict";

function tachesGraphesModule() {
  const fini = q => Number.isFinite(q.x) && Number.isFinite(q.y);
  /** Égalité à 10⁻¹² près (relatif), comme taches.js pour ses départages */
  const egal = (a, b) => a === b || Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));

  /* ---------- Cadrage de la vue Pareto ---------- */
  /** Boîte englobante des points { x, y } finis, ou null */
  function boite(L) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of L) if (fini(q)) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
    return x0 <= x1 ? { x0, x1, y0, y1 } : null;
  }
  /** Étendue servant à la marge : la largeur de l'intervalle ; s'il est réduit à une valeur, |valeur| (ou 1 en 0) */
  const etendue = (a, b) => (b - a > 0 ? b - a : Math.abs(a) > 0 ? Math.abs(a) : 1);
  /**
   * Cadrage par défaut : la frontière de Pareto F (ses extrémités suffisent, la frontière étant monotone) et les
   * courbes hybrides H complètes, élargies de marge × étendue de chaque côté (10 % par défaut).
   * Comme la frontière contient le point d'efficacité minimale et celui d'équité minimale, aucun point testé n'est à
   * gauche du cadre ni au-dessous : les politiques hors cadre sont à droite ou au-dessus.
   */
  function cadrage(F, H = [], marge = 0.1) {
    const b = boite([...F, ...H]);
    if (!b) return null;
    const mx = marge * etendue(b.x0, b.x1), my = marge * etendue(b.y0, b.y1);
    return { x0: b.x0 - mx, x1: b.x1 + mx, y0: b.y0 - my, y1: b.y1 + my };
  }
  /** Position d'un point par rapport au cadre : null s'il est dedans, sinon { dx, dy } (−1 : à gauche / au-dessous, 1 : à droite / au-dessus) */
  function horsCadre(q, c) {
    const dx = q.x < c.x0 ? -1 : q.x > c.x1 ? 1 : 0, dy = q.y < c.y0 ? -1 : q.y > c.y1 ? 1 : 0;
    return dx || dy ? { dx, dy } : null;
  }
  const FLECHES = { "1,0": "→", "-1,0": "←", "0,1": "↑", "0,-1": "↓", "1,1": "↗", "1,-1": "↘", "-1,1": "↖", "-1,-1": "↙" };
  /** Flèche vers le point hors cadre (en haut de l'écran : y plus grand) */
  const fleche = (dx, dy) => FLECHES[`${dx},${dy}`] || "";
  /** Texte d'un marqueur de bord : « LPT → » (bord droit), « ← LPT », « ↑ LPT » ; la flèche est du côté du bord */
  const texteBord = (nom, dx, dy) => (dx > 0 ? `${nom} ${fleche(dx, dy)}` : `${fleche(dx, dy)} ${nom}`);
  /** Positions d'étiquette d'un marqueur de bord, vers l'intérieur du cadre */
  function positionsBord(dx, dy) {
    if (dx > 0) return dy > 0 ? ["sw", "w", "s"] : dy < 0 ? ["nw", "w", "n"] : ["w", "nw", "sw"];
    if (dx < 0) return dy > 0 ? ["se", "e", "s"] : dy < 0 ? ["ne", "e", "n"] : ["e", "ne", "se"];
    return dy > 0 ? ["s", "se", "sw"] : ["n", "ne", "nw"];
  }

  /* ---------- Points quasi confondus ---------- */
  /**
   * Regroupe des marques { px, py } (pixels) à au plus d pixels (8 par défaut) : glouton dans l'ordre donné, chaque marque rejoint le
   * premier groupe dont la première marque est assez proche ; le groupe garde la position de sa première marque.
   * Renvoie [{ px, py, membres }].
   */
  function regroupe(items, d = 8) {
    const G = [];
    for (const it of items) {
      const c = G.find(x => Math.hypot(x.px - it.px, x.py - it.py) <= d);
      if (c) c.membres.push(it); else G.push({ px: it.px, py: it.py, membres: [it] });
    }
    return G;
  }

  /* ---------- Étiquettes sans collision ---------- */
  const POSITIONS = ["e", "w", "n", "s", "ne", "se", "nw", "sw"];
  /** Boîte de l'étiquette e { ax, ay (ancre), w, h, r (rayon de la marque), ecart } à la position pos (en diagonale : demi-écart) */
  function boiteEtiquette(pos, e) {
    const { ax, ay, w, h } = e, r = e.r ?? 4, k = e.ecart ?? 3, d = r + k / 2;
    const P = {
      e: [ax + r + k, ay - h / 2], w: [ax - r - k - w, ay - h / 2], n: [ax - w / 2, ay - r - k - h], s: [ax - w / 2, ay + r + k],
      ne: [ax + d, ay - d - h], se: [ax + d, ay + d], nw: [ax - d - w, ay - d - h], sw: [ax - d - w, ay + d],
    }[pos];
    return { x: P[0], y: P[1], w, h, pos };
  }
  /** Deux boîtes { x, y, w, h } se recouvrent-elles (se toucher n'est pas se recouvrir) ? */
  const coupe = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const dedans = (a, c) => a.x >= c.x && a.y >= c.y && a.x + a.w <= c.x + c.w && a.y + a.h <= c.y + c.h;
  /**
   * Place les étiquettes E (par ordre de priorité) : pour chacune, la première de ses positions (e.prefs, sinon à
   * droite, à gauche, au-dessus, au-dessous, puis en diagonale) qui reste dans le cadre, ne recouvre aucune étiquette
   * déjà placée ni aucun obstacle dur. Les obstacles « doux » (o.doux : points et tracés des courbes) peuvent être
   * recouverts s'il le faut : la position retenue est la première qui n'en touche aucun, sinon celle qui en touche le
   * moins. Aucune position possible : l'étiquette est masquée (null).
   */
  function placeEtiquettes(E, obstacles = [], cadre = null) {
    const pris = [], out = [], durs = obstacles.filter(o => !o.doux), doux = obstacles.filter(o => o.doux);
    for (const e of E) {
      let b = null, nb = Infinity;
      for (const pos of e.prefs || POSITIONS) {
        const c = boiteEtiquette(pos, e);
        if ((cadre && !dedans(c, cadre)) || pris.some(o => coupe(c, o)) || durs.some(o => coupe(c, o))) continue;
        const n = doux.reduce((k, o) => k + (coupe(c, o) ? 1 : 0), 0);
        if (n < nb) { b = c; nb = n; if (!n) break; }
      }
      out.push(b);
      if (b) pris.push(b);
    }
    return out;
  }
  /** Les boîtes non nulles se recouvrent-elles deux à deux ? (vérification, pour les tests) */
  function chevauchements(B) {
    const L = B.filter(Boolean), out = [];
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (coupe(L[i], L[j])) out.push([i, j]);
    return out;
  }

  /* ---------- Prix de l'équité : gain et surcoût ---------- */
  /**
   * Vue du prix de l'équité sur la frontière F (celle de taches.js : efficacité x croissante, équité y décroissante).
   * Référence : F[0], la politique la plus efficace (à efficacité égale, la plus équitable), d'équité U_ref.
   * Pour chaque point q de la frontière : gain g = (U_ref − q.y) / U_ref (absolu U_ref − q.y si U_ref ≤ 0),
   * surcoût s = q.x / F[0].x − 1 = PoF(q.y) − 1. memes : les points de tous de mêmes coordonnées (SPT et WSPT confondus).
   * Tuiles : gratuit = plus grand gain de surcoût < seuil (1 %) ; max = point le plus équitable (dernier de F) ;
   * coude = méthode du coude (Satopää et al., « Kneedle ») : les deux axes ramenés à [0, 1] entre les extrémités de la
   * courbe, le point intérieur le plus éloigné de la droite qui les joint (null s'il y a moins de 3 points ou si tous
   * sont alignés). null si F est vide ou si la meilleure efficacité n'est pas > 0 (PoF non défini).
   */
  function vuePrix(F, tous = F, seuil = 0.01) {
    if (!F || !F.length || !(F[0].x > 0)) return null;
    const ref = F[0], U = ref.y, relatif = U > 0;
    const pts = F.map(q => {
      const memes = tous.filter(p => egal(p.x, q.x) && egal(p.y, q.y));
      return { q, memes: memes.length ? memes : [q], g: relatif ? (U - q.y) / U : U - q.y, s: q.x / ref.x - 1 };
    });
    const k = pts.length - 1;
    let gratuit = pts[0];
    for (const p of pts) if (p.s < seuil && p.g > gratuit.g) gratuit = p;
    let coude = null;
    if (k >= 2 && pts[k].g > 0 && pts[k].s > 0) {
      let best = 1e-12;
      for (let i = 1; i < k; i++) {
        const d = Math.abs(pts[i].g / pts[k].g - pts[i].s / pts[k].s) / Math.SQRT2;
        if (d > best) { best = d; coude = { ...pts[i], d }; }
      }
    }
    return { ref, relatif, pts, escalier: escalierPrix(pts), tuiles: { gratuit, coude, max: pts[k] } };
  }
  /**
   * Sommets de l'escalier gain → surcoût : un gain dans ]g_{i−1}, g_i] coûte s_i (le point le moins cher qui l'atteint),
   * d'où une marche verticale en g_{i−1}, puis un palier jusqu'à g_i. Commence au point de référence (0, 0).
   */
  function escalierPrix(pts) {
    if (!pts.length) return [];
    const S = [{ g: pts[0].g, s: pts[0].s }];
    for (let i = 1; i < pts.length; i++) S.push({ g: pts[i - 1].g, s: pts[i].s }, { g: pts[i].g, s: pts[i].s });
    return S;
  }

  /* ---------- Axes en écart relatif au meilleur ---------- */
  /** Point idéal (meilleure valeur de chaque critère) ; null si l'une des deux n'est pas > 0 (écart relatif non défini) */
  function ideal(L) {
    const b = boite(L);
    return b && b.x0 > 0 && b.y0 > 0 ? { x: b.x0, y: b.y0 } : null;
  }
  /** Écart relatif au meilleur, en % : 100 (v − meilleur) / meilleur */
  const ecart = (v, meilleur) => (100 * (v - meilleur)) / meilleur;

  return { egal, boite, cadrage, horsCadre, fleche, texteBord, positionsBord, regroupe, POSITIONS, boiteEtiquette, coupe, dedans,
    placeEtiquettes, chevauchements, vuePrix, escalierPrix, ideal, ecart };
}
const TachesGraphes = tachesGraphesModule();
if (typeof module === "object" && module && module.exports) module.exports = TachesGraphes;   // Node (tests) ; sans effet dans la page
