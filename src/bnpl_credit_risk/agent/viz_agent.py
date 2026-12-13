"""Visualisation: charts drawn only from what the other agents returned (sprint S14).

Every tool result of a specialist gets a reference (r1, r2...) in the orchestrator's
session. `make_chart` takes a template and a reference, never values: a chart can
only show data a specialist's tool returned, and its result lists the values it
drew so the answer can be checked. Templates only (decision Q7): no generated code.
Each chart is a Plotly Express figure saved as JSON, which the web app draws, live.

Templates and the results they read:
- pd_distribution: a numeric column of `run_select` rows (PD by default), as a histogram.
- gain_vs_uplift: the sensitivity of `simulate_campaign`.
- top_reasons: SHAP contributions of `explain_application`, or an importance column
  of `global_drivers`.
- segment_comparison: one numeric column per group, from `segment_analysis` or
  `run_select` rows.
"""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go

from bnpl_credit_risk.agent.tools import Tool, ToolResult
from bnpl_credit_risk.visualization.eda import COLORS

TEMPLATES = ("pd_distribution", "gain_vs_uplift", "top_reasons", "segment_comparison")
SOURCES = {
    "pd_distribution": ("run_select",),
    "gain_vs_uplift": ("simulate_campaign",),
    "top_reasons": ("explain_application", "global_drivers"),
    "segment_comparison": ("segment_analysis", "run_select"),
}
BINS = 20


def _rows(data: Any) -> pd.DataFrame:
    """`run_select` rows, or the records of `segment_analysis`, as a frame."""
    if isinstance(data, dict) and "rows" in data:
        return pd.DataFrame(data["rows"], columns=data["columns"])
    return pd.DataFrame(data["figures"])


def chart_data(kind: str, tool: str, data: Any, column: str) -> pd.DataFrame:
    """The (label, value) pairs a template draws from one tool result."""
    if tool not in SOURCES[kind]:
        raise ValueError(f"{kind} draws a result of {list(SOURCES[kind])}, not of {tool}")
    if kind == "gain_vs_uplift":
        sensitivity = data["figures"]["sensitivity"]
        return pd.DataFrame(
            {"label": [float(k) for k in sensitivity], "value": list(sensitivity.values())}
        ).sort_values("label")
    if kind == "top_reasons":
        if tool == "explain_application":
            rows = pd.DataFrame(data["shap_contributions"])
            return pd.DataFrame({"label": rows["feature"], "value": rows["contribution"]})
        rows = pd.DataFrame(data["importance"])
        value = column or "mean_abs_shap"
        return pd.DataFrame({"label": rows["feature"], "value": rows[value]}).sort_values(
            "value", ascending=False
        )
    frame = _rows(data)
    value = column or ("pd" if kind == "pd_distribution" else "")
    if value not in frame.columns:
        raise ValueError(f"No column {value!r}; the result has {list(frame.columns)}")
    numbers = pd.to_numeric(frame[value], errors="coerce")
    if numbers.isna().any():
        raise ValueError(f"Column {value!r} is not numeric")
    if kind == "pd_distribution":
        return pd.DataFrame({"label": range(len(numbers)), "value": numbers})
    return pd.DataFrame({"label": labels(frame.drop(columns=value)), "value": numbers})


def labels(frame: pd.DataFrame) -> pd.Series:
    """One label per row: its ids (application_id...), then its text columns. A column
    with one value for every row (model version, scoring time) names nothing and is
    left out. Rows still alike get their number, so two bars never merge into one."""
    ids = [c for c in frame.columns if c == "id" or str(c).endswith("_id")]
    text = [
        c
        for c in frame.columns
        if c not in ids
        and not pd.api.types.is_numeric_dtype(frame[c])
        and (len(frame) < 2 or frame[c].nunique(dropna=False) > 1)
    ]
    if not ids + text:
        return pd.Series([str(i + 1) for i in range(len(frame))], index=frame.index)
    named = frame[ids + text].astype(str).agg(" · ".join, axis=1)
    if named.is_unique:
        return named
    return named + [f" ({i + 1})" for i in range(len(frame))]


def histogram(values: pd.Series) -> tuple[np.ndarray, np.ndarray]:
    """Counts and bin edges: what pd_distribution draws and what its result lists."""
    return np.histogram(values, bins=BINS)


