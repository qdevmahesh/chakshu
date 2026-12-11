<p align="center">
  <img src="assets/chakshu.svg" alt="Chakshu Logo" width="128" height="128" />
</p>

<h1 align="center">Chakshu (चक्षु) — AI Agent Observability</h1>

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

Chakshu is a local-first, single-binary observability, tracing, and security monitoring platform for AI coding agents (**Claude Code**, **Codex**, **Gemini CLI / Antigravity**, **Cursor IDE & CLI**, **GitHub Copilot CLI**, **Kiro CLI**, **Mistral Vibe**, **Auggie**, **GitLab Duo**, **Warp**, **OpenCode**, **Aider**, **Goose**, **Cline**, **Kilo Code**, **OpenHands**, **Pi**, **Crush**, **Continue**, and **Herdr**). It passively reads local agent transcripts and OS process state to trace tool calls, MCP servers, token costs, memory usage, network activity, human approvals, and security risks—without acting as a proxy.

> **Zero config per agent. Zero CGO. 100% local SQLite (`~/.chakshu/chakshu.db`).**

---

## Features

- **Session & Execution Tracing**: Chronological session timelines, reliability scoring, unwrapped shell commands, exit codes, latency, and instant full-text search (`Cmd+K` / `Ctrl+K` or `chakshu search`).
- **Token & Cost Intelligence**: Per-model `input_tokens` and `output_tokens` breakdown, call share, latency, and estimated API cost.
- **Security & Guardrails**: Real-time detection of destructive commands, credential leaks, remote script execution, and path traversal, plus runaway-loop and token-burn alerts.
- **Snapshots & Emergency Controls**: Content-addressed pre-edit file backups with one-click or CLI rollback (`chakshu rollback`), running agent process discovery (`chakshu ps`), and process controls (`chakshu kill`).
- **Human Approval Tracking**: Passive correlation of permission requests, risk classification, decision latency, and post-decision outcomes.
- **Supply-Chain Auditing**: Audits local MCP server manifests (`audit-mcp`), skill packages for prompt injection (`audit-skills`), and installed plugins (`plugins`, `audit-plugins`).
- **Agent-Only Network Attribution**: Passive inspection of agent and MCP child-process connections, endpoint classification, and upload-spike detection (`chakshu network`).
- **Agent Memory & MCP**: Context window saturation analytics, bloat hotspot detection, a Decision & Constraint Ledger (`chakshu decisions`), and a local stdio MCP memory server (`chakshu mcp-memory`).
- **Skill Intelligence & Benchmarks**: Skill revision tracking, benchmark studio, deterministic session evaluation, and headless CI regression gates (`chakshu eval --ci`).

---

## Demo (45s)

<p align="center">
  <a href="assets/chakshu-demo.mov">
    <img src="assets/chakshu-demo.gif" alt="Chakshu 45-second Demo" width="100%" />
  </a>
</p>
<p align="center">
  <em><strong>Chakshu in 45 seconds</strong> — Live agent tracing, token &amp; cost telemetry, security audits, and the embedded web dashboard (<a href="assets/chakshu-demo.mov">full-resolution <code>.mov</code></a>).</em>
