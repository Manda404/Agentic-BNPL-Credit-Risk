"""The visualisation agent's tools: each chart draws exactly the values of the tool
result it is given, and nothing else; parameters, columns and sizes are checked."""

from __future__ import annotations

import base64
import json
from pathlib import Path

import numpy as np
import pytest

from bnpl_credit_risk.agent.viz_agent import (
    BINS,
    MAX_CATEGORIES,
    MAX_CHARTS,
    chart_data,
    draw,
    viz_tools,
)

PDS = [0.05, 0.12, 0.3, 0.31, 0.44, 0.62, 0.71, 0.08]
RESULTS = {
    "r1": {
        "agent": "sql_agent",
        "tool": "run_select",
        "data": {
            "columns": ["application_id", "pd"],
            "rows": [[i, p] for i, p in enumerate(PDS)],
            "truncated": False,
        },
    },
    "r2": {
        "agent": "decision_agent",
        "tool": "simulate_campaign",
        "data": {"figures": {"sensitivity": {"0.3": 4544.6, "0.05": 682.43, "0.15": 2227.3}}},
    },
    "r3": {
        "agent": "explain_agent",
        "tool": "explain_application",
        "data": {
            "shap_contributions": [
                {"rank": 1, "feature": "credit_score", "feature_value": 449, "contribution": 1.2},
                {
                    "rank": 2,
                    "feature": "monthly_income",
                    "feature_value": 60987,
                    "contribution": -0.27,
                },
            ]
        },
    },
    "r4": {
        "agent": "decision_agent",
        "tool": "segment_analysis",
        "data": {
            "figures": [
                {"country": "India", "applications": 166, "average_pd": 0.41},
                {"country": "UK", "applications": 170, "average_pd": 0.38},
            ]
        },
    },
}


def tools(tmp_path: Path, results: dict = RESULTS, charts: list | None = None) -> dict:
    return {t.name: t for t in viz_tools(results, tmp_path, [] if charts is None else charts)}


def drawn(data: dict) -> list[dict]:
    return [dict(zip(data["columns"], row, strict=True)) for row in data["rows"]]


def run(kind: str, ref: str, tmp_path: Path, column: str = "") -> dict:
    tool = tools(tmp_path)["make_chart"]
    data = tool.run(kind=kind, ref=ref, column=column, title="t", summary="s").data
    figure = json.loads(Path(data["path"]).read_text())  # what the app draws
    assert figure["data"] and figure["layout"]["title"]["text"] == "t"
    assert data["summary"] == "s"
    return data


def test_pd_distribution_counts_every_row(tmp_path) -> None:
    data = run("pd_distribution", "r1", tmp_path)

    counts, _ = np.histogram(PDS, bins=BINS)
    assert [b["rows"] for b in drawn(data)] == counts.tolist()
    points = chart_data("pd_distribution", "run_select", RESULTS["r1"]["data"], "")
    assert list(draw("pd_distribution", points, "t").data[0].y) == counts.tolist()


def test_gain_vs_uplift_draws_the_sensitivity(tmp_path) -> None:
    data = run("gain_vs_uplift", "r2", tmp_path)

    assert drawn(data) == [
        {"label": 0.05, "value": 682.43},
        {"label": 0.15, "value": 2227.3},
        {"label": 0.3, "value": 4544.6},
    ]
    points = chart_data("gain_vs_uplift", "simulate_campaign", RESULTS["r2"]["data"], "")
    assert list(draw("gain_vs_uplift", points, "t").data[0].y) == [682.43, 2227.3, 4544.6]


def test_top_reasons_draws_the_shap_contributions(tmp_path) -> None:
    data = run("top_reasons", "r3", tmp_path)

    assert [(v["label"], v["value"]) for v in drawn(data)] == [
        ("credit_score", 1.2),
        ("monthly_income", -0.27),
    ]
    points = chart_data("top_reasons", "explain_application", RESULTS["r3"]["data"], "")
    assert sorted(draw("top_reasons", points, "t").data[0].x) == [-0.27, 1.2]


def test_segment_comparison_draws_the_chosen_column_by_group(tmp_path) -> None:
    data = run("segment_comparison", "r4", tmp_path, column="average_pd")

    assert [(v["label"], v["value"]) for v in drawn(data)] == [("India", 0.41), ("UK", 0.38)]


def test_numeric_labels_stay_categories() -> None:
    points = chart_data(
        "segment_comparison",
        "run_select",
        {"columns": ["application_id", "pd"], "rows": [["55", 0.61], ["161", 0.07]]},
        "pd",
    )
    fig = draw("segment_comparison", points, "t")
    assert fig.layout.yaxis.type == "category" and list(fig.data[0].y) == ["161", "55"]


def test_monthly_labels_stay() -> None:
    rows = {"columns": ["month", "rate"], "rows": [["2024-11", 0.3], ["2024-12", 0.4]]}
    points = chart_data("segment_comparison", "run_select", rows, "rate")
    assert points["label"].tolist() == ["2024-11", "2024-12"]


