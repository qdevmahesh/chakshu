# Chakshu Repository Audit

**Audit Date:** December 2, 2026  
**Repository:** `github.com/qdevmahesh/chakshu` (local workspace)  
**Scope:** Complete source-level audit of `cmd/chakshu/`, all 19 packages under `internal/`, `web/`, SQLite schema, REST APIs, CLI commands, and test suite. Zero application files were modified.

---

## 1. Executive Summary

Chakshu is a substantially built, local-first Go (`go 1.27`, zero-CGO `modernc.org/sqlite`) daemon, CLI, and embedded Next.js 16 (React 19 + TypeScript) dashboard. All 25 Go test packages pass (`go test -count=1 ./...`), and the codebase has **zero** open `TODO`/`FIXME`/`XXX`/`HACK` comments across `cmd/`, `internal/`, and `web/`.

However, the audit reveals a clear structural pattern:
1. **Strong core telemetry & specialized engines:** Multi-agent JSONL tailing (`watcher`, `adapter`), 3-tier memory analytics (`memory`), passive approval correlation (`approval`), skill benchmarking (`evaluation`, `skill`), and static supply-chain auditing (`mcp`, `plugin`, `skill`) are deeply implemented and wired end-to-end.
2. **Unwired security & policy plumbing:** `internal/policy` is implemented and unit-tested (58.7% coverage) but **never imported or called** anywhere in `cmd/` or `internal/`. Similarly, `security_events` (with SHA-256 hash chaining in `internal/audit/chainer.go`) is never written to during live `daemon` or `importer` ingestion, and `incidents` are only populated lazily on-demand when `chakshu incidents` or `GET /api/incidents` is invoked.
3. **Missing retrieval & active safety layers:** Chakshu captures rich per-tool-call transcripts, but lacks cross-agent full-text/semantic session search, dynamic decision/fact extraction from conversations, pre-execution file snapshots/rollback, and real-time runaway-loop alerting.

---

## 2. Capability Classification Matrix

