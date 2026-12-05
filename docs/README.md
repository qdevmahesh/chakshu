# Chakshu Documentation

Welcome to the Chakshu feature, architecture, and reference documentation.

The beginner-friendly getting-started site is published with GitHub Pages at [qdevmahesh.github.io/chakshu](https://qdevmahesh.github.io/chakshu/). Publishing steps live in [docs-site/content/publishing.md](../docs-site/content/publishing.md). The pages below remain the source of truth; the site copies them at build time.

## Guides (`docs/guides/`)
- **[Tool Calls & Execution Trace](guides/TOOL_CALLS.md)** — Normalized `ToolCall` schema, command unwrapping, status resolution, short session IDs, and inspecting traces in CLI & UI.
- **[Web Dashboard Guide](guides/WEB_DASHBOARD.md)** — Guide to the embedded Next.js UI (`chakshu ui`), hash routes, session cockpit subtabs, UX controls, and local REST API.
- **[Security Audit, Policy & Incident Response](guides/SECURITY_AND_INCIDENTS.md)** — Real-time anomaly detection, runtime policy evaluation, cryptographic audit chaining, runaway-loop guardrails, pre-execution snapshots & rollback, incident management, `ps`, and `kill` emergency controls.
- **[Human Approval & Intervention Tracking](guides/APPROVAL_TRACKING.md)** — Passive permission prompt tracking, lifecycle correlation, independent risk classification, and cross-session approval analytics.
- **[Supply-Chain Auditing (MCP, Skills & Plugins)](guides/SUPPLY_CHAIN.md)** — Discovery, SHA-256 fingerprinting, MCP config pinning, and static security auditing for MCP servers, local skills, and installed plugins.
- **[Agent Memory & Context Analytics](guides/MEMORY_ANALYTICS.md)** — 3-tier memory observability, Decision & Constraint Ledger (`chakshu decisions`), local MCP memory server (`chakshu mcp-memory`), and Global Memory (`#/memory`).
- **[Skill Intelligence & Benchmarking Guide](guides/SKILL_INTELLIGENCE_GUIDE.md)** — User guide for the 7 Skill Intelligence tabs, built-in benchmark templates, custom profiles/rules, comparisons, headless CI gate (`chakshu eval --ci`), and opt-in LLM-as-a-Judge.
- **[Agent Adapters, Telemetry, Import & Export](guides/AGENTS_AND_TELEMETRY.md)** — Supported agents (`Codex`, `Claude Code`, `Gemini CLI / Antigravity`, `Cursor IDE`), incremental watcher checkpointing, token/cost telemetry, session reliability scoring, and JSON/CSV import & export.

## Reference (`docs/reference/`)
- **[CLI Reference](reference/CLI_REFERENCE.md)** — Complete reference for all `chakshu` commands, flags, environment variables, and terminal formatting.
- **[Skill Intelligence Architecture](reference/SKILL_INTELLIGENCE.md)** — Domain package structure, `chakshu-eval-v1.0` scoring math, SQLite entities, and REST API specification.

## Project & Governance
- **[Architecture Specification](../ARCHITECTURE.md)** — High-level system architecture and component diagram.
- **[Contributing Guide](../CONTRIBUTING.md)** — Development setup, coding standards, and pull request workflow.
- **[Security Policy](../SECURITY.md)** — Vulnerability reporting, security model, and threat model.
- **[Disclaimer](../DISCLAIMER.md)** — Execution scope, permission model, and warranty disclaimer.
- **[Third-Party Notices](../THIRD_PARTY_NOTICES.md)** — Open-source dependency attributions.
- **[Product & Strategy Docs](product/REPOSITORY_AUDIT.md)** — Internal product roadmap, competitive analysis, metrics, and repository audit notes.