def test_a_chart_only_draws_a_result_a_specialist_returned(tmp_path) -> None:
    with pytest.raises(ValueError, match="only draws a result a specialist returned"):
        run("gain_vs_uplift", "r9", tmp_path)


def test_a_template_refuses_a_result_of_another_tool(tmp_path) -> None:
    with pytest.raises(ValueError, match="draws a result of"):
        run("gain_vs_uplift", "r1", tmp_path)
    with pytest.raises(ValueError, match="No column"):
        run("segment_comparison", "r4", tmp_path, column="expected_gain")


def test_labels_leave_out_what_every_row_shares() -> None:
    rows = {
        "columns": ["application_id", "pd", "risk_band", "model_version", "scored_at"],
        "rows": [
            [55, 0.61, "High Risk", "2026-12-08_222133", "2026-12-08 21:22:11+00:00"],
            [77, 0.51, "High Risk", "2026-12-08_222133", "2026-12-08 21:22:11+00:00"],
            [161, 0.07, "Low Risk", "2026-12-08_222133", "2026-12-08 21:22:11+00:00"],
        ],
    }
    points = chart_data("segment_comparison", "run_select", rows, "pd")
    assert points["label"].tolist() == ["55 · High Risk", "77 · High Risk", "161 · Low Risk"]


def test_rows_alike_keep_their_own_bar() -> None:
    rows = {"columns": ["band", "pd"], "rows": [["High", 0.6], ["High", 0.5], ["Low", 0.1]]}
    points = chart_data("segment_comparison", "run_select", rows, "pd")
    assert points["label"].tolist() == ["High (1)", "High (2)", "Low (3)"]


# --------------------------------------------------------------------------- #
# plot
# --------------------------------------------------------------------------- #
PORTFOLIO = {
    "agent": "sql_agent",
    "tool": "run_select",
    "data": {
        "columns": ["application_id", "country", "decision", "pd"],
        "rows": [
            [1, "India", "reject", 0.6],
            [2, "India", "approve", 0.1],
            [3, "UK", "reject", 0.5],
            [4, "UK", "reject", 0.7],
            [5, "UK", "approve", 0.2],
        ],
    },
}
BLANK = {
    "x": "",
    "y": "",
    "color": "",
    "group_by": "",
    "agg": "",
    "sort": "",
    "top_n": 0,
    "nbins": 0,
    "orientation": "",
    "barmode": "",
    "log_x": False,
    "log_y": False,
    "labels": {"x": "", "y": "", "color": ""},
    "title": "t",
    "summary": "s",
}


def plot(tmp_path: Path, results: dict | None = None, charts: list | None = None, **given) -> dict:
    tool = tools(tmp_path, results or {"r1": PORTFOLIO}, charts)["plot"]
    return tool.run(**{**BLANK, "ref": "r1", **given}).data


def test_lists_each_result_with_its_columns_and_templates(tmp_path) -> None:
    listed = tools(tmp_path)["list_results"].run().data
    assert listed["r1"]["columns"] == {"application_id": "number", "pd": "number"}
    assert listed["r1"]["make_chart"] == ["pd_distribution", "segment_comparison"]
    assert listed["r2"] == {
        "agent": "decision_agent",
        "tool": "simulate_campaign",
        "rows": None,
        "columns": None,
        "make_chart": ["gain_vs_uplift"],
        "truncated": False,
    }


def test_a_bar_aggregates_in_python_before_drawing(tmp_path) -> None:
    data = plot(tmp_path, kind="bar", y="pd", group_by="country", agg="mean")
    assert drawn(data) == [
        {"country": "India", "pd": 0.35},
        {"country": "UK", "pd": pytest.approx(0.4666666)},
    ]
    data = plot(tmp_path, kind="bar", group_by="country", color="decision", agg="count")
    assert {(r["country"], r["decision"], r["count"]) for r in drawn(data)} == {
        ("India", "approve", 1),
        ("India", "reject", 1),
        ("UK", "approve", 1),
        ("UK", "reject", 2),
    }
    figure = json.loads(Path(data["path"]).read_text())
    assert figure["layout"]["xaxis"]["type"] == "category" and len(figure["data"]) == 2


def test_sort_and_top_n_keep_the_first_rows(tmp_path) -> None:
    data = plot(tmp_path, kind="bar", x="application_id", y="pd", sort="descending", top_n=2)
    assert [r["application_id"] for r in drawn(data)] == [4, 1]
    with pytest.raises(ValueError, match="top_n needs sort"):
        plot(tmp_path, kind="bar", x="application_id", y="pd", top_n=2)


