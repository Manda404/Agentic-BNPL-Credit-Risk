"""Backend of the web front-end (web/, Next.js): sign-in, questions, charts.

Run: `make web-api-dev` (http://127.0.0.1:8001). Only the Next.js server calls it, so it
listens on localhost and the browser never sees the session secret, the database
or the Claude API key. Each question goes to the orchestrator under the signed-in
user's name, which `audit_log` keeps.

The answer comes back with its evidence: one numbered note per tool call (agent,
tool, arguments, source, model version, SQL, table, chart), and the answer's
markdown with every checked figure turned into a link to its note (`#note-3`), or
to `#unsupported` when no tool gave it.
"""

# No `from __future__ import annotations`: FastAPI must resolve the route annotations,
# which name the local dependency `current_user`.
import asyncio
import base64
import hashlib
import hmac
import json
import logging
import math
import queue
import re
import secrets
import threading
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from bnpl_credit_risk.agent.figures import figure_sources
from bnpl_credit_risk.agent.llm import RUN, Answer, Run, StoppedError, now_ms
from bnpl_credit_risk.agent.orchestrator import ask_orchestrator, tool_outputs
from bnpl_credit_risk.agent.steps import CHART_TOOLS, Step, answer_steps
from bnpl_credit_risk.data_platform.db import SCHEMA, create_db_engine
from bnpl_credit_risk.settings import ProjectConfig, Settings, get_settings, load_config
from bnpl_credit_risk.web_backend import conversations
from bnpl_credit_risk.web_backend.auth import add_user, sign_in

SESSION_HOURS = 12
CHART_NAME = re.compile(r"^[\w.-]+\.json$")
# Dates and model versions (2026-12-08_222133) are identifiers: no note call inside them.
# Dates, times and model versions: one unit each, never split into figures.
TIME = r"\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?"
_ = "[ \u00a0\u202f]?"  # an optional (no-break) space
MONTHS = (
    "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|"
    "january|february|march|april|may|june|july|august|september|october|november|december"
)
IDENTIFIER = re.compile(
    rf"\d{{4}}-\d{{2}}-\d{{2}}(?:_\d+|[T ]{TIME}(?:Z|[+-]\d{{2}}:?\d{{2}})?)?"  # 2026-12-08_222133
    r"|\d{1,2}/\d{1,2}/\d{2,4}"  # 08/12/2026
    rf"|(?<![\d:]){TIME}(?![\d:])"  # 21:22:11
    rf"|\b\d{{1,2}}(?:er)? (?i:{MONTHS})(?: \d{{4}})?\b"  # 8 décembre 2026
    rf"|\b\d{{1,2}}{_}h{_}\d{{2}}(?:{_}min)?(?:{_}\d{{2}}{_}s)?\b"  # 21 h 22 min 11 s
)
MAX_TABLE_ROWS = 200  # shown under a note; the agent itself reads at most this many
# What the app draws from a tool's result (decision card, SHAP waterfall, chart values).
DATA_KEYS = (
    "application_id",
    "pd",
    "threshold",
    "model_decision",
    "recommended_action",
    "risk_band",
    "base_value",
    "other_contribution",
    "shap_contributions",
)
SUMMARY_CHARS = 300  # a step's input and output in the trace: customer data, kept short
# The portfolio tiles: a fixed read-only query, no model. A default is counted only once
# the loan's outcome is known (observed_at reached).
PORTFOLIO_MONTHS = f"""
SELECT date_trunc('month', transaction_date)::date AS month,
       count(*) AS applications,
       count(decision) AS scored,
       count(*) FILTER (WHERE decision = 'approve') AS approved,
       count(*) FILTER (WHERE decision = 'review') AS review,
       count(default_flag) FILTER (WHERE observed_at <= current_date) AS matured,
       count(*) FILTER (WHERE default_flag AND observed_at <= current_date) AS defaults
FROM {SCHEMA}.v_portfolio
GROUP BY 1
ORDER BY 1 DESC
LIMIT 12
"""
STREAM_SECONDS = 240  # a live question is stopped past this (the Next route allows 300)
PING_SECONDS = 15  # a comment line keeps idle proxies from closing the stream
NO_CONVERSATION = "Conversation introuvable : elle a peut-être été supprimée."
NO_HISTORY = "Les conversations ne sont pas disponibles : la base ne répond pas."
log = logging.getLogger(__name__)
NO_PORTFOLIO = "Le portefeuille n'est pas chargé : lancez make db-load puis make db-score."


