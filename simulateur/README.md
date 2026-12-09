# Simulateur de frustration

Simulateur interactif qui accompagne la thèse : n agents partagent une ressource, et on sert à chaque instant l'agent dont l'état normalisé u/λ est le plus grand. Pour comparer, un tourniquet simple sert les agents à tour de rôle dans un ordre imposé (A, B, C, A, B, C…). Le modèle complet est décrit dans l'onglet « Modèle » de la page.

## Lancer

Il suffit d'ouvrir `index.html` dans un navigateur, sans serveur ni connexion Internet : la police, le logo et KaTeX sont dans `assets/`. Pour l'héberger, on copie le dossier tel quel (GitHub Pages, site Inria…).

## Fichiers

| Fichier | Rôle |
|---|---|
| `assets/model.js` | Dynamique, politiques (argmax u/λ avec la fonction de choix χ, tourniquet simple, suite imposée), apports ponctuels et puissance de la ressource (calcul exact), frustration relative (progrès P, R, U), charge X, parts de référence, détection de période. Se charge aussi dans Node (`require`), pour les tests |
| `assets/equite.js` | Calcul de l'onglet Équité : droits, valuations (comptage, services utiles et délai par rejeu de la dynamique), marges signées des notions, échelles (préfixes, fenêtres, instant t), synthèse jusqu'à un instant donné. Ne dépend que de `model.js` ; se charge aussi dans Node, pour les tests |
| `assets/equite-ui.js` | Interface de l'onglet Équité, qui suit la lecture : réglages, frise de violation, synthèse, matrice d'envie, courbe de la marge minimale selon la taille de fenêtre |
| `assets/charts.js` | Tracés canvas : courbes (survol, halo, infobulle, bande des agents servis) et histogramme besoins / parts |
| `assets/app.js` | Interface : onglets, éditeur d'agents, lecture, tableaux, exports, sauvegarde, liens de scénario (`readURL`, `simLink`), « À vous de jouer » (`GAME`). **Le bloc `ABOUT` en tête définit le nom, le rôle et les liens.** |
| `assets/i18n.js` | Les textes de l'interface, en français et en anglais |
| `assets/model-text.js` | La page « Modèle », en LaTeX (rendu par KaTeX), en français et en anglais, avec la figure de la dynamique |
| `assets/vendor/katex/` | KaTeX 0.16.11 (licence MIT), embarqué pour marcher hors ligne |
| `assets/style.css` | Direction artistique reprise d'enpeluche.github.io |

## Ajouter un scénario

1. Ajouter une entrée dans `PRESETS` (`app.js`) : `[u(0), λ, σ]` par agent, avec σ > λ.
   Champs facultatifs : `names` (noms des agents), `policy` (`"argmax"` pour le plus grand u/λ, `"argmax_sigma"` pour u/σ, `"argmax_u"` pour u, ou `"rr"` pour le tourniquet simple), `order` (ordre du tourniquet, ex. `[2, 0, 1]`), `chi` (`"prio"`, `"rot"`, `"random"`, `"xmin"` ou `"xmax"` : plus petit ou plus grand besoin x, puis l'ordre de priorité), `prio` (ordre de priorité, ex. `[1, 0]`) `boosts` (apports ponctuels `{ agent, t, q }` : σ_agent + q à l'instant t, une seule fois) et `powers` (périodes de puissance `{ f, t0, t1 }` : tous les σ multipliés par f, de 0,5 à 2 par pas de 0,1, aux instants t0 ≤ t < t1 ; `t1: null` pour une période sans fin).
2. Ajouter son titre court dans `presets`, en français et en anglais (`i18n.js`). Le menu y ajoute lui-même le nombre d'agents et la charge exacte : « Équilibre · n = 5 · X = 1 » (avec des périodes de puissance, « X = 1 puis 5/4 »).

## Frustration relative

Le bloc **Frustration relative** de l'onglet Simulation ajoute une deuxième source de frustration : se comparer aux autres. Chaque agent a un progrès normalisé P (chaque service vaut 1/x, avec un oubli β), et R = μ · max(0, progrès des autres − le sien), U = u + R. On règle μ par agent, β, la comparaison (à la moyenne des autres ou au plus rapide), l'option « seulement si l'on attend » (R = 0 quand u = 0) et ce que regarde la règle (u/λ ou U/λ). Le détail est dans l'onglet Modèle.

Avec tous les μ à 0 (le défaut), rien ne change : la simulation, les sauvegardes, les liens et les exports sont ceux d'avant. Dès qu'un μ est positif, un menu **mesure** (u, R ou U) apparaît dans la barre de lecture : les courbes, les indicateurs et les tableaux de la Simulation et de l'Analyse le suivent, sauf le régime asymptotique, qui reste celui de u. Les CSV gagnent les colonnes P et R, et le réglage passe par le lien complet `#s=…`.

Dans le code : `cfg.rel = { mu: [...], beta, agregat: "moyenne" | "max", comparaison_si_attente, decision: "u" | "U" }`, et `sim.val(t, i, "u" | "R" | "U")`, `sim.meanVal(t, i, mesure)`. Tests : `node --test` à la racine du dépôt.

## Équité

L'onglet **Équité** mesure, sur la trajectoire de l'onglet Simulation, à quel point des notions d'équité de la division équitable sont respectées ou violées. Il lit s(t) et u(t) sans rien changer à la simulation, et suit la lecture comme la Simulation et l'Analyse : la barre de lecture et l'éditeur de scénario restent à l'écran, et tout ce que montre l'onglet est l'état à l'instant t affiché (Espace, ← → et un clic sur la frise déplacent cet instant).

