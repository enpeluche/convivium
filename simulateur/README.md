# Simulateur de frustration

Simulateur interactif qui accompagne la thèse : n agents partagent une ressource, et on sert à chaque instant l'agent dont l'état normalisé u/λ est le plus grand. Pour comparer, un tourniquet simple sert les agents à tour de rôle dans un ordre imposé (A, B, C, A, B, C…). Le modèle complet est décrit dans l'onglet « Modèle » de la page.

## Lancer

Il suffit d'ouvrir `index.html` dans un navigateur, sans serveur ni connexion Internet : la police, le logo et KaTeX sont dans `assets/`. Pour l'héberger, on copie le dossier tel quel (GitHub Pages, site Inria…).

## Fichiers

| Fichier | Rôle |
|---|---|
| `assets/model.js` | Dynamique, politiques (argmax u/λ avec la fonction de choix χ et des λ déclarés éventuels, tourniquet simple, suite imposée), apports ponctuels et puissance de la ressource (calcul exact), charge X, parts de référence, détection de période |
| `assets/charts.js` | Tracés canvas : courbes (survol, halo, infobulle, bande des agents servis) et histogramme besoins / parts |
| `assets/app.js` | Interface : éditeur d'agents, lecture, tableaux, exports, sauvegarde, « À vous de jouer » et ses liens de scénario (`GAME`, `sceneFromURL`, `scenarioURL`). **Le bloc `ABOUT` en tête définit le nom, le rôle et les liens.** |
| `assets/i18n.js` | Les textes de l'interface, en français et en anglais |
| `assets/model-text.js` | La page « Modèle », en LaTeX (rendu par KaTeX), en français et en anglais, avec la figure de la dynamique |
| `assets/vendor/katex/` | KaTeX 0.16.11 (licence MIT), embarqué pour marcher hors ligne |
| `assets/style.css` | Direction artistique reprise d'enpeluche.github.io |

## Ajouter un scénario

1. Ajouter une entrée dans `PRESETS` (`app.js`) : `[u(0), λ, σ]` par agent, avec σ > λ.
   Champs facultatifs : `policy` (`"argmax"` ou `"rr"` pour le tourniquet simple), `order` (ordre du tourniquet, ex. `[2, 0, 1]`), `chi`, `prio` (ordre de priorité, ex. `[1, 0]`) `boosts` (apports ponctuels `{ agent, t, q }` : σ_agent + q à l'instant t, une seule fois) et `powers` (périodes de puissance `{ f, t0, t1 }` : tous les σ multipliés par f, de 0,5 à 2 par pas de 0,1, aux instants t0 ≤ t < t1 ; `t1: null` pour une période sans fin).
2. Ajouter son nom et sa description dans `presets`, en français et en anglais (`i18n.js`).

## À vous de jouer

L'onglet « À vous de jouer » sert aux présentations : un GPU partagé (u en images, λ et σ en images par heure, un pas = une heure, retard = u/λ en heures), lisible au fond d'une salle. Trois politiques :

- **Manuel** : chaque clic sur une personne, ou chaque touche A, B, C…, la sert pendant une heure ; Retour arrière annule.
- **Tourniquet** : chacun son tour, A, B, C, A, B, C…
- **Règle** : servir le plus grand u/λ, en calculant avec les λ *déclarés* (ex æquo : A, puis B, puis C) ; le retard reste calculé avec les vrais λ.

Avec le tourniquet et la règle, la trajectoire est déroulée sur `heures` heures : Espace lance ou met en pause, → et ← avancent ou reculent d'une heure, Début et Fin vont à t = 0 et à la dernière heure. « Et la règle ? » superpose en pointillés la règle depuis le même départ ; avec la règle, si quelqu'un ment, « Et sans mensonge ? » superpose la règle avec les vrais λ.

Le bouton ⚙ ouvre les réglages : scénarios nommés, personnes (nom, λ, σ, u(0), λ déclaré), heures, et **« Copier le lien de ce scénario »**, qui donne l'URL du réglage affiché (un `?scenario=…` s'il correspond à un scénario nommé, sinon les seuls paramètres qui diffèrent du défaut).

