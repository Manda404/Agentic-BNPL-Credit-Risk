"""Sessions and figure notes of the web backend."""

from __future__ import annotations

import pytest

from bnpl_credit_risk.web_backend.app import annotate, make_token, note, read_token, summary

SECRET = b"s" * 32


def test_a_token_names_its_user_until_it_expires() -> None:
    token = make_token("alice", SECRET, now=1000.0)
    assert read_token(token, SECRET, now=1001.0) == "alice"
    assert read_token(token, SECRET, now=1000.0 + 13 * 3600) is None  # expired
    assert read_token(token, b"t" * 32, now=1001.0) is None  # another secret
    payload, signature = token.split(".")
    assert read_token(f"{payload}x.{signature}", SECRET, now=1001.0) is None  # tampered
    assert read_token("garbage", SECRET) is None


def test_each_figure_links_to_the_note_that_gave_it() -> None:
    outputs = ['{"pd": 0.5874}', '{"threshold": 0.2759}']
    text, unsupported = annotate(
        "PD 0,5874 over 0,2759 for application 106; total 999,5. `0,5874` in code.",
        outputs,
        question="Is application 106 at risk?",
    )
    assert text == (
        "PD [0,5874](#note-1) over [0,2759](#note-2) for application 106; "
        "total [999,5](#unsupported). `0,5874` in code."
    )
    assert unsupported == ["999,5"]


def test_a_model_version_gets_no_note_call_but_a_made_up_one_is_still_flagged() -> None:
    output = '{"model_version": "2026-12-08_222133", "pd": 0.587}'
    text, unsupported = annotate("Modèle 2026-12-08_222133, PD 0,587.", [output], "")
    assert text == "Modèle 2026-12-08_222133, PD [0,587](#note-1)."
    assert unsupported == []
    text, unsupported = annotate("Modèle 2031-01-01_000000.", [output], "")
    assert unsupported == ["2031-01-01_000000"]  # an invented version stays flagged, whole
    assert text == "Modèle [2031-01-01_000000](#unsupported)."


@pytest.mark.parametrize(
    "written",
    [
        "21:22:11",
        "21:22",
        "2026-12-08 21:22:11",
        "2026-12-08T21:22:11.325594+00:00",
        "08/12/2026",
        "8 décembre 2026 à 21 h 22 min 11 s",
        "8 December 2026, 21h22",
    ],
)
def test_a_date_or_a_time_is_one_unit(written: str) -> None:
    output = '{"scored_at": "2026-12-08 21:22:11.325594+00:00", "pd": 0.587}'
    text, unsupported = annotate(f"Notée le {written}, PD 0,587.", [output], "")
    assert text == f"Notée le {written}, PD [0,587](#note-1)."
    assert unsupported == []


def test_a_time_no_tool_gave_is_flagged_once() -> None:
    text, unsupported = annotate("Notée à 23:59:58.", ['{"pd": 0.5}'], "")
    assert text == "Notée à [23:59:58](#unsupported)."
    assert unsupported == ["23:59:58"]


def test_an_analyst_opens_an_account_from_the_sign_in_page(tmp_path) -> None:
    from fastapi.testclient import TestClient

    from bnpl_credit_risk.settings import get_settings
    from bnpl_credit_risk.web_backend.app import create_web_app

    settings = get_settings().model_copy(
        update={
            "app_users_file": str(tmp_path / "users"),
            "web_secret_file": str(tmp_path / "secret"),
        }
    )
    http = TestClient(create_web_app(settings, client=object()))
    new = {"name": " Rostand ", "password": "correct horse battery"}

    opened = http.post("/api/users", json=new)
    assert opened.status_code == 200 and opened.json()["user"] == "Rostand"
    me = http.get("/api/me", headers={"Authorization": f"Bearer {opened.json()['token']}"})
    assert me.json() == {"user": "Rostand"}  # signed in straight away
    assert http.post("/api/session", json=new).status_code == 200  # same file as make app-user

    assert http.post("/api/users", json=new).status_code == 409
    assert http.post("/api/users", json={"name": "Ana", "password": "short"}).status_code == 400
    agent = http.post("/api/users", json={"name": "sql_agent", "password": "x" * 12})
    assert agent.status_code == 400 and "agent" in agent.json()["detail"]


def test_a_step_summary_is_one_short_line() -> None:
    assert summary({"sql": "SELECT 1\n  FROM t"}) == "sql: SELECT 1 FROM t"
    long = summary("x" * 1000)
    assert len(long) == 300 and long.endswith("…")


def test_a_note_carries_what_the_app_draws_and_nothing_else() -> None:
    import json

    from bnpl_credit_risk.agent.steps import Step

    data = {
        "pd": 0.587,
        "threshold": 0.276,
        "model_decision": "reject",
        "base_value": -1.2,
        "other_contribution": 0.05,
        "shap_contributions": [{"rank": 1, "feature": "age", "contribution": 0.4}],
        "counterfactual": {"status": "found"},
    }
    output = json.dumps({"data": data, "source": "s"})
    step = Step("explain_agent", "explain_application", {"application_id": 106}, source="s")

    drawn = note(1, step, output)["data"]

    assert set(drawn) == set(data) - {"counterfactual"}
    assert note(1, Step("sql_agent", "run_select", {}, error="boom"), "boom")["data"] is None


def test_a_portfolio_rate_with_nothing_to_divide_by_is_missing_not_zero() -> None:
    from datetime import date
    from types import SimpleNamespace

    from bnpl_credit_risk.web_backend.app import portfolio_months

    month = dict(applications=10, scored=4, approved=1, review=1, matured=0, defaults=0)
    rows = [
        SimpleNamespace(month=date(2024, 12, 1), **month),
        SimpleNamespace(month=date(2024, 11, 1), **{**month, "scored": 0, "matured": 5}),
    ]

    series = portfolio_months(rows)

    assert series["months"] == ["2024-11", "2024-12"]  # oldest first
    assert series["acceptance_rate"] == [None, 0.25]
    assert series["review_rate"] == [None, 0.25]
    assert series["default_rate"] == [0.0, None]


def test_a_turn_without_a_known_price_leaves_the_total_unknown() -> None:
    from bnpl_credit_risk.web_backend.app import total_cost

    turns = [{"tool": None, "cost_usd": 0.1}, {"tool": "run_select", "cost_usd": None}]
    assert total_cost(turns) == 0.1  # a tool call costs nothing by itself
    assert total_cost([*turns, {"tool": None, "cost_usd": None}]) is None


def test_the_memory_keeps_the_answer_text_without_its_note_links() -> None:
    from bnpl_credit_risk.web_backend.conversations import NOTE_LINK

    written = "La demande [55](#note-1) a une PD de [0,62](#note-2), pas [0,7](#unsupported)."
    assert NOTE_LINK.sub(r"\1", written) == "La demande 55 a une PD de 0,62, pas 0,7."
