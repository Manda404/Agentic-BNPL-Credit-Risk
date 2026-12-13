"""Ask an agent a question: the Claude API with the agent's prompt and tools (sprint S10).

The tool loop is written here rather than left to an SDK helper, so that every
tool call goes through `run_tool` (audit log) and the whole exchange is one MLflow
trace: one span per model call (tokens, latency, cost) and per tool call, under a
root span that records the agent, the prompt version and the total cost.

Credentials: `ANTHROPIC_API_KEY` in .env, or `ant auth login` once.
"""

from __future__ import annotations

import math
import threading
import time
from collections import Counter
from collections.abc import Callable, Sequence
from contextlib import nullcontext
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

import anthropic
from sqlalchemy import Engine

from bnpl_credit_risk.agent.audit import AuditContext
from bnpl_credit_risk.agent.prompts import Prompt
from bnpl_credit_risk.agent.tools import Tool, run_tool
from bnpl_credit_risk.data_platform.db import create_db_engine
from bnpl_credit_risk.exceptions import ConfigError
from bnpl_credit_risk.settings import ProjectConfig, Settings
from bnpl_credit_risk.tracking.mlflow_tracker import MLflowTracker

# Haiku: enough for these agents, and ~40x cheaper than Opus. Haiku has no server-side refusal fallback.
MODEL = "claude-haiku-5-5"
EFFORT = "high"
MAX_TOKENS = 16000
MAX_TURNS = 10
# Dollars per million tokens: input, output, cache read, cache write.
PRICES = {
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
    "claude-opus-5-5": (4.00, 20.00, 0.20, 5.00),
}
USAGE_FIELDS = (
    "input_tokens",
    "output_tokens",
    "cache_read_input_tokens",
    "cache_creation_input_tokens",
)


@dataclass
class Answer:
    text: str
    stop_reason: str | None  # end_turn, or refusal when the model declined
    tool_calls: list[dict[str, Any]]
    usage: dict[str, int]
    cost_usd: float | None  # None when a model without a known price answered
    prompt_version: str
    trace_id: str | None
    # Monotonic clock in milliseconds (time.perf_counter): only differences mean anything.
    started_ms: float = 0.0
    ended_ms: float = 0.0
    model_calls: list[dict[str, Any]] = field(default_factory=list)  # turn, started_ms, ended_ms


def now_ms() -> float:
    return time.perf_counter() * 1000


class StoppedError(RuntimeError):
    """The question was abandoned (the analyst left) or ran past its deadline."""


@dataclass
class Run:
    """A question answered live: where its steps are sent as they start and end, and
    when to stop. Set in `RUN` by the caller; the specialists' own `ask` see it too."""

    on_event: Callable[[dict[str, Any]], None]
    cancel: threading.Event = field(default_factory=threading.Event)
    deadline_ms: float = math.inf
    origin_ms: float = field(default_factory=now_ms)

    def check(self) -> None:
        """Checked before every model and tool call: a call already made is not
        interrupted, but no new one is paid for."""
        if self.cancel.is_set():
            raise StoppedError("La question a été abandonnée.")
        if now_ms() > self.deadline_ms:
            raise StoppedError("Les agents ont dépassé le temps alloué à une question.")


RUN: ContextVar[Run | None] = ContextVar("bnpl_run", default=None)
STEP: ContextVar[str | None] = ContextVar("bnpl_step", default=None)  # the call being run


