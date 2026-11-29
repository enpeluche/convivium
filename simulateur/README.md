# Simulateur de frustration

Simulateur interactif qui accompagne la thèse : n agents partagent une ressource, et on sert à chaque instant l'agent dont l'état normalisé u/λ est le plus grand. Pour comparer, un tourniquet simple sert les agents à tour de rôle dans un ordre imposé (A, B, C, A, B, C…). Le modèle complet est décrit dans l'onglet « Modèle » de la page.

## Lancer

Il suffit d'ouvrir `index.html` dans un navigateur, sans serveur ni connexion Internet : la police, le logo et KaTeX sont dans `assets/`. Pour l'héberger, on copie le dossier tel quel (GitHub Pages, site Inria…).

## Fichiers

| Fichier | Rôle |
|---|---|
| `assets/model.js` | Dynamique, politiques (argmax u/λ avec la fonction de choix χ, tourniquet simple), apports ponctuels et puissance de la ressource (calcul exact), charge X, parts de référence, détection de période |
| `assets/charts.js` | Tracés canvas : courbes (survol, halo, infobulle, bande des agents servis) et histogramme besoins / parts |
| `assets/app.js` | Interface : éditeur d'agents, lecture, tableaux, exports, sauvegarde. **Le bloc `ABOUT` en tête définit le nom, le rôle et les liens.** |
| `assets/i18n.js` | Les textes de l'interface, en français et en anglais |
| `assets/model-text.js` | La page « Modèle », en LaTeX (rendu par KaTeX), en français et en anglais, avec la figure de la dynamique |
| `assets/vendor/katex/` | KaTeX 0.16.11 (licence MIT), embarqué pour marcher hors ligne |
| `assets/style.css` | Direction artistique reprise d'enpeluche.github.io |

## Ajouter un scénario

1. Ajouter une entrée dans `PRESETS` (`app.js`) : `[u(0), λ, σ]` par agent, avec σ > λ.
   Champs facultatifs : `policy` (`"argmax"` ou `"rr"` pour le tourniquet simple), `order` (ordre du tourniquet, ex. `[2, 0, 1]`), `chi`, `prio` (ordre de priorité, ex. `[1, 0]`) `boosts` (apports ponctuels `{ agent, t, q }` : σ_agent + q à l'instant t, une seule fois) et `powers` (périodes de puissance `{ f, t0, t1 }` : tous les σ multipliés par f, de 0,5 à 2 par pas de 0,1, aux instants t0 ≤ t < t1 ; `t1: null` pour une période sans fin).
2. Ajouter son nom et sa description dans `presets`, en français et en anglais (`i18n.js`).

## À vous de jouer

L'onglet « À vous de jouer » sert aux présentations : un GPU partagé par Alice, Bob et Charlie (u en images, λ et σ en images par heure, un pas = une heure). Chaque clic sur une personne, ou chaque touche A, B ou C, la sert pendant une heure ; le retard u/λ est tracé en heures et le mot construit s'affiche au-dessus. « Et la règle ? » superpose en pointillés ce qu'aurait donné « servir le plus grand u/λ » (ex æquo : A, puis B, puis C) depuis le même départ. Préréglages « GPU normal » (λ = 2, 3, 1 ; σ = 10, 6, 4) et « GPU qui chauffe » (σ = 8, 5, 3), dans `GAME` (`app.js`). Les avatars sont des images carrées dans `assets/avatars/` (affichées en rond) ; les couleurs du jeu (Alice bleu, Bob jaune, Charlie rouge) sont les variables `--g0` à `--g2` de `style.css`, distinctes de celles des agents du simulateur.

## Raccourcis

- Espace : lecture et pause
- ← et → : reculer ou avancer d'un instant
- Début : revenir à t = 0
- Dans « À vous de jouer » : A, B, C servent Alice, Bob, Charlie ; Retour arrière annule le dernier pas