</p>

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
      <a href="docs/guides/TOOL_CALLS.md"><img src="assets/screenshots/tool_calls.png" alt="Chakshu Global Tool Calls Table" /></a>
      <br />
      <strong><a href="docs/guides/TOOL_CALLS.md">Tool Calls</a></strong> — Filterable cross-agent execution log with risk flags and latency.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/MEMORY_ANALYTICS.md"><img src="assets/screenshots/memory.png" alt="Chakshu Memory Neural Mind Map" /></a>
      <br />
      <strong><a href="docs/guides/MEMORY_ANALYTICS.md">Memory &amp; Neural Mind Map</a></strong> — Event replay, decision ledger, and dead-end tracking.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/guides/SKILL_INTELLIGENCE_GUIDE.md"><img src="assets/screenshots/skills.png" alt="Chakshu Skill Intelligence & Benchmarking" /></a>
      <br />
      <strong><a href="docs/guides/SKILL_INTELLIGENCE_GUIDE.md">Skill Intelligence</a></strong> — Content-addressed revisions, benchmarks, and deterministic scoring.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/APPROVAL_TRACKING.md"><img src="assets/screenshots/approvals.png" alt="Chakshu Human Approval & Intervention Analytics" /></a>
      <br />
      <strong><a href="docs/guides/APPROVAL_TRACKING.md">Human Approvals</a></strong> — Permission request rates, latency, and risk posture.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/guides/SECURITY_AND_INCIDENTS.md"><img src="assets/screenshots/audits.png" alt="Chakshu Executive Security Posture & Audit" /></a>
      <br />
      <strong><a href="docs/guides/SECURITY_AND_INCIDENTS.md">Security Audit</a></strong> — Threat incidents, secret redaction, MCP &amp; skill audits, and PIDs.
    </td>
    <td width="50%" align="center">
      <a href="docs/guides/SUPPLY_CHAIN.md"><img src="assets/screenshots/plugins.png" alt="Chakshu Installed Plugin Store" /></a>
      <br />
      <strong><a href="docs/guides/SUPPLY_CHAIN.md">Plugin Store</a></strong> — Local registry of installed agent plugins, bundled skills, MCPs, and hooks.
    </td>
  </tr>
</table>

</details>

---

## Quick Start & Installation

### Homebrew (macOS & Linux)

```bash
brew install qdevmahesh/tap/chakshu

# Run in foreground
chakshu start

# Or run as a background service (starts at login)
brew services start chakshu
```

### Build from Source

Requires Go 1.27+.

```bash
git clone https://github.com/qdevmahesh/chakshu.git
cd chakshu
go build -o chakshu ./cmd/chakshu

./chakshu start
```

Open **`http://127.0.0.1:7777`** in your browser. Press `Ctrl+C` or run `chakshu stop` from another terminal to stop cleanly.

---

## CLI Usage

```bash
# Start watchers, network monitor, and web dashboard
chakshu start [--port 9090] [--no-network]
chakshu stop

# Query & follow tool calls
chakshu logs 20
chakshu logs -f
chakshu search "npm test" --agent claude-code

# Telemetry, memory & evaluations
chakshu stats [--session #ab12cd34]
chakshu memory [--session #ab12cd34]
chakshu decisions
chakshu eval --ci --min-score 70

# Security, supply chain & process controls
chakshu audit [--level high]
chakshu approvals
chakshu audit-mcp
chakshu audit-skills
chakshu audit-plugins
chakshu network --live --spikes
chakshu ps
chakshu kill <pid> [terminate|kill|pause|resume]
chakshu rollback <call-id>

# Import & export
chakshu import ~/.codex/sessions/ [--show]
chakshu session #ab12cd34 [--full]
chakshu export --format json > telemetry.json
```

See the [CLI Reference](docs/reference/CLI_REFERENCE.md) for all commands and flags.

---

## Supported AI Coding Agents

