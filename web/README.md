# Radar crédit : l'espace de travail des agents

L'interface où l'analyste crédit pose ses questions aux agents IA (orchestrateur,
agents SQL, explicabilité, décision, visualisation, surveillance et conformité). Architecture complète :
[README principal](../README.md#the-agentic-platform).

**Ce que l'analyste y trouve**

- Une page de connexion, avec création de compte.
- Les **conversations** dans la barre de gauche : chaque réponse est enregistrée
  dans PostgreSQL, et on peut rouvrir, continuer ou supprimer une conversation.
  L'orchestrateur se souvient des 5 derniers échanges (D37).
- Les **étapes des agents en direct** pendant qu'ils travaillent, puis leur
  chronologie (durée, coût) pour chaque réponse.
- Les **notes de source** : chaque chiffre de la réponse renvoie à l'appel d'outil
  qui l'a produit (requête SQL, tableau, version du modèle). Un chiffre sans
  source est signalé en rouge.
- Les **graphiques interactifs** (Plotly) de l'agent visualisation, sous la réponse.
- Les indicateurs du portefeuille en haut de page, un thème clair et un thème
  sombre.

**Comment c'est relié**

Next.js 16 (App Router, TypeScript). Le navigateur ne parle qu'à Next.js ; les routes
`app/api/*` relaient au backend Python des agents (`src/bnpl_credit_risk/web_backend/app.py`)
avec le jeton de session gardé dans un cookie httpOnly. Décisions : D34 à D37 dans
`docs/agent/decisions.md`. Règles visuelles : [DESIGN.md](DESIGN.md).

| Dossier | Contenu |
|---|---|
| `app/` | Pages (`/` espace de travail, `/login`) et routes `app/api/*` qui relaient au backend |
| `components/` | Espace de travail, réponse et notes, graphiques, étapes des agents |
| `lib/` | Appels au backend, session, types partagés |

## Lancer

Depuis la racine du projet, base PostgreSQL démarrée (`make db-up`) :

```bash
make web-install           # une fois : dépendances Node
make web-api-dev           # terminal 1 : agents, http://127.0.0.1:8001 (redémarre seule quand le code change)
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