def ask(
    question: str,
    *,
    agent: str,
    prompt: Prompt,
    tools: Sequence[Tool],
    user_name: str,
    settings: Settings,
    config: ProjectConfig,
    audit_engine: Engine | None = None,
    client: Any | None = None,
    max_turns: int = MAX_TURNS,
    history: Sequence[tuple[str, str]] = (),
) -> Answer:
    """Let the agent answer `question`, calling its tools as often as it needs, in at
    most `max_turns` model calls. `history`: the earlier questions and answers of the
    conversation, oldest first, sent before the question."""
    key = settings.anthropic_api_key
    if client is None:
        client = anthropic.Anthropic(api_key=key.get_secret_value() if key else None)
        if not (client.api_key or client.auth_token or client.credentials):
            raise ConfigError(
                "No access to the Claude API: run `ant auth login`, or set ANTHROPIC_API_KEY in .env"
            )
    context = AuditContext(audit_engine or create_db_engine(), user_name, agent, question)
    mlflow = MLflowTracker(config).tracing()
    by_name = {tool.name: tool for tool in tools}
    messages: list[dict[str, Any]] = [
        *(
            {"role": role, "content": content}
            for asked, answered in history
            for role, content in (("user", asked), ("assistant", answered))
        ),
        {"role": "user", "content": question},
    ]
    usage: Counter[str] = Counter()
    cost: float | None = 0.0
    calls: list[dict[str, Any]] = []
    model_calls: list[dict[str, Any]] = []
    started = now_ms()
    live, parent = RUN.get(), STEP.get()
    count = 0  # step ids as the trace numbers them: s1, s2… or <parent>.1, <parent>.2…

    def begin(tool: str | None, turn: int) -> str:
        nonlocal count
        count += 1
        step = f"{parent}.{count}" if parent else f"s{count}"
        if live is not None:
            live.check()
            live.on_event(
                {
                    "event": "step_started",
                    "id": step,
                    "parent": parent,
                    "agent": agent,
                    "tool": tool,
                    "turn": turn,
                    "started_ms": round(now_ms() - live.origin_ms),
                }
            )
        return step

    def end(step: str, failed: bool = False) -> None:
        if live is not None:
            live.on_event(
                {
                    "event": "step_ended",
                    "id": step,
                    "ended_ms": round(now_ms() - live.origin_ms),
                    "status": "error" if failed else "ok",
                }
            )

    root = mlflow.start_span(name=agent, span_type="AGENT") if mlflow else nullcontext()
    with root as trace:
        for turn_number in range(1, max_turns + 1):
            step = begin(None, turn_number)
            asked = now_ms()
            response = _call_model(client, prompt, tools, messages, mlflow)
            answered = now_ms()
            end(step)
            turn = {field: getattr(response.usage, field) or 0 for field in USAGE_FIELDS}
            usage.update(turn)
            price = PRICES.get(response.model)
            turn_cost = None if price is None else _cost(price, turn)
            cost = None if cost is None or turn_cost is None else cost + turn_cost
            model_calls.append(
                {
                    "turn": turn_number,
                    "started_ms": asked,
                    "ended_ms": answered,
                    "cost_usd": turn_cost,
                }
            )
            # Appended unchanged: the model's thinking blocks must come back as they were.
            messages.append({"role": "assistant", "content": response.content})
            if response.stop_reason != "tool_use":
                break
            results = []
            for block in response.content:
                if block.type != "tool_use":
                    continue
                tool = by_name.get(block.name)
                step = begin(block.name, turn_number)
                run_started = now_ms()
                run = None
                if tool is None:
                    content, failed = f"Unknown tool {block.name}", True
                else:
                    current = STEP.set(step)  # a specialist's own steps go under this one
                    try:
                        content, failed, run = run_tool(tool, block.input, context, mlflow)
                    finally:
                        STEP.reset(current)
                end(step, failed)
                call = {
                    "tool": block.name,
                    "input": block.input,
                    "output": content,
                    "is_error": failed,
                    "turn": turn_number,
                    "started_ms": run_started,
                    "ended_ms": now_ms(),
                }
                if run is not None:
                    call["run"] = run
                calls.append(call)
                results.append(
                    {
                        "type": "tool_result",
                        "tool_use_id": block.id,
                        "content": content,
                        "is_error": failed,
                    }
                )
            messages.append({"role": "user", "content": results})
        else:
            raise RuntimeError(f"Agent {agent} did not answer within {max_turns} model calls")

        text = "".join(block.text for block in response.content if block.type == "text")
        if trace is not None:
            trace.set_inputs({"question": question, "user": user_name})
            trace.set_outputs(text)
            trace.set_attributes(
                {
                    "prompt": prompt.name,
                    "prompt_version": prompt.version,
                    "stop_reason": response.stop_reason,
                    "cost_usd": cost,
                    **usage,
                }
            )
    if mlflow:
        mlflow.flush_trace_async_logging()  # traces are written in the background
    return Answer(
        text=text,
        stop_reason=response.stop_reason,
        tool_calls=calls,
        usage=dict(usage),
        cost_usd=cost,
        prompt_version=prompt.version,
        trace_id=mlflow.get_last_active_trace_id() if mlflow else None,
        started_ms=started,
        ended_ms=now_ms(),
        model_calls=model_calls,
    )


def _call_model(
    client: Any,
    prompt: Prompt,
    tools: Sequence[Tool],
    messages: list[dict[str, Any]],
    mlflow: Any | None,
) -> Any:
    span = mlflow.start_span(name="claude", span_type="LLM") if mlflow else nullcontext()
    with span as live:
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            system=prompt.text,
            tools=[tool.definition() for tool in tools],
            messages=messages,
            output_config={"effort": EFFORT},
        )
        if live is not None:
            live.set_attributes(
                {
                    "model": response.model,
                    "stop_reason": response.stop_reason,
                    **{field: getattr(response.usage, field) or 0 for field in USAGE_FIELDS},
                }
            )
    return response


def _cost(price: tuple[float, float, float, float], usage: dict[str, int]) -> float:
    tokens = [usage[field] for field in USAGE_FIELDS]
    return sum(count * rate for count, rate in zip(tokens, price, strict=True)) / 1e6
