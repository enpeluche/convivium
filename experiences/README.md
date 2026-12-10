# Expériences : frustration relative

> **Reconstruction exploratoire.** Le dépôt ne contenait pas de scripts de frontière de Pareto (ni variante « jobs », ni SPT, ni hybrides). Tout ce qui suit a été écrit pour cette expérience : instances, politiques, hybrides et axes sont des choix faits ici, listés plus bas. Les figures ne reprennent pas les axes de figures antérieures ; à refaire avec les scripts d'origine s'ils existent ailleurs.

## Lancer

```bash
node experiences/frontiere-relative.js
```

Aucune dépendance (Node ≥ 18). Le script écrit en moins d'une seconde :

- `figures/frontiere-mu-0.svg`, `-mu-0_5`, `-mu-1`, `-mu-2` : une figure par μ, frustration totale U = u + R ;
- `figures/frontiere-comparaison-pure.svg` : frustration relative seule, R ;
- `resultats/frontiere-relative.csv` : le tableau de toutes les figures (une ligne par réglage et par politique) ;
- `resultats/instances.json` : les 300 instances (λ, σ, p de chaque agent).

Les PNG à côté des SVG en sont des rendus, faits avec le Chromium préinstallé (pas un script du dépôt).

## Fichiers

| Fichier | Rôle |
|---|---|
| `jobs.js` | Variante « ordonnancement de jobs » du modèle : λ n'est ajouté que si un job attend. Frustration relative identique à `simulateur/assets/model.js` (mêmes fonctions). Politiques : ordre fixe, argmax u/λ (ou U/λ), SPT, tourniquet, score quelconque |
| `frontiere-relative.js` | L'expérience : instances, politiques, mesures, agrégats, résumé dans la console |
| `figure-svg.js` | Le dessin des figures, en SVG écrit à la main |

## Choix faits pour cette reconstruction

- **Instances** : 300, tirées avec une graine fixe. 5 agents, un job chacun, tous disponibles en t = 0 (comme l'exemple à la main des tests). Durée p ∈ {1…10}, λ ∈ {1…5}, σ ∈ {λ+1…6λ}. On ne garde que les instances **en famine**, Σ λ/σ > 1 (de 1,02 à 2,69).
- **Politiques** : proportionnelle (argmax u/λ) ; proportionnelle sur U (argmax U/λ) ; SPT (plus petit reste) ; tourniquet ; plus frustré (argmax u) ; **hybrides** argmax (1 − α)·u_i/λ_i − α·reste_i pour α = 0,1 … 0,9 (α = 0 : proportionnelle, α = 1 : SPT ; les deux termes sont des durées). Ex æquo : le plus petit indice.
- **Objectif classique** : Σ C_j, rapporté à celui de SPT (optimal pour Σ C_j quand tout est disponible en 0).
- **Frustration** : max sur les agents et sur t = 0 … fin du dernier job de U = u + R (ou de R seul pour la comparaison pure), rapportée à la plus petite des 14 politiques sur la même instance. 1 = la plus équitable des politiques testées.
- **Axes** : les deux rapports ci-dessus, moyennés sur les instances. Mêmes bornes pour tous les panneaux de toutes les figures.
- **Frontière de Pareto** : les points non dominés parmi les moyennes (pas une frontière par instance).
- **Réglages** : μ le même pour tous les agents ; agrégat « moyenne » ; β ∈ {1 ; 0,99} ; `comparaison_si_attente` faux (le défaut demandé) et vrai, en sensibilité (les deux lignes de panneaux).
- **Comparaison pure** (« λ = 0 ») : λ ne peut pas valoir 0 (x = λ/σ serait nul et 1/x infini). On retire donc u de la **mesure** (on mesure R seul, avec μ = 1) et λ garde son rôle dans x et dans les politiques. La proportionnelle sur U n'y figure pas (U n'a pas de sens sans u).
- Les politiques qui ne regardent que u ont la même trajectoire pour tous les μ : on la simule une fois, et R étant linéaire en μ, max(u + μ·R₁) donne toutes les valeurs. La proportionnelle sur U est simulée pour chaque réglage.

## Résultats (`comparaison_si_attente` faux, sauf mention)

Rapport moyen de la frustration maximale à la meilleure politique de l'instance (1 = la plus équitable), parmi les politiques nommées :

