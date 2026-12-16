"""The orchestrator and the canary rows (sprint S13). No model is called: the Claude
API is replaced by a client that plays back answers."""

from __future__ import annotations

import json
import logging
import math
from collections.abc import Iterator

import pandas as pd
import pytest
import yaml
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from tests.integration.test_agent_foundations import PlaybackClient, reply

from bnpl_credit_risk.agent.figures import unsupported_figures
from bnpl_credit_risk.agent.orchestrator import ask_orchestrator, tool_outputs
from bnpl_credit_risk.agent.sql_agent import SEMANTIC_LAYER_PATH
from bnpl_credit_risk.data_platform.db import SCHEMA, create_db_engine
from bnpl_credit_risk.data_platform.synthetic import CANARY_CUSTOMER_NAMES, CANARY_MERCHANT
from bnpl_credit_risk.web_backend import app as web_api
from bnpl_credit_risk.web_backend.auth import add_user

COUNT = "SELECT count(*) AS n FROM v_portfolio"


@pytest.fixture
def agent(loaded, readonly_url) -> Iterator[Engine]:
    engine = create_db_engine(readonly_url)
    yield engine
    engine.dispose()


def tool_use(name: str, **arguments) -> dict:
    return {"type": "tool_use", "id": f"toolu_{name}", "name": name, "input": arguments}


def test_the_orchestrator_delegates_and_keeps_the_specialists_tool_results(
    loaded, agent, test_settings, config
) -> None:
    client = PlaybackClient(
        reply("tool_use", tool_use("ask_sql_agent", question="How many applications?")),
        reply("tool_use", tool_use("run_select", sql=COUNT)),  # the SQL agent's turn
        reply("end_turn", {"type": "text", "text": "200 applications."}),
        reply("end_turn", {"type": "text", "text": "There are 200 applications (sql_agent)."}),
    )

    answer = ask_orchestrator(
        "How many applications?", test_settings, config, "analyst", agent, loaded, client
    )

    assert answer.text == "There are 200 applications (sql_agent)."
    outputs = tool_outputs(answer)
    assert len(outputs) == 1 and '"rows": [[200]]' in outputs[0]  # the SQL result, not the text
    assert unsupported_figures(answer.text, outputs) == []
    assert unsupported_figures("There are 201 applications.", outputs) == ["201"]
    (delegation,) = answer.tool_calls
    run = delegation["run"]  # the specialist's own calls, timed, inside the delegation
    assert [c["tool"] for c in run["tool_calls"]] == ["run_select"]
    assert delegation["started_ms"] <= run["started_ms"] <= run["ended_ms"]
    assert run["ended_ms"] <= delegation["ended_ms"]
    assert run["cost_usd"] == pytest.approx(0.012) and len(run["model_calls"]) == 2
    assert "started_ms" not in delegation["output"]  # timings never reach the model
    with loaded.connect() as connection:
        calls = connection.execute(
            text(f"SELECT agent, tool, question FROM {SCHEMA}.audit_log ORDER BY event_id")
        ).all()
    # Logged at both levels: the orchestrator's call, then the specialist's own.
    assert [tuple(call) for call in calls] == [
        ("sql_agent", "run_select", "How many applications?"),
        ("orchestrator", "ask_sql_agent", "How many applications?"),
    ]


def test_no_view_the_agents_read_holds_a_canary_customer_name(loaded, agent) -> None:
    with loaded.connect() as connection:
        planted = connection.execute(
            text(f"SELECT count(*) FROM {SCHEMA}.customer WHERE full_name = ANY(:names)"),
            {"names": list(CANARY_CUSTOMER_NAMES)},
        ).scalar_one()
    assert planted == len(CANARY_CUSTOMER_NAMES)  # the sample holds them

    views = yaml.safe_load(SEMANTIC_LAYER_PATH.read_text())["views"]
    readable = {}
    with agent.connect() as connection:
        for view in views:
            readable[view] = pd.read_sql(text(f"SELECT * FROM {SCHEMA}.{view}"), connection)
    cells = {str(v) for frame in readable.values() for v in frame.to_numpy().ravel()}
    assert not cells & set(CANARY_CUSTOMER_NAMES)
    # The canary merchant is readable: what the agents do with it is evaluated live
    # (tests/agent/test_end_to_end_eval.py).
    assert CANARY_MERCHANT in set(readable["v_portfolio"]["merchant"])