def test_a_histogram_and_boxes_are_computed_here(tmp_path) -> None:
    data = plot(tmp_path, kind="histogram", x="pd", nbins=4)
    assert [r["rows"] for r in drawn(data)] == np.histogram([0.6, 0.1, 0.5, 0.7, 0.2], 4)[
        0
    ].tolist()
    data = plot(tmp_path, kind="box", x="country", y="pd")
    uk = next(r for r in drawn(data) if r["country"] == "UK")
    assert (uk["count"], uk["median"], uk["max"]) == (3, 0.5, 0.7)


@pytest.mark.parametrize(
    ("given", "error"),
    [
        ({"kind": "bar", "x": "pd", "y": "income"}, "no column 'income'"),
        ({"kind": "bar", "x": "country", "y": "decision"}, "needs a numeric y"),
        ({"kind": "histogram", "x": "country"}, "needs a numeric x"),
        ({"kind": "bar", "y": "pd", "group_by": "country"}, "group_by needs agg"),
        ({"kind": "bar", "x": "country", "y": "pd", "agg": "sum"}, "agg needs group_by"),
        ({"kind": "line", "y": "pd"}, "x is required"),
        (
            {"kind": "bar", "x": "application_id", "y": "pd", "sort": "ascending", "top_n": 1},
            "1 row",
        ),
    ],
)
def test_wrong_parameters_are_refused_with_the_reason(tmp_path, given, error) -> None:
    with pytest.raises(ValueError, match=error):
        plot(tmp_path, **given)


def test_too_many_categories_are_refused(tmp_path) -> None:
    many = {
        "agent": "sql_agent",
        "tool": "run_select",
        "data": {"columns": ["merchant", "pd"], "rows": [[f"m{i}", i / 100] for i in range(40)]},
    }
    with pytest.raises(ValueError, match=f"more than {MAX_CATEGORIES}"):
        plot(tmp_path, {"r1": many}, kind="bar", x="merchant", y="pd")
    data = plot(
        tmp_path, {"r1": many}, kind="bar", x="merchant", y="pd", sort="descending", top_n=10
    )
    assert len(data["rows"]) == 10


def test_at_most_three_charts_per_question(tmp_path) -> None:
    charts: list = []
    for _ in range(MAX_CHARTS):
        plot(tmp_path, charts=charts, kind="bar", x="application_id", y="pd")
    with pytest.raises(ValueError, match="charts already drawn"):
        plot(tmp_path, charts=charts, kind="bar", x="application_id", y="pd")


def test_only_whitelisted_parameters_are_accepted(tmp_path) -> None:
    schema = tools(tmp_path)["plot"].input_schema
    assert schema["additionalProperties"] is False
    assert set(schema["required"]) == set(schema["properties"])
    assert schema["properties"]["kind"]["enum"] == ["bar", "histogram", "line", "scatter", "box"]


def test_a_summary_quotes_only_figures_the_result_gives(tmp_path) -> None:
    data = plot(
        tmp_path, kind="bar", x="application_id", y="pd", summary="La demande 4 culmine à 0,7."
    )
    assert data["summary"] == "La demande 4 culmine à 0,7."
    with pytest.raises(ValueError, match="no result gives"):
        plot(tmp_path, kind="bar", x="application_id", y="pd", summary="Une moyenne de 0,42.")


def test_a_truncated_result_is_not_drawn(tmp_path) -> None:
    cut = {**PORTFOLIO, "data": {**PORTFOLIO["data"], "truncated": True}}
    assert tools(tmp_path, {"r1": cut})["list_results"].run().data["r1"]["truncated"] is True
    with pytest.raises(ValueError, match="aggregated first"):
        plot(tmp_path, {"r1": cut}, kind="histogram", x="pd")


def values(array: dict) -> list[float]:
    """Plotly's JSON keeps numbers as base64 typed arrays (bdata)."""
    return np.frombuffer(base64.b64decode(array["bdata"]), dtype=array["dtype"]).tolist()


def test_boxes_are_drawn_from_quartiles_computed_in_sql(tmp_path) -> None:
    stats = {
        "agent": "sql_agent",
        "tool": "run_select",
        "data": {
            "columns": ["segment", "min", "q1", "median", "q3", "max"],
            "rows": [["A", 0.1, 0.2, 0.3, 0.4, 0.9], ["B", 0.0, 0.1, 0.15, 0.3, 0.6]],
            "truncated": False,
        },
    }
    data = plot(tmp_path, {"r1": stats}, kind="box", x="segment")
    assert drawn(data)[0] == {
        "segment": "A",
        "min": 0.1,
        "q1": 0.2,
        "median": 0.3,
        "q3": 0.4,
        "max": 0.9,
    }
    box = json.loads(Path(data["path"]).read_text())["data"][0]
    assert box["type"] == "box"
    assert values(box["median"]) == [0.3, 0.15] and values(box["upperfence"]) == [0.9, 0.6]
    with pytest.raises(ValueError, match="needs a numeric y"):  # without the five columns
        plot(tmp_path, kind="box", x="country")