| Capability | Status | Evidence & Architectural Notes |
|---|---|---|
| **Transcript Watching, Import, Export & SQLite Persistence** | **Fully implemented** | `internal/watcher`, `internal/importer`, `internal/exporter`, `internal/store`, CLI `daemon`, `import`, `export`, `reset`, `count`, `logs`, `tail`. |
| **Multi-Agent Adapters (Claude Code, Codex, Gemini)** | **Fully implemented** | `internal/adapter` (`All()`): `claudecode.go`, `codex.go`, `gemini.go` (82.2% test coverage). |
| **Session & Tool Call Telemetry / Pricing / Stats** | **Fully implemented** | `internal/stats` (87.3% coverage), `/api/stats`, `/api/sessions`, `/api/session`, `web/` Sessions & Tool Calls views. |
| **Human Approval Tracking & Analytics** | **Fully implemented** | `internal/approval` (79.0% coverage), `internal/store/approvals.go`, `internal/ui/approvals.go`, CLI `approvals`, `ApprovalsAnalyticsView`. |
| **3-Tier Agent Memory & Context Analytics** | **Fully implemented** | `internal/memory` (82.4% coverage), CLI `memory`, `/api/memory`, `GlobalMemoryView`, `MemoryDetailView`, `PersistentMemoryTable`. |
| **Skill Intelligence, Benchmarks, Eval & Versioning** | **Fully implemented** | `internal/evaluation/...`, `internal/skill/versioning.go`, `internal/ui/evaluation.go`, `web/components/skills/`. |
| **MCP, Skill & Plugin Discovery and Static Auditing** | **Fully implemented** | `internal/mcp`, `internal/skill`, `internal/plugin`, CLI `audit-mcp`, `audit-skills`, `plugins`, `audit-plugins`, `AuditView`, `PluginStoreView`. |
| **Regex Threat & Credential Audit** | **Fully implemented** | `internal/audit/audit.go` (73.2% coverage), CLI `audit`, `/api/audit`, `AuditView`. |
| **Agent Process Discovery & Kill Switch** | **Fully implemented** | `internal/incident/process.go`, `killswitch.go`, CLI `ps`, `kill`, `/api/processes`, `/api/kill`. |
| **Incident Management** | **Partially implemented** | `incidents` table & `incident.Manager` work, but incidents are only populated lazily on-demand in CLI `incidents` / `GET /api/incidents` from `st.Recent(5000)`, not continuously during `daemon` ingestion. |
| **Tamper-Evident `security_events` Hash Chain** | **Partially implemented** | Schema, `st.SaveSecurityEvent`, `audit.VerifyChain`, and `GET /api/security/events` exist, but nothing writes to `security_events` in production; frontend does not call `/api/security/events`. |
| **Policy Engine (`internal/policy`)** | **Planned / Unwired** | `policy.Engine`, `DefaultPolicySet`, and `LoadPoliciesFromDir` exist and pass unit tests, but are never imported in `cmd/` or `internal/`. Doc comment mentions `.yaml`, but code only parses `.json`. |
| **Pre-Execution File Snapshots & Rollback** | **Planned but not implemented** | Listed in `ROADMAP.md` (Milestone 1, v1.1); no implementation in `internal/` or `cmd/`. |
| **Additional Adapters (Cursor, Aider, Windsurf, Copilot)** | **Planned but not implemented** | Listed in `ROADMAP.md` (Milestone 2, v1.2). Note: `internal/memory` and `internal/plugin` already scan `.cursorrules` and `.cursor/rules/`, but `internal/adapter` has no Cursor transcript parser. |
| **Real-Time Active Interception / Sidecar / MCP Proxy** | **Planned but not implemented** | Listed in `ROADMAP.md` (Milestone 3, v2.0). |
| **`fsnotify` Event-Driven Watching** | **Planned but not implemented** | `internal/watcher/watcher.go` uses 1s/2s `time.NewTicker` polling with a comment noting `fsnotify` as a future swap. |
| **Cross-Session Semantic Search & Decision Extraction** | **Missing** | `/api/calls?q=...` only filters `tool_calls` rows; no FTS5 index, no decision/fact extraction, no contradiction/staleness tracking on dynamic session knowledge. |
| **Runaway Loop & Token Spike Live Alerting** | **Missing** | Data exists in `watcher`, `memory` bloat hotspots, and `stats`, but no real-time loop detector or alert dispatcher exists. |

---

## 3. CLI & Backend Architecture Audit

### 3.1 CLI Entrypoint (`cmd/chakshu/main.go`)
21 subcommands are wired in `main()`:
- **Daemon & Lifecycle:** `daemon` (polls every 1s per adapter + backfills approvals), `stop` (SIGTERM via `pidfile.Stop`), `reset` (`--yes`, `--from-now`), `import` (`--agent`), `export` (`--format json|csv`, `--limit`, `--session`, `--agent`).
- **Observability:** `count` (`--by session|agent|tool|kind|model`), `logs` (`[N]`, `--limit`, `--session`, `--status`, `--agent`, `--full`, `--wide`, `--details`, `-f/--follow`), `tail` (`--session`, `--agent`, `--full`), `stats` (`--limit`, `--session`, `--agent`), `ui` (`--host`, `--port`).
- **Memory & Approvals:** `memory` (`--session`), `approvals` (`--session`, `--agent`, `--risk`, `--decision`, `--category`, `--limit`, `--scan`).
- **Security & Controls:** `audit` (`--limit`, `--session`, `--agent`, `--level`), `audit-mcp`, `audit-skills`, `plugins`, `audit-plugins`, `incidents`, `ps`, `kill` (`<pid> [terminate|kill|pause|resume] [--force|-f]`).

**Observed CLI Discrepancies:**
- `printUsage` documents `tail [-n N]`, but `cmd/chakshu/main.go` lines 317–321 do not define `-n`.
- `audit --level` help text implies minimum severity filtering, while implementation performs an exact severity match.

