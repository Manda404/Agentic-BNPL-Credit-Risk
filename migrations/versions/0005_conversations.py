"""Conversations of the analysts in the web app, kept until they delete them.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-13 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "conversation",
        sa.Column("conversation_id", sa.BigInteger(), nullable=False),
        sa.Column("user_name", sa.String(length=64), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("conversation_id", name=op.f("pk_conversation")),
        schema="bnpl",
    )
    op.create_index(op.f("ix_conversation_user_name"), "conversation", ["user_name"], schema="bnpl")
    op.create_table(
        "conversation_turn",
        sa.Column("turn_id", sa.BigInteger(), nullable=False),
        sa.Column("conversation_id", sa.BigInteger(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("reply", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["bnpl.conversation.conversation_id"],
            name=op.f("fk_conversation_turn_conversation_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("turn_id", name=op.f("pk_conversation_turn")),
        sa.UniqueConstraint(
            "conversation_id", "position", name=op.f("uq_conversation_turn_conversation_id")
        ),
        schema="bnpl",
    )


def downgrade() -> None:
    op.drop_table("conversation_turn", schema="bnpl")
    op.drop_index(op.f("ix_conversation_user_name"), table_name="conversation", schema="bnpl")
    op.drop_table("conversation", schema="bnpl")
