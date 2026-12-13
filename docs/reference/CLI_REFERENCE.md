# Chakshu CLI Reference

Chakshu provides a single-binary command-line interface (`chakshu`) for running the background transcript watcher, querying agent activity, auditing security and supply-chain risks, analyzing memory usage, managing incidents, and launching the embedded web dashboard.

---

## Global Behavior & Environment Variables

| Variable | Effect | Default |
| :--- | :--- | :--- |
| `CHAKSHU_DB` | Override the SQLite database file path | `~/.chakshu/chakshu.db` |
| `CHAKSHU_SNAPSHOT_DIR` | Override the directory for content-addressed pre-execution file snapshots | `~/.chakshu/snapshots` |
| `CHAKSHU_WORKSPACE_ROOTS` | Path-list-separated workspace directories scanned for project-local transcripts (e.g., `.aider.chat.history.md`) | Current working directory |
| `CHAKSHU_UI_TOKEN` | Bearer token required for `/api/*` requests when `--auth-token` is not passed | Unset (auto-generated on non-loopback `--host`) |
| `NO_COLOR` | Disable ANSI color codes in terminal output | Unset (colors enabled) |
| `COLUMNS` | Override detected terminal width for row truncation | Auto-detected TTY width |
| `TERM=dumb` | Disable styled banner formatting | Auto-detected |

### Short Session IDs (`#ab12cd34`)
Chakshu assigns collision-resolving short session IDs (8 hex characters prefixed with `#`, e.g., `#ab12cd34`). Any command accepting `--session ID` matches both full session UUIDs/IDs and short session IDs.

### Terminal Formatting (`internal/formatter`)
Log tables automatically:
- Unwrap shell command wrappers (`bash -lc`, `zsh -c`, etc.) to show the underlying command.
- Collapse home directory paths to `~`.
- Truncate long payloads to fit the terminal width (override with `--full` or `--wide`).

---

## Command Reference

### Lifecycle Commands

