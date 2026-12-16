"""Tools of the monitoring and compliance agents. No model is called: the tools are
checked against the database, with the agent's read-only role."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import ProgrammingError

from bnpl_credit_risk.agent.audit import AuditContext, record_tool_call
from bnpl_credit_risk.agent.compliance_agent import compliance_tools
from bnpl_credit_risk.agent.monitoring_agent import monitoring_tools
from bnpl_credit_risk.agent.sql_agent import sql_tools
from bnpl_credit_risk.data_platform.campaigns import (
    approve_campaign,
    create_draft,
    measure_campaign,
)
from bnpl_credit_risk.data_platform.db import SCHEMA, create_db_engine
from bnpl_credit_risk.data_platform.monitoring import monitor_database
from bnpl_credit_risk.data_platform.scoring import score_database

LONG_AGO = datetime(2000, 1, 1, tzinfo=UTC)  # before every outcome of the sample


@pytest.fixture
def monitoring_config(tracked_config):
    """Every cohort judged: the sample's cohorts hold 1 to 5 loans."""
    monitoring = tracked_config.data.monitoring.model_copy(update={"min_cohort_size": 1})
    data = tracked_config.data.model_copy(update={"monitoring": monitoring})
    return tracked_config.model_copy(update={"data": data})


@pytest.fixture
def agent(loaded, readonly_url, test_settings, monitoring_config) -> Iterator[Engine]:
    """The scored sample, read with the agent's read-only role."""
    score_database(test_settings, monitoring_config, loaded)
    engine = create_db_engine(readonly_url)
    yield engine
    engine.dispose()


def tool(tools, name: str):
    return next(t for t in tools if t.name == name)


def rows(data) -> list[dict]:
    return [dict(zip(data["columns"], row, strict=True)) for row in data["rows"]]


def test_model_health_reads_the_latest_report_cohort_by_cohort(
    loaded, agent, test_settings, monitoring_config
) -> None:
    tools = monitoring_tools(test_settings, monitoring_config, agent)
    with pytest.raises(ValueError, match="make db-monitor"):
        tool(tools, "model_health").run()

    report = monitor_database(test_settings, monitoring_config, loaded)
    result = tool(tools, "model_health").run()

    assert result.model_version == "v1"
    assert result.data["as_of"] == report["as_of"]
    assert result.data["alerts"] == report["alerts"]
    health = rows(result.data)
    assert [r["cohort"] for r in health] == [c["cohort"] for c in report["cohorts"]]
    for row, cohort in zip(health, report["cohorts"], strict=True):
        assert row["mature"] == cohort["mature"]
        assert row["roc_auc"] == pytest.approx(cohort.get("roc_auc"), nan_ok=True)


def test_feature_drift_gives_every_features_psi_and_level(
    loaded, agent, test_settings, monitoring_config
) -> None:
    report = monitor_database(test_settings, monitoring_config, loaded)
    latest = [c for c in report["cohorts"] if c["mature"]][-1]

    result = tool(monitoring_tools(test_settings, monitoring_config, agent), "feature_drift").run(
        cohort=""
    )

    assert result.data["cohort"] == latest["cohort"]
    drift = {r["feature"]: r for r in rows(result.data)}
    assert {f: r["psi"] for f, r in drift.items()} == pytest.approx(latest["psi"])
    critical = monitoring_config.data.drift.critical_psi
    assert all((r["level"] == "critical") == (r["psi"] >= critical) for r in drift.values())


def test_campaign_results_match_the_campaign_measure_command(
    loaded, agent, test_settings, monitoring_config
) -> None:
    with loaded.connect() as connection:
        targets = list(
            connection.execute(text(f"SELECT application_id FROM {SCHEMA}.application")).scalars()
        )
    campaign_id, _ = create_draft(
        loaded, "Relaunch", targets, 0.15, 2.0, created_by="analyst", seed=42
    )
    results = tool(monitoring_tools(test_settings, monitoring_config, agent), "campaign_results")

    with pytest.raises(ValueError, match="draft"):
        results.run(campaign_id=campaign_id)  # never sent: nothing to measure
    approve_campaign(loaded, campaign_id, "Jane Doe", at=LONG_AGO)

    listed = results.run(campaign_id=0).data
    assert "approved_by" not in listed["columns"]  # no person's name in the agent's views
    assert rows(listed)[0]["status"] == "approved"
    measured = results.run(campaign_id=campaign_id).data
    expected = measure_campaign(loaded, campaign_id, seed=test_settings.random_seed)
    assert measured["measured_uplift"] == pytest.approx(expected["measured_uplift"])
    assert measured["assumed_uplift"] == pytest.approx(0.15)
    by_arm = {r["arm"]: r for r in rows(measured)}
    assert by_arm["treated"]["loans_with_outcome"] == expected["treated"]["loans_with_outcome"]


def test_fairness_audit_covers_every_loan_with_a_known_outcome_once(
    loaded, agent, test_settings, monitoring_config
) -> None:
    tools = compliance_tools(test_settings, monitoring_config, agent, loaded)

    for group in ("age_band", "country", "employment_type"):
        result = tool(tools, "fairness_audit").run(group=group)
        groups = rows(result.data)
        assert sum(g["n"] for g in groups) == result.data["loans"]
        assert all(g["compared"] == (g["n"] >= result.data["min_group"]) for g in groups)
    with agent.connect() as connection:
        known = connection.execute(
            text("SELECT count(DISTINCT application_id) FROM v_matured_predictions")
        ).scalar_one()
    assert result.data["loans"] == known


def test_audit_trail_lists_who_consulted_an_application_and_not_the_audit_itself(
    loaded, agent, test_settings, monitoring_config
) -> None:
    asked = AuditContext(loaded, "jane", "explain_agent", "Why is 5 risky?")
    record_tool_call(asked, "explain_application", {"application_id": 5}, None, "v1")
    record_tool_call(asked, "explain_application", {"application_id": 6}, None, "v1")
    audited = AuditContext(loaded, "officer", "compliance_agent", "Who saw 5?")
    record_tool_call(audited, "audit_trail", {"application_id": 5}, None, None)

    result = tool(compliance_tools(test_settings, monitoring_config, agent, loaded), "audit_trail")
    trail = rows(result.run(application_id=5).data)

    assert [(e["user_name"], e["tool"]) for e in trail] == [("jane", "explain_application")]
    with pytest.raises(ProgrammingError, match="permission denied"), agent.connect() as c:
        c.execute(text(f"SELECT * FROM {SCHEMA}.audit_log"))  # never through the agent's role


def test_the_sql_agent_leaves_the_monitoring_views_to_the_monitoring_agent(agent) -> None:
    run_select = tool(sql_tools(agent), "run_select")

    for view in ("v_monitoring_report", "v_campaign", "v_campaign_outcomes"):
        with pytest.raises(PermissionError, match="monitoring agent"):
            run_select.run(sql=f"SELECT count(*) FROM {view}")
    assert run_select.run(sql="SELECT count(*) FROM v_portfolio").data["rows"]