Chaque instant k est un bien indivisible, donné à s(k) ; le panier de i est B_i(t) = {k < t : s(k) = i}.

- **Valuations** : *comptage* (|B|) ; *services utiles* (|B| − Σ γ_i^B : pour évaluer un panier B, même celui d'un autre agent, on rejoue la dynamique de i en le servant exactement aux instants de B, depuis u_i(0)) ; *délai*, un coût, c_i(B) = (1/L) Σ u_i^B(k)/λ_i (loi de Little), dont les notions regardent le délai évité G = c(∅) − c(B).
- **Droits** w (de somme 1) : égaux, besoin x/X, rationné, contractuels (saisis puis renormalisés), et, en plus, les parts de référence de l'onglet Analyse.
- **Notions**, chacune avec une marge signée (positive : respectée) : WPROP, WPROP1, EF, EF1, WEF, et le quota (comptage seulement).
- **Échelles** : tout τ ≤ t (paniers B(τ) pour chaque τ jusqu'à t, le « T » de TEF1) ; fenêtres glissantes [τ − w, τ), rejouées depuis l'état réel u_i(τ − w) ; instant t (paniers B(t) seulement).
- **Réglages** : une carte en haut de l'onglet (valuation, notion, échelle et taille de fenêtre, droits) ; les explications sont dans les infobulles. Le tableau des droits montre quatre agents et défile au-delà.
- **Graphiques** : frise de violation (agents × temps, sur la fenêtre de l'horizon affiché, jusqu'à t ; rouge et bleu sur une même échelle d'intensité, et une légende proportionnelle, de la pire violation à la plus grande marge, avec le 0 à sa place), synthèse (notion × échelle : part violée et pire marge jusqu'à t), matrice d'envie à l'instant t, marge minimale selon la taille de fenêtre w, sur [0, t].

Le calcul est incrémental (un pas de rejeu par instant ; pour EF1 et WPROP1, le meilleur bien à retirer ou à ajouter est suivi exactement par une petite frontière de Pareto). Il est causal : les marges à l'instant t ne dépendent que des biens d'avant t. On calcule donc une fois jusqu'à un horizon T ≥ t (au moins 256, puis doublé quand la lecture le dépasse) et on lit chaque vue à t ; des sommes cumulées donnent la synthèse jusqu'à t en O(log T). Pendant la lecture, la frise et la courbe suivent chaque image, la synthèse et la matrice quatre fois par seconde. Une modification du scénario relance le calcul. L'analyse s'arrête à t = 20 000, et l'onglet le dit ; au-delà d'un budget de calcul, les fins de fenêtre sont échantillonnées, et l'onglet le dit aussi. La courbe en w se calcule par morceaux, sans bloquer la page. Les réglages de l'onglet sont gardés à part (`localStorage`, clé `convivium-simulateur-equite-v1`) : la sauvegarde, les liens et les exports du simulateur sont inchangés.

Dans le code : `Equite.trajectoire(sim, T)`, puis `Equite.prefixe(tr, val, w, garderP)` (avec `garderP`, les valeurs des paniers sont gardées pour `Equite.envie(res, t)`), `Equite.fenetres(tr, val, w, taille, pas)`, `Equite.instant(tr, val, w, a, t)`, `Equite.synthese(res)`, et pour lire à un instant, `Equite.indexSynthese(res)` puis `Equite.syntheseJusqua(idx, t)`. Tests : `tests/equite.test.js` et `tests/equite-direct.test.js` (`node --test tests/*.test.js` à la racine du dépôt).

## À vous de jouer

L'onglet « À vous de jouer » sert aux présentations : un GPU partagé (u en images, λ et σ en images par heure, un pas = une heure, retard = u/λ en heures), lisible au fond d'une salle. Trois politiques :

- **Manuel** : chaque clic sur une personne, ou chaque touche A, B, C…, la sert pendant une heure ; Retour arrière annule.
- **Tourniquet** : chacun son tour, A, B, C, A, B, C…
- **Règle** : servir le plus grand u/λ (ex æquo : A, puis B, puis C).

Avec le tourniquet et la règle, la trajectoire est déroulée sur `heures` heures : Espace lance ou met en pause, → et ← avancent ou reculent d'une heure, Début et Fin vont à t = 0 et à la dernière heure. « Et la règle ? » superpose en pointillés la règle depuis le même départ. Le bouton ⚙ règle les personnes (nom, λ, σ, u(0)) et les heures.

Les avatars sont des images carrées dans `assets/avatars/`, choisies d'après le nom (`alice`, `bob`, `charlie`) ; les autres noms ont leur initiale. Les couleurs du jeu (Alice bleu, Bob jaune, Charlie rouge, puis violet, turquoise…) sont les variables `--g0` à `--g7` de `style.css`. Réglages par défaut et GPU : `GAME` dans `app.js`.

## Liens de scénario

Une URL peut donner tout le réglage de l'onglet **Simulation**, pour ouvrir un exemple précis depuis une diapo. L'adresse suit le réglage : en Simulation, en Analyse et en Équité, la barre d'adresse montre toujours le lien du réglage affiché, qu'on peut copier tel quel ; l'icône de lien, à droite du titre **Scénario** (infobulle « Copier le lien de ce scénario »), fait la même chose. C'est `?scenario=…` si le réglage correspond à un scénario du menu, sinon les paramètres qui le décrivent. (Si le réglage a des options que ces paramètres ne décrivent pas, comme des apports, une puissance, un départage autre que la priorité A, B, C, ou la politique u/σ ou u, c'est le lien complet `#s=…`.) Dans les autres onglets, l'adresse redevient nue.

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
