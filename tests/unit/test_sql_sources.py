"""Each SQL note names the views its query read (not only the read-only role)."""

from __future__ import annotations

import pytest

from bnpl_credit_risk.agent.sql_agent import sql_source, views_read

VIEWS = ["v_customer_masked", "v_application_features", "v_portfolio", "v_matured_predictions"]


@pytest.mark.parametrize(
    ("sql", "expected"),
    [
        ("SELECT count(*) FROM v_portfolio", ["v_portfolio"]),
        (
            "SELECT * FROM v_customer_masked cm JOIN v_portfolio p ON p.customer_id = cm.customer_id",
            ["v_customer_masked", "v_portfolio"],
        ),
        ("SELECT * FROM bnpl.V_PORTFOLIO", ["v_portfolio"]),
        (
            "SELECT a.x FROM v_portfolio a, v_matured_predictions m",
            ["v_portfolio", "v_matured_predictions"],
        ),
        (
            "WITH risky AS (SELECT * FROM v_portfolio WHERE pd > 0.5) SELECT count(*) FROM risky",
            ["v_portfolio"],
        ),
        (
            "SELECT * FROM v_application_features WHERE customer_id IN (SELECT customer_id FROM v_customer_masked)",
            ["v_application_features", "v_customer_masked"],
        ),
        # A view's name inside quotes, or as part of a longer name, is not a view read.
        (
            "SELECT 'v_portfolio' AS label, v_portfolio_x FROM v_matured_predictions",
            ["v_matured_predictions"],
        ),
        (
            "SELECT * FROM v_portfolio p JOIN v_portfolio q ON p.customer_id = q.customer_id",
            ["v_portfolio"],
        ),
    ],
)
def test_views_read_lists_each_view_once_in_order(sql: str, expected: list[str]) -> None:
    assert views_read(sql, VIEWS) == expected


def test_the_source_names_the_views_and_the_role() -> None:
    sql = "SELECT * FROM v_customer_masked cm JOIN v_portfolio p USING (customer_id)"

    assert sql_source(sql, VIEWS) == "v_customer_masked, v_portfolio (agent_readonly)"
    assert sql_source("SELECT 1", VIEWS) == "agent_readonly"