### 3.2 Internal Packages (`internal/`)
All 19 packages under `internal/`:
1. `adapter`: `Adapter` interface + `Codex`, `Gemini`, `ClaudeCode`.
2. `approval`: `Correlator`, agent extractors (`codex.go`, `claudecode.go`, `gemini.go`), `risk.go`, `redact.go`, `analytics.go`.
3. `audit`: Regex threat detection (`AnalyzeCall`), credential masking (`RedactValue`, `MaskSecret`), SHA-256 hash chaining (`chainer.go`).
4. `evaluation`: Skill benchmarking (`benchmark/`), execution attribution (`attribution.go`), deterministic scorer (`scorer.go`, `rules/`), human feedback (`human/`), opt-in LLM judge (`judge/`), insights (`insights.go`), report builder (`report/`), orchestration (`engine/`).
5. `event`: `ToolCall`, `SecurityEvent`, `ApprovalEvent`.
6. `exporter`: `ExportJSON`, `ExportCSV` enriched with `audit.AnalyzeCall`.
7. `formatter`: Aligned terminal tables, JS/JSON payload unwrapping, secret redaction, short session ID collision resolution.
8. `importer`: Retroactive file/directory ingestion with `approval.Correlator`.
9. `incident`: `Manager` (`IngestEvent`, `ResolveIncident`), `DiscoverAgentProcesses` (`ps`), `EnforceKillSwitch` (`kill`).
10. `mcp`: Config discovery (`discovery.go`), parsing (`parser.go`), static security/env-secret audit (`auditor.go`).
11. `memory`: 3-tier memory observability (`inventory.go`, `context.go`, `tax.go`, `auditor.go`, `types.go`).
12. `pidfile`: Unix PID file management (`Acquire`, `Release`, `Stop`).
13. `plugin`: Multi-agent plugin discovery (`Antigravity`, `Claude Code`, `Gemini CLI`, `Cursor`), manifest parsing, static supply-chain audit.
14. `policy`: Policy evaluation engine (**unwired** from runtime).
15. `skill`: Skill discovery, static audit, content-addressed `versioning.go`.
16. `stats`: `ComputeSummary`, `ComputeSessions`, `ComputeSessionDetail`, `ModelStat`, pricing, 5-minute active window.
17. `store`: Pure Go SQLite (`modernc.org/sqlite`), 21 tables, 37 indexes, automatic legacy migrations (`migrateLegacySchema`) and model backfill (`cleanupAndBackfillLegacyData`).
18. `ui`: Embedded Next.js static server (`go:embed all:dist`, preferring `web/out` on disk) + REST handlers (`server.go`, `approvals.go`, `evaluation.go`).
19. `watcher`: 1s/2s polling loop with transactional byte-offset checkpointing (`offsets` table).

---

## 4. Database Schema & Persistence (`internal/store/`)

SQLite database at `~/.chakshu/chakshu.db` with **21 tables**:
- **Core (`queries.go`, 8 tables, 21 indexes):** `tool_calls`, `offsets`, `security_events`, `incidents`, `mcp_inventory`, `skill_inventory`, `plugin_inventory`, `approval_events`.
- **Evaluation (`evaluation.go`, 13 tables, 16 indexes):** `skill_versions`, `evaluation_profiles`, `evaluation_dimensions`, `evaluation_rules`, `evaluation_suites`, `evaluation_scenarios`, `evaluation_executions`, `evaluation_suite_runs`, `evaluation_runs`, `evaluation_action_results`, `evaluation_evidence`, `evaluation_feedback`, `evaluation_judge_config`.

**Persistence Gaps:**
- No SQLite `FTS5` virtual table or full-text search index for session prompts, tool outputs, or extracted decisions.
- No table for extracted dynamic session memories, architectural decisions, or memory-to-file/session provenance edges.

---

## 5. HTTP API & Frontend Audit (`internal/ui/` & `web/`)

### 5.1 REST Endpoints
- **Core (`server.go`):** `/api/refresh`, `/api/meta`, `/api/stats`, `/api/calls`, `/api/audit`, `/api/sessions`, `/api/session`, `/api/memory`, `/api/mcp`, `/api/skills`, `/api/plugins`, `/api/plugins/detail`, `/api/incidents`, `/api/processes`, `/api/kill`, `/api/security/events`.
- **Approvals (`approvals.go`):** `/api/approvals`, `/api/approvals/{approvalId}`, `/api/sessions/{sessionId}/approvals`, `/api/analytics/approvals`, `/api/analytics/approvals/agents`, `/api/analytics/approvals/tools`.
- **Evaluation (`evaluation.go`):** 27 routes under `/api/skill-intel/...`, `/api/skills/{skillId}...`, `/api/benchmarks/...`, `/api/evaluation/...`.