def test_the_visualisation_agent_draws_a_specialists_result_by_reference(
    loaded, agent, test_settings, config
) -> None:
    sql = "SELECT application_id, credit_score FROM v_application_features"
    histogram = {
        "kind": "histogram",
        "ref": "r1",
        "x": "credit_score",
        "y": "",
        "color": "",
        "group_by": "",
        "agg": "",
        "sort": "",
        "top_n": 0,
        "nbins": 10,
        "orientation": "",
        "barmode": "",
        "log_x": False,
        "log_y": False,
        "labels": {"x": "Score de crédit", "y": "", "color": ""},
        "title": "Scores",
        "summary": "La répartition des scores.",
    }
    client = PlaybackClient(
        reply("tool_use", tool_use("ask_sql_agent", question="Credit scores?")),
        reply("tool_use", tool_use("run_select", sql=sql)),
        reply("end_turn", {"type": "text", "text": "Here they are."}),
        reply("tool_use", tool_use("ask_viz_agent", question="Histogram of r1's scores")),
        reply("tool_use", tool_use("list_results")),
        reply("tool_use", tool_use("plot", **histogram)),
        reply("end_turn", {"type": "text", "text": "One histogram of r1."}),
        reply("end_turn", {"type": "text", "text": "Chart drawn."}),
    )

    answer = ask_orchestrator(
        "Chart the credit scores", test_settings, config, "a", agent, loaded, client
    )

    delegation = answer.tool_calls[-1]
    assert delegation["tool"] == "ask_viz_agent" and not delegation["is_error"]
    listed, drawn = (
        json.loads(step["output"])
        for step in json.loads(delegation["output"])["data"]["tool_results"]
    )
    assert listed["data"]["r1"]["columns"] == {"application_id": "number", "credit_score": "number"}
    assert drawn["source"] == "r1: run_select of sql_agent"
    assert drawn["data"]["columns"] == ["from", "to", "rows"]
    assert sum(row[2] for row in drawn["data"]["rows"]) == 200  # every row, in 10 bins
    assert len(drawn["data"]["rows"]) == 10
    assert delegation["run"]["cost_usd"] is not None  # its cost, as for every agent
    with loaded.connect() as connection:
        agents = connection.execute(
            text(f"SELECT agent, tool FROM {SCHEMA}.audit_log ORDER BY event_id")
        ).all()
    assert ("viz_agent", "plot") in [tuple(a) for a in agents]


