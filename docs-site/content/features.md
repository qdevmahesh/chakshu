---
title: Features
description: What Chakshu records — sessions, search, cost, security, approvals, memory, skills, and the embedded dashboard.
---

# Features

Each group below is implemented in this repository. Follow the handbook link for the full guide.

<figure class="ck-screenshot">
  <video controls preload="metadata" poster="assets/screenshots/workspace.png">
    <source src="assets/chakshu-demo.mov" type="video/quicktime" />
    <source src="assets/chakshu-demo.mov" type="video/mp4" />
    Your browser does not support embedded QuickTime/MP4 video. <a href="assets/chakshu-demo.mov">Download the 45-second demo video</a>.
  </video>
  <figcaption><strong>45-second Chakshu walkthrough</strong> — Session cockpit, tool call tracing, memory analytics, and security auditing.</figcaption>
</figure>

## Observability

- **Session cockpit.** Timeline, prompt-derived titles, in-flight sessions, reliability scores from 0 to 100 (`clean`, `moderate`, `fragile`), parallel batches, and duration.
- **Execution trace and search.** Unwrapped commands, exit codes, duration, and SQLite FTS5 search (`chakshu search` or `Cmd+K` / `Ctrl+K` in the dashboard).
- **Tokens and cost.** `input_tokens` and `output_tokens` when the agent log includes them, plus per-model share, latency, and estimated cost.
- **Network attribution.** Connections from agent and child processes, provider labels, and upload spikes (`chakshu network`).

![Chakshu Workspace & Session Cockpit](assets/screenshots/workspace.png)

![Chakshu Global Tool Calls Table](assets/screenshots/tool_calls.png)

Guide: [Agents and telemetry](handbook/guides/AGENTS_AND_TELEMETRY.md).

## Security and approvals

- **Audit.** Destructive commands, credential exposure, remote script pipes such as `curl | bash`, path traversal, policy violations, and SHA-256 chained security events.
- **Guardrails.** Retry-loop and token-spike warnings in the dashboard and in `logs -f` / `tail`.
- **Approvals.** Permission requests, risk level, decision latency, and what ran afterward.
- **Snapshots and rollback.** `chakshu snapshot-hook`, `chakshu rollback`, and restore from the dashboard.
- **Supply chain.** `audit-mcp`, `audit-skills`, `plugins`, and `audit-plugins`.
- **Processes.** `chakshu ps` and `chakshu kill <pid> [terminate|kill|pause|resume]`.

![Chakshu Executive Security Posture & Audit](assets/screenshots/audits.png)

![Chakshu Human Approval & Intervention Analytics](assets/screenshots/approvals.png)

![Chakshu Installed Plugin Store](assets/screenshots/plugins.png)

Guides: [Security and incidents](handbook/guides/SECURITY_AND_INCIDENTS.md), [Approvals](handbook/guides/APPROVAL_TRACKING.md), [Supply chain](handbook/guides/SUPPLY_CHAIN.md).

## Memory and MCP

- Context-window saturation, a growth curve, bloat hotspots, and a catalog of instruction files such as `AGENTS.md`, `CLAUDE.md`, and `.cursorrules`.
- A decision and constraint ledger (`chakshu decisions`) with pin, verify, and dismiss.
- A local stdio MCP server, `chakshu mcp-memory`, with `search_decisions`, `get_file_context`, `search_sessions`, and `record_constraint`.

![Chakshu Memory & Neural Mind Map](assets/screenshots/memory.png)

Guide: [Memory analytics](handbook/guides/MEMORY_ANALYTICS.md).

## Skill intelligence

Content-addressed `SKILL.md` revisions, Benchmark Studio, deterministic scoring (`chakshu-eval-v1.0`), `chakshu eval --ci`, paired comparisons, and an optional LLM judge that stays off until you enable it.

![Chakshu Skill Intelligence & Benchmarking](assets/screenshots/skills.png)

Guides: [Skill intelligence](handbook/guides/SKILL_INTELLIGENCE_GUIDE.md) and the [architecture reference](handbook/reference/SKILL_INTELLIGENCE.md).

## Web dashboard

The Next.js UI is compiled to static files and served by `chakshu start` and `chakshu ui`. Routes are hashes, including `#/sessions/:id/:subtab`, `#/calls`, `#/memory`, `#/skills/:tab`, `#/approvals`, `#/audit`, and `#/plugins`. The UI has dark and light themes.

Guide: [Web dashboard](handbook/guides/WEB_DASHBOARD.md).

Command-level detail for every feature is in the [CLI reference](handbook/reference/CLI_REFERENCE.md).