**Unwired Backend Endpoints (implemented in Go, not called by `web/lib/api.ts`):**
- `GET /api/security/events` (reads empty `security_events` table)
- `GET /api/analytics/approvals/agents`
- `GET /api/analytics/approvals/tools`
- `GET /api/skills/{skillId}/executions`
- `GET /api/evaluation/regressions`

### 5.2 Frontend (`web/`)
- Next.js 16 static export (`output: 'export'`) with hash-based routing (`web/lib/router.ts`).
- 7 main views (`sessions`, `calls`, `memory`, `skills`, `approvals`, `audit`, `plugins`), 24 TSX components, 1,129 lines of TypeScript types (`web/lib/types.ts`), and 44 API client functions (`web/lib/api.ts`).
- **All 7 main views are wired to live Go endpoints** (no mock data placeholders).

---

## 6. Agent Adapter Limitations (`internal/adapter/`)

1. **Claude Code (`claudecode.go`):** Parses `~/.claude/projects/**/*.jsonl`. Extracts `user_prompt`, `agent_chat`, `tool_use`, `tool_result`, and `message.usage` tokens. Skips synthetic `<...>` user wrapper text and non-`user`/`assistant` lines.
2. **Codex (`codex.go`):** Parses `~/.codex/sessions/**/rollout-*.jsonl`. Relies on regex unwrapping for `exec` / `tools.exec_command(...)` payloads; **does not parse token counts** in `codexLine`.
3. **Gemini (`gemini.go`):** Parses `~/.gemini/antigravity-cli/brain/**/transcript.jsonl` and `~/.gemini/sessions/**/*.jsonl`. Correlates step results using `StepIndex - 1` (`gemini-step-%d`).
4. **Missing Adapters:** Cursor, Aider, Windsurf/Cascade, and GitHub Copilot CLI are not yet supported in `internal/adapter`.

---

## 7. Test Coverage & Verification Status

Running `go test -count=1 ./...` passes all **25 test packages** (`internal/evaluation/report` has no test files).

| Coverage Tier | Packages |
|---|---|
| **Strong (>75%)** | `exporter` (93.8%), `watcher` (88.1%), `stats` (87.3%), `memory` (82.4%), `adapter` (82.2%), `skill` (82.1%), `importer` (81.1%), `approval` (79.0%), `formatter` (77.1%) |
| **Moderate (55–75%)** | `benchmark` (74.3%), `event` (73.9%), `audit` (73.2%), `plugin` (69.7%), `incident` (65.6%), `store` (65.6%), `human` (63.9%), `mcp` (62.2%), `pidfile` (60.9%), `judge` (60.8%), `policy` (58.7%) |
| **Low / Zero (<50%)** | `ui` (45.8%), `evaluation` (36.1%), `evaluation/engine` (34.8%), `evaluation/rules` (24.8%), `cmd/chakshu` (0.0%), `evaluation/report` (0.0%) |

---

## 8. Key Architectural Strengths to Reuse

Rather than rebuilding infrastructure, new product capabilities can directly leverage:
1. **`internal/watcher` + `internal/adapter`:** Already tails multi-agent JSONL logs transactionally with zero duplication.
2. **`internal/memory`:** Already computes model context limits, saturation %, bloat hotspots, and parses `CLAUDE.md` / `AGENTS.md` / `.cursorrules`.
3. **`internal/policy` + `internal/audit` + `internal/incident`:** Ready-made policy evaluation, risk classification, hash-chaining, and process controls waiting to be wired together.
4. **`internal/evaluation`:** Full deterministic + optional LLM-as-a-Judge pipeline, ready for CLI CI gating (`chakshu eval`).
5. **Zero-CGO SQLite (`modernc.org/sqlite`):** Supports FTS5 and relational graph/provenance tables in the same single-binary `~/.chakshu/chakshu.db` footprint.
