# Simulateur de frustration

Simulateur interactif qui accompagne la thèse : n agents partagent une ressource, et on sert à chaque instant l'agent dont l'état normalisé u/λ est le plus grand. Pour comparer, un tourniquet simple sert les agents à tour de rôle dans un ordre imposé (A, B, C, A, B, C…), et la règle de Tijdeman sert chacun au plus près d'un droit w fixé, sans regarder les états. Le modèle complet est décrit dans l'onglet « Modèle » de la page.

## Lancer

Il suffit d'ouvrir `index.html` dans un navigateur, sans serveur ni connexion Internet : la police, le logo et KaTeX sont dans `assets/`. Pour l'héberger, on copie le dossier tel quel (GitHub Pages, site Inria…).

## Fichiers

| Fichier | Rôle |
|---|---|
| `assets/model.js` | Dynamique, politiques (argmax u/λ avec la fonction de choix χ, tourniquet simple, règle de Tijdeman, suite imposée), apports ponctuels et puissance de la ressource (calcul exact), frustration relative (progrès P, R, U), charge X, parts de référence, détection de période. Se charge aussi dans Node (`require`), pour les tests |
| `assets/equite.js` | Calcul de l'onglet Équité : droits, valuations (comptage, part reçue, aire sous N ; services utiles et délai, moyen ou cumulé, par rejeu de la dynamique), marges signées des notions, échelles (préfixes, fenêtres, moyenne, instant t), synthèse jusqu'à un instant donné, indicateurs (RTV, utilitariste, égalitaire, Nash), identité des aires, format des nombres. Ne dépend que de `model.js` ; se charge aussi dans Node, pour les tests |
| `assets/equite-ui.js` | Interface de l'onglet Équité, qui suit la lecture : réglages, frise de violation, synthèse, matrice d'envie, courbe de la marge minimale selon la taille de fenêtre, moyenne cumulée, indicateurs et aires sous les courbes |
| `assets/taches.js` | Calcul de l'onglet Tâches : instance (vérification, JSON, générateur), machine non préemptive, trois modes de λ_i(t) et σ_i(t), politiques classiques et fondées sur l'état, critères d'efficacité et d'équité, rejeu des notions de l'onglet Équité, frontière de Pareto, prix de l'équité, énumération exacte. Ne dépend que de `model.js` ; se charge aussi dans Node, pour les tests |
| `assets/taches-ui.js` | Interface de l'onglet Tâches : générateur, résumé, liste des tâches, JSON, réglages, courbes, Gantt, tableaux, vue Pareto et prix de l'équité ; le Web Worker (même code que `taches.js`, chargé depuis un Blob : marche aussi en `file://`) |
| `assets/taches-vues.js` | Composants de dessin de l'onglet Tâches, sans dépendance : petits histogrammes, tableau virtualisé (seules les lignes visibles sont dans la page), diagramme de Gantt (zoom, déplacement, infobulles), couleurs des agents au-delà de 8 |
| `assets/taches-graphes.js` | Géométrie des graphiques « Efficacité vs équité » et « Prix de l'équité », sans DOM ni calcul de critère : cadrage, marqueurs de bord, regroupement des points confondus, placement d'étiquettes sans chevauchement, gain et surcoût du prix de l'équité et ses trois tuiles, axes en écart relatif. Se charge aussi dans Node, pour les tests |
| `exemples/` | Instances au format JSON version 1, à importer dans l'onglet Tâches (voir `exemples/README.md`) |
| `assets/charts.js` | Tracés canvas : courbes (survol, halo, infobulle, bande des agents servis) et histogramme besoins / parts |
| `assets/app.js` | Interface : onglets, éditeur d'agents, lecture, tableaux, exports, sauvegarde, liens de scénario (`readURL`, `simLink`), « À vous de jouer » (`GAME`). **Le bloc `ABOUT` en tête définit le nom, le rôle et les liens.** |
| `assets/i18n.js` | Les textes de l'interface, en français et en anglais |
| `assets/model-text.js` | La page « Modèle », en LaTeX (rendu par KaTeX), en français et en anglais, avec la figure de la dynamique |
| `assets/vendor/katex/` | KaTeX 0.16.11 (licence MIT), embarqué pour marcher hors ligne |
| `assets/style.css` | Direction artistique reprise d'enpeluche.github.io |

