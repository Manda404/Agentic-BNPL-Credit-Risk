"""The visualisation agent: charts drawn only from what the other agents returned.

A fourth specialist (decision D36), called by the orchestrator only when the analyst
asks for a chart or a visual analysis. Every tool result of a specialist gets a
reference (r1, r2...) in the orchestrator's session; this agent never reads the
database and never receives values: it picks a result by its reference, and its
tools draw it. Its own loop (Haiku, at most MAX_TURNS model calls) chooses the
charts, their columns and titles, and may redraw one it finds unreadable.

No generated code (decision Q7): `plot` takes a Plotly Express function from a fixed
list and whitelisted parameters (the JSON schema refuses any other), checks every
column and its type, aggregates in Python, and refuses a chart with too many
categories. Each chart is a Plotly figure saved as JSON, drawn live by the web app in
its theme, with the table of the values drawn: the answer's figures can be checked.

Business templates of `make_chart`, and the results they read:
- pd_distribution: a numeric column of `run_select` rows (PD by default), as a histogram.
- gain_vs_uplift: the sensitivity of `simulate_campaign`.
- top_reasons: SHAP contributions of `explain_application`, or an importance column
  of `global_drivers`.
- segment_comparison: one numeric column per group, from `segment_analysis` or
  `run_select` rows.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from sqlalchemy import Engine

from bnpl_credit_risk.agent.figures import unsupported_figures
from bnpl_credit_risk.agent.llm import Answer, ask
from bnpl_credit_risk.agent.prompts import Prompt, load_prompt
from bnpl_credit_risk.agent.steps import table_of
from bnpl_credit_risk.agent.tools import Tool, ToolResult
from bnpl_credit_risk.settings import ProjectConfig, Settings
from bnpl_credit_risk.visualization.eda import COLORS

AGENT = "viz_agent"
MAX_TURNS = 4  # look at the results, draw, maybe redraw, answer
MAX_CHARTS = 3  # per question
MAX_ROWS = 5_000  # rows a chart may read
MAX_CATEGORIES = 30  # bars, boxes or colours on one chart
# shortcut: drawn values beyond this are left out of the result (a scatter of 5 000
# points): the note's table then counts these rows only; send them apart if needed.
MAX_ROWS_BACK = 200
KINDS = ("bar", "histogram", "line", "scatter", "box")
# A box drawn from statistics already computed (one row per group), not from the values.
STATS = ("min", "q1", "median", "q3", "max")
AGGREGATES = ("count", "sum", "mean", "median")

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
            hovertemplate="Uplift %{x:.0%} : gain %{y:,.0f} $<extra></extra>",
        )
        fig.add_hline(y=0, line_width=1, line_color="#888780")
        fig.update_xaxes(tickformat=".0%")
    else:
        ordered = points.iloc[::-1]  # largest at the top
        fig = px.bar(
            x=ordered["value"],
            y=ordered["label"].astype(str).str.replace(" · ", "<br>"),  # narrow column
            orientation="h",
            labels={"x": "Valeur", "y": ""},
        )
        fig.update_traces(hovertemplate="%{y} : %{x}<extra></extra>")
        if kind == "top_reasons":  # up: towards default; down: away from it
            fig.update_traces(
                marker_color=[
                    COLORS["default"] if v > 0 else COLORS["paid"] for v in ordered["value"]
                ]
            )
        fig.add_vline(x=0, line_width=1, line_color="#888780")
        fig.update_yaxes(type="category")  # ids such as "55" stay labels, not numbers
    fig.update_layout(title=title, template="none", showlegend=False)
    return fig


def save(fig: go.Figure, directory: Path, kind: str) -> Path:
    """The figure as JSON. Plotly Express's own colours are cleared: the app's light or
    dark template gives them; only the SHAP signs keep theirs (red up, green down)."""
    if kind != "top_reasons":
        for trace in fig.data:
            trace.marker.color = None
            if "line" in trace:
                trace.line.color = None
    path = directory / f"{kind}_{uuid.uuid4().hex[:8]}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(fig.to_json(), encoding="utf-8")
    return path


def drawn_points(kind: str, points: pd.DataFrame) -> pd.DataFrame:
    """The values a business template drew, as a table."""
    if kind != "pd_distribution":
        return points
    counts, edges = histogram(points["value"])
    return pd.DataFrame({"from": edges[:-1], "to": edges[1:], "rows": counts})


# --------------------------------------------------------------------------- #
# plot: a Plotly Express function, whitelisted parameters, checked columns
# --------------------------------------------------------------------------- #
def frame_of(ref: str, store: dict[str, dict[str, Any]]) -> pd.DataFrame:
    if ref not in store:
        raise ValueError(
            f"No tool result {ref!r}: a chart only draws a result a specialist returned "
            f"({sorted(store) or 'none yet'})"
        )
    data = store[ref]["data"]
    frame = table_of(data)
    if frame is None:
        raise ValueError(f"{ref} is not a table: draw it with make_chart")
    if isinstance(data, dict) and data.get("truncated"):
        raise ValueError(
            f"{ref} was cut at {len(frame)} rows: a chart of it would leave rows out. Say "
            "that the rows must be aggregated first (counts or means by group or by bin)"
        )
    if len(frame) > MAX_ROWS:
        raise ValueError(f"{ref} has {len(frame)} rows, more than {MAX_ROWS}: ask for fewer")
    return frame


def _numeric(frame: pd.DataFrame, column: str) -> bool:
    return bool(pd.api.types.is_numeric_dtype(frame[column]))


def prepare(
    frame: pd.DataFrame,
    *,
    kind: str,
    x: str,
    y: str,
    color: str,
    group_by: str,
    agg: str,
    sort: str,
    top_n: int,
) -> tuple[pd.DataFrame, str, str]:
    """The rows to draw and the x and y columns: every column checked, the rows
    aggregated, sorted and cut in Python. Raises what the agent must change."""
    for name, column in {"x": x, "y": y, "color": color, "group_by": group_by}.items():
        if column and column not in frame.columns:
            raise ValueError(f"{name}: no column {column!r}; the result has {list(frame.columns)}")
    if group_by:
        if not agg:
            raise ValueError("group_by needs agg: count, sum, mean or median")
        keys = list(dict.fromkeys([group_by, color] if color else [group_by]))
        if agg == "count":
            frame, y = frame.groupby(keys, dropna=False).size().reset_index(name="count"), "count"
        else:
            if not y or not _numeric(frame, y):
                raise ValueError(f"agg {agg} needs a numeric y; {y or 'none'} is not")
            frame = frame.groupby(keys, dropna=False)[y].agg(agg).reset_index()
        x = group_by
    elif agg:
        raise ValueError("agg needs group_by")
    if not x:
        raise ValueError("x is required")
    if kind == "histogram":
        if y:
            raise ValueError("a histogram counts the rows of x: leave y empty")
        if not _numeric(frame, x):
            raise ValueError(f"a histogram needs a numeric x; {x} is not: use a bar with count")
    elif kind == "box" and not y and set(STATS) <= set(frame.columns):
        if not all(_numeric(frame, c) for c in STATS):
            raise ValueError(f"the columns {list(STATS)} must be numbers")
    elif not y or not _numeric(frame, y):
        raise ValueError(f"{kind} needs a numeric y; {y or 'none'} is not")
    if top_n and not sort:
        raise ValueError("top_n needs sort (ascending or descending)")
    if sort:
        frame = frame.sort_values(y or x, ascending=sort == "ascending", kind="stable")
    if top_n:
        frame = frame.head(top_n)
    if kind in ("bar", "box") and len(frame) < 2:
        raise ValueError(
            f"{len(frame)} row to draw: a {kind} compares rows. If the categories are columns "
            "(one row of counts), the result cannot be drawn: say which rows are needed, one "
            "per category"
        )
    if kind in ("bar", "box") and frame[x].nunique() > MAX_CATEGORIES:
        raise ValueError(
            f"{frame[x].nunique()} categories on x, more than {MAX_CATEGORIES}: aggregate with "
            "group_by, or keep the top_n after a sort"
        )
    if color and frame[color].nunique() > MAX_CATEGORIES:
        raise ValueError(f"{frame[color].nunique()} colours, more than {MAX_CATEGORIES}")
    return frame.reset_index(drop=True), x, y


def figure(
    frame: pd.DataFrame,
    *,
    kind: str,
    x: str,
    y: str,
    color: str,
    labels: dict[str, str],
    nbins: int,
    orientation: str,
    barmode: str,
    log_x: bool,
    log_y: bool,
) -> tuple[go.Figure, pd.DataFrame]:
    """The Plotly Express figure and the table of the values it draws. A histogram and
    the boxes are computed here, so every value shown comes with its number."""
    names = {column: text for column, text in labels.items() if column and text}
    colour = color or None
    if kind == "histogram":
        values = frame[x].dropna()
        edges = np.histogram_bin_edges(values, bins=nbins or BINS)
        groups = frame.groupby(color, dropna=False) if color else [("", frame)]
        rows = []
        for name, part in groups:
            counts, _ = np.histogram(part[x].dropna(), bins=edges)
            rows += [
                {**({color: name} if color else {}), "from": a, "to": b, "rows": int(n)}
                for a, b, n in zip(edges[:-1], edges[1:], counts, strict=True)
            ]
        drawn = pd.DataFrame(rows)
        drawn["middle"] = (drawn["from"] + drawn["to"]) / 2
        fig = px.bar(
            drawn,
            x="middle",
            y="rows",
            color=colour,
            barmode=barmode or "overlay",
            labels={"middle": names.get(x, x), "rows": "Lignes", **names},
            log_y=log_y,
        )
        fig.update_traces(width=float(edges[1] - edges[0]))
        return fig, drawn.drop(columns="middle")
    if kind == "box" and not y:  # statistics already computed: drawn as given
        horizontal = orientation == "h"
        drawn = frame[[c for c in dict.fromkeys([x, color, *STATS]) if c]]
        fig = go.Figure()
        for name, part in (
            drawn.groupby(color, dropna=False, sort=False) if color else [("", drawn)]
        ):
            fig.add_trace(
                go.Box(
                    **{"y" if horizontal else "x": part[x].astype(str)},
                    lowerfence=part["min"],
                    q1=part["q1"],
                    median=part["median"],
                    q3=part["q3"],
                    upperfence=part["max"],
                    name=str(name) if color else "",
                    orientation=orientation or "v",
                    showlegend=bool(color),
                )
            )
        fig.update_layout(
            boxmode="group" if color else "overlay",
            xaxis_title=names.get(x, x) if not horizontal else "",
            yaxis_title=names.get(x, x) if horizontal else "",
            legend_title_text=names.get(color, color),
        )
        (fig.update_yaxes if horizontal else fig.update_xaxes)(type="category")
        (fig.update_xaxes if horizontal else fig.update_yaxes)(
            type="log" if (log_x if horizontal else log_y) else "-"
        )
        return fig, drawn
    if kind == "box":
        keys = [k for k in dict.fromkeys([x, color]) if k]
        drawn = (
            frame.groupby(keys, dropna=False)[y]
            .describe()[["count", "min", "25%", "50%", "75%", "max"]]
            .rename(columns={"25%": "q1", "50%": "median", "75%": "q3"})
            .reset_index()
        )
        horizontal = orientation == "h"
        fig = px.box(
            frame,
            x=y if horizontal else x,
            y=x if horizontal else y,
            color=colour,
            orientation=orientation or "v",
            labels=names,
            log_x=log_x,
            log_y=log_y,
        )
        fig.update_traces(quartilemethod="linear")  # as pandas computes the table
        (fig.update_yaxes if horizontal else fig.update_xaxes)(type="category")
        return fig, drawn
    columns = [c for c in dict.fromkeys([x, y, color]) if c]
    drawn = frame[columns]
    if kind == "bar":
        horizontal = orientation == "h"
        fig = px.bar(
            frame.iloc[::-1] if horizontal else frame,  # the first row at the top
            x=y if horizontal else x,
            y=x if horizontal else y,
            color=colour,
            orientation=orientation or "v",
            barmode=barmode or "group",
            labels=names,
            log_x=log_x,
            log_y=log_y,
        )
        (fig.update_yaxes if horizontal else fig.update_xaxes)(type="category")
        return fig, drawn
    draw_kind = px.line if kind == "line" else px.scatter
    extra = {"markers": True} if kind == "line" else {}
    fig = draw_kind(frame, x=x, y=y, color=colour, labels=names, log_x=log_x, log_y=log_y, **extra)
    return fig, drawn


def check_summary(summary: str, result: dict[str, Any], drawn: pd.DataFrame) -> None:
    """A summary quotes no figure that neither the result drawn nor the chart gives: the
    rule every answer follows."""
    given = [json.dumps(result["data"], default=str), drawn.to_json(orient="values")]
    if unknown := unsupported_figures(summary, given):
        raise ValueError(
            f"summary: no result gives {unknown}; describe the chart in words or quote "
            "the values as the result gives them"
        )


def _result(
    path: Path, kind: str, title: str, summary: str, drawn: pd.DataFrame, source: str
) -> ToolResult:
    rows = json.loads(drawn.to_json(orient="values", date_format="iso"))
    data = {
        "path": str(path),
        "kind": kind,
        "title": title,
        "summary": summary,
        "columns": [str(c) for c in drawn.columns],
        "rows": rows,
    }
    data = {**data, "rows": rows[:MAX_ROWS_BACK], "total_rows": len(rows)}
    return ToolResult(data=data, source=source)


def listing(store: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Each result by reference: agent, tool, rows and columns (number or text) of a
    table, the make_chart templates that fit it, and whether it was cut."""
    listed = {}
    for ref, result in store.items():
        frame = table_of(result["data"])
        listed[ref] = {
            "agent": result["agent"],
            "tool": result["tool"],
            "rows": None if frame is None else len(frame),
            "columns": None
            if frame is None
            else {str(c): "number" if _numeric(frame, c) else "text" for c in frame.columns},
            "make_chart": [k for k, tools in SOURCES.items() if result["tool"] in tools],
            "truncated": bool(isinstance(result["data"], dict) and result["data"].get("truncated")),
        }
    return listed