| mesure | β | plus frustré | proportionnelle | prop. sur U | tourniquet | SPT |
|---|---|---|---|---|---|---|
| U, μ = 0 | – | **1,01** | 1,71 | 1,71 | 2,15 | 3,32 |
| U, μ = 0,5 | 1 | **1,03** | 1,56 | 1,61 | 2,02 | 3,24 |
| U, μ = 1 | 1 | **1,06** | 1,38 | 1,42 | 1,77 | 2,80 |
| U, μ = 2 | 1 | **1,08** | 1,22 | 1,24 | 1,50 | 2,23 |
| R seul | 1 | 1,04 | **1,00** | – | 1,02 | 1,23 |
| R seul | 0,99 | 1,06 | **1,02** | – | **1,02** | 1,23 |
| R seul, si l'on attend | 1 | 2,26 | **1,06** | – | 2,02 | 4,62 |
| R seul, si l'on attend | 0,99 | 2,18 | **1,06** | – | 1,89 | 4,32 |

Part des instances où la politique atteint le minimum (ex æquo compris) ou le maximum, parmi les politiques nommées :

- **R seul, β = 1** : la proportionnelle atteint le minimum dans **100 %** des instances, SPT le maximum dans **100 %**.
- **R seul, β = 0,99** : le tourniquet atteint le minimum dans 61 % des instances, la proportionnelle fait presque aussi bien en moyenne ; SPT atteint le maximum dans 79 %.
- **R seul, si l'on attend** : la proportionnelle atteint le minimum dans **97 %** des instances, SPT le maximum dans **97 %** (β = 1 et 0,99).
- **U = u + R, μ ≤ 2** : « plus frustré » atteint le minimum dans 63 à 99 % des instances selon le réglage, SPT le maximum dans 80 à 92 %.

## Lecture

- **Comparaison pure** : oui, la proportionnelle devient la plus équitable et SPT la moins équitable. C'est net quand on ne se compare que lorsqu'on attend (rapport 1,06 contre 4,6). Avec la comparaison permanente et β = 1, l'écart est écrasé : en fin de partie, P_i = p_i·σ_i/λ_i quoi qu'on fasse, donc le R final ne dépend que de l'instance, et c'est lui qui fixe le maximum. La proportionnelle atteint exactement ce plancher (dans 299 instances sur 300), SPT le dépasse de 23 % en moyenne.
- **Frustration totale U**, μ ≤ 2 : SPT reste de loin le moins équitable, mais le plus équitable est « plus frustré » (argmax u), pas la proportionnelle. L'écart se resserre quand μ grandit (1,71 → 1,22), sans s'inverser à μ = 2. Les hybrides à α = 0,2 et 0,3 font mieux que la proportionnelle sur les deux axes, pour tous les μ (μ = 0 compris) : un peu de SPT réduit Σ C_j sans coûter en équité.
- Décider sur U plutôt que sur u (« prop. sur U ») ne rend pas la proportionnelle plus équitable ici, même mesurée sur U.

## Limites

Un job par agent, tous disponibles en 0, 5 agents : un cadre très simple. Le progrès normalisé de la spécification divise par le besoin x = λ/σ, pas par la durée du job : dans un modèle de jobs, l'agent au long job finit avec plus de progrès que les autres, d'où le plancher de R final indépendant de la politique (comparaison permanente, β = 1). Normaliser par la durée du job (fraction terminée) serait une autre spécification.

## Campagne (expériences en lot)

```bash
node experiences/campagne.js experiences/campagne_reference.json --sortie resultats/
```

Le même cœur que l'onglet « Campagne » du simulateur (`simulateur/assets/campagne.js`), les mêmes fichiers dans le dossier de sortie : `brut.csv`, `synthese.csv`, `analyse.csv`, `epsilon.csv` (expériences avec ε), `campagne.json` (avec la date, le hash git, suivi de `-modifie` si l'arbre de travail a des changements, et l'empreinte du code de calcul, la même que dans la page) et `figures/*.svg`. Les PNG (`figures/*.png`) sont rendus par Chromium si Playwright est installé ; sinon ils sont sautés, avec un message. Le format de la campagne, les mesures, les nombres du front, ε et l'analyse sont décrits dans `simulateur/README.md`, section « Campagne ».

- `--essai` : 3 graines au lieu de toutes, pour vérifier une campagne avant de la lancer ;
- `--lang en` : figures en anglais.

Avant de lancer, le script mesure une instance de chaque expérience et affiche une estimation du temps total, puis la progression. Une campagne invalide est refusée (code 1), avec les erreurs. Aucune dépendance (Node ≥ 18).

| Fichier | Rôle |
|---|---|
| `campagne.js` | La ligne de commande |
| `campagne_reference.json` | La campagne de référence (E0–E6) |
| `campagne_c1.json` | C1 : désalignement × charge (15 cases, 50 graines) |
| `campagne_c2.json` | C2 : matrice croisée (8 modes pilotes × 2 configurations, 30 graines, indicateur ε) |