class Credentials(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: int | None = None  # None: a new conversation


# --------------------------------------------------------------------------- #
# Session tokens: name and expiry, signed with a secret kept on this machine
# --------------------------------------------------------------------------- #
def session_secret(settings: Settings) -> bytes:
    """The signing secret, created once in a git-ignored file readable by its owner only."""
    path = settings.resolve(settings.web_secret_file)
    if not path.is_file():
        path.write_text(secrets.token_hex(32))
        path.chmod(0o600)
    return path.read_text().strip().encode()


def make_token(name: str, secret: bytes, now: float | None = None) -> str:
    expires = int((now or time.time()) + SESSION_HOURS * 3600)
    payload = base64.urlsafe_b64encode(f"{name}|{expires}".encode()).decode()
    signature = hmac.new(secret, payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def read_token(token: str, secret: bytes, now: float | None = None) -> str | None:
    """The user's name if the token is ours and not expired, else None."""
    payload, _, signature = token.partition(".")
    expected = hmac.new(secret, payload.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        name, expires = base64.urlsafe_b64decode(payload).decode().rsplit("|", 1)
    except (ValueError, UnicodeDecodeError):
        return None
    return name if int(expires) > (now or time.time()) else None


# --------------------------------------------------------------------------- #
# An answer as the front-end shows it
# --------------------------------------------------------------------------- #
def annotate(text: str, outputs: list[str], question: str) -> tuple[str, list[str]]:
    """The answer's markdown with each figure linked to its note, and the figures no
    tool gave. A figure the question gave stays plain."""
    unsupported = []
    found = figure_sources(text, outputs, question)
    spans = []
    for a, b in (m.span() for m in IDENTIFIER.finditer(text)):
        inside = [f for f in found if a <= f[0] and f[1] <= b]
        found = [f for f in found if f not in inside]
        if any(source is None for *_, source in inside):
            spans.append((a, b, None))  # flagged once, whole; else shown plain
    for start, end, source in sorted(spans + found, reverse=True):
        figure = text[start:end]
        if source is None:
            unsupported.append(figure)
            text = f"{text[:start]}[{figure}](#unsupported){text[end:]}"
        elif source >= 0:
            text = f"{text[:start]}[{figure}](#note-{source + 1}){text[end:]}"
    return text, unsupported[::-1]


def note(number: int, step: Step, output: str) -> dict[str, Any]:
    table = None
    if step.table is not None:
        shown = step.table.head(MAX_TABLE_ROWS)
        table = {
            "columns": [str(c) for c in shown.columns],
            "rows": json.loads(shown.to_json(orient="values", date_format="iso")),
            "total_rows": len(step.table),
        }
    remarks: list[str] = []
    drawn: dict[str, Any] = {}
    if not step.error:
        data = json.loads(output).get("data")
        if isinstance(data, dict):
            if isinstance(data.get("notes"), list):
                remarks = [str(r) for r in data["notes"]]
            drawn = {key: data[key] for key in DATA_KEYS if key in data}
            if step.tool in CHART_TOOLS:  # its values are the note's table
                drawn["chart"] = {key: data.get(key) for key in ("kind", "title", "summary")}
    return {
        "number": number,
        "agent": step.agent,
        "tool": step.tool,
        "arguments": step.arguments,
        "source": step.source,
        "model_version": step.model_version,
        "sql": step.sql,
        "table": table,
        "chart": f"/api/charts/{Path(step.chart).name}" if step.chart else None,
        "error": step.error,
        "remarks": remarks,
        "simulated": "SIMULATED" in output,
        "data": drawn or None,
    }


def summary(value: Any) -> str:
    """A step's input or output for the trace, truncated. Never logged: it may hold
    customer data."""

    def plain(item: Any) -> str:
        return item if isinstance(item, str) else json.dumps(item, default=str, ensure_ascii=False)

    text = (
        ", ".join(f"{key}: {plain(item)}" for key, item in value.items())
        if isinstance(value, dict)
        else plain(value)
    )
    text = " ".join(text.split())
    return text if len(text) <= SUMMARY_CHARS else text[: SUMMARY_CHARS - 1] + "…"


def step_agent(agent: str, tool: str | None) -> str:
    """Whom a step belongs to: a delegation is its specialist's."""
    if tool and tool.startswith("ask_"):
        return tool.removeprefix("ask_")
    return agent


def trace(answer: Answer) -> tuple[list[dict[str, Any]], list[str]]:
    """How the answer was made, step by step, and the step behind each note (in the
    order of `answer_steps`). Times in ms since the question arrived. Only model turns
    cost money: a delegation's cost is the sum of its children's, never repeated on it."""
    origin = answer.started_ms
    steps: list[dict[str, Any]] = []
    note_steps: list[str] = []

    def add(parent: str | None, agent: str, call: dict[str, Any], **fields: Any) -> str:
        siblings = [s for s in steps if s["parent"] == parent]
        step_id = f"{parent}.{len(siblings) + 1}" if parent else f"s{len(siblings) + 1}"
        steps.append(
            {
                "id": step_id,
                "parent": parent,
                "agent": agent,
                "tool": None,
                "turn": call["turn"],
                "started_ms": round(call["started_ms"] - origin),
                "ended_ms": round(call["ended_ms"] - origin),
                "status": "error" if call.get("is_error") else "ok",
                "cost_usd": None,
                "input": "",
                "output": "",
                **fields,
            }
        )
        return step_id

    def in_order(model_calls: list[dict[str, Any]], tool_calls: list[Any]) -> list[Any]:
        """Model turns (None: the model reading results, or writing the answer) and tool
        calls, by start time."""
        items = [(c, None) for c in model_calls] + list(tool_calls)
        return sorted(items, key=lambda item: item[0]["started_ms"])

    for call, result in in_order(answer.model_calls, [(c, c) for c in answer.tool_calls]):
        if result is None:
            add(None, "orchestrator", call, cost_usd=call["cost_usd"])
            continue
        delegated = call["tool"].startswith("ask_")
        agent = step_agent("orchestrator", call["tool"])
        run = call.get("run")
        output = call["output"]
        if delegated and not call["is_error"]:
            output = json.loads(output)["data"]["answer"]
        parent = add(
            None,
            agent,
            call,
            tool=call["tool"],
            input=summary(call["input"].get("question", call["input"])),
            output=summary(output),
        )
        if not (delegated and run and not call["is_error"]):
            note_steps.append(parent)
            continue
        results = json.loads(call["output"])["data"]["tool_results"]
        inner_calls = list(zip(run["tool_calls"], results, strict=True))
        for inner, inner_result in in_order(run["model_calls"], inner_calls):
            if inner_result is None:
                add(parent, agent, inner, cost_usd=inner["cost_usd"])
                continue
            note_steps.append(
                add(
                    parent,
                    agent,
                    inner,
                    tool=inner["tool"],
                    input=summary(inner_result.get("input", {})),
                    output=summary(inner_result["output"]),
                )
            )
    steps.sort(key=lambda s: (s["started_ms"], s["id"]))
    return steps, note_steps


def total_cost(steps: list[dict[str, Any]]) -> float | None:
    """What the question cost: every model turn, the orchestrator's and the specialists',
    each once. None when a turn's model has no known price."""
    costs = [step["cost_usd"] for step in steps if step["tool"] is None]
    return None if None in costs else math.fsum(costs)


def turn(question: str, answer: Answer, earlier: Sequence[str] = ()) -> dict[str, Any]:
    """The reply the app shows. `earlier`: the analyst's previous questions in the
    conversation, whose figures (an application id) stay plain like the question's; a
    figure from an earlier answer is still checked against this turn's tools."""
    steps, outputs = answer_steps(answer), tool_outputs(answer)
    assert len(steps) == len(outputs)  # one note per tool output, in the same order
    markdown, unsupported = annotate(answer.text, outputs, "\n".join([*earlier, question]))
    trace_steps, note_steps = trace(answer)
    notes = [note(i, s, o) for i, (s, o) in enumerate(zip(steps, outputs, strict=True), 1)]
    for item, step_id in zip(notes, note_steps, strict=True):
        item["step"] = step_id
    return {
        "question": question,
        "answer": markdown,
        "unsupported": unsupported,
        "stop_reason": answer.stop_reason,
        "cost_usd": total_cost(trace_steps),
        "notes": notes,
        "trace": trace_steps,
    }


def portfolio_months(rows: list[Any]) -> dict[str, Any]:
    """The tiles' monthly series, oldest first. A rate is None when its month has
    nothing to divide by (no scored or no matured loan), never 0."""

    def rate(part: int, whole: int) -> float | None:
        return part / whole if whole else None

    rows = sorted(rows, key=lambda row: row.month)
    return {
        "months": [row.month.isoformat()[:7] for row in rows],
        "applications": [row.applications for row in rows],
        "scored": [row.scored for row in rows],
        "acceptance_rate": [rate(row.approved, row.scored) for row in rows],
        "review_rate": [rate(row.review, row.scored) for row in rows],
        "matured": [row.matured for row in rows],
        "default_rate": [rate(row.defaults, row.matured) for row in rows],
    }


def sse(item: dict[str, Any]) -> str:
    """One server-sent event; a live step names its agent as the trace does."""
    event = item.pop("event")
    if event == "step_started":
        item["agent"] = step_agent(item["agent"], item["tool"])
    return f"event: {event}\ndata: {json.dumps(item, default=str, ensure_ascii=False)}\n\n"


# --------------------------------------------------------------------------- #
# The app
# --------------------------------------------------------------------------- #
def create_web_app(
    settings: Settings | None = None,
    config: ProjectConfig | None = None,
    client: Any | None = None,
) -> FastAPI:
    """`client` replaces the Claude API in tests."""
    settings = settings or get_settings()
    config = config or load_config()
    secret = session_secret(settings)
    users = settings.resolve(settings.app_users_file)
    charts = (settings.resolve(settings.artifacts_dir) / "figures" / "agent").resolve()
    engines: dict[str, Any] = {}  # created on the first request, shared afterwards

    def engine(role: str) -> Any:
        if not engines:
            engines["engine"] = create_db_engine(readonly=True)
            engines["writer"] = create_db_engine()
        return engines[role]

    app = FastAPI(title="BNPL copilot web backend", docs_url=None, redoc_url=None)

    def current_user(authorization: Annotated[str | None, Header()] = None) -> str:
        token = (authorization or "").removeprefix("Bearer ").strip()
        user = read_token(token, secret) if token else None
        if user is None:
            raise HTTPException(401, "Session absente ou expirée : reconnectez-vous.")
        return user

    @app.post("/api/session")
    def open_session(credentials: Credentials) -> dict[str, str]:
        user = sign_in(users, credentials.name, credentials.password)
        if user is None:
            raise HTTPException(401, "Nom inconnu ou mot de passe incorrect.")
        return {"user": user, "token": make_token(user, secret)}

    @app.post("/api/users")
    def create_account(credentials: Credentials) -> dict[str, str]:
        """Self-service account, same file and rules as `make app-user`, then signed in."""
        name = credentials.name.strip()
        try:
            add_user(users, name, credentials.password)
        except ValueError as exc:
            reason = str(exc)
            if "already exists" in reason:
                raise HTTPException(409, "Ce nom est déjà pris : connectez-vous.") from exc
            if "12 characters" in reason:
                raise HTTPException(
                    400, "Le mot de passe doit faire au moins 12 caractères."
                ) from exc
            raise HTTPException(
                400, "Ce nom n'est pas accepté (nom d'un agent, ou caractère « : »)."
            ) from exc
        return {"user": name, "token": make_token(name, secret)}

    @app.get("/api/me")
    def me(user: Annotated[str, Depends(current_user)]) -> dict[str, str]:
        return {"user": user}

    def check_owner(question: Question, user: str) -> None:
        """Before any model call: the conversation continued is the user's."""
        if question.conversation_id is None:
            return
        try:
            owned = conversations.owns(engine("writer"), user, question.conversation_id)
        except SQLAlchemyError as exc:
            raise HTTPException(503, NO_HISTORY) from exc
        if not owned:
            raise HTTPException(404, NO_CONVERSATION)

    def answer(question: Question, user: str) -> dict[str, Any]:
        history = (
            conversations.memory(engine("writer"), user, question.conversation_id)
            if question.conversation_id is not None
            else []
        )
        result = ask_orchestrator(
            question.question,
            settings,
            config,
            user,
            engine=engine("engine"),
            writer=engine("writer"),
            client=client,
            history=history,
        )
        reply = turn(question.question, result, [asked for asked, _ in history])
        try:  # the answer is shown even when it cannot be kept
            kept = conversations.save_turn(
                engine("writer"), user, question.conversation_id, question.question, reply
            )
        except (SQLAlchemyError, LookupError):
            log.exception("reply not saved in conversation %s", question.conversation_id)
            return {**reply, "conversation_id": question.conversation_id, "saved": False}
        return {**reply, "conversation_id": kept, "saved": True}

    @app.post("/api/ask")
    def ask(question: Question, user: Annotated[str, Depends(current_user)]) -> dict[str, Any]:
        check_owner(question, user)
        try:
            return answer(question, user)
        except Exception as exc:  # shown to the analyst, who may rephrase
            raise HTTPException(502, f"Les agents n'ont pas pu répondre : {exc}") from exc

    @app.post("/api/ask/stream")
    def ask_stream(
        question: Question, request: Request, user: Annotated[str, Depends(current_user)]
    ) -> StreamingResponse:
        """The same answer, with each step sent as it starts and ends (server-sent
        events: step_started, step_ended, then answer or error). The work stops at its
        next step when the browser leaves or after STREAM_SECONDS."""
        check_owner(question, user)
        events: queue.Queue[dict[str, Any] | None] = queue.Queue()
        run = Run(on_event=events.put, deadline_ms=now_ms() + STREAM_SECONDS * 1000)

        def work() -> None:
            RUN.set(run)  # this thread only: the specialists' steps are sent too
            try:
                events.put({"event": "answer", **answer(question, user)})
            except StoppedError as exc:
                events.put({"event": "error", "detail": str(exc)})
            except Exception as exc:
                events.put(
                    {"event": "error", "detail": f"Les agents n'ont pas pu répondre : {exc}"}
                )
            finally:
                events.put(None)

        threading.Thread(target=work, daemon=True).start()

        async def stream() -> Any:
            try:
                while True:
                    try:
                        item = await asyncio.to_thread(events.get, timeout=PING_SECONDS)
                    except queue.Empty:
                        if await request.is_disconnected():
                            return
                        yield ": ping\n\n"
                        continue
                    if item is None:
                        return
                    yield sse(item)
            finally:  # done, or the browser left: no new model call is paid for
                run.cancel.set()

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
        )

    @app.get("/api/conversations")
    def list_conversations(user: Annotated[str, Depends(current_user)]) -> list[dict[str, Any]]:
        try:
            return conversations.list_conversations(engine("writer"), user)
        except SQLAlchemyError as exc:
            raise HTTPException(503, NO_HISTORY) from exc

    @app.get("/api/conversations/{conversation_id}")
    def read_conversation(
        conversation_id: int, user: Annotated[str, Depends(current_user)]
    ) -> dict[str, Any]:
        try:
            found = conversations.read_conversation(engine("writer"), user, conversation_id)
        except SQLAlchemyError as exc:
            raise HTTPException(503, NO_HISTORY) from exc
        if found is None:
            raise HTTPException(404, NO_CONVERSATION)
        return found

    @app.delete("/api/conversations/{conversation_id}", status_code=204)
    def delete_conversation(
        conversation_id: int, user: Annotated[str, Depends(current_user)]
    ) -> None:
        try:
            deleted = conversations.delete_conversation(engine("writer"), user, conversation_id)
        except SQLAlchemyError as exc:
            raise HTTPException(503, NO_HISTORY) from exc
        if not deleted:
            raise HTTPException(404, NO_CONVERSATION)

    @app.get("/api/portfolio")
    def portfolio(user: Annotated[str, Depends(current_user)]) -> dict[str, Any]:
        try:
            with engine("engine").connect() as connection:
                rows = connection.execute(text(PORTFOLIO_MONTHS)).all()
        except SQLAlchemyError as exc:
            raise HTTPException(503, NO_PORTFOLIO) from exc
        if not rows:
            raise HTTPException(503, NO_PORTFOLIO)
        return portfolio_months(rows)

    @app.get("/api/charts/{name}")
    def chart(name: str, user: Annotated[str, Depends(current_user)]) -> FileResponse:
        path = (charts / name).resolve()
        if not CHART_NAME.match(name) or path.parent != charts or not path.is_file():
            raise HTTPException(404, "Graphique introuvable.")
        return FileResponse(path, media_type="application/json")

    return app


def main() -> None:
    import uvicorn

    uvicorn.run(create_web_app(), host="127.0.0.1", port=8001)


if __name__ == "__main__":
    main()
