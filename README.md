<p align="center">
  <img src="assets/chakshu.svg" alt="Chakshu Logo" width="128" height="128" />
</p>

<h1 align="center">Chakshu (चक्षु)</h1>

<p align="center">
  <em>Sanskrit for "eye": a guardian eye for your AI agents.</em>
</p>

<p align="center">
  <a href="https://github.com/qdevmahesh/chakshu/actions/workflows/ci.yml"><img src="https://github.com/qdevmahesh/chakshu/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://qdevmahesh.github.io/chakshu/"><img src="https://img.shields.io/badge/Docs-GitHub_Pages-0ea5e9.svg" alt="Documentation" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="go.mod"><img src="https://img.shields.io/badge/Go-1.27-00ADD8.svg?logo=go" alt="Go Version" /></a>
  <a href="https://github.com/qdevmahesh/homebrew-tap"><img src="https://img.shields.io/badge/Homebrew-qdevmahesh%2Ftap-FBB040.svg?logo=homebrew&logoColor=white" alt="Homebrew Tap" /></a>
  <a href="https://m8ven.ai/mcp/qdevmahesh/chakshu?s=readme"><img src="https://m8ven.ai/badge/mcp/qdevmahesh/chakshu" alt="M8ven Score" /></a>
</p>

Chakshu is a local-first, single-binary AI agent observability, tool-call tracing, and security monitoring platform for AI coding agents (**Codex**, **Claude Code**, **Gemini CLI / Antigravity**, **Cursor IDE**). It passively watches what your AI agents actually do—every tool call, skill invocation, MCP server call, shell command, token/cost breakdown, network connection, memory footprint, and security risk—without sitting in the middle as a proxy.

> **Zero config per agent. Zero CGO. 100% local SQLite (`~/.chakshu/chakshu.db`).**

<p align="center">
  <img src="assets/chakshu.gif" alt="Chakshu — Guardian Eye for AI Agents" width="100%" />
</p>

---

## Quick Start

**Homebrew (macOS & Linux):**

```bash
brew install qdevmahesh/tap/chakshu

# Run in foreground
chakshu start

# Or manage as a background service (starts at login, dashboard at http://127.0.0.1:7777)
brew services start chakshu
brew services info chakshu
brew services stop chakshu
brew services restart chakshu

# Upgrade to latest release
brew upgrade qdevmahesh/tap/chakshu
```

**Or build from source:**

```bash
git clone https://github.com/qdevmahesh/chakshu.git
cd chakshu
go build -o chakshu ./cmd/chakshu

# Start transcript watchers, network monitoring, and the web dashboard in one command
./chakshu start
```

Open **`http://127.0.0.1:7777`** in your browser. Press `Ctrl+C` or run `./chakshu stop` from another terminal to stop cleanly.

---

## Dashboard Preview

<p align="center">
  <img src="assets/screenshots/workspace.png" alt="Chakshu Workspace & Session Cockpit" width="100%" />
</p>
<p align="center">
  <em><strong>Workspace &amp; Session Cockpit</strong> — Chronological session timeline, execution trace, token/cost breakdown, and live context saturation rail.</em>
</p>

<details>
<summary><strong>Explore all 7 dashboard views</strong> (Tool Calls, Memory Mind Map, Skill Intelligence, Approvals, Security Audit, Plugin Store)</summary>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/guides/TOOL_CALLS.md"><img src="assets/screenshots/tool_calls.png" alt="Global Tool Calls Table" /></a>
      <br />
      <strong><a href="docs/guides/TOOL_CALLS.md">Tool Calls</a></strong> — Filterable cross-agent execution log with risk flags and latency.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/MEMORY_ANALYTICS.md"><img src="assets/screenshots/memory.png" alt="Memory Neural Mind Map" /></a>
      <br />
      <strong><a href="docs/guides/MEMORY_ANALYTICS.md">Memory &amp; Neural Mind Map</a></strong> — Event replay, decision ledger, and dead-end tracking.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/guides/SKILL_INTELLIGENCE_GUIDE.md"><img src="assets/screenshots/skills.png" alt="Skill Intelligence & Benchmarking" /></a>
      <br />
      <strong><a href="docs/guides/SKILL_INTELLIGENCE_GUIDE.md">Skill Intelligence</a></strong> — Content-addressed revisions, benchmarks, and deterministic scoring.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/APPROVAL_TRACKING.md"><img src="assets/screenshots/approvals.png" alt="Human Approval & Intervention Analytics" /></a>
      <br />
      <strong><a href="docs/guides/APPROVAL_TRACKING.md">Human Approvals</a></strong> — Permission request rates, latency, and risk posture.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/guides/SECURITY_AND_INCIDENTS.md"><img src="assets/screenshots/audits.png" alt="Executive Security Posture & Audit" /></a>
      <br />
      <strong><a href="docs/guides/SECURITY_AND_INCIDENTS.md">Security Audit</a></strong> — Threat incidents, secret redaction, MCP &amp; skill audits, and PIDs.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/SUPPLY_CHAIN.md"><img src="assets/screenshots/plugins.png" alt="Installed Plugin Store" /></a>
      <br />
      <strong><a href="docs/guides/SUPPLY_CHAIN.md">Plugin Store</a></strong> — Local registry of installed agent plugins, bundled skills, MCPs, and hooks.
    </td>
  </tr>
