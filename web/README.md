# Interface web du copilote crédit

Next.js 16 (App Router, TypeScript). Le navigateur ne parle qu'à Next.js ; les routes
`app/api/*` relaient au backend Python des agents (`src/bnpl_credit_risk/agent/web_api.py`)
avec le jeton de session gardé dans un cookie httpOnly. Décision : D34 dans
`docs/agent/decisions.md`.

## Lancer

Depuis la racine du projet, base PostgreSQL démarrée (`make db-up`) :

```bash
make web-install           # une fois : dépendances Node
make web-api               # terminal 1 : agents, http://127.0.0.1:8001
# ou make web-api-dev       # pareil, et redémarre seule quand le code de src/ change
make web                   # terminal 2 : interface, http://localhost:3000
```

Un compte se crée sur la page de connexion (« Créer un compte ») ou, en ligne de
commande, avec `make app-user NAME=<nom>` : les deux écrivent le même fichier `.app_users`.

`BNPL_BACKEND_URL` change l'adresse du backend (par défaut `http://127.0.0.1:8001`).

## Contrôles

```bash
npm run lint && npx tsc --noEmit && npm run build
```

`make web-demo` pose les trois questions du README au backend et écrit
`docs/agent/demo_web.md` (appels réels à Claude, quelques centimes).
