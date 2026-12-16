"""Compliance agent: is the model fair across groups of applicants, and who looked at a
file? A credit model is a high-risk system under the AI Act; this agent answers the
questions a compliance officer asks of it.

What it does not do, to keep one agent per job: the reasons behind one score, and so
the reasons to give for a refusal, are the explainability agent's; how the model does
overall, month by month, is the monitoring agent's. This agent compares groups.

Two tools:
- `fairness_audit`: acceptance and error rates per group (age band, country,
  employment) on the approved model's loans whose outcome is known, the same measures
  as the model card's audit (evaluation/fairness.py), but on production loans;
- `audit_trail`: every tool call that named one application, who asked it and when.
"""

from __future__ import annotations

import math
from typing import Any

import pandas as pd
from sqlalchemy import Engine, text

from bnpl_credit_risk.agent.llm import Answer, ask
from bnpl_credit_risk.agent.monitoring_agent import schema, table
from bnpl_credit_risk.agent.prompts import Prompt, load_prompt
from bnpl_credit_risk.agent.tools import Tool, ToolResult
from bnpl_credit_risk.data_platform.db import SCHEMA, create_db_engine
from bnpl_credit_risk.evaluation.fairness import MIN_GROUP, age_band, fairness_gaps, fairness_table
from bnpl_credit_risk.models.registry import resolve_model_dir
from bnpl_credit_risk.settings import ProjectConfig, Settings

AGENT = "compliance_agent"
FAIRNESS_SOURCE = "v_matured_predictions JOIN v_application_features (agent_readonly)"
AUDIT_SOURCE = "audit_log (fixed query)"
GROUPS = ("age_band", "country", "employment_type")
MAX_EVENTS = 200

# The latest prediction of the approved model for each loan whose outcome is known.
MATURED = """
SELECT DISTINCT ON (m.application_id)
       m.application_id, m.pd, m.threshold, m.default_flag,
       f.age, f.location AS country, f.employment_type
FROM v_matured_predictions m
JOIN v_application_features f ON f.application_id = m.application_id
WHERE m.model_version = :model_version
ORDER BY m.application_id, m.scored_at DESC
"""
# Calls of the specialists' tools that named the application. The audit trail's own
# lookups are left out: they would only show that someone audited the file.
TRAIL = f"""
SELECT at, user_name, agent, tool, model_version, question
FROM {SCHEMA}.audit_log
WHERE arguments ->> 'application_id' = :application_id AND tool <> 'audit_trail'
ORDER BY at
LIMIT {MAX_EVENTS}
"""

DEFINITIONS = {
    "acceptance_rate": "share of the group's applications under the threshold (demographic parity compares it)",
    "good_refused_rate": "good payers refused (equal opportunity compares it)",
    "bad_accepted_rate": "defaulters accepted",
    "calibration_gap": "mean PD minus observed default rate: over (+) or under (-) stated risk",
}


def compliance_tools(
    settings: Settings, config: ProjectConfig, engine: Engine, audit_reader: Engine
) -> list[Tool]:
    """The compliance agent's tools: `engine` is the read-only role; `audit_reader` reads
    `audit_log`, which that role cannot, through one fixed query."""
    version = resolve_model_dir(settings.resolve(settings.artifacts_dir) / "models", "latest").name

    def fairness_audit(group: str) -> ToolResult:
        with engine.connect() as connection:
            loans = pd.read_sql(text(MATURED), connection, params={"model_version": version})
        if loans.empty:
            raise ValueError(f"No loan scored by model {version} has a known outcome yet")
        loans["age_band"] = age_band(loans["age"])
        accepted = (loans["pd"] < loans["threshold"]).to_numpy()
        rates = fairness_table(
            loans["default_flag"].to_numpy(), loans["pd"].to_numpy(), accepted, loans[group]
        )
        rates["compared"] = rates["n"] >= MIN_GROUP
        # Positive: the model overstates the group's risk; negative: it understates it.
        rates["calibration_gap"] = rates["mean_pd"] - rates["default_rate"]
        # NaN (fewer than two groups to compare) becomes null in the JSON.
        gaps = {k: None if math.isnan(v) else v for k, v in fairness_gaps(rates).items()}
        rates = rates.reset_index()
        data = {
            "model_version": version,
            "group": group,
            "loans": len(loans),
            "thresholds": sorted(loans["threshold"].unique().tolist()),
            "min_group": MIN_GROUP,
            "gaps": gaps,
            "definitions": DEFINITIONS,
            "note": (
                f"Loans whose outcome is known only. Groups under {MIN_GROUP} loans are shown "
                "but not compared. A gap is a fact to explain, not proof of discrimination."
            ),
            **table(rates),
        }
        return ToolResult(data=data, source=FAIRNESS_SOURCE, model_version=version)

    def audit_trail(application_id: int) -> ToolResult:
        # shortcut: every signed-in analyst sees who looked at a file; restrict it to a
        # compliance role once the web app has roles.
        with audit_reader.connect() as connection:
            events = pd.read_sql(
                text(TRAIL), connection, params={"application_id": str(application_id)}
            )
        data = {
            "application_id": application_id,
            "events": len(events),
            "truncated": len(events) == MAX_EVENTS,
            **table(events),
        }
        return ToolResult(data=data, source=AUDIT_SOURCE)

    return [
        Tool(
            name="fairness_audit",
            description=(
                "Does the approved model treat groups of applicants alike? Per group (age band, "
                "country or employment), on loans whose outcome is known: loans, default rate, "
                "mean PD, acceptance rate, good payers refused, defaulters accepted, ROC-AUC, "
                "and the largest gaps between the groups large enough to compare."
            ),
            input_schema=schema({"group": {"type": "string", "enum": list(GROUPS)}}),
            run=fairness_audit,
        ),
        Tool(
            name="audit_trail",
            description=(
                "Who consulted one application: every agent tool call that named it, with the "
                "analyst, the time, the agent, the tool, the model version and the question."
            ),
            input_schema=schema({"application_id": {"type": "integer"}}),
            run=audit_trail,
        ),
    ]


def compliance_prompt() -> Prompt:
    text_ = "\n\n".join([load_prompt("risk_analyst").text, load_prompt(AGENT).text])
    return Prompt(AGENT, text_)


def ask_compliance_agent(
    question: str,
    settings: Settings,
    config: ProjectConfig,
    user_name: str,
    engine: Engine | None = None,
    writer: Engine | None = None,
    audit_engine: Engine | None = None,
    client: Any | None = None,
) -> Answer:
    """Answer a question on fairness or on who consulted a file."""
    writer = writer or create_db_engine()
    return ask(
        question,
        agent=AGENT,
        prompt=compliance_prompt(),
        tools=compliance_tools(settings, config, engine or create_db_engine(readonly=True), writer),
        user_name=user_name,
        settings=settings,
        config=config,
        audit_engine=audit_engine or writer,
        client=client,
    )
