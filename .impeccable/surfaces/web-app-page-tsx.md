---
version: 1
slug: "web-app-page-tsx"
primary_target: "web/app/page.tsx"
related_targets: ["web/app/login/page.tsx"]
---

# Surface brief: copilot workspace (web/)

Scope: the Next.js copilot web app: sign-in and the chat workspace. Mode: Operate.
Audience and job: credit analysts at a desk ask questions in French and check the evidence behind each answer before acting. Constraints: answers take tens of seconds; each question stands alone; agents recommend, a person decides; simulated effects are labelled.

## Direction contract

THESIS: Every figure in an answer carries a numbered note call that leads to the tool result it came from, as in a central bank statistical bulletin. Refuses the chat-bubble thread where evidence hides in a collapsed "details" drawer.

OWN-WORLD: Navy ink (#14284B) owns the left rail; answers sit on near-white paper (#FBFBF8), notes on a pale grey-green column (#F4F5F1). Teal (#2F7F86) marks note calls and data series, ochre (#B7791F) marks simulated or assumed values, red (#B42318) unsupported figures. Source Sans 3, tabular figures, thin table rules with a heavier rule under headers, uppercase small labels for structure, very few sizes.

STORY: The analyst asks, reads a direct answer, sees each figure tied to a numbered source note (agent, tool, source views, model version, SQL, table, chart), and knows what is uncertain and what remains their decision.

FIRST VIEWPORT: Navy rail 232px (product name, new question, this session's questions, examples, signed-in user and audit notice); centre column: the question as heading, answer prose with note calls on figures, tables with a source line, the figure-check line, composer pinned at the bottom; right column 420px "Sources et notes", one numbered note per tool call. Primary action: the composer's Send button.

FORM: Bulletin statistique, position 4 of 7 on my ordered list, seed:dda547bf92b0b8bc. Raises: fixed note furniture (character catalog), columns never move (split-flap), unsupported figure stays flagged until seen (boarding pass), hierarchy by weight and case (timetable), shared scale for charts in one answer (botanical folio). Signature interaction: hovering or focusing a note call highlights its note and the figure; clicking scrolls the note into view.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