## Ajouter un scénario

1. Ajouter une entrée dans `PRESETS` (`app.js`) : `[u(0), λ, σ]` par agent, avec σ > λ.
   Champs facultatifs : `names` (noms des agents), `policy` (`"argmax"` pour le plus grand u/λ, `"argmax_sigma"` pour u/σ, `"argmax_u"` pour u, `"rr"` pour le tourniquet simple, ou `"tijdeman"` pour la règle de Tijdeman), `order` (ordre du tourniquet, ex. `[2, 0, 1]`), `tij` (droits de la règle de Tijdeman : `{ droits: "egaux" | "besoin" | "rationne" | "contrat", contrat: [poids > 0] }`), `chi` (`"prio"`, `"rot"`, `"random"`, `"xmin"` ou `"xmax"` : plus petit ou plus grand besoin x, puis l'ordre de priorité), `prio` (ordre de priorité, ex. `[1, 0]`) `boosts` (apports ponctuels `{ agent, t, q }` : σ_agent + q à l'instant t, une seule fois) et `powers` (périodes de puissance `{ f, t0, t1 }` : tous les σ multipliés par f, de 0,5 à 2 par pas de 0,1, aux instants t0 ≤ t < t1 ; `t1: null` pour une période sans fin).
2. Ajouter son titre court dans `presets`, en français et en anglais (`i18n.js`). Le menu y ajoute lui-même le nombre d'agents et la charge exacte : « Équilibre · n = 5 · X = 1 » (avec des périodes de puissance, « X = 1 puis 5/4 »).

## Frustration relative

Le bloc **Frustration relative** de l'onglet Simulation ajoute une deuxième source de frustration : se comparer aux autres. Chaque agent a un progrès normalisé P (chaque service vaut 1/x, avec un oubli β), et R = μ · max(0, progrès des autres − le sien), U = u + R. On règle μ par agent, β, la comparaison (à la moyenne des autres ou au plus rapide), l'option « seulement si l'on attend » (R = 0 quand u = 0) et ce que regarde la règle (u/λ ou U/λ). Le détail est dans l'onglet Modèle.

Avec tous les μ à 0 (le défaut), rien ne change : la simulation, les sauvegardes, les liens et les exports sont ceux d'avant. Dès qu'un μ est positif, un menu **mesure** (u, R ou U) apparaît dans la barre de lecture : les courbes, les indicateurs et les tableaux de la Simulation et de l'Analyse le suivent, sauf le régime asymptotique, qui reste celui de u. Les CSV gagnent les colonnes P et R, et le réglage passe par le lien complet `#s=…`.

Dans le code : `cfg.rel = { mu: [...], beta, agregat: "moyenne" | "max", comparaison_si_attente, decision: "u" | "U" }`, et `sim.val(t, i, "u" | "R" | "U")`, `sim.meanVal(t, i, mesure)`. Tests : `node --test` à la racine du dépôt.

## Règle de Tijdeman

La politique **Tijdeman (droits w)** (Tijdeman, « The chairman assignment problem », *Discrete Mathematics* 31, 1980) sert chaque agent au plus près d'un droit w_i fixé au départ : égaux (1/n), besoin normalisé (x_i/X), besoin rationné (x_i·min(1, 1/X), renormalisé : c'est encore x_i/X) ou contractuels (poids saisis, renormalisés), calculés sur les λ et σ de base comme dans l'onglet Équité. Avec k agents et δ = 1/(2k − 2), à l'instant t, les agents éligibles sont ceux dont le retard w_i·(t + 1) − N_i(t) est au moins δ ; parmi eux, on sert celui dont l'échéance (le premier instant d où w_i·d − N_i(t) ≥ 1 − δ) est la plus proche, le premier dans l'ordre A, B, C… à égalité. Tijdeman montre que |N_i(t) − w_i·t| ≤ 1 − δ à tout instant.

C'est une politique **fondée sur les comptes, pas sur l'état** : elle ne lit jamais les u_i ; les apports et la puissance changent u, pas la suite servie. Les droits sont des rationnels exacts (les poids contractuels sont lus dans leur écriture décimale) et toutes les comparaisons se font en entiers (BigInt) : aucune erreur d'arrondi. Le régime asymptotique signale les agents dont le besoin dépasse le droit (x_i > w_i), dont l'état diverge ; sinon il cherche la période, l'état comprenant les retards. Avec des droits égaux, la règle redonne le tourniquet A, B, C… Le réglage passe par le lien complet `#s=…`.

