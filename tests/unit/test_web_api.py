"""Sessions and figure notes of the web backend."""

from __future__ import annotations

from bnpl_credit_risk.agent.web_api import annotate, make_token, read_token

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
    _, unsupported = annotate("Modèle 2031-01-01_000000.", [output], "")
    assert unsupported  # an invented version stays flagged
