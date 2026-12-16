"""Views for the monitoring agent: the model's health and the campaigns' results.

`agent_readonly` reads them; none holds a person's name (no creator nor approver of a
campaign). They are not in the semantic layer: the SQL agent refuses them, the
monitoring agent reads them through fixed queries. `measure_campaign` (make
campaign-measure) reads the same outcomes view, so the command and the agent agree.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-16 10:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AGENT_ROLE = "agent_readonly"

VIEWS = {
    # One row per cohort of each monitoring run (make db-monitor).
    "v_monitoring_report": """
        SELECT model_version, as_of, cohort, applications, mature, metrics, alerts
        FROM bnpl.monitoring_report
    """,
    # One row per campaign, without the names of who created or approved it.
    "v_campaign": """
        SELECT c.campaign_id,
               c.name,
               c.campaign_type,
               c.status,
               c.assumed_uplift,
               c.cost_per_contact::float8 AS cost_per_contact,
               c.created_at,
               c.approved_at,
               count(t.application_id) FILTER (WHERE t.arm = 'treated') AS treated,
               count(t.application_id) FILTER (WHERE t.arm = 'control') AS control
        FROM bnpl.campaign c
        LEFT JOIN bnpl.campaign_target t ON t.campaign_id = c.campaign_id
        GROUP BY c.campaign_id
    """,
    # Outcomes of a campaign's targets observed after its approval: only those can show
    # the effect of the contact.
    "v_campaign_outcomes": """
        SELECT t.campaign_id, t.application_id, t.arm, o.default_flag, p.pd
        FROM bnpl.campaign_target t
        JOIN bnpl.campaign c ON c.campaign_id = t.campaign_id
        JOIN bnpl.loan_outcome o ON o.application_id = t.application_id
        LEFT JOIN bnpl.v_portfolio p ON p.application_id = t.application_id
        WHERE o.observed_at > c.approved_at::date
    """,
}


def upgrade() -> None:
    for name, query in VIEWS.items():
        op.execute(f"CREATE VIEW bnpl.{name} AS {query}")
        op.execute(f"GRANT SELECT ON bnpl.{name} TO {AGENT_ROLE}")


def downgrade() -> None:
    for name in reversed(VIEWS):
        op.execute(f"DROP VIEW bnpl.{name}")
