# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router, TypeScript) front-end in `web/`, chosen by the user to replace the Streamlit app. It talks only to a small Python backend (FastAPI) that runs the agents; secrets and database access stay in Python. Styling and component choices: delegated.

## Users

Credit analysts and credit managers of a BNPL (buy now, pay later) lender, at a desk, on wide screens, in long working sessions. They are not data scientists and do not write SQL. Mobile must work but is not the primary scene.

## Product Purpose

A credit copilot: an analyst asks in plain language about customers, applications, risk and relaunch campaigns, and a team of AI agents (SQL, explainability, decision, charts, under an orchestrator) answers from the operational database and the approved credit model. It turns "a probability" into "a figured decision" a person can check and act on.

## Positioning

Every figure is traceable. Each answer comes with the tool calls behind it: the SQL query, the source views, the model version, the tables and charts the agents drew, and an automatic check that every number in the answer comes from a tool result. The agents recommend and draft; a named person decides and approves.

## Operating Context

- Typical questions: a customer's profile from their email; whether an application is risky, with its probability and reasons (SHAP, counterfactual); the expected gain of relaunching a set of loans, with its uplift, cost and control group.
- Every question and tool call is logged in `audit_log` under the signed-in user's name.
- Campaigns are saved as drafts only; approval is a separate command run by a person (`make campaign-approve`).
- Answers take tens of seconds (several agents, several model calls); each question is answered on its own, without memory of the previous ones.

## Capabilities and Constraints

- Interface language: French. Agents answer in the language of the question.
- Sign-in by name and password (hashed in `.app_users`, added with `make app-user`); no roles yet.
- Agent results available per answer: answer text (markdown), tool calls (agent, tool, arguments, source, model version, SQL, table rows, chart image), figures without a source, cost.
- Customer data shown to the agents is masked (email initial and domain); full names never reach them.
- Effects of relaunches are simulated (uplift model), and must be presented as illustrations, not measures.

## Evidence on Hand

- Demo of the three reference scenarios: `make web-demo` writes it to `docs/agent/demo_web.md`.
- Model card with fairness audit: `docs/model_card.md`.
- Synthetic public dataset: no real customers, no testimonials, no customer logos. Do not fabricate any.

## Product Principles

1. Show the evidence, not only the answer: every figure leads back to the tool result that produced it.
2. A person decides: the interface never suggests that the agent approved, launched or contacted anything.
3. Say what is uncertain: simulated effects, missing control groups, disagreeing explanation methods are stated plainly.
4. Plain language for non-technical analysts; technical detail (SQL, arguments) is available but folded away.

## Accessibility & Inclusion

No specific standard required by the user; WCAG 2.2 AA as the working baseline for an internal professional tool.