Les avatars sont des images carrées dans `assets/avatars/`, choisies d'après le nom (`alice`, `bob`, `charlie`) ; les autres noms ont leur initiale. Les couleurs du jeu (Alice bleu, Bob jaune, Charlie rouge, puis violet, turquoise…) sont les variables `--g0` à `--g7` de `style.css`. Réglages par défaut, GPU et scénarios : `GAME` dans `app.js`.

## Liens de scénario

Une URL peut donner tout le réglage de « À vous de jouer » ; elle ouvre directement cet onglet. Tous les paramètres sont facultatifs :

| Paramètre | Valeur | Par défaut |
|---|---|---|
| `scenario` | `acte1`, `acte2`, `acte3`, `jeu` ou `mensonge` (voir plus bas) | `jeu` |
| `lambda` | λ entiers ≥ 1, séparés par des virgules ; fixe le nombre de personnes (1 à 8) | `2,3,1` |
| `sigma` | σ entiers, un par personne, chacun plus grand que son λ | `10,6,4` (sinon σ = (n + 1)·λ) |
| `noms` | noms, séparés par des virgules | `Alice,Bob,Charlie` (puis Diane, Émile…) |
| `u0` | états initiaux, entiers ≥ 0 | `0` pour tous |
| `politique` | `tourniquet`, `regle` (servir le plus grand u/λ) ou `manuel` | `manuel` |
| `heures` | heures simulées (tourniquet, règle) ou largeur de l'axe (manuel), de 1 à 2000 | `12` |
| `declare` | λ déclarés, un par personne, décimales avec un **point** ; une case vide = le vrai λ | les vrais λ |
| `lang` | `fr` ou `en` | langue du navigateur |

Un scénario nommé fixe d'abord ses valeurs, puis les paramètres explicites l'emportent : `?scenario=acte3&heures=24` déroule l'acte 3 sur 24 heures. Un paramètre absent garde sa valeur par défaut ; un paramètre invalide aussi (mauvais nombre de valeurs, nombre négatif, σ ≤ λ, politique inconnue…), et un petit avertissement le signale en haut de l'onglet, sans rien bloquer.

| Scénario | Réglage | Lien (GitHub Pages) |
|---|---|---|
| `acte1` | tourniquet, GPU normal (λ = 2, 3, 1 ; σ = 10, 6, 4) | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte1> |
| `acte2` | règle, GPU normal | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte2> |
| `acte3` | règle, GPU qui chauffe (σ = 8, 5, 3) | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte3> |
| `jeu` | manuel, GPU normal | <https://enpeluche.github.io/convivium/simulateur/?scenario=jeu> |
| `mensonge` | règle, GPU qui chauffe, Charlie déclare λ = 0,5 | <https://enpeluche.github.io/convivium/simulateur/?scenario=mensonge> |

Le même scénario en paramètres explicites : `?politique=regle&sigma=8,5,3&declare=2,3,0.5` équivaut à `?scenario=mensonge`. Avec quatre personnes : `?lambda=2,3,1,4&sigma=10,6,4,20&noms=Alice,Bob,Charlie,Diane&politique=regle`.

**Sans réseau**, tout marche en ouvrant le fichier en local, avec les mêmes paramètres :

```
file:///chemin/vers/convivium/simulateur/index.html?scenario=acte1
```

Certains logiciels de diapos perdent la partie `?…` d'un lien `file://` ; on peut alors écrire les paramètres après un `#`, qui est lu de la même façon : `index.html#scenario=acte1`.

## Raccourcis

- Espace : lecture et pause
- ← et → : reculer ou avancer d'un instant
- Début : revenir à t = 0
- Dans « À vous de jouer », en manuel : A, B, C… servent les personnes ; Retour arrière annule le dernier pas ; Début efface tout
- Dans « À vous de jouer », avec le tourniquet ou la règle : Espace lance ou met en pause ; → et ← : une heure ; Début et Fin
