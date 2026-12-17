# convivium

Outils interactifs qui accompagnent ma thèse sur le partage équitable. La page d'accueil (`index.html`) est publiée par GitHub Pages et renvoie vers :

- [`simulateur/`](simulateur/) : le simulateur de frustration ;
- [`carte-equite/`](carte-equite/) : la carte de l'équité.

Chaque outil marche seul, hors ligne, en français et en anglais (`?lang=fr` ou `?lang=en`). Les anciennes versions sont dans `archive/`.

À côté :

- [`tests/`](tests/) : les tests du modèle du simulateur et de ses onglets Équité, Tâches et Périodique, à lancer depuis la racine avec `node --test` (Node ≥ 18, aucune dépendance) ;
- [`experiences/`](experiences/) : une variante « ordonnancement de jobs » du modèle et une expérience exploratoire sur la frustration relative (`node experiences/frontiere-relative.js`).
