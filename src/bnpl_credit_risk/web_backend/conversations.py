"""The analysts' conversations, kept in PostgreSQL until they delete them (decision D37).

Each function takes the owner's name: a conversation of another analyst is the same
as one that does not exist (None, or False), so its id tells nothing.
"""

from __future__ import annotations

import re
from typing import Any, cast

from sqlalchemy import Engine, Table, delete, func, insert, select, update

from bnpl_credit_risk.data_platform.models import Conversation, ConversationTurn

TITLE_CHARS = 120
MEMORY_TURNS = 5  # the earlier exchanges the orchestrator reads
MEMORY_CHARS = 2_000  # of each answer: enough for its conclusion, not its whole tables
NOTE_LINK = re.compile(r"\[([^\]]*)\]\(#(?:note-\d+|unsupported)\)")

conversation = cast(Table, Conversation.__table__)
turn = cast(Table, ConversationTurn.__table__)


def owns(engine: Engine, user: str, conversation_id: int) -> bool:
    with engine.connect() as connection:
        found = connection.execute(
            select(conversation.c.conversation_id).where(
                conversation.c.conversation_id == conversation_id,
                conversation.c.user_name == user,
            )
        ).first()
    return found is not None


def save_turn(
    engine: Engine, user: str, conversation_id: int | None, question: str, reply: dict[str, Any]
) -> int:
    """Append a question and its reply; without an id, a new conversation titled by the
    question. Returns the conversation's id. Raises LookupError for one not the user's."""
    with engine.begin() as connection:
        if conversation_id is None:
            conversation_id = connection.execute(
                insert(conversation)
                .values(user_name=user, title=question.strip()[:TITLE_CHARS])
                .returning(conversation.c.conversation_id)
            ).scalar_one()
        else:
            touched = connection.execute(
                update(conversation)
                .where(
                    conversation.c.conversation_id == conversation_id,
                    conversation.c.user_name == user,
                )
                .values(updated_at=func.now())
            ).rowcount
            if not touched:
                raise LookupError(f"no conversation {conversation_id} for {user}")
        position: int = connection.execute(
            select(func.coalesce(func.max(turn.c.position), 0) + 1).where(
                turn.c.conversation_id == conversation_id
            )
        ).scalar_one()
        connection.execute(
            insert(turn).values(
                conversation_id=conversation_id, position=position, question=question, reply=reply
            )
        )
    return int(conversation_id)


def list_conversations(engine: Engine, user: str) -> list[dict[str, Any]]:
    """The user's conversations, the last active first, with their number of turns."""
    turns = func.count(turn.c.turn_id)
    with engine.connect() as connection:
        rows = connection.execute(
            select(
                conversation.c.conversation_id,
                conversation.c.title,
                conversation.c.updated_at,
                turns.label("turns"),
            )
            .outerjoin(turn, turn.c.conversation_id == conversation.c.conversation_id)
            .where(conversation.c.user_name == user)
            .group_by(conversation.c.conversation_id)
            .order_by(conversation.c.updated_at.desc(), conversation.c.conversation_id.desc())
        ).all()
    return [
        {"id": r.conversation_id, "title": r.title, "updated_at": r.updated_at, "turns": r.turns}
        for r in rows
    ]


def read_conversation(engine: Engine, user: str, conversation_id: int) -> dict[str, Any] | None:
    """The conversation and its replies in order, or None when it is not the user's."""
    with engine.connect() as connection:
        found = connection.execute(
            select(conversation.c.title, conversation.c.updated_at).where(
                conversation.c.conversation_id == conversation_id,
                conversation.c.user_name == user,
            )
        ).first()
        if found is None:
            return None
        replies: list[dict[str, Any]] = list(
            connection.execute(
                select(turn.c.reply)
                .where(turn.c.conversation_id == conversation_id)
                .order_by(turn.c.position)
            ).scalars()
        )
        return {
            "id": conversation_id,
            "title": found.title,
            "updated_at": found.updated_at,
            "turns": replies,
        }


def delete_conversation(engine: Engine, user: str, conversation_id: int) -> bool:
    """Delete it with its turns (cascade); `audit_log` keeps its rows. False when it is
    not the user's."""
    with engine.begin() as connection:
        deleted = connection.execute(
            delete(conversation).where(
                conversation.c.conversation_id == conversation_id,
                conversation.c.user_name == user,
            )
        ).rowcount
    return bool(deleted)


def memory(
    engine: Engine, user: str, conversation_id: int, turns: int = MEMORY_TURNS
) -> list[tuple[str, str]]:
    """The last `turns` questions and answers of the user's conversation, oldest first,
    the answers without their note links and cut at MEMORY_CHARS."""
    with engine.connect() as connection:
        rows = connection.execute(
            select(turn.c.question, turn.c.reply["answer"].astext)
            .join(conversation, conversation.c.conversation_id == turn.c.conversation_id)
            .where(turn.c.conversation_id == conversation_id, conversation.c.user_name == user)
            .order_by(turn.c.position.desc())
            .limit(turns)
        ).all()
    return [(str(q), NOTE_LINK.sub(r"\1", str(a or ""))[:MEMORY_CHARS]) for q, a in reversed(rows)]
