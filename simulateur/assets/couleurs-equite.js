/* =============================================================================
   Onglet Équité : l'échelle de couleur unique (synthèse, frise de violation, matrice d'envie). Constantes seulement,
   aucune dépendance au DOM (se charge aussi dans Node, pour les tests).

   La couleur est celle du FOND d'une case, en teinte claire (thème clair) ou sombre (thème sombre) : le texte garde
   la couleur de texte normale, et la valeur reste toujours écrite (la couleur ne porte jamais seule l'information).
   Dégradé continu, interpolé linéairement en RVB entre trois teintes : rouge, orange, vert ; gris : pas de valeur.
   Variante « trait » (les flèches du graphe d'envie) : les mêmes seuils, en teintes saturées, lisibles en trait fin.
   ============================================================================= */
"use strict";

const CouleursEquite = (() => {
  /** Seuils des MARGES (positive : notion respectée ; négative : violée), dans l'unité de la marge (des services pour
      le comptage) */
  const MARGE = {
    rouge: -1,   // marge ≤ −1 : rouge saturé (violée d'au moins un service) ; entre −1 et 0 : du rouge vers l'orange
    zero: 0,     // 0 ≤ marge < 1 : orange (respectée de justesse : moins d'un service de marge)
    un: 1,       // de 1 vers 5 : de l'orange vers le vert
    vert: 5,     // marge ≥ 5 : vert saturé
  };
  /** Seuils des TAUX de violation (fraction des instants ou des fenêtres où la notion est violée) */
  const TAUX = {
    orange: 0.05,   // 0 : vert ; de 0 (exclu) à 5 % : orange
    rouge: 0.5,     // de 5 à 50 % : de l'orange vers le rouge ; ≥ 50 % : rouge
  };
  /** Teintes de fond [R, V, B] : claires sur le panneau blanc, sombres sur le panneau sombre (contraste du texte normal
      au moins 7:1 dans les deux thèmes) ; gris : pas de valeur (non défini) */
  const TEINTES = {
    clair: { rouge: [244, 178, 178], orange: [252, 214, 150], vert: [178, 226, 184], gris: [230, 228, 234] },
    sombre: { rouge: [112, 40, 48], orange: [98, 66, 20], vert: [30, 84, 45], gris: [54, 48, 62] },
  };
  /** Teintes de trait [R, V, B] : celles des signes + / − / avertissement du site (contraste au moins 3:1 sur le
      panneau, pour un trait) */
  const TRAITS = {
    clair: { rouge: [201, 42, 58], orange: [183, 121, 31], vert: [47, 138, 58], gris: [150, 145, 160] },
    sombre: { rouge: [255, 107, 117], orange: [226, 166, 74], vert: [92, 198, 106], gris: [130, 124, 140] },
  };
  /** Position des repères sur la barre de légende (fraction de sa largeur) : −2 et 6 en sont les bouts */
  const LEGENDE = [[-2, 0], [MARGE.rouge, 0.14], [MARGE.zero, 0.32], [MARGE.un, 0.5], [MARGE.vert, 0.86], [6, 1]];

  const css = c => `rgb(${c.map(Math.round).join(", ")})`;
  const melange = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f);
  const palette = (theme, usage) => { const T = usage === "trait" ? TRAITS : TEINTES; return T[theme] || T.clair; };
  const absente = v => typeof v !== "number" || Number.isNaN(v);

  /** Couleur d'une marge m (NaN, null : gris) : de fond (usage "fond"), ou de trait (usage "trait") */
  function marge(m, theme = "clair", usage = "fond") {
    const P = palette(theme, usage);
    if (absente(m)) return css(P.gris);
    if (m <= MARGE.rouge) return css(P.rouge);
    if (m < MARGE.zero) return css(melange(P.rouge, P.orange, (m - MARGE.rouge) / (MARGE.zero - MARGE.rouge)));
    if (m <= MARGE.un) return css(P.orange);
    if (m < MARGE.vert) return css(melange(P.orange, P.vert, (m - MARGE.un) / (MARGE.vert - MARGE.un)));
    return css(P.vert);
  }
  /** Couleur de fond d'un taux de violation f ∈ [0, 1] (NaN : gris) */
  function taux(f, theme = "clair") {
    const P = palette(theme);
    if (absente(f)) return css(P.gris);
    if (f <= 0) return css(P.vert);
    if (f <= TAUX.orange) return css(P.orange);
    if (f < TAUX.rouge) return css(melange(P.orange, P.rouge, (f - TAUX.orange) / (TAUX.rouge - TAUX.orange)));
    return css(P.rouge);
  }
  /** Dégradé CSS de la barre de légende (de −2 à gauche à 6 à droite) : exact, car la couleur et la position sont
      toutes deux linéaires entre deux repères consécutifs */
  const degrade = (theme = "clair") => `linear-gradient(90deg, ${LEGENDE.map(([m, p]) => `${marge(m, theme)} ${(100 * p).toFixed(1)}%`).join(", ")})`;
  /** Position d'une marge sur la barre de légende (0 à gauche, 1 à droite), linéaire entre deux repères */
  function position(m) {
    if (m <= LEGENDE[0][0]) return 0;
    for (let k = 1; k < LEGENDE.length; k++) {
      const [m1, p1] = LEGENDE[k], [m0, p0] = LEGENDE[k - 1];
      if (m <= m1) return p0 + (p1 - p0) * (m - m0) / (m1 - m0);
    }
    return 1;
  }
  /** Repères écrits sous la barre, et les trois mots au-dessus : [clé i18n, début, fin] (fractions de la largeur) */
  const REPERES = [MARGE.rouge, MARGE.zero, MARGE.un, MARGE.vert];
  const MOTS = [["eq_viol", 0, position(MARGE.zero)], ["eq_justesse", position(MARGE.zero), position(MARGE.un)], ["eq_resp", position(MARGE.un), 1]];
  /** Thème de la page (dans le navigateur) */
  const theme = () => (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "sombre" : "clair");

  return { MARGE, TAUX, TEINTES, TRAITS, LEGENDE, REPERES, MOTS, marge, taux, degrade, position, theme };
})();
if (typeof module === "object" && module && module.exports) module.exports = CouleursEquite;   // Node (tests) ; sans effet dans la page