Dans le code : `cfg.policy = "tijdeman"`, `cfg.tij`, `Model.tijRights(agents, tij)` (droits exacts `{ p, Q }`, w_i = p_i/Q) et `Model.tijOver(agents, tij, F)`. Tests : `tests/tijdeman.test.js`.

## Équité

L'onglet **Équité** mesure, sur la trajectoire de l'onglet Simulation, à quel point des notions d'équité de la division équitable sont respectées ou violées. Il lit s(t) et u(t) sans rien changer à la simulation, et suit la lecture comme la Simulation et l'Analyse : la barre de lecture et l'éditeur de scénario restent à l'écran, et tout ce que montre l'onglet est l'état à l'instant t affiché (Espace, ← → et un clic sur la frise déplacent cet instant).

Chaque instant k est un bien indivisible, donné à s(k) ; le panier de i est B_i(t) = {k < t : s(k) = i}.

- **Valuations** : *comptage* (|B|) ; *part reçue* (|B|/L, L la longueur de l'échelle : sur une même échelle, mêmes verdicts que le comptage) ; *aire sous N* (un service reçu en k rapporte b − k sur l'échelle [a, b) : additive, la même pour tous, sans rejeu ; maximiser cette aire revient à minimiser la somme des dates de service, et la valeur dépend de la longueur de l'échelle) ; *services utiles* (|B| − Σ γ_i^B : pour évaluer un panier B, même celui d'un autre agent, on rejoue la dynamique de i en le servant exactement aux instants de B, depuis u_i(0)) ; *délai*, un coût, *moyen* c_i(B) = (1/L) Σ u_i^B(k)/λ_i (loi de Little) ou *cumulé* Σ u_i^B(k)/λ_i (l'aire sous u/λ, L fois le délai moyen), dont les notions regardent le délai évité G = c(∅) − c(B).
- **Droits w — part de référence** (de somme 1) : égaux, besoin normalisé x/X, besoin rationné, contractuels (saisis puis renormalisés), et, en plus, les parts de référence de l'onglet Analyse ; la formule est sous le menu.
- **Notions**, chacune avec une marge signée (positive : respectée), groupées par famille : proportionnalité (WPROP, WPROP1, PROP, MMS, quota, couverture des besoins N_i ≥ x_i L, propre au modèle), absence d'envie (EF, EF1, EFX, WEF, WEF1) et équitabilité (EQ, EQ1). Le quota est pour le comptage seulement ; MMS (forme close ⌊L/n⌋) et la couverture pour le comptage et la part reçue (ailleurs, MMS n'est pas calculé : problème NP-difficile en général) ; EQ et EQ1 pour les valuations comparables entre agents (comptage, part reçue, aire sous N). Une notion indisponible reste dans le menu, grisée, avec sa raison.
- **Échelles** : tout τ ≤ t (paniers B(τ) pour chaque τ jusqu'à t, le « T » de TEF1) ; fenêtres glissantes [τ − w, τ), rejouées depuis l'état réel u_i(τ − w) ; en moyenne (m̄(t) = (1/t) Σ_{τ ≤ t} m(τ) ≥ 0, sur les marges des préfixes) ; instant t (paniers B(t) seulement).
- **Réglages** : une carte en haut de l'onglet (valuation, notion, échelle et taille de fenêtre, droits), en quatre colonnes de même largeur ; les explications sont dans les infobulles. Le tableau des droits montre quatre agents et défile au-delà.
- **Graphiques**, sur deux colonnes (3/5, 2/5), une seule quand l'onglet a moins de 900 px de large : frise de violation (agents × temps, sur la fenêtre de l'horizon affiché, jusqu'à t ; rouge et bleu sur une même échelle d'intensité, et une légende proportionnelle, de la pire violation à la plus grande marge, avec le 0 à sa place) | matrice d'envie à l'instant t ; synthèse (notion × échelle : part violée et pire marge jusqu'à t, marge moyenne, marge à t) | marge minimale selon la taille de fenêtre w, sur [0, t] ; moyenne cumulée de la marge, par agent | indicateurs sans verdict à l'instant t (v_i, v_i/w_i, RTV_i de Corominas, Kubiak et Moreno 2007, utilitariste Σ v_i, égalitaire min v_i/w_i, Nash Σ w_i log v_i) et, pour l'agent choisi, les aires sous les courbes et l'écart de l'identité Σ u_i/σ_i = T u_i(0)/σ_i + x_i Σ t − Σ N_i + Σ Γ_i.
- **Nombres** : un seul format dans tout l'onglet (`Equite.format`) : 2 décimales sous 10, 1 sous 100, aucune au-delà, sans séparateur de milliers ; la tranche se choisit après l'arrondi (9,996 → 10,0) ; signe − gardé (−0,004 → −0,00). Chiffres de même largeur et colonnes de largeur fixe (6 chiffres, 10 pour l'aire sous N et le délai cumulé) : rien ne bouge horizontalement quand t ou la politique change. Quand une table ne tient pas dans sa colonne (grandes valuations, matrice à 7 ou 8 agents sur un écran de portable), elle défile horizontalement dans sa carte, sans réduire le texte.

Le calcul est incrémental (un pas de rejeu par instant ; pour EF1 et WPROP1, le meilleur bien à retirer ou à ajouter est suivi exactement par une petite frontière de Pareto). Il est causal : les marges à l'instant t ne dépendent que des biens d'avant t. On calcule donc une fois jusqu'à un horizon T ≥ t (au moins 256, puis doublé quand la lecture le dépasse) et on lit chaque vue à t ; des sommes cumulées donnent la synthèse jusqu'à t en O(log T). Pendant la lecture, la frise et la courbe suivent chaque image, la synthèse et la matrice quatre fois par seconde. Une modification du scénario relance le calcul. L'analyse s'arrête à t = 20 000, et l'onglet le dit ; au-delà d'un budget de calcul, les fins de fenêtre sont échantillonnées, et l'onglet le dit aussi. La courbe en w se calcule par morceaux, sans bloquer la page. Les réglages de l'onglet sont gardés à part (`localStorage`, clé `convivium-simulateur-equite-v1`) : la sauvegarde, les liens et les exports du simulateur sont inchangés.

Dans le code : `Equite.trajectoire(sim, T)`, puis `Equite.prefixe(tr, val, w, garderP)` (avec `garderP`, les valeurs des paniers sont gardées pour `Equite.envie(res, t)`), `Equite.fenetres(tr, val, w, taille, pas)`, `Equite.instant(tr, val, w, a, t)`, `Equite.synthese(res)`, et pour lire à un instant, `Equite.indexSynthese(res)` puis `Equite.syntheseJusqua(idx, t)`. Tests : `tests/equite.test.js`, `tests/equite-direct.test.js`, `tests/aires.test.js`, `tests/notions.test.js`, `tests/format-stabilite.test.js` (le test de stabilité ouvre la page avec Playwright s'il est installé, et sinon est sauté) et `tests/non-regression.test.js`, qui compare bit à bit les trajectoires et les marges des anciennes valuations aux copies figées de `tests/reference/` (`node --test tests/*.test.js` à la racine du dépôt).

## Tâches

L'onglet **Tâches** remplace les λ et σ constants par ceux d'une **instance d'ordonnancement** : m machines identiques en parallèle (m = 1 par défaut), non préemptives, sans précédences, partagées par n agents qui possèdent chacun des tâches. Il compare des politiques classiques sur l'efficacité **et** sur l'équité, et trace la frontière de Pareto (ordonnancement multi-agent bi-objectif). L'onglet est **autonome** : sa propre instance, ses propres réglages (`localStorage`, clé `convivium-simulateur-taches-v1` ; une instance de plus de 3 Mo en JSON n'y est pas gardée, sauf si elle sort du générateur : on garde alors ses réglages) ; il ne lit ni ne modifie la simulation des autres onglets. Ses nombres s'écrivent avec `Equite.format`, le format de l'onglet Équité ; les données entières de l'instance (dates, durées, effectifs) s'écrivent telles quelles.

- **Instance** : tâches j = (a(j), r_j, p_j ≥ 1, d_j, w_j > 0), toutes entières sauf le poids ; l'indice j est le rang dans la liste (il sert au départage). Limites : 64 agents, 64 machines, 100 000 tâches.
- **Générateur** (global, aucun réglage par agent) : n, m, N, charge visée ρ = Σ p_j / (m H) ; loi des durées (constante, uniforme, exponentielle décalée, bimodale, Pareto) réglée par sa moyenne μ, ou par le taux d'arrivée ν = N / H (alors μ = m ρ / ν), et par sa dispersion (CV affiché, théorique et obtenu après l'arrondi à l'entier) ; arrivées de Poisson ou par rafales ; échéances d_j = r_j + round((1 + marge) p_j), marge uniforme sur [min, max] ; poids tous égaux à 1, entiers 1 … K ou réels sur [1, K] ; hétérogénéité des agents : parts de travail tirées dans une loi de Dirichlet (κ de « tous égaux » à « très inégaux ») et corrélation agent–taille de 0 à 1 (1 : A a les plus courtes). L'horizon d'arrivée H = Σ p_j / (m ρ) est calculé **après** le tirage des durées : la charge obtenue est la charge visée (écart affiché, toujours sous 1 %). Graine, « Générer », « Graine suivante » ; les familles *homogène*, *base*, *contrastée* et *queue lourde* ne font que remplir ces réglages. Chaque étape tire dans son propre flux : changer les poids ne change pas les durées.
- **Résumé** : N, n, m, Σ p_j, horizon, charge visée et obtenue côte à côte, durée moyenne, CV, taux d'arrivée, borne de C_max, et trois petits histogrammes (durées, dates d'arrivée, part du travail par agent).
- **Liste des tâches** (repliée par défaut) : tableau virtualisé, en lecture seule, triable (clic sur un en-tête) et filtrable par agent ; « Éditer » ouvre un petit formulaire (champs texte sans flèches) ; une modification passe par la même vérification que l'import et fait sortir l'instance du générateur. **Paramètres des agents** (repliés) : λ_i, σ_i, u_i(0) du mode constant, avec une ligne « appliquer à tous ».
- **JSON** (version 1) : `{ version: 1, machines, horizon?, agents: [{ id, lambda, sigma, u0 }], jobs: [{ id, agent, r, p, d, w }], meta?: { generateur, graine } }`. Import par bouton ou par glisser-déposer sur l'onglet : un fichier invalide est **refusé** (jamais corrigé), avec la liste des erreurs (chemin, valeur, raison ; 25 au plus). L'export écrit une tâche par ligne, les réglages du générateur et la graine ; relu, il redonne exactement la même instance. L'ancien format de l'onglet (`app: "convivium-taches"`) est encore lu (une machine).
- **Machines** : *list scheduling* — à chaque instant, chaque machine libre prend, si une tâche attend, la meilleure selon la politique (jamais de machine inactive quand une tâche attend, pas de préemption) ; plusieurs machines libres au même instant : M1 d'abord, puis M2, etc., toutes avec le même état u(t). Une tâche est en attente en t si r_j ≤ t < C_j, F_j = C_j − r_j. k_i(t) = nombre de machines qui traitent une tâche de i en t (0 ou 1 avec une machine).
- **Modes** (dynamique générale : u_i(t+1) = max(0, u_i(t) + λ_i(t) − k_i(t) σ_i(t))) :
  - *constant* (par défaut) : λ_i, σ_i, u_i(0) constants (par défaut λ = 1, σ = n + 1, u(0) = 0) ;
  - *âge pondéré* : u_i(t) = Σ_{j de i en attente} w_j (t − r_j), calculé directement ; λ_i(t) = Σ des poids en attente, et le soulagement à la fin des tâches, divisé par k_i(t) pour garder la forme k σ ;
  - *travail restant* : u_i(t) = Σ des durées restantes des tâches de i arrivées avant t ; λ_i(t) = Σ p_j des tâches de i arrivant en t, σ_i(t) = 1 par machine au service de i.
  Sous la courbe d'état, λ_i(t), σ_i(t) et (plusieurs machines) k_i(t) de l'agent choisi. Avec m = 1, tout est identique à l'onglet d'avant (testé contre une copie figée de l'ancien moteur).
- **Politiques** : FIFO, SPT, LPT, WSPT, EDF, HRRN, tourniquet entre agents, aléatoire (graine) ; max-état (u_i ou u_i/λ̄_i) et les hybrides (1 + u)^α / p_j, (1 + u)^α w_j / p_j, −d_j + βu. **Départage** : plus petit r_j, puis plus petit indice ; deux scores réels sont égaux à 10⁻¹² près (relatif).
- **Efficacité** (plus bas = mieux) : C_max, Σ C_j, Σ w_jC_j, Σ F_j, Σ w_jF_j, L_max, Σ T_j, tâches en retard. Avec une machine, C_max est le même pour toutes les politiques ; avec plusieurs, il **dépend de la politique** : tableau « C_max selon la politique », écart à la borne max(Σ p_j / m, max_j (r_j + p_j)).
- **Diagramme de Gantt** : une ligne par machine, un bloc par tâche à la couleur de son agent (au-delà de 8 agents : la couleur de i mod 8 et des rayures) ; molette : zoom, glisser : déplacer, double-clic : tout voir ; infobulle par tâche ; clic sur un agent pour mettre ses tâches en avant.
- **Équité** (sur t = 0 … C_max) : max u, aire max, norme ℓp, écart des aires, max_i Σ w_jF_j, (Σ w_jF_j²)^{1/2}, max F_j, et la pire marge d'une notion de l'onglet Équité (EF, EF1, EFX, PROP ; comptage, services utiles, délai moyen ou cumulé). **Biens** : les couples (machine, instant) occupés ; B_i = ceux où une tâche de i est traitée (une machine : les instants où i est servi). Au rejeu, k biens à l'instant t servent k fois (constant : baisse jusqu'à k σ ; tâches : k tâches différentes avancent d'une unité). Retirer un bien (EF1, EFX) : un couple d'un instant où l'autre agent est servi. PROP : la part de i est v_i(tous les couples) / n, m couples par instant. Le calcul direct de la notion est coupé, avec un message, quand son coût estimé dépasse un seuil.
- **Efficacité vs équité** : critère d'efficacité (C_max compris, avec sa borne en trait vertical pointillé) en abscisse, d'équité en ordonnée, tous deux à minimiser (« ↙ meilleur » dans le coin). Titres d'axes courts, horizontaux, en bout d'axe ; lignes horizontales très claires ; ni légende ni paragraphe : chaque élément est nommé sur le graphique, l'explication est dans l'icône (i). Un point par politique : foncé et nommé en gras s'il est sur la frontière de Pareto des points testés (escalier gris fin, limité à ses deux extrémités), plus petit et gris clair s'il est dominé. Deux politiques à 8 px au plus partagent un point et une étiquette (« EDF · HRRN ») ; un clic choisit la première, le suivant la suivante. Familles hybrides : une courbe fine dans sa couleur, de petits points sans texte, le nom de la famille une fois, au bout de la courbe (des familles qui finissent au même point partagent leur nom). Étiquettes sans chevauchement : par priorité (frontière, familles, dominées, bords), chacune prend la première de huit positions autour de son point qui reste dans le cadre et ne recouvre ni une autre étiquette ni une marque, en évitant si possible les tracés ; sinon elle est masquée, l'infobulle reste. Infobulle : nom (avec α ou β), les deux critères, sur la frontière ou dominée.
  **Cadrage** : par défaut, vue zoomée sur la frontière (testée, et exacte si elle est calculée) et les courbes hybrides complètes, élargies de 10 % de leur étendue de chaque côté. La frontière contient la politique la plus efficace et la plus équitable : une politique hors cadre ne peut être qu'à droite ou au-dessus ; elle est posée au bord, petit point gris avec son nom et une flèche vers sa position (« LPT → », « ↑ RR », « RR ↗ »), et reste cliquable. Le bouton « vue complète / vue zoomée » bascule. **Écart au meilleur (%)** (case décochée par défaut) : axes en écart relatif à la meilleure valeur de chaque critère, 100 (v − meilleur) / meilleur, origine au point idéal ; indisponible si une meilleure valeur est ≤ 0.
- **Prix de l'équité** (présentation de PoF(U) = meilleure efficacité parmi les points d'équité ≤ U, divisée par la meilleure efficacité ; `Taches.prixEquite`, inchangé) : abscisse, gain d'équité g = (U_réf − U) / U_réf en %, U_réf étant l'équité de la politique la plus efficace (à efficacité égale, la plus équitable ; si U_réf ≤ 0, le gain absolu U_réf − U) ; ordonnée, surcoût d'efficacité PoF − 1 en %. Un escalier en trait plein (un gain dans ]g_{i−1}, g_i] coûte s_i), un point nommé par politique de la frontière ; avec l'option Exact, l'escalier exact en trait plein violet (sur sa propre référence), celui des politiques testées en pointillés, et une mention le dit. Trois tuiles, chacune avec sa politique : **gain gratuit**, le plus grand gain de surcoût < 1 % ; **coût au coude**, par la méthode du coude (« Kneedle », Satopää et al. 2011) : gain et surcoût ramenés à [0, 1] entre les deux extrémités de la courbe (g / g_max, s / s_max), le point intérieur le plus éloigné de la droite qui les joint, à la distance |g / g_max − s / s_max| / √2 (pas de coude avec moins de trois points, ou s'ils sont alignés) ; **prix maximal**, le surcoût de la politique la plus équitable.
- **Plusieurs instances** : moyenne sur N instances du générateur (graines g … g + N − 1). **Exact** : une machine, 9 tâches au plus (7 avec la notion) ; refusé avec plusieurs machines (l'énumération ne porte que sur l'ordre d'une machine).
- **Grandes instances** : simulation par événements (on saute d'une date utile à la suivante ; mêmes résultats, à 10⁻⁹ près, que la simulation instant par instant), trajectoire compacte (un morceau par changement), courbes réduites à une enveloppe exacte min/max par pixel. Au-delà de 2 000 tâches, la politique choisie est calculée dans un **Web Worker** (barre de progression) ; la vue Pareto l'est toujours, point par point, en arrière-plan. 10 000 tâches, 20 agents et 3 machines : quelques secondes, page réactive.

**Machines uniformes** (non implémentées) : la machine k a une vitesse s_k et traite p_j en p_j / s_k (Q | r_j | ·). Il faudrait alors choisir *aussi* la machine : la règle de liste naturelle donne la tâche choisie à la machine libre qui la finirait le plus tôt (ou attend une machine plus rapide bientôt libre, ce qui casse « jamais inactive quand une tâche attend ») ; la borne devient max(Σ p_j / Σ_k s_k, max_j (r_j + p_j / s_max)) ; k_i(t) devient la somme des vitesses des machines au service de i ; et les biens (machine, instant) n'ont plus tous la même valeur, ce qui change les notions par retrait d'un bien (EF1, EFX : retirer le plus rapide ou le plus lent n'est plus équivalent) et oblige à des durées non entières ou à des vitesses rationnelles.

Dans le code : `Taches.generer(gen)`, `Taches.lireJSON(objet)` (→ `{ inst }` ou `{ erreurs }`), `Taches.versJSON(inst)`, `Taches.texteJSON(objet)`, `Taches.simuler(inst, spec, mode)` (par événements, → `{ T, C, S, Mj, traj, … }`), `Taches.ordonnancer(inst, spec, mode)` (instant par instant, la référence), `Taches.efficacite(inst, C)`, `Taches.borneCmax(inst)`, `Taches.equite(inst, R, { p, notion })`, `Taches.paniers`, `Taches.marges`, `Taches.calcul`, `Taches.politiquesTestees`, `Taches.evaluer`, `Taches.frontiere`, `Taches.prixEquite`, `Taches.exact` et `Taches.exactComplet` ; pour les graphiques, `TachesGraphes.cadrage`, `horsCadre`, `regroupe`, `placeEtiquettes`, `vuePrix`, `ideal` et `ecart`. Tests : `tests/taches.test.js` (identités des modes, SPT et EDF optimaux, hybrides, non-régression du mode constant contre `Model.Sim`, rejeu contre l'onglet Équité, frontière exacte), `tests/taches-machines.test.js` (charge à 1 %, JSON aller-retour, non-régression m = 1 contre l'ancien moteur figé dans `tests/reference/`, invariants à plusieurs machines, borne de C_max, exemple à la main, événements contre instant par instant, refus des JSON invalides, équité à plusieurs machines), `tests/taches-graphes.test.js` (prix de l'équité et ses tuiles sur 4 politiques écrites à la main, non-régression de la frontière et du PoF contre l'ancien moteur, cadrage, politiques hors cadre, regroupement, étiquettes sans chevauchement) et `tests/taches-ui.test.js` (l'onglet dans Chromium, avec Playwright s'il est installé, sinon sauté).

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
