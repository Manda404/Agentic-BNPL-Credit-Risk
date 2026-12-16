"""Orchestrator: one question, the right specialists, one answer (sprint S13).

The orchestrator has one tool per specialist agent (SQL, explainability, decision,
visualisation, monitoring, compliance).
It writes the sub-questions, reads each specialist's answer **and the raw results
of its tools**, and writes the final answer from those results. Every specialist
call goes through `run_tool` like any tool: the orchestrator's call and the
specialist's own tool calls each leave a row in `audit_log`, and the specialist's
trace sits inside the orchestrator's in MLflow.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from typing import Any

from sqlalchemy import Engine

from bnpl_credit_risk.agent.compliance_agent import ask_compliance_agent
from bnpl_credit_risk.agent.decision_agent import ask_decision_agent
from bnpl_credit_risk.agent.explain_agent import ask_explain_agent
from bnpl_credit_risk.agent.llm import Answer, ask
from bnpl_credit_risk.agent.monitoring_agent import ask_monitoring_agent
from bnpl_credit_risk.agent.prompts import Prompt, load_prompt
from bnpl_credit_risk.agent.sql_agent import ask_sql_agent
from bnpl_credit_risk.agent.tools import Tool, ToolResult
from bnpl_credit_risk.agent.viz_agent import ask_viz_agent
from bnpl_credit_risk.data_platform.db import create_db_engine
from bnpl_credit_risk.settings import ProjectConfig, Settings

AGENT = "orchestrator"
SPECIALISTS: dict[str, str] = {
    "sql_agent": (
        "Exploration questions answered by querying the database views: counts, rates, "
        "lists, breakdowns by country, category, merchant, installments."
    ),
    "explain_agent": (
        "Why the model gave an application its score (reasons, counterfactual), so also the "
        "reasons to give for a refusal, and what drives the risk across the portfolio."
    ),
    "decision_agent": (
        "What to do: the action the rules give for an application (accept, counter-offer, "
        "reject, manual review) with its economics, the price of a preventive relaunch of "
        "granted loans (needs an uplift and a cost per contact), and saving a relaunch as a "
        "draft campaign for a person to approve. Before a campaign is sent only."
    ),
    "viz_agent": (
        "Charts, only when the analyst asks for a chart, a graph or a visual analysis: it "
        "draws the results the other agents already returned (Plotly), at most 3 charts. "
        "Call it after the agents that fetch the data; say what to show and which results "
        "(refs) to draw."
    ),
    "monitoring_agent": (
        "Whether it worked, after the fact: is the approved model still right on the loans "
        "whose outcome is known (ROC-AUC, calibration, loss, alerts, per monthly cohort), "
        "which features drifted, and the measured effect of an approved campaign against "
        "its control group."
    ),
    "compliance_agent": (
        "Fairness and traceability: acceptance and error rates of the model per group of "
        "applicants (age band, country, employment) and the gaps between them, and who "
        "consulted an application (the audit trail)."
    ),
}


def tool_outputs(answer: Answer) -> list[str]:
    """Raw outputs of the tools behind `answer`, down to the specialists' own tools: what
    every figure of the answer must come from. A specialist's answer text is not one."""
    outputs = []
    for call in answer.tool_calls:
        if call["tool"].startswith("ask_") and not call["is_error"]:
            outputs += [
                step["output"] for step in json.loads(call["output"])["data"]["tool_results"]
            ]
        else:
            outputs.append(call["output"])
    return outputs


def orchestrator_tools(
    settings: Settings,
    config: ProjectConfig,
    user_name: str,
    engine: Engine,
    writer: Engine,
    client: Any | None = None,
) -> list[Tool]:
    """One tool per specialist, each running it on the sub-question it is given. The
    visualisation agent draws the other specialists' tool results, by reference."""
    common: dict[str, Any] = {
        "user_name": user_name,
        "engine": engine,
        "audit_engine": writer,
        "client": client,
    }
    store: dict[str, dict[str, Any]] = {}  # what the visualisation agent may draw
    charts: list[str] = []  # drawn for this question
    runners: dict[str, Callable[[str], Answer]] = {
        "sql_agent": lambda q: ask_sql_agent(q, settings, config, **common),
        "explain_agent": lambda q: ask_explain_agent(q, settings, config, **common),
        "decision_agent": lambda q: ask_decision_agent(
            q, settings, config, writer=writer, **common
        ),
        "viz_agent": lambda q: ask_viz_agent(q, store, charts, settings, config, **common),
        "monitoring_agent": lambda q: ask_monitoring_agent(q, settings, config, **common),
        "compliance_agent": lambda q: ask_compliance_agent(
            q, settings, config, writer=writer, **common
        ),
    }

    def delegate(agent: str) -> Callable[..., ToolResult]:
        def run(question: str) -> ToolResult:
            answer = runners[agent](question)
            steps = []
            for call in answer.tool_calls:
                step = {
                    "tool": call["tool"],
                    "input": call["input"],
                    "output": call["output"],
                    "is_error": call["is_error"],
                }
                if not call["is_error"] and agent != "viz_agent":  # a chart is not drawn again
                    step["ref"] = ref = f"r{len(store) + 1}"
                    data = json.loads(call["output"])["data"]
                    store[ref] = {"agent": agent, "tool": call["tool"], "data": data}
                steps.append(step)
            data = {"answer": answer.text, "stop_reason": answer.stop_reason, "tool_results": steps}
            run = {
                "started_ms": answer.started_ms,
                "ended_ms": answer.ended_ms,
                "cost_usd": answer.cost_usd,
                "stop_reason": answer.stop_reason,
                "model_calls": answer.model_calls,
                "tool_calls": [
                    {k: call[k] for k in ("tool", "turn", "started_ms", "ended_ms", "is_error")}
                    for call in answer.tool_calls
                ],
            }
            return ToolResult(data=data, source=agent, run=run)

        return run

    return [
        Tool(
            name=f"ask_{agent}",
            description=f"{description} Give it one precise, self-contained question.",
            input_schema={
                "type": "object",
                "properties": {"question": {"type": "string"}},
                "required": ["question"],
                "additionalProperties": False,
            },
            run=delegate(agent),
        )
        for agent, description in SPECIALISTS.items()
    ]


def orchestrator_prompt() -> Prompt:
    text = "\n\n".join([load_prompt("risk_analyst").text, load_prompt(AGENT).text])
    return Prompt(AGENT, text)


def ask_orchestrator(
    question: str,
    settings: Settings,
    config: ProjectConfig,
    user_name: str,
    engine: Engine | None = None,
    writer: Engine | None = None,
    client: Any | None = None,
    history: Sequence[tuple[str, str]] = (),
) -> Answer:
    """Answer a full question, calling the specialists it needs; `history` is the
    conversation so far (question, answer), oldest first."""
    writer = writer or create_db_engine()
    return ask(
        question,
        agent=AGENT,
        prompt=orchestrator_prompt(),
        tools=orchestrator_tools(
            settings,
            config,
            user_name,
            engine or create_db_engine(readonly=True),
            writer,
            client,
        ),
        user_name=user_name,
        settings=settings,
        config=config,
        audit_engine=writer,
        client=client,
        history=history,
    )
