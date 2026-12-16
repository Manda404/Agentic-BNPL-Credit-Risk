"""Monitoring agent: did it work? The approved model on loans whose outcome is known,
and the campaigns once their outcomes are in.

It looks back; the other agents look forward. The decision agent prices a relaunch
before it is launched (`simulate_campaign`), this agent measures it after
(`campaign_results`). The explainability agent says why the model scores the way it
does; this one says whether those scores still match what happened.

Three tools, on the views of migration 0006, with the read-only role:
- `model_health`: the latest monitoring report of the approved model (make db-monitor),
  one row per cohort, and its alerts;
- `feature_drift`: the PSI of each feature in one cohort;
- `campaign_results`: the campaigns, or one campaign's measured effect against its
  control group (the same measure as make campaign-measure).

It reads, never acts: an alert asks a person to review the model, nothing retrains it.
"""

from __future__ import annotations

import json
from typing import Any

import pandas as pd
from sqlalchemy import Engine, text

from bnpl_credit_risk.agent.llm import Answer, ask
from bnpl_credit_risk.agent.prompts import Prompt, load_prompt
from bnpl_credit_risk.agent.tools import Tool, ToolResult
from bnpl_credit_risk.data_platform.campaigns import measure_campaign
from bnpl_credit_risk.data_platform.db import create_db_engine
from bnpl_credit_risk.models.registry import resolve_model_dir
from bnpl_credit_risk.settings import ProjectConfig, Settings

AGENT = "monitoring_agent"
REPORT_SOURCE = "v_monitoring_report (agent_readonly), written by make db-monitor"
CAMPAIGN_SOURCE = "v_campaign, v_campaign_outcomes (agent_readonly)"

LATEST_REPORT = """
SELECT cohort, applications, mature, metrics, alerts, as_of
FROM v_monitoring_report
WHERE model_version = :model_version
  AND as_of = (SELECT max(as_of) FROM v_monitoring_report WHERE model_version = :model_version)
ORDER BY cohort
"""
CAMPAIGNS = """
SELECT campaign_id, name, campaign_type, status, assumed_uplift, cost_per_contact,
       created_at, approved_at, treated, control
FROM v_campaign ORDER BY campaign_id
"""
COHORT_METRICS = (
    "outcomes_known",
    "roc_auc",
    "ks",
    "ece",
    "average_pd",
    "observed_default_rate",
    "loss_ratio",
    "max_psi",
)


def table(frame: pd.DataFrame) -> dict[str, Any]:
    """`columns` and `rows` in plain JSON values (dates as ISO text), as the app shows a table."""
    split = json.loads(frame.to_json(orient="split", index=False, date_format="iso"))
    return {"columns": split["columns"], "rows": split["data"]}


def schema(properties: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
        "additionalProperties": False,
    }


