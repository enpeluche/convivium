# Simulateur de frustration

Simulateur interactif qui accompagne la thèse : n agents partagent une ressource, et on sert à chaque instant l'agent dont l'état normalisé u/λ est le plus grand. Pour comparer, un tourniquet simple sert les agents à tour de rôle dans un ordre imposé (A, B, C, A, B, C…). Le modèle complet est décrit dans l'onglet « Modèle » de la page.

## Lancer

Il suffit d'ouvrir `index.html` dans un navigateur, sans serveur ni connexion Internet : la police, le logo et KaTeX sont dans `assets/`. Pour l'héberger, on copie le dossier tel quel (GitHub Pages, site Inria…).

## Fichiers

| Fichier | Rôle |
|---|---|
| `assets/model.js` | Dynamique, politiques (argmax u/λ avec la fonction de choix χ, tourniquet simple, suite imposée), apports ponctuels et puissance de la ressource (calcul exact), frustration relative (progrès P, R, U), charge X, parts de référence, détection de période. Se charge aussi dans Node (`require`), pour les tests |
| `assets/charts.js` | Tracés canvas : courbes (survol, halo, infobulle, bande des agents servis) et histogramme besoins / parts |
| `assets/app.js` | Interface : éditeur d'agents, lecture, tableaux, exports, sauvegarde, liens de scénario (`readURL`, `simLink`), « À vous de jouer » (`GAME`). **Le bloc `ABOUT` en tête définit le nom, le rôle et les liens.** |
| `assets/i18n.js` | Les textes de l'interface, en français et en anglais |
| `assets/model-text.js` | La page « Modèle », en LaTeX (rendu par KaTeX), en français et en anglais, avec la figure de la dynamique |
| `assets/vendor/katex/` | KaTeX 0.16.11 (licence MIT), embarqué pour marcher hors ligne |
| `assets/style.css` | Direction artistique reprise d'enpeluche.github.io |

## Ajouter un scénario

1. Ajouter une entrée dans `PRESETS` (`app.js`) : `[u(0), λ, σ]` par agent, avec σ > λ.
   Champs facultatifs : `names` (noms des agents), `policy` (`"argmax"` ou `"rr"` pour le tourniquet simple), `order` (ordre du tourniquet, ex. `[2, 0, 1]`), `chi`, `prio` (ordre de priorité, ex. `[1, 0]`) `boosts` (apports ponctuels `{ agent, t, q }` : σ_agent + q à l'instant t, une seule fois) et `powers` (périodes de puissance `{ f, t0, t1 }` : tous les σ multipliés par f, de 0,5 à 2 par pas de 0,1, aux instants t0 ≤ t < t1 ; `t1: null` pour une période sans fin).
2. Ajouter son nom et sa description dans `presets`, en français et en anglais (`i18n.js`).

## Frustration relative

Le bloc **Frustration relative** de l'onglet Simulation ajoute une deuxième source de frustration : se comparer aux autres. Chaque agent a un progrès normalisé P (chaque service vaut 1/x, avec un oubli β), et R = μ · max(0, progrès des autres − le sien), U = u + R. On règle μ par agent, β, la comparaison (à la moyenne des autres ou au plus rapide), l'option « seulement si l'on attend » (R = 0 quand u = 0) et ce que regarde la règle (u/λ ou U/λ). Le détail est dans l'onglet Modèle.

Avec tous les μ à 0 (le défaut), rien ne change : la simulation, les sauvegardes, les liens et les exports sont ceux d'avant. Dès qu'un μ est positif, un menu **mesure** (u, R ou U) apparaît dans la barre de lecture : les courbes, les indicateurs et les tableaux de la Simulation et de l'Analyse le suivent, sauf le régime asymptotique, qui reste celui de u. Les CSV gagnent les colonnes P et R, et le réglage passe par le lien complet `#s=…`.

Dans le code : `cfg.rel = { mu: [...], beta, agregat: "moyenne" | "max", comparaison_si_attente, decision: "u" | "U" }`, et `sim.val(t, i, "u" | "R" | "U")`, `sim.meanVal(t, i, mesure)`. Tests : `node --test` à la racine du dépôt.

## À vous de jouer

L'onglet « À vous de jouer » sert aux présentations : un GPU partagé (u en images, λ et σ en images par heure, un pas = une heure, retard = u/λ en heures), lisible au fond d'une salle. Trois politiques :

- **Manuel** : chaque clic sur une personne, ou chaque touche A, B, C…, la sert pendant une heure ; Retour arrière annule.
- **Tourniquet** : chacun son tour, A, B, C, A, B, C…
- **Règle** : servir le plus grand u/λ (ex æquo : A, puis B, puis C).

Avec le tourniquet et la règle, la trajectoire est déroulée sur `heures` heures : Espace lance ou met en pause, → et ← avancent ou reculent d'une heure, Début et Fin vont à t = 0 et à la dernière heure. « Et la règle ? » superpose en pointillés la règle depuis le même départ. Le bouton ⚙ règle les personnes (nom, λ, σ, u(0)) et les heures.

Les avatars sont des images carrées dans `assets/avatars/`, choisies d'après le nom (`alice`, `bob`, `charlie`) ; les autres noms ont leur initiale. Les couleurs du jeu (Alice bleu, Bob jaune, Charlie rouge, puis violet, turquoise…) sont les variables `--g0` à `--g7` de `style.css`. Réglages par défaut et GPU : `GAME` dans `app.js`.

## Liens de scénario

Une URL peut donner tout le réglage de l'onglet **Simulation**, pour ouvrir un exemple précis depuis une diapo. L'adresse suit le réglage : en Simulation et en Analyse, la barre d'adresse montre toujours le lien du réglage affiché, qu'on peut copier tel quel ; le bouton **« Copier le lien de ce scénario »**, sous le menu Scénario, fait la même chose. C'est `?scenario=…` si le réglage correspond à un scénario du menu, sinon les paramètres qui le décrivent. (Si le réglage a des options que ces paramètres ne décrivent pas, comme des apports, une puissance ou un départage autre que A, B, C, c'est le lien complet `#s=…`.) Dans les autres onglets, l'adresse redevient nue.