| Agent | Transcript Source | Capabilities | Status |
| :--- | :--- | :--- | :--- |
| **Codex** | `~/.codex/sessions/**/rollout-*.jsonl` | Tool calls, skill reads, user prompts, agent chat | Supported |
| **Claude Code** | `~/.claude/projects/*/*.jsonl` | Assistant tool blocks, token usage, chat turns | Supported |
| **Gemini CLI / Antigravity** | `~/.gemini/antigravity-cli/brain/**/*.jsonl`, `~/.gemini/sessions/**/*.jsonl` | Planner tool calls, step outputs, turn token attribution | Supported |
| **Cursor IDE & CLI** | `~/.cursor/projects/**/*.jsonl`, `~/.cursor/chats/*/*/store.db`, `$XDG_CONFIG_HOME/cursor/chats/*/*/store.db` | Agent/composer tool calls, SQLite/protobuf `store.db` sessions, subagent transcripts, token usage | Supported |
| **GitHub Copilot CLI** | `~/.copilot/session-state/**/events.jsonl` | User/assistant messages, tool execution start/complete events | Supported |
| **AWS Kiro CLI** | `~/.kiro/sessions/cli/*.jsonl`, `kiro-cli/data.sqlite3` | CLI JSONL sessions and classic SQLite conversation history | Supported |
| **Mistral Vibe CLI** | `~/.vibe/logs/session(s)/*.jsonl`, `$VIBE_HOME/logs/session/*.jsonl` | Chat turns, tool calls, tool results | Supported |
| **Augment Code CLI (Auggie)** | `~/.augment/*.jsonl` | Audit and exported JSONL session transcripts | Supported |
| **GitLab Duo CLI** | `~/.gitlab/duo/*.json` (`/export` bundles) | Exported session bundles and `glab duo` process tracking | Supported |
| **Warp Agent** | `warp.sqlite` (`dev.warp.Warp-Stable` / `warp-terminal`) | `agent_conversations` SQLite turns and tool calls | Supported |
| **OpenCode** | `~/.local/share/opencode/opencode.db` | SQLite `session`, `message`, and `part` tool invocations | Supported |
| **Aider** | `.aider.chat.history.md` (CWD / `CHAKSHU_WORKSPACE_ROOTS`) | Markdown session markers, prompts, edits, and responses | Supported |
| **Goose** | `~/.local/share/goose/sessions/sessions.db`, `*.jsonl` | SQLite sessions/messages and legacy JSONL transcripts | Supported |
| **Cline CLI** | `~/.cline/data/sessions/*/*.messages.json`, `tasks/*/api_conversation_history.json` | CLI session messages and task conversation history | Supported |
| **Kilo Code CLI** | `~/.local/share/kilo/kilo.db`, `~/.kilocode/cli/global/tasks/*/api_conversation_history.json` | SQLite `session`/`message`/`part` and legacy task JSON | Supported |
| **OpenHands** | `~/.openhands/conversations/*/base_state.json` + `events/event-*.json` | Conversation state and ordered action/observation events | Supported |
| **Pi** | `~/.pi/agent/sessions/**/*.jsonl` | Tree-structured JSONL sessions, tool calls, and results | Supported |
| **Crush (Charm)** | `~/.local/share/crush/*.db` | SQLite sessions and message parts | Supported |
| **Continue CLI (`cn`)** | `~/.continue/sessions/*.json` | `HistoryManager` JSON sessions and tool calls | Supported |
| **Herdr** | `~/.config/herdr/session.json`, `herdr` / `herdr-server` processes | Hosted agent pane states (`idle`, `working`, `blocked`, `done`) & `ps` tracking | Supported |

---

## Documentation

- [Documentation Website](https://qdevmahesh.github.io/chakshu/) — Getting started and feature walkthroughs
- [Documentation Index](docs/README.md) — Guides for tool calls, memory, approvals, security, supply chain, and skill intelligence
- [CLI Reference](docs/reference/CLI_REFERENCE.md) — Complete command and flag reference
- [Architecture](ARCHITECTURE.md) — System design and package overview
- [Changelog](CHANGELOG.md) — Release history

---

## Contributing

Contributions—code, agent adapters, documentation, bug reports, and security audits—are welcome!

<a href="https://github.com/qdevmahesh/chakshu/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=qdevmahesh/chakshu&v=2" alt="Chakshu Contributors" />
</a>

- Read the [Contributing Guide](CONTRIBUTING.md) (including Go/Next.js dev setup) and [Code of Conduct](CODE_OF_CONDUCT.md) before opening a PR.
- Report vulnerabilities according to our [Security Policy](SECURITY.md) or open an [Issue](https://github.com/qdevmahesh/chakshu/issues/new/choose).

---

## License

MIT License. See [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and [DISCLAIMER.md](DISCLAIMER.md) for details.