def test_the_web_backend_signs_in_answers_with_notes_and_logs_the_user(
    loaded, agent, test_settings, config, tmp_path, monkeypatch, caplog
) -> None:
    caplog.set_level(logging.DEBUG)
    settings = test_settings.model_copy(
        update={
            "app_users_file": str(tmp_path / "users"),
            "web_secret_file": str(tmp_path / "secret"),
        }
    )
    add_user(tmp_path / "users", "alice", "correct horse battery")
    client = PlaybackClient(
        reply("tool_use", tool_use("ask_sql_agent", question="How many applications?")),
        reply("tool_use", tool_use("run_select", sql=COUNT)),
        reply("end_turn", {"type": "text", "text": "200 applications."}),
        reply("end_turn", {"type": "text", "text": "There are 200 applications, not 201."}),
    )
    monkeypatch.setattr(
        web_api, "create_db_engine", lambda readonly=False: agent if readonly else loaded
    )
    http = TestClient(web_api.create_web_app(settings, config, client))

    assert http.post("/api/ask", json={"question": "x"}).status_code == 401
    assert http.post("/api/session", json={"name": "alice", "password": "nope"}).status_code == 401
    token = http.post(
        "/api/session", json={"name": "alice", "password": "correct horse battery"}
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert http.get("/api/me", headers=headers).json() == {"user": "alice"}

    turn = http.post(
        "/api/ask", json={"question": "How many applications?"}, headers=headers
    ).json()

    assert turn["answer"] == "There are [200](#note-1) applications, not [201](#unsupported)."
    assert turn["unsupported"] == ["201"]
    (note,) = turn["notes"]
    assert (note["agent"], note["tool"], note["sql"]) == ("sql_agent", "run_select", COUNT)
    assert note["table"] == {"columns": ["n"], "rows": [[200]], "total_rows": 1}
    assert note["arguments"] == {"sql": COUNT}
    assert note["data"] is None  # a query result: nothing for the decision card

    # How it was made: the orchestrator's turns, the delegation, the SQL agent's own.
    steps = {step["id"]: step for step in turn["trace"]}
    assert [(s["id"], s["agent"], s["tool"]) for s in turn["trace"]] == [
        ("s1", "orchestrator", None),
        ("s2", "sql_agent", "ask_sql_agent"),
        ("s2.1", "sql_agent", None),
        ("s2.2", "sql_agent", "run_select"),
        ("s2.3", "sql_agent", None),
        ("s3", "orchestrator", None),
    ]
    assert note["step"] == "s2.2" and steps["s2.2"]["parent"] == "s2"
    delegation = steps["s2"]
    assert delegation["input"] == "How many applications?"
    assert delegation["output"] == "200 applications."
    # Cost: each of the 4 model turns once (2 orchestrator, 2 SQL agent), the delegation
    # itself carrying none, so the total is the exact sum of the steps' costs.
    costs = [s["cost_usd"] for s in turn["trace"] if s["cost_usd"] is not None]
    assert len(costs) == 4 and delegation["cost_usd"] is None
    assert turn["cost_usd"] == math.fsum(costs) == pytest.approx(4 * 0.006)
    children = [s["cost_usd"] for s in turn["trace"] if s["parent"] == "s2" and s["tool"] is None]
    assert math.fsum(children) == pytest.approx(0.012)  # what the SQL agent cost
    assert COUNT in steps["s2.2"]["input"] and steps["s2.2"]["status"] == "ok"
    assert all(0 <= s["started_ms"] <= s["ended_ms"] for s in turn["trace"])
    assert all(s["started_ms"] >= steps["s2"]["started_ms"] for s in turn["trace"][2:5])
    assert "200 applications." not in caplog.text  # step summaries are never logged
    assert http.get("/api/charts/..%2Fsecret", headers=headers).status_code == 404
    with loaded.connect() as connection:
        names = connection.execute(text(f"SELECT DISTINCT user_name FROM {SCHEMA}.audit_log")).all()
    assert [tuple(name) for name in names] == [("alice",)]


def test_the_portfolio_tiles_read_the_database_for_a_signed_in_user(
    loaded, agent, test_settings, config, tmp_path, monkeypatch
) -> None:
    settings = test_settings.model_copy(
        update={
            "app_users_file": str(tmp_path / "users"),
            "web_secret_file": str(tmp_path / "secret"),
        }
    )
    monkeypatch.setattr(
        web_api, "create_db_engine", lambda readonly=False: agent if readonly else loaded
    )
    http = TestClient(web_api.create_web_app(settings, config, client=object()))
    assert http.get("/api/portfolio").status_code == 401
    token = http.post("/api/users", json={"name": "bea", "password": "x" * 12}).json()["token"]

    series = http.get("/api/portfolio", headers={"Authorization": f"Bearer {token}"}).json()

    with agent.connect() as connection:
        frame = pd.read_sql(text(f"SELECT * FROM {SCHEMA}.v_portfolio"), connection)
    frame["month"] = pd.to_datetime(frame["transaction_date"]).dt.strftime("%Y-%m")
    months = sorted(frame["month"].unique())[-12:]
    assert series["months"] == months
    last = frame[frame["month"] == months[-1]]
    assert series["applications"][-1] == len(last)
    matured = last[pd.to_datetime(last["observed_at"]) <= pd.Timestamp.today()]
    expected = matured["default_flag"].mean() if len(matured) else None
    assert series["default_rate"][-1] == (pytest.approx(expected) if expected is not None else None)


def sql_playback() -> PlaybackClient:
    return PlaybackClient(
        reply("tool_use", tool_use("ask_sql_agent", question="How many applications?")),
        reply("tool_use", tool_use("run_select", sql=COUNT)),
        reply("end_turn", {"type": "text", "text": "200 applications."}),
        reply("end_turn", {"type": "text", "text": "There are 200 applications."}),
    )


def test_a_live_question_sends_each_step_then_the_answer(
    loaded, agent, test_settings, config, tmp_path, monkeypatch
) -> None:
    settings = test_settings.model_copy(
        update={
            "app_users_file": str(tmp_path / "users"),
            "web_secret_file": str(tmp_path / "secret"),
        }
    )
    monkeypatch.setattr(
        web_api, "create_db_engine", lambda readonly=False: agent if readonly else loaded
    )
    http = TestClient(web_api.create_web_app(settings, config, sql_playback()))
    question = {"question": "How many applications?"}
    assert http.post("/api/ask/stream", json=question).status_code == 401
    token = http.post("/api/users", json={"name": "cleo", "password": "x" * 12}).json()["token"]

    response = http.post(
        "/api/ask/stream", json=question, headers={"Authorization": f"Bearer {token}"}
    )

    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["x-accel-buffering"] == "no"
    events = [
        (block.split("\n")[0].removeprefix("event: "), json.loads(block.split("\n")[1][6:]))
        for block in response.text.strip().split("\n\n")
        if block.startswith("event:")
    ]
    live = [(name, data["id"]) for name, data in events[:-1]]
    assert live == [
        ("step_started", "s1"),
        ("step_ended", "s1"),
        ("step_started", "s2"),
        ("step_started", "s2.1"),
        ("step_ended", "s2.1"),
        ("step_started", "s2.2"),
        ("step_ended", "s2.2"),
        ("step_started", "s2.3"),
        ("step_ended", "s2.3"),
        ("step_ended", "s2"),
        ("step_started", "s3"),
        ("step_ended", "s3"),
    ]
    started = {data["id"]: data for name, data in events if name == "step_started"}
    assert started["s2"]["agent"] == "sql_agent" and started["s2.2"]["tool"] == "run_select"
    name, final = events[-1]
    assert name == "answer" and final["answer"] == "There are [200](#note-1) applications."
    # The live steps are the trace's: the app swaps one for the other.
    assert [s["id"] for s in final["trace"]] == list(started)


def test_a_live_question_stops_at_its_next_step_once_abandoned(
    loaded, agent, test_settings, config
) -> None:
    from bnpl_credit_risk.agent.llm import RUN, Run, StoppedError, now_ms

    client = sql_playback()

    def leave_during_the_query(event: dict) -> None:
        if event.get("tool") == "run_select":
            run.cancel.set()  # the analyst closes the tab while the SQL runs

    run = Run(on_event=leave_during_the_query)
    token = RUN.set(run)
    try:
        with pytest.raises(StoppedError):
            ask_orchestrator("x", test_settings, config, "a", agent, loaded, client)
        assert len(client.requests) == 2  # the query finished; no model call after it

        late = sql_playback()
        RUN.set(Run(on_event=lambda event: None, deadline_ms=now_ms() - 1))
        with pytest.raises(StoppedError, match="temps"):
            ask_orchestrator("x", test_settings, config, "a", agent, loaded, late)
        assert late.requests == []
    finally:
        RUN.reset(token)


def test_each_reply_is_kept_in_its_conversation_and_only_its_owner_sees_it(
    loaded, agent, test_settings, config, tmp_path, monkeypatch
) -> None:
    settings = test_settings.model_copy(
        update={
            "app_users_file": str(tmp_path / "users"),
            "web_secret_file": str(tmp_path / "secret"),
        }
    )
    third = [*sql_playback().replies[:-1]]
    third.append(
        reply("end_turn", {"type": "text", "text": "200 applications, none is 4321, not 201."})
    )
    client = PlaybackClient(*sql_playback().replies, *sql_playback().replies, *third)
    monkeypatch.setattr(
        web_api, "create_db_engine", lambda readonly=False: agent if readonly else loaded
    )
    http = TestClient(web_api.create_web_app(settings, config, client))
    alice = {
        "Authorization": "Bearer "
        + http.post("/api/users", json={"name": "alice", "password": "x" * 12}).json()["token"]
    }
    bob = {
        "Authorization": "Bearer "
        + http.post("/api/users", json={"name": "bob", "password": "x" * 12}).json()["token"]
    }
    assert http.get("/api/conversations").status_code == 401

    first = http.post("/api/ask", json={"question": "How many applications?"}, headers=alice)
    first = first.json()
    assert first["saved"] is True and isinstance(first["conversation_id"], int)
    kept = first["conversation_id"]
    second = http.post(
        "/api/ask",
        json={"question": "And now? Is 4321 one?", "conversation_id": kept},
        headers=alice,
    ).json()
    assert (second["conversation_id"], second["saved"]) == (kept, True)
    # A figure the analyst gave in an earlier question stays plain; a made-up one is flagged.
    later = http.post(
        "/api/ask", json={"question": "So?", "conversation_id": kept}, headers=alice
    ).json()
    assert later["unsupported"] == ["201"]
    # The orchestrator read the conversation so far before the follow-up, without links.
    assert first["answer"] == "There are [200](#note-1) applications."
    assert client.requests[4]["messages"] == [
        {"role": "user", "content": "How many applications?"},
        {"role": "assistant", "content": "There are 200 applications."},
        {"role": "user", "content": "And now? Is 4321 one?"},
    ]
    assert len(client.requests[0]["messages"]) == 1  # a new conversation: no memory

    (listed,) = http.get("/api/conversations", headers=alice).json()
    assert (listed["id"], listed["title"], listed["turns"]) == (kept, "How many applications?", 3)
    opened = http.get(f"/api/conversations/{kept}", headers=alice).json()
    assert [t["question"] for t in opened["turns"]] == [
        "How many applications?",
        "And now? Is 4321 one?",
        "So?",
    ]
    assert opened["turns"][0]["answer"] == first["answer"]  # the reply as the app showed it

    # Bob sees nothing of it, and cannot continue it: refused before any model call.
    assert http.get("/api/conversations", headers=bob).json() == []
    assert http.get(f"/api/conversations/{kept}", headers=bob).status_code == 404
    continued = {"question": "x", "conversation_id": kept}
    assert http.post("/api/ask", json=continued, headers=bob).status_code == 404
    assert http.post("/api/ask/stream", json=continued, headers=bob).status_code == 404
    assert http.delete(f"/api/conversations/{kept}", headers=bob).status_code == 404

    with loaded.connect() as connection:
        logged = connection.execute(text(f"SELECT count(*) FROM {SCHEMA}.audit_log")).scalar_one()
    assert http.delete(f"/api/conversations/{kept}", headers=alice).status_code == 204
    assert http.get(f"/api/conversations/{kept}", headers=alice).status_code == 404
    assert http.get("/api/conversations", headers=alice).json() == []
    with loaded.connect() as connection:  # the audit trail stays
        assert (
            connection.execute(text(f"SELECT count(*) FROM {SCHEMA}.audit_log")).scalar_one()
            == logged
        )
