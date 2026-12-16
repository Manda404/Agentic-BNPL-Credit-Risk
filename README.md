<h1 align="center">Agentic BNPL Credit Risk</h1>

**An agentic AI platform for Buy Now, Pay Later credit risk: credit analysts ask questions in plain language, a team of AI agents answers from the database and the approved model, and every figure in the answer cites the tool call it came from.**

[![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-blue)](pyproject.toml)
[![Claude](https://img.shields.io/badge/Agents-Claude%20Haiku%205.5-D4A27F)](src/bnpl_credit_risk/agent/)
[![Next.js](https://img.shields.io/badge/Workspace-Next.js%2016-black)](web/)
[![PostgreSQL](https://img.shields.io/badge/Data-PostgreSQL-336791)](src/bnpl_credit_risk/data_platform/)
[![FastAPI](https://img.shields.io/badge/Serving-FastAPI-009688)](src/bnpl_credit_risk/scoring_api/)
[![MLflow](https://img.shields.io/badge/Tracking-MLflow-0194E2)](src/bnpl_credit_risk/tracking/)
[![CI](https://github.com/Manda404/Agentic-BNPL-Credit-Risk/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)

## The agentic platform

The project has two layers. Underneath, a **credit-risk model** estimates the probability that a BNPL application defaults (notebooks 00 to 09, described from [Business problem](#business-problem) on). On top of it, an **agentic AI platform** lets a credit analyst who is not a data scientist use that model, the portfolio database and the business-value tools by asking questions in French, in a web workspace called **Radar crédit**.

| Agent | What it does | Its tools |
|---|---|---|
| **Orchestrator** | Reads the question, delegates to the right specialists, writes the final answer from their results | `ask_sql_agent`, `ask_explain_agent`, `ask_decision_agent`, `ask_viz_agent`, `ask_monitoring_agent`, `ask_compliance_agent` |
| **SQL agent** | Answers exploration questions with read-only queries on the portfolio | `list_tables`, `describe_table`, `run_select` |
| **Explainability agent** | Says why the model gives a score: SHAP reasons checked against a second method (occlusion), and what drives risk across the portfolio | `explain_application`, `global_drivers` |
| **Decision agent** | Scores an application, analyses a segment, simulates a reminder campaign and puts a figure on it, then proposes a **draft** campaign | `score_application`, `segment_analysis`, `simulate_campaign`, `propose_action` |
| **Visualisation agent** | Draws interactive Plotly charts, only from what the other agents returned | `list_results`, `plot`, `make_chart` |
| **Monitoring agent** | After the fact: is the model still right on loans whose outcome is known, which features drifted, did a sent campaign cut defaults against its control group | `model_health`, `feature_drift`, `campaign_results` |
| **Compliance agent** | Does the model treat groups of applicants alike (age band, country, employment), and who consulted an application | `fairness_audit`, `audit_trail` |

All agents run on Claude Haiku 5.5 through the `anthropic` SDK, with a tool loop written in [agent/llm.py](src/bnpl_credit_risk/agent/llm.py) (no agent framework). Each agent has its own versioned prompt in [agent/prompts/](src/bnpl_credit_risk/agent/prompts/).

### Internal architecture

```mermaid
flowchart TB
    analyst(["Credit analyst"]) --> web["Radar crédit workspace<br/>Next.js, web/"]
    web -- "signed session cookie" --> backend["Agent backend<br/>FastAPI, web_backend/app.py, port 8001"]
    backend --> orch{{"Orchestrator agent"}}
    backend <--> conv[("conversation,<br/>conversation_turn")]

    orch -- "ask_sql_agent" --> sqla["SQL agent"]
    orch -- "ask_explain_agent" --> expa["Explainability agent"]
    orch -- "ask_decision_agent" --> deca["Decision agent"]
    orch -- "ask_viz_agent" --> viza["Visualisation agent"]
    orch -- "ask_monitoring_agent" --> mona["Monitoring agent"]
    orch -- "ask_compliance_agent" --> coma["Compliance agent"]

    sqla -- "SELECT only,<br/>agent_readonly role" --> views[("PostgreSQL views<br/>no raw personal data")]
    expa --> expl["SHAP + occlusion<br/>explanation table"]
    deca --> pred["Approved model (Predictor),<br/>business value, uplift model"]
    deca -- "propose_action:<br/>draft only" --> camp[("campaign")]
    mona -- "agent_readonly role" --> monv[("monitoring report,<br/>campaign outcomes")]
    coma -- "fixed query" --> audit
    viza -. "draws by reference r1, r2…<br/>never reads the database" .-> results["Results returned<br/>by the other agents"]

    human(["Analyst: make campaign-approve"]) -- "human approval" --> camp

    orch --> check["Figure check<br/>agent/figures.py"]
    check --> backend
    sqla & expa & deca & viza & mona & coma --> audit[("audit_log:<br/>every tool call")]
```

### How an answer is built

1. The analyst types a question in the workspace. Next.js relays it to the agent backend, with the last five exchanges of the conversation as memory.
2. The orchestrator delegates to one or more specialists. Each specialist calls its tools; every tool call is written to `audit_log` and traced in MLflow (tokens, latency, cost, prompt version). The workspace shows each step live.
3. Each specialist returns its answer **and the raw outputs of its tools**. The orchestrator writes the final answer from them; agents never compute a figure themselves.
4. The figure check ([agent/figures.py](src/bnpl_credit_risk/agent/figures.py)) links every number of the answer to the tool output it came from. Sourced figures get a numbered note (source, model version, SQL query, table, chart); a figure without a source stays flagged in red.
5. The answer is saved in its conversation, which the analyst can reopen, continue or delete later.

### Guardrails

- **Agents propose, humans decide.** The only write an agent can make is a draft campaign. Approval is a human command (`make campaign-approve ID= BY=`) that refuses agent names, and 10% of targets are kept as a control group to measure the real effect.
- **The barrier is the database, not the prompt.** SQL runs with a read-only role, in a read-only transaction, 5-second timeout, 200 rows at most, on views without raw personal data.
- **No leakage.** Scoring reads only what is known at checkout; post-origination signals live in a separate table the model never sees.
- **Age and country are never proposed as levers**; their effect is audited in the generated [model card](docs/model_card.md).
- **Evaluated, not assumed.** 20 reference questions for the SQL agent and 10 end-to-end scenarios (all safety scenarios must pass), run locally with `BNPL_RUN_AGENT_EVAL=1`; a 4-scenario sample runs in CI.

### Try it

You need PostgreSQL in Docker, Node.js, an `ANTHROPIC_API_KEY` in `.env` (copy [.env.example](.env.example)) and a model published by notebooks 00 to 06 (see [Get started](#get-started)):

```bash
make db-up db-migrate db-load db-score db-explain   # database, scores and explanations
make web-install                                    # once: front-end dependencies
make web-api-dev                                    # terminal 1: agents, port 8001
make web                                            # terminal 2: http://localhost:3000
```

Create an account on the sign-in page, then ask for example:

- « Donne-moi les informations du client amelia.walker.00102@example.com. »
- « Est-ce que la demande 106 est à risque, avec quelle probabilité, et pourquoi ? »
- « Analyse les clients 120 à 340 et dis-moi ce qu'on gagne à les relancer, à 2 $ par contact. »
- « Montre-moi le taux de défaut par pays dans un graphique. »

`make help` lists every command. Database design: [docs/agent/base_de_donnees.md](docs/agent/base_de_donnees.md); every design decision, with its reason: [docs/agent/decisions.md](docs/agent/decisions.md).

## Business problem

Buy Now, Pay Later lets customers purchase today and repay in installments. For the provider, each application creates a trade-off: accepting a customer who does not repay can create a credit loss; declining a customer who would repay can mean a lost sale and customer relationship.

This project estimates **non-repayment risk using information available at checkout**. It provides a consistent risk signal that a credit team can use alongside its lending policy.

| Business need | Project capability | Intended use |
|---|---|---|
| Assess a new application | Real-time probability and binary risk class through an API | Inform an approval or review workflow |
| Prioritize applications for review | Risk bands and a configurable decision threshold | Direct attention to higher-risk applications |
| Evaluate decisions retrospectively | Batch export comparing predictions with observed outcomes | Identify missed defaults and repayment cases incorrectly flagged |
| Measure financial value | P&L replay of a lending campaign with configurable unit economics | Compare approval policies on profit, credit losses and risk |
| Trace a risk assessment | Model version, scoring timestamp and request identifier | Identify which model produced a prediction |

These are intended uses. The repository implements scoring and evaluation; credit approval, manual review and lending rules belong to the consuming business application.

## Understanding the risk decision

The model estimates the probability that a BNPL transaction will default. A threshold saved with the model converts that probability into a binary prediction.

| Class | Display label | Rule |
|---|---|---|
| `0` | **Repayment predicted** | Default probability is below the threshold |
| `1` | **Non-repayment predicted** | Default probability reaches or exceeds the threshold |

These are model predictions, not guarantees of repayment or automatic credit approval decisions. The threshold is selected during evaluation and reused at inference time; it is not necessarily `0.5`.

### The business trade-off behind the threshold

- **Missed default:** the model predicts repayment but the customer defaults. This can expose the provider to a credit loss.
- **False alert:** the model predicts non-repayment but the customer repays. Acting on that alert could unnecessarily restrict access to credit.

Lowering the threshold flags more applications, generally catching more defaults while increasing false alerts. Raising it generally reduces alerts while allowing more defaults to go undetected.

The threshold published by notebook 06 maximizes **F1**, a statistical balance between precision and recall; it does not optimize profit. [Notebook 07](notebooks/machine_learning/07_business_value.ipynb) adds the business view: with exposure amounts, merchant fees, interest, funding cost and loss given default from [configs/business.yaml](configs/business.yaml), each loan gets a break-even default probability, and profit-based policies can be compared with the F1 threshold. See [Business value](#business-value).

## What this project delivers

**Agentic platform**

- **Seven Claude agents**: an orchestrator and six specialists (SQL, explainability, decision, visualisation, monitoring, compliance), each with its own prompt, tools and guardrails. See [The agentic platform](#the-agentic-platform).
- **The Radar crédit workspace** (Next.js): sign-in, conversations kept in PostgreSQL that you can reopen and delete, live agent steps, numbered source notes for every figure, interactive charts.
- **An operational PostgreSQL database** of 21 tables (customers with synthetic identities, applications, outcomes, predictions, SHAP explanations, campaigns, audit log, conversations), managed with Alembic migrations and read by the agents through masked views. Schema: [docs/agent/base_de_donnees.md](docs/agent/base_de_donnees.md).
- **Human-approved campaigns** with a control group, a simulated uplift model (notebook 10), model monitoring by monthly cohort and a generated model card with a fairness audit.

**Model pipeline**

The implementation connects this business question to a reproducible model-development and serving workflow:

- **Twelve notebooks**, from data discovery to business value, batch scoring, real-time HTTP tests, uplift modeling and selection bias.
- **Statistical feature selection** saved to [configs/selected_features.yaml](configs/selected_features.yaml), the feature contract every trainer reads.
- **One trainer class per model** (`CatBoostTrainer`, `XGBoostTrainer`, `LightGBMTrainer`) with shared stratified folds, out-of-fold evaluation and MLflow tracking, ranked by `ModelComparison`.
- **A test-set contract** checked before the final evaluation: features, categories, value bounds, target and chronology.
- **Business value analysis**: campaign forecast, realized P&L, cost of model errors, bootstrap risk, sensitivity and yearly ROI.
- **Versioned model artifacts**, including the input schema, metrics, threshold and risk bands.
- **Batch inference**, with a detailed CSV linking predictions to observed labels on the test partition.
- **FastAPI inference**, with Pydantic validation, API-key authentication, Loguru logs and Prometheus metrics.
- **A CI quality gate** (Ruff, mypy, tests with coverage, Docker build) and API deployment files.

## Contents

- [The agentic platform](#the-agentic-platform)
- [Business problem](#business-problem)
- [Understanding the risk decision](#understanding-the-risk-decision)
- [Get started](#get-started)
- [Notebook workflow](#notebook-workflow)
- [Model pipeline architecture](#model-pipeline-architecture)
- [Data and leakage controls](#data-and-leakage-controls)
- [Published model snapshot](#published-model-snapshot)
- [Business value](#business-value)
- [Run the API](#run-the-api)
- [Batch inference and CSV export](#batch-inference-and-csv-export)
- [Configuration and MLflow](#configuration-and-mlflow)
- [Docker deployment](#docker-deployment)
- [Tests and quality checks](#tests-and-quality-checks)
- [Project structure](#project-structure)
- [Further documentation](#further-documentation)

## Get started

### 1. Install the project

Use Python **3.11 or 3.12** and Poetry. The CI workflow uses Poetry 2.1.3.

```bash
git clone https://github.com/Manda404/Agentic-BNPL-Credit-Risk.git
cd Agentic-BNPL-Credit-Risk
poetry install
poetry env info --executable
```

Select the Python environment returned by the last command as your notebook kernel.

### 2. Check the configuration

MLflow tracking is stored inside the project, under `mlruns/` (runs database, artifacts and model registry; ignored by Git). Its UI runs on port 5010. Both are set in `configs/training.yaml`; set `mlflow.enabled: false` to run without tracking. To log to a central server instead (for example Databricks), set `MLFLOW_TRACKING_URI` explicitly; the project never writes to a shared store otherwise.

Notebook 01 validates the raw dataset against the contract in `configs/data.yaml`.

### 3. Publish a model, then score it

Run notebooks **00 → 06** for the guided model-development workflow. Notebook **07** measures the business value of the selected model. Complete the publication cell in notebook **06** before running **08** or **09**.

Generated model artifacts are ignored by Git. A fresh clone needs a locally published model, or a trusted artifact bundle copied into `artifacts/models/`; cloning the repository alone does not provide a runnable model.

Already have an approved model? Go directly to [Run the API](#run-the-api) or open [notebook 08](notebooks/machine_learning/08_batch_inference.ipynb) for the detailed batch export.

## Notebook workflow

The notebooks call reusable Python classes from `src/bnpl_credit_risk/`. Model loading, validation and scoring live in the package.

| Notebook | Purpose | Main result |
|---|---|---|
| [00 — Data discovery](notebooks/machine_learning/00_data_discovery.ipynb) | Inspect the raw dataset | Initial data profile |
| [01 — Data validation](notebooks/machine_learning/01_data_validation.ipynb) | Audit customer IDs and date coverage, validate the contract, and export a chronological split | Train/test CSV files |
| [02 — Exploratory analysis](notebooks/machine_learning/02_exploratory_data_analysis.ipynb) | Explore distributions, drift and leakage | Data diagnostics and application-time datasets |
| [03 — Feature engineering](notebooks/machine_learning/03_feature_engineering.ipynb) | Build configured features | Prepared development/test datasets |
| [04 — Statistical feature selection](notebooks/machine_learning/04_statistical_feature_selection.ipynb) | Screen development features for association with default, temporal stability, and redundancy | `configs/selected_features.yaml` |
| [05 — Model training](notebooks/machine_learning/05_model_training.ipynb) | Train CatBoost, XGBoost and LightGBM on the selected features, each with its own trainer, then compare them | Saved benchmark and tracked runs |
| [06 — Model evaluation](notebooks/machine_learning/06_model_evaluation.ipynb) | Check calibration, choose a threshold, explain with SHAP, check the test-set contract, evaluate once and publish | Approved inference artifact |
| [07 — Business value](notebooks/machine_learning/07_business_value.ipynb) | Replay a lending campaign on the test period: decide with probabilities only, compare the forecast P&L with real outcomes, then simulate other policies, risk and yearly model ROI | Profit, risk and ROI analysis |
| [08 — Batch inference](notebooks/machine_learning/08_batch_inference.ipynb) | Score the labeled test partition | `data/output/submission.csv` with 11 columns |
| [09 — Real-time inference](notebooks/machine_learning/09_realtime_inference.ipynb) | Check the environment, launch the API and test HTTP requests | Two accepted requests, two validation errors and API/batch parity checks |
| [10 — Uplift modeling](notebooks/machine_learning/10_uplift_modeling.ipynb) | Learn who responds to a reminder, on a **simulated** effect written into the data, and check the model finds it back | Uplift model used by the decision agent |
| [11 — Selection bias](notebooks/machine_learning/11_reject_inference.ipynb) | Measure what a model retrained only on granted loans loses, under a **simulated** past policy | Selection-bias section of the model card |

Notebook 09 starts a local server with `poetry run bnpl-api`, supplies a temporary API key and includes a shutdown cell. Run it step by step; stop any existing server on port 8000 before launching another one.

## Model pipeline architecture

```mermaid
flowchart TD
    A[Raw data] --> B[Validation and train/test split]
    B --> C[Leakage controls and feature preparation]
    C --> S[Statistical selection: selected_features.yaml]
    S --> D[Per-model trainers, comparison and MLflow tracking]
    D --> E[Evaluation, threshold and test-set contract]
    E --> V[Business value: P&L, errors, ROI]
    E --> F[Approved ArtifactBundle]
    F --> G[Shared Predictor]
    G --> H[Batch pipeline: CSV export]
    G --> I[RealtimeInferenceService: FastAPI]
    I --> J[HTTP prediction response]
```

An `ArtifactBundle` groups the saved model with `metadata.json`, `metrics.json`, `threshold.json` and `feature_schema.json`. The model is the fitted boosting wrapper selected in notebook 05. Inference uses the transformations saved with that artifact and never calls `fit`.

The API loads and checks one model per process, runs a synthetic warmup prediction, then serves requests. Both serving paths use `Predictor` for probabilities, threshold decisions and risk bands.

## Data and leakage controls

The raw dataset contains **10,345 transactions and 17 columns**. Its binary target is `default_flag`.

The project separates two scopes:

| Scope | Intended use | Input restrictions |
|---|---|---|
| **`application_risk`** | Scoring at checkout | Excludes post-origination signals and undocumented target proxies |
| `behavioral_risk` | Monitoring after origination | Allows additional repayment-related signals |

For application-time scoring, the leakage guard excludes `repayment_delay_days`, `missed_payments`, `risk_score` and `customer_segment`. Repayment events are unavailable at checkout; `risk_score` and its derived segment are excluded because their provenance and pre-checkout availability are not established.

The API serves **`application_risk` only**. It rejects extra request fields, including the target and behavioral variables. Details: [data contract](docs/data_contract.md).

## Published model snapshot

The following values come from the locally published **`2026-12-08_222133`** artifact, produced by notebooks 05 and 06 on the chronological split of `configs/data_split.yaml` with the 6 features selected in notebook 04 (`credit_score`, `monthly_income`, `debt_to_income_ratio`, `purchase_amount`, `age`, `employment_type`). They describe this run, not every future model or a production performance guarantee.

| Item | Value |
|---|---|
| Selected algorithm | CatBoost (out-of-fold ROC-AUC 0.709; LightGBM 0.704, XGBoost 0.699) |
| Scope | `application_risk` |
| Development / reserved test rows | 9,307 / 1,038 |
| Test ROC-AUC | 0.7323 |
| Test PR-AUC | 0.5778 |
| Test precision / recall | 0.5032 / 0.9587 |
| Test F1 | 0.6600 |
| Test Brier score | 0.1988 |
| Decision threshold | 0.275914 — best F1 on development out-of-fold predictions |

**Business interpretation:** on this reserved test set, the model flags about **96 out of 100 actual defaults**. Among every 100 applications flagged, about **50 actually default** and **50 repay**. This operating point catches most defaults but would create substantial unnecessary declines if every alert automatically triggered rejection.

Business impact has not been measured in a live lending workflow; notebook 07 replays the test period instead (see below).

Inspect the active artifact's metadata and metrics, or use authenticated `GET /v1/model` for the version and threshold currently served by the API.

## Business value

[Notebook 07](notebooks/machine_learning/07_business_value.ipynb) follows one lending campaign on the reserved test period (1,038 applications, 37 days) the way a lender lives it:

| Phase | What is known | Output |
|---|---|---|
| 0. Before the campaign | Development data only | Every policy and threshold fixed on out-of-fold predictions |
| 1. Campaign day | Applications and model probabilities, **no target** | Approvals, expected defaults, expected credit loss and expected profit |
| 2. Outcomes | Real outcome of **approved** loans | Realized P&L against the forecast, by week and plan length; money confusion matrix; the approved loans that defaulted |
| 3. Simulation | Outcome of every application | Policy comparison, control-group estimate, profit curve, bootstrap risk, sensitivity and yearly ROI |

With the assumptions of `configs/business.yaml` (4% merchant fee, 20% customer APR beyond three installments, 6% cost of funds, 75% loss given default), the replay gives:

| Policy | Approval rate | Net profit on the test period |
|---|---|---|
| Approve every application (no model) | 100% | −$760k |
| Credit score cutoff (no model) | 23% | +$34k |
| F1 threshold of notebook 06 | 24% | +$33k |
| Approve when expected profit > 0 | 16.5% | +$47k |

Approved loans defaulted half as often as forecast, so the probabilities overestimate the risk of low-risk customers and should be calibrated before pricing or provisioning. The economics are assumptions, not a company's figures: replace them before quoting results. Losses avoided on rejected customers can only be measured in production with a control group, which the notebook simulates.

## Run the API

### Start from a terminal

With an approved model available, run both commands in the **same terminal**:

```bash
export BNPL_API_API_KEY="$(poetry run python -c 'import secrets; print(secrets.token_urlsafe(32))')"
poetry run bnpl-api
```

The API key is required, including in development. Without it, startup fails with `api_key: Field required`. An existing notebook or another terminal does not automatically inherit an exported variable. Keep the same key on the server and client; do not generate a different one for each side.

In another terminal, check the public readiness endpoint:

```bash
curl --fail http://127.0.0.1:8000/health/ready
```

Expected response: `{"status":"ready"}`. Interactive documentation is available at **http://127.0.0.1:8000/docs** in development. The root URL `/` has no route and returns 404. Use **Ctrl+C** to stop the terminal server.

### Send a prediction request

Run this from a client terminal where `BNPL_API_API_KEY` contains the **same key** used by the server:

```bash
curl --fail-with-body http://127.0.0.1:8000/v1/predict \
  -H "X-API-Key: $BNPL_API_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "user_id": 123,
    "age": 35,
    "employment_type": "Salaried",
    "monthly_income": 4000,
    "credit_score": 700,
    "purchase_amount": 300,
    "product_category": "Electronics",
    "bnpl_installments": 3,
    "app_usage_frequency": 10,
    "location": "USA",
    "transaction_date": "2026-01-01",
    "debt_to_income_ratio": 0.2
  }'
```

The response includes `user_id`, `default_probability`, **`default_risk_class`**, `decision_threshold`, `risk_band`, `model_version`, a UTC `scoring_timestamp` and `request_id`. The notebook adds the readable class label when displaying this response.

| Endpoint | Access | Purpose |
|---|---|---|
| `GET /health/live` | Public | Process liveness |
| `GET /health/ready` | Public | Service loaded after successful warmup |
| `GET /v1/model` | API key | Loaded model version, threshold and input contract |
| `POST /v1/predict` | API key | One prediction per request |
| `GET /metrics` | API key | Prometheus request counts and latency histograms |

**Validation:** Pydantic checks fields and types; the project validator enforces configured bounds and categories. Invalid input returns **422**, an incorrect key **401**, an oversized body **413**, and exhausted scoring capacity **503**. The service allows one simultaneous prediction per process by default.

**Logs:** Loguru emits structured JSON with event names, request IDs and model/version context. Request bodies and API keys are not logged by the API layer. A `prediction_completed` event with `request_id=startup` is the synthetic warmup test.

## Batch inference and CSV export

### Score new applications

For a CSV without observed outcomes:

```bash
poetry run bnpl-risk predict-batch \
  --input data/processed/applications_to_score.csv \
  --output data/predictions/predictions.csv \
  --model-version latest
```

Provide your own input file at that path. Required input fields follow the configured data contract. The ordinary batch output retains the historical class name **`predicted_default`**; it applies the same threshold rule as the API's `default_risk_class`.

### Export the labeled test partition

Run **notebook 08** to create `data/output/submission.csv`. It uses the test dataset, keeps the observed target out of the model input and joins labels back by `user_id` after scoring.

| Column | Meaning |
|---|---|
| `user_id` | Identifier linking the prediction to the input |
| `default_probability` | Estimated default probability |
| `default_risk_class` | Binary prediction: 0 or 1 |
| `predicted_class` | `Repayment predicted` or `Non-repayment predicted` |
| `predicted_label` | Compatibility alias of `default_risk_class` |
| `true_label` | Observed outcome from the test dataset |
| `prediction_correct` | Whether prediction and observed outcome match |
| `decision_threshold` | Threshold saved with the model |
| `risk_band` | Probability band defined in the artifact |
| `model_version` | Version used for scoring |
| `scoring_timestamp` | Timestamp of the batch scoring run |

Column selection and output location are configured in [configs/inference.yaml](configs/inference.yaml). Writes are atomic. `true_label` and `prediction_correct` belong to this labeled evaluation export; they are not available for new applications whose outcomes are unknown.

## Configuration and MLflow

| Configuration | Controls |
|---|---|
| [configs/data.yaml](configs/data.yaml) | Data schema, bounds and allowed categories |
| [configs/data_split.yaml](configs/data_split.yaml) | Materialized split for the notebook workflow |
| [configs/features.yaml](configs/features.yaml) | Feature definitions and leakage exclusions |
| [configs/selected_features.yaml](configs/selected_features.yaml) | Features selected in notebook 04 and used by every trainer (generated) |
| [configs/model.yaml](configs/model.yaml) | Scope, cross-validation folds and per-model boosting parameters |
| [configs/training.yaml](configs/training.yaml) | Threshold policy, risk bands and MLflow |
| [configs/business.yaml](configs/business.yaml) | Unit economics for the business value analysis |
| [configs/inference.yaml](configs/inference.yaml) | Model selection, validation and export columns |
| [configs/logging.yaml](configs/logging.yaml) | Pipeline logging |
| [.env.example](.env.example) | Template of `.env`: database passwords and API settings |

General paths can be overridden through `BNPL_*` variables, such as `BNPL_ARTIFACTS_DIR`. API settings use `BNPL_API_*`, including `API_KEY`, `MODEL_VERSION`, `ENVIRONMENT`, `HOST`, `PORT` and concurrency limits. The API configures its own JSON logging through `BNPL_API_LOG_LEVEL`.

When enabled, MLflow records benchmark/model runs, metrics, predictions, diagnostic figures and publication information. Configure its storage before running notebooks 05–06. The serving API reads the local approved artifact registry; it does not require a running MLflow server to score requests.

## Docker deployment

Set the API key as shown above and pin a version present in your local artifact registry:

```bash
# Replace this with the exact approved version you want to serve.
export BNPL_API_MODEL_VERSION=2026-12-08_222133
docker compose -f deploy/docker-compose.scoring-api.yml up --build -d
```

The API image runs as a non-root user. Compose mounts `artifacts/models` read-only, supplies resource limits and exposes the service on the host's loopback interface. Model files and secrets are not bundled into the image.

Production mode requires an explicit model version and disables Swagger. TLS, external access control, secret rotation, alerting and capacity/load testing must be provided by the deployment platform. The container configuration is included; local container execution has not yet been validated because the Docker daemon was unavailable during implementation.

## Tests and quality checks

```bash
# Everything the CI checks: Ruff lint and format, mypy, tests with coverage.
make ci

# Or one check at a time.
poetry run ruff check .
poetry run ruff format --check .
poetry run python -m mypy src
MPLBACKEND=Agg poetry run python -m pytest
```

Tests cover data contracts, leakage controls, feature selection, the per-model trainers and their comparison, the test-set contract, business value formulas, batch scoring, API authentication, Pydantic errors, concurrency limits, lifecycle handling, API prediction parity and detailed CSV exports, and on the agentic side the database roles and migrations, every agent tool, the figure check, the visualisation agent, the web backend, sessions and conversations (agent replies are replayed, so no API call is made). The latest local run passed **370 tests** (4 skipped: they call the Claude API); the CI fails below 60% coverage.

The front-end has its own checks, in `web/`: `npm run lint && npx tsc --noEmit && npm run build`.

`httpx2` is included in development dependencies for Starlette's `TestClient`; `httpx` is the HTTP client used by the live notebook requests. After updating dependencies, restart an already running notebook kernel.

The [CI workflow](.github/workflows/ci.yml) runs on every pull request and push to `main`: dependency lock check, Ruff lint and format check, mypy on the whole package, the test suite against a PostgreSQL service with a minimum coverage, a 4-scenario agent evaluation when the `ANTHROPIC_API_KEY` secret exists, the web front-end checks, then the API Docker build. Run the same checks locally with `make ci` before pushing.

## Project structure

```text
configs/                         Versioned data, model, pipeline and semantic-layer configuration
notebooks/
├── machine_learning/            Model workflow: 00 through 11
└── agents/                      sql_agent/, explainability_agent/, decision_agent/, orchestrator/, monitoring/
src/bnpl_credit_risk/
├── agent/                       Orchestrator and the four specialist agents, Claude tool loop, versioned prompts,
│                                figure check, audit log
├── web_backend/                 Server behind the web interface (port 8001): sign-in, conversations, questions
├── data_platform/               PostgreSQL models, ingestion, synthetic data, scoring, explanations,
│                                analytics, campaigns, monitoring, schema diagram
├── explain/                     SHAP explainer
├── scoring_api/                 Realtime scoring API (FastAPI): app, schemas, service and middleware
├── data/                        Loading, cleaning, validation, splitting and drift
├── features/                    Feature engineering, statistical selection and leakage controls
├── models/                      Boosting trainers, model comparison and persistence
├── evaluation/                  Metrics, threshold selection and diagnostics
├── inference/                   Shared Predictor and file-based batch scoring
├── pipelines/                   Feature, benchmark, evaluation and inference orchestration
├── tracking/                    MLflow tracking and model publication
├── visualization/               Analysis and reporting figures
└── cli.py                       bnpl-risk predict-batch
artifacts/models/                Local versioned artifacts and latest.json
data/                            Raw, intermediate, prepared and output datasets
web/                             Front-end: Radar crédit workspace (Next.js 16, TypeScript)
migrations/                      Alembic migrations of the PostgreSQL schema
tests/                           Unit and integration tests
docs/                            Data contract, batch inference, API guides, model card
└── agent/                       Agentic platform: design, database, decisions
deploy/                         Scoring API image and compose file, PostgreSQL compose file and init script
.github/                         CI: lint, types, tests, front-end, API image
Makefile                         Every command; make help lists them
```

## Further documentation

| Guide | Focus |
|---|---|
| [Agentic platform design](docs/agent/README.md) | Why a team of agents, the tools, guardrails and evaluation, in French |
| [Design decisions](docs/agent/decisions.md) | Every decision (D1 to D37) with its reason, in French |
| [Operational database](docs/agent/base_de_donnees.md) | Tables, links, roles and schema diagram, in French |
| [Web workspace](web/README.md) | Running and checking the Next.js front-end, in French |
| [Model card](docs/model_card.md) | Performance and fairness audit of the published model |
| [API walkthrough](docs/scoring_api.md) | Classes, functions and the complete request lifecycle, in French |
| [API operations](docs/realtime_api.md) | Configuration, endpoints, monitoring and rollback |
| [Batch inference](docs/inference.md) | Input/output contracts and orchestration |
| [Data contract](docs/data_contract.md) | Validation rules and leakage analysis |

For the model you actually serve, use its versioned metadata, metrics and threshold files, the results of notebook 06 and the business analysis of notebook 07.