def viz_tools(store: dict[str, dict[str, Any]], directory: Path, charts: list[str]) -> list[Tool]:
    """The agent's tools over the results of `store` (reference -> {agent, tool, data});
    `charts` lists the charts drawn for the question, at most MAX_CHARTS."""

    def room() -> None:
        if len(charts) >= MAX_CHARTS:
            raise ValueError(f"{MAX_CHARTS} charts already drawn for this question: no more")

    def list_results() -> ToolResult:
        return ToolResult(data=listing(store), source="results of the other agents")

    def plot(
        kind: str,
        ref: str,
        x: str,
        y: str,
        color: str,
        group_by: str,
        agg: str,
        sort: str,
        top_n: int,
        nbins: int,
        orientation: str,
        barmode: str,
        log_x: bool,
        log_y: bool,
        labels: dict[str, str],
        title: str,
        summary: str,
    ) -> ToolResult:
        room()
        frame, x, y = prepare(
            frame_of(ref, store),
            kind=kind,
            x=x,
            y=y,
            color=color,
            group_by=group_by,
            agg=agg,
            sort=sort,
            top_n=top_n,
        )
        fig, drawn = figure(
            frame,
            kind=kind,
            x=x,
            y=y,
            color=color,
            labels={x: labels["x"], y: labels["y"], color: labels["color"]},
            nbins=nbins,
            orientation=orientation,
            barmode=barmode,
            log_x=log_x,
            log_y=log_y,
        )
        check_summary(summary, store[ref], drawn)
        fig.update_layout(title=title, template="none")
        path = save(fig, directory, kind)
        charts.append(str(path))
        result = store[ref]
        return _result(
            path, kind, title, summary, drawn, f"{ref}: {result['tool']} of {result['agent']}"
        )

    def make_chart(kind: str, ref: str, column: str, title: str, summary: str) -> ToolResult:
        room()
        if ref not in store:
            raise ValueError(
                f"No tool result {ref!r}: a chart only draws a result a specialist returned "
                f"({sorted(store) or 'none yet'})"
            )
        result = store[ref]
        points = chart_data(kind, result["tool"], result["data"], column)
        drawn = drawn_points(kind, points)
        check_summary(summary, result, drawn)
        path = save(draw(kind, points, title), directory, kind)
        charts.append(str(path))
        source = f"{ref}: {result['tool']} of {result['agent']}"
        return _result(path, kind, title, summary, drawn, source)

    text = {"type": "string"}
    return [
        Tool(
            name="list_results",
            description=(
                "The results the other agents returned for this question, by reference: agent, "
                "tool, rows and columns (number or text) of each table, and the make_chart "
                "templates that fit it. Call it first."
            ),
            input_schema={
                "type": "object",
                "properties": {},
                "required": [],
                "additionalProperties": False,
            },
            run=list_results,
        ),
        Tool(
            name="plot",
            description=(
                "Draw one table result (ref) with a Plotly Express function: bar, histogram, line, "
                "scatter or box. x: the categories or the horizontal axis; y: the numeric values "
                "(empty for a histogram, which counts the rows of a numeric x); color: a column "
                "splitting the series. group_by + agg (count, sum, mean, median) aggregate the "
                "rows first, by one column (it becomes x). sort (ascending, descending) by y, and "
                f"top_n (0: all) keeps the first rows. A box needs the values, or one row per group "
                f"with the columns {', '.join(STATS)} and y empty. More than {MAX_CATEGORIES} "
                "bars or boxes "
                "is refused: aggregate or keep a top_n. nbins: histogram bins (0: 20). "
                "orientation h puts the categories on the vertical axis. labels: axis and legend "
                "titles in French (empty: the column name). summary: one or two sentences, in "
                "French, on what the chart shows. Empty strings and 0 mean: not used. Returns the "
                "values drawn."
            ),
            input_schema={
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(KINDS)},
                    "ref": text,
                    "x": text,
                    "y": text,
                    "color": text,
                    "group_by": text,
                    "agg": {"type": "string", "enum": ["", *AGGREGATES]},
                    "sort": {"type": "string", "enum": ["", "ascending", "descending"]},
                    "top_n": {"type": "integer"},
                    "nbins": {"type": "integer"},
                    "orientation": {"type": "string", "enum": ["", "v", "h"]},
                    "barmode": {"type": "string", "enum": ["", "group", "stack", "overlay"]},
                    "log_x": {"type": "boolean"},
                    "log_y": {"type": "boolean"},
                    "labels": {
                        "type": "object",
                        "properties": {"x": text, "y": text, "color": text},
                        "required": ["x", "y", "color"],
                        "additionalProperties": False,
                    },
                    "title": text,
                    "summary": text,
                },
                "required": [
                    "kind",
                    "ref",
                    "x",
                    "y",
                    "color",
                    "group_by",
                    "agg",
                    "sort",
                    "top_n",
                    "nbins",
                    "orientation",
                    "barmode",
                    "log_x",
                    "log_y",
                    "labels",
                    "title",
                    "summary",
                ],
                "additionalProperties": False,
            },
            run=plot,
        ),
        Tool(
            name="make_chart",
            description=(
                "A business chart of one result (ref): pd_distribution (histogram of a numeric "
                "column of run_select rows, pd by default), gain_vs_uplift (simulate_campaign), "
                "top_reasons (explain_application, or global_drivers with an importance column), "
                "segment_comparison (one numeric column of segment_analysis or run_select rows, "
                "by group). `column` empty: the template's default. summary: as for plot. "
                "Returns the values drawn."
            ),
            input_schema={
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(TEMPLATES)},
                    "ref": text,
                    "column": text,
                    "title": text,
                    "summary": text,
                },
                "required": ["kind", "ref", "column", "title", "summary"],
                "additionalProperties": False,
            },
            run=make_chart,
        ),
    ]


def viz_prompt() -> Prompt:
    return load_prompt(AGENT)


def ask_viz_agent(
    question: str,
    store: dict[str, dict[str, Any]],
    charts: list[str],
    settings: Settings,
    config: ProjectConfig,
    user_name: str,
    engine: Engine | None = None,  # unused: this agent reads no database
    audit_engine: Engine | None = None,
    client: Any | None = None,
) -> Answer:
    """Draw what `question` asks from the results in `store`. The results are listed
    with the request: no model turn is spent asking for them."""
    directory = settings.resolve(settings.artifacts_dir) / "figures" / "agent"
    results = json.dumps(listing(store), ensure_ascii=False)
    return ask(
        f"{question}\n\nResults you can draw (list_results): {results}",
        agent=AGENT,
        prompt=viz_prompt(),
        tools=viz_tools(store, directory, charts),
        user_name=user_name,
        settings=settings,
        config=config,
        audit_engine=audit_engine,
        client=client,
        max_turns=MAX_TURNS,
    )