Tous les paramètres sont facultatifs :

| Paramètre | Valeur | Par défaut |
|---|---|---|
| `scenario` | un scénario du menu : `acte1`, `acte2`, `acte3` (voir plus bas), ou `eq5`, `fam5`, `abo5`, `trois`, `ties`, `deux`, `deuxf`, `phase`, `rr3`, `pfam` ; `jeu` ouvre « À vous de jouer » | `eq5` |
| `lambda` | λ entiers ≥ 1, séparés par des virgules ; fixe le nombre d'agents (1 à 8) | ceux du scénario |
| `sigma` | σ entiers, un par agent, chacun plus grand que son λ | ceux du scénario (sinon σ = (n + 1)·λ) |
| `noms` | noms des agents, séparés par des virgules (ex. `Alice,Bob,Charlie`) | les lettres A, B, C… |
| `u0` | états initiaux, entiers ≥ 0 | `0` pour tous |
| `politique` | `regle` (servir le plus grand u/λ), `tourniquet`, ou `manuel` (ouvre « À vous de jouer ») | celle du scénario, sinon `regle` |
| `heures` | la lecture démarre à t = 0 et s'arrête à t = `heures` ; l'horizon affiché vaut `heures` | pas d'arrêt |
| `lang` | `fr` ou `en` | langue du navigateur |

Un scénario fixe d'abord ses valeurs, puis les paramètres explicites l'emportent : `?scenario=acte3&heures=24` montre l'acte 3 jusqu'à t = 24. Un paramètre absent garde sa valeur par défaut ; un paramètre invalide aussi (mauvais nombre de valeurs, nombre négatif, σ ≤ λ, politique inconnue…), et un petit avertissement le signale sous la barre de lecture, sans rien bloquer.

| Scénario | Réglage | Lien (GitHub Pages) |
|---|---|---|
| `acte1` | tourniquet, GPU normal (λ = 2, 3, 1 ; σ = 10, 6, 4) | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte1> |
| `acte2` | règle, GPU normal | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte2> |
| `acte3` | règle, GPU qui chauffe (σ = 8, 5, 3) | <https://enpeluche.github.io/convivium/simulateur/?scenario=acte3> |
| `jeu` | « À vous de jouer », mode manuel, GPU normal | <https://enpeluche.github.io/convivium/simulateur/?scenario=jeu> |

Exemples avec des paramètres explicites :

- `?scenario=acte3&heures=12&noms=Alice,Bob,Charlie` : l'acte 3 jusqu'à t = 12, avec des noms ;
- `?lambda=2,3,1&sigma=8,5,3` : le même réglage que `acte3`, écrit en entier (la règle est la politique par défaut) ;
- `?politique=tourniquet&lambda=1,1,1&sigma=3,3,3&u0=0,1,2&heures=12` : trois agents identiques en tourniquet.

Les scénarios des actes figurent aussi dans le menu Scénario, et « Arrêt à t = », dans la barre de lecture, règle `heures`.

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
