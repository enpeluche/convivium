# Exemples d'instances (onglet Tâches)

Fichiers au format JSON version 1 de l'onglet **Tâches** du simulateur. Pour en ouvrir un : onglet Tâches, « Importer (JSON) », ou glisser le fichier sur l'onglet. (La page ne peut pas lire ce dossier d'elle-même quand elle est ouverte en `file://` : il faut passer par l'import.)

| Fichier | Contenu |
|---|---|
| `graham-2-machines.json` | L'exemple à la main : 2 machines, 5 tâches disponibles en 0, de durées 3, 3 (agent A) et 2, 2, 2 (agent B). LPT et SPT finissent en 7, l'optimum est 6 (3 + 3 sur une machine, 2 + 2 + 2 sur l'autre) : C_max dépend de l'ordre. |
| `base-4-agents-1-machine.json` | Instance générée, famille « base », 4 agents, 1 machine, 200 tâches, charge 0,9, graine 7 (réglages du générateur inclus). |
| `contrastee-6-agents-3-machines.json` | Instance générée, famille « contrastée » (durées bimodales, A a les plus courtes), 6 agents, 3 machines, 1 500 tâches, charge 0,95, graine 3. |

Format : `{ version: 1, machines, horizon?, agents: [{ id, lambda, sigma, u0 }], jobs: [{ id, agent, r, p, d, w }], meta?: { generateur, graine } }`. `tests/taches-machines.test.js` vérifie que chaque fichier de ce dossier est accepté.