</table>

</details>

---

## Why Chakshu?

Autonomous coding agents execute dozens of tool calls and shell commands on your machine. Afterwards, it's hard to answer basic questions:

- *What did the agent just execute, and what output did it produce?*
- *Did it touch sensitive files (`.env`, SSH keys), run destructive commands (`rm -rf`, `git reset --hard`), or leak credentials?*
- *How many tokens and dollars did each model consume?*
- *Is an agent stuck in a retry loop, burning context, or spiking outbound network traffic?*
- *When did it ask for human approval, and what happened next?*

Chakshu records, correlates, and audits all of this in one local place.

---

## Design Principles

- **Not a proxy.** Chakshu never intercepts or proxies agent traffic—it only reads transcripts and OS process/socket state locally.
- **Agent-agnostic, zero config.** Lightweight adapters auto-discover logs for Codex, Claude Code, Gemini CLI / Antigravity, and Cursor IDE.
- **Privacy-first & local only.** Everything is stored in `~/.chakshu/chakshu.db`; nothing leaves your machine unless you explicitly enable and consent to optional external LLM-as-a-Judge evaluation.
- **Single-binary simplicity.** Pure Go backend (zero CGO via `modernc.org/sqlite`) with the Next.js web UI embedded directly inside the binary.

---

## Features

### Observability & Telemetry
- **Session Cockpit**: Chronological session timeline, auto-generated prompt titles, active in-flight indicators, session reliability scores (`0–100` `clean | moderate | fragile`), parallel batch grouping, and duration tracking.
- **Execution Trace & FTS5 Search**: Step-by-step accordion with unwrapped commands, exit codes, duration badges, and instant full-text search via `chakshu search` or `Cmd+K` / `Ctrl+K`.
- **Model-Wise Token & Cost Intelligence**: Parses exact `input_tokens` and `output_tokens` from API logs with per-model call share, latency, and estimated API cost.
- **Agent-Only Network Attribution**: Passive inspection of AI agent and child/MCP process connections, endpoint provider classification, and upload-spike detection (`chakshu network`).

### Security, Guardrails & Approvals
- **Safety & Security Audit**: Real-time detection of destructive commands, credential leaks, remote script execution (`curl | bash`), path traversal, policy violations, and SHA-256 hash-chained `security_events`.
- **Runaway Loop & Token Burn Guardrails**: Sliding-window retry-loop and token-spike detector with live UI alert banners and CLI `logs -f` / `tail` warnings.
- **Human Approval & Intervention Tracking**: Passive correlation of permission requests, risk classification, human decision latency, and post-decision outcomes ([Approval Tracking Docs](docs/guides/APPROVAL_TRACKING.md)).
- **Pre-Execution Snapshots & Rollback**: Content-addressed pre-edit backups (`chakshu snapshot-hook`), CLI `chakshu rollback`, and one-click UI file restoration.
- **Supply-Chain Auditing**: Audits local MCP manifests (`audit-mcp`), skill packages & prompt-injection vectors (`audit-skills`), and installed multi-agent plugins (`plugins`, `audit-plugins`).
- **Process Discovery & Kill Switch**: Inspect running agent processes (`chakshu ps`) and safely intervene (`chakshu kill <pid> [terminate|kill|pause|resume]`).

