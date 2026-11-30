<p align="center">
  <img src="assets/chakshu.svg" alt="Chakshu Logo" width="128" height="128" />
</p>

<h1 align="center">Chakshu (चक्षु)</h1>

<p align="center">
  <em>Sanskrit for "eye": a guardian eye for your AI agents.</em>
</p>

Chakshu is a local-first observability and security monitoring tool for AI coding agents (**Codex**, **Claude Code**, **Gemini CLI / Antigravity**, etc.). It watches what your AI agents actually did: which tools they called, which skills they used, how long operations took, real token consumption & costs, and whether dangerous or sensitive commands were attempted.

It works with any agent that leaves a session log on disk, with zero configuration required per agent.

> **Status:** Local observability daemon, terminal monitor, security audit engine, policy engine, incident management, emergency agent process controls, REST API, and Next.js web dashboard.

---

## Why

Coding agents run dozens of tool calls and shell commands autonomously on your machine. Afterwards, it's hard to answer basic questions:
- *What did it just execute and what output did it produce?*
- *Did it touch sensitive files (`.env`, SSH keys) or execute dangerous operations (`rm -rf`, `git reset --hard`)?*
- *How many tokens were consumed and what was the estimated API cost?*
- *How much active tool execution latency did the session consume?*
- *Which sessions are currently active and in flight?*

Chakshu records and audits this in one secure, local place.

---

## Design Principles

- **Not a proxy.** Chakshu never sits between your agent and anything else. It only reads what the agent already writes to disk.
- **Agent-agnostic, zero config.** Each supported agent has a lightweight adapter that knows where its transcripts live and how to parse them.
- **Privacy-first & local only.** Everything stays in a local SQLite file (`~/.chakshu/chakshu.db`). Nothing is sent to any remote server.
- **Guardian security audit.** Actively analyzes tool invocations for security anomalies, sensitive file access, and destructive commands.
- **Real token consumption & cost tracking.** Tracks precise prompt and completion tokens parsed from agent APIs, with blended pricing models per agent.
- **Lightweight & single-binary.** Core backend is written in pure Go with zero CGO and zero external runtime dependencies. The web UI is compiled into production static assets and embedded directly into the Go binary.

---

## Features

- **Session Cockpit**: Inspect full session chronology, auto-generated titles from user prompts, active in-flight status indicators, and total duration.
- **Session Model-Wise Analysis**: Dedicated breakdown of all LLM models used within a session (call share %, prompt/completion tokens, duration, and subtotal cost per model).
- **Execution Trace**: Step-by-step accordion with duration badges, model tags, exit codes, unwrapped command previews, and one-click copy for payloads and terminal outputs.
- **Token & Cost Intelligence**: Measures real `input_tokens` and `output_tokens` directly from assistant API logs, displaying prompt vs completion breakdown, API-measured vs estimated badges, and model-specific API pricing.
- **Safety & Security Audit**: Real-time anomaly detection for destructive shell commands, credential leaks, remote script execution (`curl | bash`), and path traversal.
- **MCP & Skill Auditing**: Catalog local MCP server configurations and agent skills, including credential, package, integrity, and prompt injection findings.
- **Installed Plugin Store**: Passive multi-agent plugin discovery (Antigravity, Claude Code, Gemini CLI, Cursor), bundle capability inspection (Skills, Rules, MCP, Hooks), static audit for dangerous hooks, and interactive App-Store dashboard.
- **Policy & Incident Response**: Evaluate activity against security policies, track incidents, inspect agent processes, and use validated terminate/kill/pause/resume controls.
- **Scoped vs Global Metrics**: Toggle between single-session deep dive KPIs and global system rollups with the *"Reset to All Sessions"* control.
- **Client-Side Hash Routing**: Deep-link support (`#/sessions/:id/:subtab`, `#/calls`, `#/audit`) that survives page reloads on static file servers.
- **Theme Support**: Seamless Dark Mode and Light Mode with system preference detection and localStorage persistence.
- **Pause-on-Blur**: Automatically suspends polling when the browser tab is hidden to conserve CPU and battery.

---

## Install

Requires Go 1.22 or newer.

```bash
git clone <your-repo-url> chakshu
cd chakshu
go build -o chakshu ./cmd/chakshu
```

---

## Usage

### 1. Start the Background Watcher Daemon

```bash
./chakshu daemon
```

Scans agent transcripts continuously (polling once a second), records new tool calls, and remembers byte offsets transactionally so restarts pick up where they left off.

To stop the daemon cleanly from any terminal:
```bash
./chakshu stop
```

To clear recorded calls and reset file offsets:
```bash
./chakshu reset --yes
```

---

### 2. Inspect & Query Activity (CLI)

```bash
# Formatted tool calls with status, duration, unwrapped cmd & short session ID
./chakshu logs 20

# Live follow mode (streams events in real time, like tail -f)
./chakshu logs -f
./chakshu tail --session #ab12cd34

# Filter logs by status, agent, or short session ID
./chakshu logs --status fail
./chakshu logs --agent codex
./chakshu logs --session #ab12cd34
./chakshu logs --full                     # disable payload terminal truncation

# Grouped counts
./chakshu count                           # total calls grouped by tool (default)
./chakshu count --by session              # calls per session
./chakshu count --by agent                # calls per agent
./chakshu count --by kind                 # tools vs skills
```