#### `chakshu start [flags]`
Starts all background monitoring features and the embedded web UI dashboard in a single process: acquires the single-instance PID lock (`~/.chakshu/`), backfills tracked approvals, watches all registered agent transcript directories, runs passive agent network polling (10s interval), and serves the local web dashboard.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--host` | Host address to bind | `127.0.0.1` |
| `--port` | TCP port to listen on | `7777` |
| `--no-network` | Disable passive read-only agent network call polling | `false` |
| `--auth-token` | Bearer token required for `/api/*` requests (auto-generated on non-loopback `--host` if unset) | `$CHAKSHU_UI_TOKEN` |
| `--allow-insecure-remote` | Allow binding to a non-loopback host without bearer authentication | `false` |

```bash
chakshu start
chakshu start --port 9090
chakshu start --no-network
```

Handles `SIGINT` and `SIGTERM` gracefully, shutting down the HTTP server and waiting for in-flight SQLite writes to finish before exiting.

#### `chakshu daemon [--network]`
Starts the foreground/background transcript watcher daemon. Acquires a single-instance PID lock (`~/.chakshu/`), backfills tracked approvals, and polls all registered agent transcript directories (19 CLI harnesses across JSONL, SQLite, JSON, and Markdown formats) every 1 second using transactional byte-offset/version checkpointing. Also evaluates incoming tool calls against `internal/policy`, chains violations into `security_events`, and runs runaway-loop/token-burn guardrails.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--network` | Enable passive read-only agent network call polling | `false` |

```bash
chakshu daemon
chakshu daemon --network
```

Handles `SIGINT` and `SIGTERM` gracefully, waiting for in-flight SQLite writes to finish before exiting.

#### `chakshu stop`
Sends a clean termination signal to the running `chakshu daemon` using its PID file.

```bash
chakshu stop
```

#### `chakshu reset [--yes] [--from-now]`
Clears recorded tool calls and resets transcript file offsets in SQLite. Requires the daemon to be stopped first (`chakshu stop`).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--yes` | Skip interactive confirmation prompt | `false` |
| `--from-now` | Fast-forward all transcript offsets to their current EOF so only future events are recorded | `false` |

```bash
chakshu reset --yes
chakshu reset --yes --from-now
```

---

### Activity Inspection Commands

#### `chakshu logs [N] [flags]`
Displays formatted tool calls and skill invocations.

| Flag / Argument | Description | Default |
| :--- | :--- | :--- |
| `[N]` / `--limit N` | Number of recent calls to display | `20` |
| `-f`, `--follow` | Stream new events in real time (1-second poll) | `false` |
| `--session ID` | Filter by full or short session ID | All sessions |
| `--agent NAME` | Filter by agent name (case-insensitive, e.g., `codex`, `claude-code`, `gemini`, `cursor`) | All agents |
| `--status STATUS` | Filter by resolved status: `ok` (`success`), `fail` (`failed`, `error`), `pending`, `stale` | All statuses |
| `--full`, `--wide` | Disable payload truncation | `false` |
| `--details` | Append working directory (`CWD`) and cleaned output preview | `false` |

```bash
chakshu logs 50
chakshu logs --status fail --agent codex
chakshu logs --session #ab12cd34 --details --full
chakshu logs -f
```

#### `chakshu search <query> [flags]`
Performs full-text search across recorded tool calls, commands, inputs, and outputs using SQLite `FTS5` (`tool_calls_fts`).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--limit N` | Maximum number of results | `25` |
| `--session ID` | Filter by full or short session ID | All sessions |
| `--agent NAME` | Filter by agent name | All agents |
| `--kind KIND` | Filter by call kind (`tool`, `skill`) | All kinds |
| `--full` | Disable payload truncation | `false` |

```bash
chakshu search "npm test"
chakshu search "migration" --agent claude-code --limit 50
```

#### `chakshu tail [flags]`
Streams incoming tool calls in real time (dedicated live-follow mode).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--session ID` | Filter stream by full or short session ID | All sessions |
| `--agent NAME` | Filter stream by agent name | All agents |
| `--full` | Disable payload truncation | `false` |

```bash
chakshu tail --session #ab12cd34
```

#### `chakshu count [--by dimension]`
Displays grouped call counts and a `TOTAL` row.

| Flag | Values | Default |
| :--- | :--- | :--- |
| `--by` | `tool`, `session`, `agent`, `kind` | `tool` |

```bash
chakshu count
chakshu count --by session
chakshu count --by agent
chakshu count --by kind
```

---

### Observability & Analytics Commands

#### `chakshu stats [flags]`
Computes and prints session and agent telemetry: call volume, failure rate, latency distributions, active time, and token/cost breakdowns.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--limit N` | Number of recent calls to analyze | `500` |
| `--session ID` | Filter by session ID | All sessions |
| `--agent NAME` | Filter by agent name | All agents |

```bash
chakshu stats
chakshu stats --session #ab12cd34
```

#### `chakshu memory [--session ID]`
Runs the 3-tier Agent Memory Analytics report (see [Agent Memory & Context Analytics](../guides/MEMORY_ANALYTICS.md)):
1. **Persistent Knowledge & Rule Memories:** Scans workspace and user rule files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, etc.), reports token counts, `$/100 turns` token tax, audit status, and cross-memory conflicts.
2. **Working Context Window:** Analyzes the specified `--session` (or most recent session) for model capacity, saturation percentage, turns to exhaustion, compaction events, context composition, and bloat hotspots.
3. **Agent OS Process Memory (RAM):** Lists active agent processes with RSS and VSZ memory usage.

```bash
chakshu memory
chakshu memory --session #ab12cd34
```

#### `chakshu decisions [flags]`
Lists and manages extracted **Decisions, Constraints, Workarounds, and Dead Ends** from the Decision & Constraint Ledger (`session_memories`).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--session ID` | Filter by session ID | All sessions |
| `--type TYPE` | Filter by memory type: `all`, `constraint`, `decision`, `workaround`, `dead_end` | `all` |
| `--state STATE` | Filter by user state: `all`, `pinned`, `verified`, `unreviewed`, `dismissed` | `all` |
| `--limit N` | Maximum number of entries to display | `50` |
| `--pin ID` | Pin a memory ID | — |
| `--verify ID` | Mark a memory ID as verified | — |
| `--dismiss ID` | Dismiss a memory ID | — |

```bash
chakshu decisions
chakshu decisions --type constraint --state unreviewed
chakshu decisions --pin <memory-id>
```

#### `chakshu mcp-memory`
Runs a local, zero-dependency stdio JSON-RPC 2.0 MCP server (`chakshu-memory`) exposing memory tools (`search_decisions`, `get_file_context`, `search_sessions`, `record_constraint`) and context/code intelligence graph tools (`search_context`, `get_context_graph`, `get_code_dependencies`, `get_file_impact`, `get_related_decisions`, `get_agent_activity`, `get_knowledge_gaps`, `get_project_instructions`, `get_historical_sessions`) to Claude Code, Cursor, Codex, and Gemini.

```bash
chakshu mcp-memory
```

#### `chakshu eval [flags]`
Runs headless skill/rule evaluation and regression CI gating against recorded executions or a benchmark suite.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--suite ID` | Optional benchmark suite ID to execute | All suites / recent executions |
| `--min-score N` | Minimum passing average score (`0–100`) | `70.0` |
| `--ci` | Exit non-zero if regressions or suite failures are detected | `false` |
| `--json` | Print machine-readable JSON result | `false` |

```bash
chakshu eval --ci --min-score 75
chakshu eval --suite suite-code-review --json
```

#### `chakshu rollback [<call-id>] [flags]`
Restores a modified file from a pre-execution content-addressed snapshot captured by `chakshu snapshot-hook`.

| Flag / Argument | Description | Default |
| :--- | :--- | :--- |
| `<call-id>` | Tool call ID whose pre-edit snapshot to restore | Required unless `--list` |
| `--list` | List captured snapshots without restoring | `false` |
| `--session ID` | Filter listed snapshots by session ID | All sessions |

```bash
chakshu rollback --list
chakshu rollback <call-id>
```

#### `chakshu snapshot-hook`
Reads `PreToolUse` JSON from `stdin` and captures a content-addressed pre-edit file snapshot in `~/.chakshu/` and `file_snapshots`. Intended for agent pre-tool lifecycle hooks.

```bash
chakshu snapshot-hook < pre_tool_use.json
```

#### `chakshu approvals [flags]`
Lists passively observed human-in-the-loop approval requests, decisions, execution outcomes, and risk classifications (see [Human Approval & Intervention Tracking](../guides/APPROVAL_TRACKING.md)).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--session ID` | Filter by full or short session ID | All sessions |
| `--agent NAME` | Filter by agent name | All agents |
| `--risk LEVEL` | Filter by risk level: `INFO`, `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` | All levels |
| `--decision DEC` | Filter by decision: `APPROVED`, `REJECTED`, `PENDING`, `CANCELLED`, `TIMED_OUT`, `EXPIRED` | All decisions |
| `--category CAT` | Filter by action category (`TERMINAL_SHELL`, `FILESYSTEM`, `GIT`, `MCP_TOOL`, `NETWORK`, `INFRASTRUCTURE_DB`, `AGENT_PERMISSIONS`) | All categories |
| `--limit N` | Maximum approval events to display | `50` |
| `--scan` | Force a backfill scan across all tracked transcripts | `false` |

```bash
chakshu approvals --risk HIGH
chakshu approvals --session #ab12cd34 --scan
```

---

### Security, Supply-Chain & Incident Response Commands

#### `chakshu audit [flags]`
Inspects recorded tool calls for security and safety anomalies (see [Security Audit, Policy & Incident Response](../guides/SECURITY_AND_INCIDENTS.md)).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--limit N` | Number of recent calls to inspect | `200` |
| `--session ID` | Filter by session ID | All sessions |
| `--agent NAME` | Filter by agent name | All agents |
| `--level LEVEL` | Minimum risk level to include: `low`, `medium`, `high`, `critical` | All levels |

```bash
chakshu audit
chakshu audit --level critical
```

#### `chakshu audit-mcp`
Scans the current working directory and standard agent paths for MCP server configurations, reporting trust status (`VERIFIED`, `FLAGGED`, `UNTRUSTED`) and detected environment secrets (see [Supply-Chain Auditing](../guides/SUPPLY_CHAIN.md)).

#### `chakshu audit-skills`
Scans local skill packages (`SKILL.md` and companion files), computes SHA-256 integrity hashes, and flags prompt-injection indicators (see [Supply-Chain Auditing](../guides/SUPPLY_CHAIN.md)).

#### `chakshu plugins`
Catalogs installed AI agent plugins across Antigravity, Claude Code, Gemini CLI, Cursor, and workspace environments, showing version, enabled state, trust status, and bundled Skills/MCP/Hooks counts.

#### `chakshu audit-plugins`
Audits installed plugins for dangerous lifecycle hooks, exposed credentials, and prompt-injection vectors, displaying SHA-256 manifest fingerprints.

#### `chakshu incidents`
Lists active (`OPEN`) and `RESOLVED` security incidents (up to 50). If no incidents exist yet, automatically ingests `HIGH` and `CRITICAL` findings from recent tool calls.

#### `chakshu ps`
Discovers running AI coding agent processes on the host (`Claude`, `Codex`, `Gemini`), displaying PID, process name, RSS RAM (MB), memory status, and command preview.

#### `chakshu network` (alias: `chakshu net`) [flags]
Inspects agent-only OS network connections, destination providers, byte counters, and upload-spike events. Reads stored records by default (falling back to a live snapshot if empty), or collects a live OS socket snapshot with `--live`.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--agent NAME` | Filter by agent name | All agents |
| `--provider NAME` | Filter by destination provider | All providers |
| `--spikes` | Show only upload spike events | `false` |
| `--live` | Collect live OS socket snapshot | `false` |
| `--limit N` | Maximum records to display | `50` |

```bash
chakshu network
chakshu network --live --spikes
chakshu net --agent claude-code --limit 20
```

#### `chakshu kill <pid> [action] [--force]`
Emergency process control for runaway or compromised AI agent processes.

| Argument / Flag | Values | Default |
| :--- | :--- | :--- |
| `<pid>` | Positive integer process ID | Required |
| `[action]` | `terminate` (`SIGTERM`), `kill` (`SIGKILL`), `pause` (`SIGSTOP`), `resume` (`SIGCONT`) | `terminate` |
| `--force`, `-f` | Bypass agent-identity PID validation (use with caution) | `false` |

By default, Chakshu validates that `<pid>` belongs to a known AI agent process before sending any OS signal.

---

### Data Ingestion, Export & Web UI Commands

#### `chakshu import <path> [--agent NAME] [--show] [--full]`
Retroactively ingests a single transcript file or an entire directory of historical agent logs into SQLite in batch commits. Supports dedicated adapters as well as universal/generic JSON & JSONL harness transcripts.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--agent NAME` | Restrict ingestion to a specific agent adapter (e.g., `codex`, `claude-code`, `gemini`, `cursor`, `copilot`, `kiro`, `vibe`, `auggie`, `gitlab-duo`, `warp`, `opencode`, `aider`, `goose`, `cline`, `kilocode`, `openhands`, `pi`, `crush`, `continue`, or `generic`) | Auto-detect all adapters (with generic fallback) |
| `--show` | Print complete chronological session details after importing | `false` |
| `--full` | Include full untruncated inputs and outputs when `--show` is set | `false` |

```bash
chakshu import ~/.codex/sessions/
chakshu import /path/to/rollout.jsonl --agent codex
chakshu import /path/to/transcript.jsonl --agent generic --show
```

#### `chakshu session <session-id> [--full]`
Prints a complete chronological report (session metadata, token/cost summary, timeline of turns, tool calls, and risks) for a recorded session.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--full` | Print full untruncated inputs and outputs | `false` |

```bash
chakshu session #ab12cd34
chakshu session #ab12cd34 --full
```

#### `chakshu export [flags]`
Exports recorded tool calls to `stdout` in structured JSON or CSV format.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--format` | Output format: `json` or `csv` | `json` |
| `--limit N` | Maximum recent calls to export | `1000` |
| `--session ID` | Filter by session ID | All sessions |
| `--agent NAME` | Filter by agent name | All agents |

```bash
chakshu export --format json > telemetry.json
chakshu export --format csv --agent claude-code > claude_calls.csv
```

#### `chakshu ui [flags]`
Starts the embedded Next.js web observability dashboard and local REST API server (see [Web Dashboard Guide](../guides/WEB_DASHBOARD.md)).

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--host` | Host address to bind | `127.0.0.1` |
| `--port` | TCP port to listen on | `7777` |
| `--auth-token` | Bearer token required for `/api/*` requests (auto-generated on non-loopback `--host` if unset) | `$CHAKSHU_UI_TOKEN` |
| `--allow-insecure-remote` | Allow binding to a non-loopback host without bearer authentication | `false` |

```bash
chakshu ui
chakshu ui --port 9090
```

#### `chakshu notices [flags]`
Prints the embedded project `LICENSE` and `THIRD_PARTY_NOTICES.md` bundled inside the binary.

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--license` | Print only the project `LICENSE` | `false` |
| `--third-party` | Print only `THIRD_PARTY_NOTICES.md` | `false` |

```bash
chakshu notices
chakshu notices --license
chakshu notices --third-party
```