### Agent Memory & MCP
- **3-Tier Memory Analytics**: Context window saturation gauge, remaining turns forecast, turn-by-turn growth curve, bloat hotspots, persistent memory bank cataloging (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`), prompt token tax, and OS process RSS RAM.
- **Decision & Constraint Ledger**: Extracts decisions, constraints, workarounds, and dead ends (`chakshu decisions`, Pin/Verify/Dismiss).
- **Local MCP Memory Server**: Zero-dependency stdio JSON-RPC 2.0 server (`chakshu mcp-memory`) exposing `search_decisions`, `get_file_context`, `search_sessions`, and `record_constraint` to Claude Code, Cursor, Codex, and Gemini.

### Skill Intelligence & Benchmarks
- **Skill Revision & Evaluation**: Content-addressed `SKILL.md` tracking, Benchmark Studio with YAML/JSON import/export, 1-click deterministic session scoring (`chakshu-eval-v1.0`), headless CI regression gate (`chakshu eval --ci`), paired comparisons, and optional consent-gated LLM-as-a-Judge ([Skill Intelligence Docs](docs/reference/SKILL_INTELLIGENCE.md)).

### Web Dashboard
- **Embedded Next.js UI**: Client-side hash routing (`#/sessions/:id/:subtab`, `#/calls`, `#/memory`, `#/skills/:tab`, `#/approvals`, `#/audit`, `#/plugins`), Dark/Light themes, scoped vs. global KPI toggle, and pause-on-blur polling conservation.

---

## Usage

### 1. Start & Lifecycle

```bash
# Recommended: start watchers, network monitor, and UI together (http://127.0.0.1:7777)
./chakshu start
./chakshu start --port 9090          # custom UI port
./chakshu start --no-network         # disable passive network polling

# Or run components individually
./chakshu daemon [--network]         # headless transcript watcher (1s poll)
./chakshu ui [--host 127.0.0.1] [--port 7777]

# Stop cleanly from any terminal
./chakshu stop

# Clear recorded calls and reset offsets (--from-now skips historical logs)
./chakshu reset --yes
```

### 2. Inspect & Query Activity (CLI)

```bash
./chakshu logs 20                              # recent 20 tool calls
./chakshu logs -f                              # live follow mode (like tail -f)
./chakshu logs --status fail --agent codex     # filter by status/agent
./chakshu logs --session #ab12cd34 --full      # full payload without truncation
./chakshu tail --session #ab12cd34             # tail a specific session

./chakshu search "npm test" --agent claude-code
./chakshu count --by session                   # group by tool|session|agent|kind
```

### 3. Analytics, Memory, Security & Controls

```bash
# Telemetry & Memory
./chakshu stats [--session #ab12cd34]
./chakshu memory [--session #ab12cd34]
./chakshu decisions [--type constraint --pin <memory-id>]
./chakshu mcp-memory                           # stdio MCP server for agents

# Skill Evaluation & Rollback
./chakshu eval --ci --min-score 70
./chakshu rollback --list
./chakshu rollback <call-id>

# Approvals, Security & Supply Chain
./chakshu approvals [--session #ab12cd34 --risk HIGH]
./chakshu audit [--level high]
./chakshu audit-mcp
./chakshu audit-skills
./chakshu plugins
./chakshu audit-plugins

# Incidents, Network & Processes
./chakshu incidents
./chakshu network --live --spikes
./chakshu ps
./chakshu kill <pid> [terminate|kill|pause|resume]
```

### 4. Historical Ingestion & Export

```bash
./chakshu import ~/.codex/sessions/
./chakshu import /path/to/transcript.jsonl --agent codex

./chakshu export --format json > telemetry.json
./chakshu export --format csv > telemetry.csv
```

### 5. Developing the Next.js Frontend (`web/`)

```bash
cd web
npm install
npm run dev        # hot-reloading dev server on http://localhost:3000
npm run build      # compiles static export to web/out and copies to internal/ui/dist
```

---

## Supported Agents

| Agent | Source Read | Capabilities | Status |
| :--- | :--- | :--- | :--- |
| **Codex** | `~/.codex/sessions/**/rollout-*.jsonl` | Tool calls, skill reads, user prompts, agent chat | Implemented |
| **Claude Code** | `~/.claude/projects/*/*.jsonl` | Assistant tool blocks, token usage (`input_tokens`, `output_tokens`), chat turns | Implemented |
| **Gemini CLI / Antigravity** | `~/.gemini/antigravity-cli/brain/**/*.jsonl`, `~/.gemini/sessions/**/*.jsonl` | Planner tool calls, step outputs, turn token attribution | Implemented |
| **Cursor IDE** | `~/.cursor/{projects,chats,sessions}/**/*.jsonl` | Agent/composer tool calls, subagent transcripts, token usage | Implemented |

---

## Project Layout

```
cmd/chakshu/          CLI entry point & eval CI gate (main.go, eval_ci.go)
internal/
  ├── adapter/        per-agent transcript parsers (Codex, Claude Code, Gemini CLI, Cursor)
  ├── approval/       passive approval extraction, correlation engine, risk classification & analytics
  ├── audit/          security and safety risk detection and SHA-256 event chaining
  ├── evaluation/     skill intelligence, benchmarks, deterministic rules, scoring, comparisons & judge
  ├── event/          ToolCall, SecurityEvent, and ApprovalEvent record definitions
  ├── exporter/       structured JSON and CSV export logic
  ├── formatter/      unwrapping, home-collapsing, short IDs, aligned column formatter
  ├── importer/       retroactive log ingestion engine
  ├── incident/       incident lifecycle, agent process discovery, and kill switch
  ├── mcp/            local MCP configuration discovery, SHA-256 pinning, and auditing
  ├── mcpserver/      stdio JSON-RPC 2.0 MCP memory server (chakshu mcp-memory)
  ├── memory/         3-tier memory engine, context analytics, decision ledger & conflict reconciliation
  ├── network/        agent-only OS socket attribution, provider classification & spike detection
  ├── pidfile/        pid file lifecycle and single-instance locks
  ├── plugin/         installed agent plugin discovery and supply-chain auditing
  ├── policy/         security policy schema and runtime evaluation engine
  ├── skill/          local agent skill catalog and security auditing
  ├── snapshot/       content-addressed pre-execution file snapshots and rollback
  ├── stats/          telemetry metrics, reliability scoring, latency analytics, and cost calculations
  ├── store/          SQLite persistence (FTS5, real token columns, snapshots, decisions, offset checkpointing)
  ├── ui/             embedded dashboard HTTP server and REST API
  └── watcher/        incremental transcript tailing & runaway-loop/token-burn guardrails
web/                  Next.js + TypeScript + Tailwind web dashboard
  ├── app/            pages, layout, and global CSS design system (dark/light themes)
  ├── components/     Header, MetricsBar, SessionList, SessionDetail, TraceList, CallsTable, GlobalMemoryView, MemoryDetailView, ApprovalsAnalyticsView, SessionApprovalsView, AuditView, PluginStoreView, GlobalSearchModal, CallModal, skills/
  └── lib/            API client, TypeScript types, formatters, and client hash router
```

---

## Documentation & Community

- [Documentation website](https://qdevmahesh.github.io/chakshu/) — getting-started guide published with GitHub Pages ([how to publish](docs-site/content/publishing.md))
- [Documentation Index](docs/README.md)
- [Tool Calls & Execution Trace](docs/guides/TOOL_CALLS.md)
- [CLI Reference](docs/reference/CLI_REFERENCE.md)
- [Web Dashboard Guide](docs/guides/WEB_DASHBOARD.md)
- [Security Audit, Policy & Incident Response](docs/guides/SECURITY_AND_INCIDENTS.md)
- [Agent Memory & Context Analytics](docs/guides/MEMORY_ANALYTICS.md)
- [Supply-Chain Auditing (MCP, Skills & Plugins)](docs/guides/SUPPLY_CHAIN.md)
- [Agent Adapters, Telemetry, Import & Export](docs/guides/AGENTS_AND_TELEMETRY.md)
- [Skill Intelligence & Benchmarking Guide](docs/guides/SKILL_INTELLIGENCE_GUIDE.md)
- [Skill Intelligence Architecture](docs/reference/SKILL_INTELLIGENCE.md)
- [Human Approval & Intervention Tracking](docs/guides/APPROVAL_TRACKING.md)
- [Architecture & Internals](ARCHITECTURE.md)
- [Agentic Development Standards](AGENTS.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Disclaimer](DISCLAIMER.md)
- [Third-Party Notices](THIRD_PARTY_NOTICES.md)
- [Governance Model](GOVERNANCE.md)
- [Support & Troubleshooting](SUPPORT.md)
- [Changelog](CHANGELOG.md)
- [Roadmap](ROADMAP.md)

---

## Contributors

Contributions of all kinds—code, agent adapters, documentation, bug reports, and security audits—are welcome!

<a href="https://github.com/qdevmahesh/chakshu/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=qdevmahesh/chakshu&v=2" alt="Chakshu Contributors" />
</a>

- Read the [Contributing Guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) before opening a PR.
- Browse the [Contributors Documentation](https://qdevmahesh.github.io/chakshu/contributors/) or open an [Issue](https://github.com/qdevmahesh/chakshu/issues/new/choose).

---

## License

MIT License. See [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [DISCLAIMER.md](DISCLAIMER.md) (including trademark and external LLM-as-a-Judge notices) for details.