---

### 3. Observability Analytics & Security Audit

```bash
# Session and agent performance overview (latency, failure rate, active time, tokens)
./chakshu stats
./chakshu stats --session #ab12cd34

# Security audit: inspect commands for destructive ops, .env/key leaks, reverse shells
./chakshu audit
./chakshu audit --level high

# Passive MCP Security: audit MCP manifests, unpinned packages & exposed credentials
./chakshu audit-mcp

# Skills Supply-Chain: verify SKILL.md SHA-256 hashes & prompt-injection directives
./chakshu audit-skills

# Installed Plugin Store: catalog installed agent plugins and bundle capabilities
./chakshu plugins

# Audit Plugins: verify plugin hooks, credentials, and cryptographic integrity
./chakshu audit-plugins

# List tracked incidents and discover running agent processes
./chakshu incidents
./chakshu ps

# Emergency process controls (PID must validate as an agent)
./chakshu kill <pid> [terminate|kill|pause|resume]
```

---

### 4. Historical Ingestion & Export

```bash
# Backfill and import past session files or folders directly
./chakshu import ~/.codex/sessions/
./chakshu import /path/to/transcript.jsonl --agent codex

# Export telemetry to structured JSON or CSV
./chakshu export --format json > telemetry.json
./chakshu export --format csv > telemetry.csv
```

---

### 5. Web Dashboard (UI)

Chakshu includes an embedded single-binary web dashboard served locally:

```bash
# Launch local web dashboard (http://127.0.0.1:8080)
./chakshu ui
./chakshu ui --port 9090
```

#### Developing the Next.js Frontend (`web/`):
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
| **Gemini CLI / Antigravity** | `~/.gemini/antigravity-cli/brain/**/*.jsonl` | Planner tool calls, step outputs, turn token attribution | Implemented |

---

## Project Layout

```
cmd/chakshu/          CLI entry point (daemon, stop, count, logs, tail, stats, audit, import, export, ui)
internal/
  ├── adapter/        per-agent transcript parsers (Codex, Claude Code, Gemini CLI)
  ├── audit/          security and safety risk detection and event chaining
  ├── incident/       incident lifecycle, agent process discovery, and kill switch
  ├── mcp/            local MCP configuration discovery and auditing
  ├── plugin/         installed agent plugin discovery and supply-chain auditing
  ├── policy/         security policy schema and evaluation engine
  ├── skill/          local agent skill catalog and security auditing
  ├── event/          ToolCall record definition
  ├── exporter/       structured JSON and CSV export logic
  ├── formatter/      unwrapping, home-collapsing, short IDs, aligned column formatter
  ├── importer/       retroactive log ingestion engine
  ├── pidfile/        pid file lifecycle and single-instance locks
  ├── stats/          telemetry metrics, failure rates, latency analytics, and cost calculations
  ├── store/          SQLite persistence with real token columns and offset checkpointing
  ├── ui/             embedded dashboard HTTP server and REST API
  └── watcher/        incremental transcript tailing
web/                  Next.js + TypeScript + Tailwind web dashboard
  ├── app/            pages, layout, and global CSS design system (dark/light themes)
  ├── components/     Header, MetricsBar, SessionList, SessionDetail, TraceList, CallsTable, AuditView, PluginStoreView, CallModal
  └── lib/            API client, TypeScript types, formatters, and client hash router
```

---

## Roadmap

- [x] Unwrapped command extraction & quote normalization
- [x] Collision-resolving UUIDv7 short session IDs (`#ab12cd34`)
- [x] Home directory path collapsing (`~`)
- [x] Terminal-width responsive formatting & `NO_COLOR` support
- [x] Real-time event streaming (`chakshu logs -f` / `chakshu tail`)
- [x] Security & safety audit engine (`chakshu audit`)
- [x] Telemetry analytics & failure metrics (`chakshu stats`)
- [x] Retroactive log importer (`chakshu import`)
- [x] JSON and CSV export (`chakshu export`)
- [x] Gemini CLI / Antigravity transcript adapter
- [x] Token consumption tracking & blended cost estimations
- [x] Auto-generated session titles from user prompts
- [x] Active session detection with 5-minute calibration
- [x] Next.js + React web dashboard with embedded static distribution (`chakshu ui`)
- [x] Client-side hash routing (`#/sessions/:id/:subtab`, `#/calls`, `#/audit`, `#/plugins`) & deep link sharing
- [x] Scoped vs Global KPI metrics switcher
- [x] Per-call model tracking & session-level model-wise telemetry analysis
- [x] Dark and Light theme toggle
- [x] Installed Plugin Store & Supply-Chain Discovery Catalog
- [ ] Snapshot files before agent edits
- [ ] `chakshu rollback <id>` (manual, user-triggered rollback)

---

## Documentation & Community

- [Architecture & Internals](ARCHITECTURE.md)
- [Agentic Development Standards](AGENTS.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Governance Model](GOVERNANCE.md)
- [Support & Troubleshooting](SUPPORT.md)
- [Changelog](CHANGELOG.md)
- [Roadmap](ROADMAP.md)

---

## License

MIT License. See [LICENSE](LICENSE) for details.