def draw(kind: str, points: pd.DataFrame, title: str) -> go.Figure:
    """The template's Plotly Express figure; the app only themes it (colours, font)."""
    if kind == "pd_distribution":
        counts, edges = histogram(points["value"])
        fig = px.bar(
            x=(edges[:-1] + edges[1:]) / 2, y=counts, labels={"x": "Valeur", "y": "Lignes"}
        )
        fig.update_traces(
            width=np.diff(edges),
            marker_color=COLORS["main"],
            customdata=np.column_stack([edges[:-1], edges[1:]]),
            hovertemplate="%{customdata[0]:.3f} à %{customdata[1]:.3f} : %{y} lignes<extra></extra>",
        )
    elif kind == "gain_vs_uplift":
        fig = px.line(
            points,
            x="label",
            y="value",
            markers=True,
            labels={"label": "Uplift (baisse relative de la PD)", "value": "Gain attendu ($)"},
        )
        fig.update_traces(
            line_color=COLORS["main"],
            hovertemplate="Uplift %{x:.0%} : gain %{y:,.0f} $<extra></extra>",
        )
        fig.add_hline(y=0, line_width=1, line_color="#888780")
        fig.update_xaxes(tickformat=".0%")
    else:
        ordered = points.iloc[::-1]  # largest at the top
        colors = [COLORS["default"] if v > 0 else COLORS["paid"] for v in ordered["value"]]
        if kind == "segment_comparison":
            colors = [COLORS["main"]] * len(ordered)
        fig = px.bar(
            x=ordered["value"],
            y=ordered["label"].astype(str).str.replace(" · ", "<br>"),  # narrow column
            orientation="h",
            labels={"x": "Valeur", "y": ""},
        )
        fig.update_traces(marker_color=colors, hovertemplate="%{y} : %{x}<extra></extra>")
        fig.add_vline(x=0, line_width=1, line_color="#888780")
        fig.update_yaxes(type="category")  # ids such as "55" stay labels, not numbers
    fig.update_layout(title=title, template="none", showlegend=False)
    return fig


def save(fig: go.Figure, path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(fig.to_json(), encoding="utf-8")
    return path


def chart_tool(store: dict[str, dict[str, Any]], directory: Path) -> Tool:
    """`make_chart`, drawing results of `store` (reference -> {agent, tool, data})."""

    def make_chart(kind: str, ref: str, column: str, title: str) -> ToolResult:
        if ref not in store:
            raise ValueError(
                f"No tool result {ref!r}: a chart only draws a result a specialist returned "
                f"({sorted(store) or 'none yet'})"
            )
        result = store[ref]
        points = chart_data(kind, result["tool"], result["data"], column)
        path = save(draw(kind, points, title), directory / f"{kind}_{uuid.uuid4().hex[:8]}.json")
        if kind == "pd_distribution":
            counts, edges = histogram(points["value"])
            drawn: Any = {
                "rows": len(points),
                "bins": [
                    {"from": float(a), "to": float(b), "rows": int(n)}
                    for a, b, n in zip(edges[:-1], edges[1:], counts, strict=True)
                ],
            }
        else:
            drawn = points.to_dict("records")
        source = f"{ref}: {result['tool']} of {result['agent']}"
        return ToolResult(data={"path": str(path), "kind": kind, "values": drawn}, source=source)

    return Tool(
        name="make_chart",
        description=(
            "Draw a chart from one earlier tool result, given by its reference (ref, e.g. r2). "
            "Templates: pd_distribution (histogram of a numeric column of run_select rows, pd "
            "by default), gain_vs_uplift (simulate_campaign), top_reasons (explain_application, "
            "or global_drivers with an importance column), segment_comparison (one numeric "
            "column of segment_analysis or run_select rows, by group). `column` empty: the "
            "template's default. Returns the chart file and the values drawn."
        ),
        input_schema={
            "type": "object",
            "properties": {
                "kind": {"type": "string", "enum": list(TEMPLATES)},
                "ref": {"type": "string"},
                "column": {"type": "string"},
                "title": {"type": "string"},
            },
            "required": ["kind", "ref", "column", "title"],
            "additionalProperties": False,
        },
        run=make_chart,
    )
