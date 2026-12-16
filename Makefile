.PHONY: install lint format format-check typecheck test ci predict-batch clean serve-api test-api \
	db-up db-down db-reset db-migrate db-load db-score db-explain db-monitor db-psql db-diagram \
	campaign-list campaign-approve campaign-cancel campaign-measure help app-user web-api-dev web-install web web-demo model-card \
	setup start stop

.DEFAULT_GOAL := help

help: ## Affiche cette liste : chaque commande et ce qu'elle fait
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  make %-18s %s\n", $$1, $$2}'

setup: install web-install db-up db-migrate db-load db-score db-explain ## Première installation : dépendances, base, données, scores et explications (une fois)

# set -m : chaque serveur a son propre groupe de processus, pour que stop arrête aussi
# les sous-processus lancés par --reload (uvicorn) et par Next.js.
start: ## Lance tout en arrière-plan : base, agents (8001) et interface (http://localhost:3000)
	@if [ -f logs/web.pid ] && kill -0 $$(cat logs/web.pid) 2>/dev/null; then echo "Déjà démarré : make stop d'abord."; exit 1; fi
	$(DB_COMPOSE) up -d --wait
	poetry run alembic upgrade head
	@mkdir -p logs
	@set -m; nohup $(MAKE) web-api-dev > logs/web-api.log 2>&1 & echo $$! > logs/web-api.pid
	@set -m; nohup $(MAKE) web > logs/web.log 2>&1 & echo $$! > logs/web.pid
	@echo "Démarré : http://localhost:3000 (journaux : logs/web-api.log et logs/web.log)"

stop: ## Arrête tout : interface, agents et base (les données sont gardées)
	@# Le parent d'uvicorn --reload ignore parfois SIGTERM : arrêt forcé après 2 s.
	-@for f in logs/web-api.pid logs/web.pid; do [ -f $$f ] && kill -- -$$(cat $$f) 2>/dev/null; done; sleep 2; \
	  for f in logs/web-api.pid logs/web.pid; do [ -f $$f ] && kill -9 -- -$$(cat $$f) 2>/dev/null; rm -f $$f; done
	$(DB_COMPOSE) down

install: ## Installe les dépendances Python (poetry)
	poetry install

lint: ## Cherche les erreurs de style dans le code Python (ruff)
	poetry run ruff check .

format: ## Remet en forme le code Python (ruff)
	poetry run ruff format .

format-check: ## Vérifie la mise en forme sans rien modifier
	poetry run ruff format --check .

typecheck: ## Vérifie les types du code Python (mypy)
	poetry run python -m mypy src

test: ## Lance tous les tests Python (pytest)
	poetry run python -m pytest

# Same checks as .github/workflows/ci.yml, to run before pushing.
ci: lint format-check typecheck test ## Les mêmes contrôles que GitHub avant un push : style, forme, types, tests

predict-batch: ## Note un fichier CSV de demandes et écrit les prédictions
	poetry run bnpl-risk predict-batch --input data/processed/applications_to_score.csv --output data/predictions/predictions.csv

clean: ## Supprime les fichiers temporaires (caches, couverture)
	find . -type d -name "__pycache__" -exec rm -rf {} +
	rm -rf .pytest_cache .ruff_cache .mypy_cache htmlcov .coverage

# FastAPI : la clé BNPL_API_API_KEY doit être configurée avant le démarrage.
serve-api: ## Démarre l'API de scoring (FastAPI)
	poetry run bnpl-api

test-api: ## Lance seulement les tests de l'API de scoring
	poetry run python -m pytest tests/integration/test_realtime_api.py --no-cov

# Base opérationnelle (deploy/docker-compose.db.yml). Copier .env.example en .env d'abord.
DB_COMPOSE = docker compose --env-file .env -f deploy/docker-compose.db.yml

db-up: ## Démarre la base PostgreSQL (Docker)
	$(DB_COMPOSE) up -d --wait

db-down: ## Arrête la base PostgreSQL, sans effacer les données
	$(DB_COMPOSE) down

# Supprime le volume : la base repart de zéro (rôles recréés, schéma à migrer).
db-reset: ## Efface la base et la recrée vide, puis applique les migrations
	$(DB_COMPOSE) down -v
	$(DB_COMPOSE) up -d --wait
	$(MAKE) db-migrate

db-migrate: ## Met le schéma de la base à jour (alembic)
	poetry run alembic upgrade head

db-load: ## Charge le jeu de données complet dans la base (relancer ne crée pas de doublon)
	poetry run python -m bnpl_credit_risk.data_platform.ingestion

db-score: ## Note les demandes avec le modèle et écrit les scores en base
	poetry run python -m bnpl_credit_risk.data_platform.scoring

db-explain: ## Calcule les explications (SHAP) des scores en base
	poetry run python -m bnpl_credit_risk.data_platform.explanations

db-monitor: ## Mesure les performances du modèle sur les prêts dont on connaît l'issue
	poetry run python -m bnpl_credit_risk.data_platform.monitoring

# Campagnes : la validation est humaine (BY = votre nom), aucun agent ne peut la faire.
campaign-list: ## Liste les campagnes
	poetry run python -m bnpl_credit_risk.data_platform.campaigns list

campaign-approve: ## Valide une campagne : make campaign-approve ID=<id> BY=<votre nom>
	poetry run python -m bnpl_credit_risk.data_platform.campaigns approve $(ID) --by "$(BY)"

campaign-cancel: ## Annule une campagne : make campaign-cancel ID=<id>
	poetry run python -m bnpl_credit_risk.data_platform.campaigns cancel $(ID)

campaign-measure: ## Mesure les résultats d'une campagne : make campaign-measure ID=<id>
	poetry run python -m bnpl_credit_risk.data_platform.campaigns measure $(ID)

# Interface web : make web-api-dev (agents, port 8001) puis make web (http://localhost:3000).
# Un utilisateur par make app-user NAME=<nom>.
web-api-dev: ## Démarre les agents de l'interface web (port 8001) ; redémarre seul quand le code de src/ change
	poetry run uvicorn bnpl_credit_risk.web_backend.app:create_web_app --factory --host 127.0.0.1 --port 8001 --reload --reload-dir src

web-install: ## Installe les dépendances de l'interface web (une fois)
	cd web && npm ci

web: ## Démarre l'interface web (http://localhost:3000)
	cd web && npm run dev

# Les trois scénarios du README par le backend web, écrits dans docs/agent/demo_web.md.
web-demo: ## Joue les trois scénarios de démo et les écrit dans docs/agent/demo_web.md (coûte quelques centimes d'IA)
	poetry run python -m bnpl_credit_risk.web_backend.demo

app-user: ## Crée un compte pour l'interface web : make app-user NAME=<nom>
	poetry run python -m bnpl_credit_risk.web_backend.auth "$(NAME)"

# Model card + audit d'équité du modèle publié (S18) : à relancer à chaque nouveau modèle.
model-card: ## Régénère la fiche du modèle et l'audit d'équité
	poetry run python -m bnpl_credit_risk.evaluation.model_card

db-psql: ## Ouvre une console SQL sur la base
	$(DB_COMPOSE) exec postgres psql -U bnpl_owner -d bnpl

# Régénère docs/agent/images/schema_base_de_donnees.png depuis les modèles SQLAlchemy.
db-diagram: ## Régénère l'image du schéma de la base
	poetry run python -m bnpl_credit_risk.data_platform.diagram