def monitoring_tools(settings: Settings, config: ProjectConfig, engine: Engine) -> list[Tool]:
    """The monitoring agent's tools, reading with `engine` (the read-only role)."""
    version = resolve_model_dir(settings.resolve(settings.artifacts_dir) / "models", "latest").name
    limits = config.data.monitoring
    drift = config.data.drift

    def latest_report() -> pd.DataFrame:
        with engine.connect() as connection:
            report = pd.read_sql(text(LATEST_REPORT), connection, params={"model_version": version})
        if report.empty:
            raise ValueError(f"No monitoring report for model {version}: run make db-monitor")
        return report

    def model_health() -> ToolResult:
        report = latest_report()
        rows = pd.DataFrame(
            [
                {
                    "cohort": str(row["cohort"]),
                    "applications": int(row["applications"]),
                    "mature": bool(row["mature"]),
                    **{name: row["metrics"].get(name) for name in COHORT_METRICS},
                    "alerts": len(row["alerts"]),
                }
                for row in report.to_dict("records")
            ]
        )
        data = {
            "model_version": version,
            "as_of": str(report["as_of"].iloc[0]),
            "thresholds": {
                "min_roc_auc": limits.min_roc_auc,
                "max_ece": limits.max_ece,
                "max_loss_gap": limits.max_loss_gap,
                "critical_psi": drift.critical_psi,
                "min_cohort_size": limits.min_cohort_size,
            },
            "alerts": [alert for alerts in report["alerts"] for alert in alerts],
            "note": (
                "A cohort (month of application) is measured only once all its loans are "
                "over (mature). Below min_cohort_size, figures are shown but never alerted on."
            ),
            **table(rows),
        }
        return ToolResult(data=data, source=REPORT_SOURCE, model_version=version)

    def feature_drift(cohort: str) -> ToolResult:
        report = latest_report()
        measured = report[report["mature"]]
        if measured.empty:
            raise ValueError("No cohort is mature yet: no drift is measured before outcomes are in")
        if cohort:
            chosen = measured[measured["cohort"].astype(str) == cohort]
            if chosen.empty:
                known = ", ".join(measured["cohort"].astype(str))
                raise ValueError(f"Cohort {cohort} is not measured; the mature ones are: {known}")
            row = chosen.iloc[0]
        else:
            row = measured.iloc[-1]
        psi = pd.Series(row["metrics"]["psi"], name="psi").sort_values(ascending=False)
        level = pd.cut(
            psi,
            [-float("inf"), drift.warning_psi, drift.critical_psi, float("inf")],
            labels=["stable", "warning", "critical"],
            right=False,
        ).astype(str)
        rows = pd.DataFrame({"feature": psi.index, "psi": psi.to_numpy(), "level": level})
        data = {
            "model_version": version,
            "cohort": str(row["cohort"]),
            "warning_psi": drift.warning_psi,
            "critical_psi": drift.critical_psi,
            "note": "PSI against the rows the model was trained on.",
            **table(rows),
        }
        return ToolResult(data=data, source=REPORT_SOURCE, model_version=version)

    def campaign_results(campaign_id: int) -> ToolResult:
        with engine.connect() as connection:
            campaigns = pd.read_sql(text(CAMPAIGNS), connection)
        if not campaign_id:
            return ToolResult(data=table(campaigns), source=CAMPAIGN_SOURCE)
        found = table(campaigns[campaigns["campaign_id"] == campaign_id])
        if not found["rows"]:
            raise ValueError(f"No campaign {campaign_id}")
        campaign = dict(zip(found["columns"], found["rows"][0], strict=True))
        measured = measure_campaign(engine, campaign_id, seed=settings.random_seed)
        arms = pd.DataFrame([{"arm": arm, **measured[arm]} for arm in ("treated", "control")])
        data = {
            **{k: v for k, v in measured.items() if k not in ("treated", "control")},
            "name": campaign["name"],
            "status": campaign["status"],
            "assumed_uplift": campaign["assumed_uplift"],
            **table(arms),
        }
        return ToolResult(data=data, source=CAMPAIGN_SOURCE)

    return [
        Tool(
            name="model_health",
            description=(
                "Is the approved model still right? The latest monitoring report, one row per "
                "cohort (month of application): applications, outcomes known, whether mature, "
                "ROC-AUC, KS, calibration error (ece), mean PD against the observed default "
                "rate, realized over predicted credit loss (loss_ratio), the largest feature "
                "drift (max_psi), the alerts raised and the thresholds behind them."
            ),
            input_schema=schema({}),
            run=model_health,
        ),
        Tool(
            name="feature_drift",
            description=(
                "The PSI of every feature in one mature cohort against the training rows, "
                "with its level (stable, warning, critical): which features moved."
            ),
            input_schema=schema(
                {
                    "cohort": {
                        "type": "string",
                        "description": "First day of the cohort's month (2024-11-01); empty: the latest mature one.",
                    }
                }
            ),
            run=feature_drift,
        ),
        Tool(
            name="campaign_results",
            description=(
                "Campaigns after the fact. campaign_id 0: every campaign with its status, "
                "assumed uplift and number of treated and control targets. A campaign id: the "
                "default rate of the contacted loans against the control group, the measured "
                "uplift with its 90 % interval and the uplift that was assumed; only loans whose "
                "outcome was observed after the approval count."
            ),
            input_schema=schema({"campaign_id": {"type": "integer"}}),
            run=campaign_results,
        ),
    ]


def monitoring_prompt() -> Prompt:
    text_ = "\n\n".join([load_prompt("risk_analyst").text, load_prompt(AGENT).text])
    return Prompt(AGENT, text_)


def ask_monitoring_agent(
    question: str,
    settings: Settings,
    config: ProjectConfig,
    user_name: str,
    engine: Engine | None = None,
    audit_engine: Engine | None = None,
    client: Any | None = None,
) -> Answer:
    """Answer a question on whether the model and the campaigns worked."""
    return ask(
        question,
        agent=AGENT,
        prompt=monitoring_prompt(),
        tools=monitoring_tools(settings, config, engine or create_db_engine(readonly=True)),
        user_name=user_name,
        settings=settings,
        config=config,
        audit_engine=audit_engine,
        client=client,
    )
