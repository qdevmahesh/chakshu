# Chakshu Product Roadmap

**Planning Horizon:** 90-Day Immediate Execution (Phase 1) → Differentiation (Phase 2) → Ecosystem Expansion (Phase 3).  
**Guiding Principle:** Maximize developer value by extending Chakshu's existing Go/SQLite/Next.js infrastructure—zero cloud lock-in, zero CGO, no unnecessary architectural bloat.

---

## Phase 1 — Immediate (Days 1–90): High-Pain, High-Feasibility Wins

### 1.1 Cross-Agent Full-Text Session & Decision Search (Weeks 1–3)
- **Problem Statement:** Developers cannot search across past Claude Code, Codex, and Gemini sessions for prior bug fixes, commands, or architectural context.
- **Target Users:** Solo power users, multi-agent developers.
- **Evidence:** Emergence of `CASS`, `Mantra`, `recall`, `cc-sessions` on GitHub/dev.to; lack of global search in `~/.claude/projects/`.
- **Proposed Solution:** Add SQLite `FTS5` indexing over normalized prompts, tool inputs/outputs, and `cwd`; expose `chakshu search <query>` CLI and a global search bar in `web/`.
- **Existing Modules Reused:** `internal/store`, `internal/adapter`, `internal/formatter`, `web/components/CallsTable.tsx`.
- **MVP Scope:** FTS5 table + backfill migration, `GET /api/search`, `chakshu search` CLI with `--agent`, `--session`, `--limit`.
- **Technical Approach:** `CREATE VIRTUAL TABLE tool_calls_fts USING fts5(...)` in `internal/store/queries.go` updated transactionally on `Commit`/`CommitWithApprovals`.
- **Dependencies:** None. **Complexity:** Low-Medium.
- **Acceptance Criteria:** Sub-50ms query response on 50k+ rows; secrets redacted before display; clickable jump to `SessionDetail` trace turn.
- **Success Metrics:** Search adoption (`>40%` of weekly UI/CLI users); median time-to-find past context `<10s`.

### 1.2 Runaway Loop & Token Burn Real-Time Guardrails (Weeks 2–4)
- **Problem Statement:** Agents stuck in failing retry loops silently exhaust 5-hour quotas and prepaid token credits.
- **Target Users:** Claude Code, Cursor, and Gemini CLI daily users.
- **Evidence:** `anthropics/claude-code` `#112473`, `#105621`; `gemini-cli` auto-compression loops; `r/cursor` loop complaints.
- **Proposed Solution:** Real-time sliding-window loop & token-spike detector in `watcher` with CLI/UI alerts and one-click process `pause`/`kill`.
- **Existing Modules Reused:** `internal/watcher`, `internal/memory/context.go` (bloat hotspots), `internal/incident/killswitch.go`.
- **MVP Scope:** Detect `>=4` repeated failing calls on the same tool/target or `>3x` token velocity spike within 2 minutes; surface alert banner in UI + optional OS notification / webhook.
- **Dependencies:** None. **Complexity:** Low.
- **Acceptance Criteria:** Zero false-positive process kills (alerts only by default; user triggers `pause`/`kill`); `<10s` detection latency.
- **Success Metrics:** Runaway loops caught per active user/week; estimated tokens saved.

### 1.3 Runtime Policy Wiring, `security_events` Hash Chain & MCP Pinning (Weeks 4–6)
- **Problem Statement:** `internal/policy` and `security_events` hash-chaining are dead code at runtime, while MCP "rug pull" tool mutations pose a documented supply-chain risk.
- **Target Users:** Security-conscious developers and engineering leads.
- **Evidence:** OWASP Agentic Top 10 & CSA MCP advisories; `REPOSITORY_AUDIT.md` findings.
- **Proposed Solution:** Wire `policy.Engine` into `watcher`/`importer`; persist tamper-evident `security_events` via `audit.ComputeEventHash`; continuously feed `incident.Manager`; pin SHA-256 hashes of MCP tool schemas in `mcp_inventory` to alert on silent mutations.
- **Existing Modules Reused:** `internal/policy`, `internal/audit`, `internal/incident`, `internal/mcp`, `internal/store`.
- **MVP Scope:** Live `security_events` persistence, MCP schema drift alert in `AuditView`, and `--policy` JSON config support.
- **Dependencies:** None. **Complexity:** Low.
- **Acceptance Criteria:** `audit.VerifyChain` passes on live DB; MCP schema change triggers `HIGH` security event.
- **Success Metrics:** 100% of `watcher` ingestions evaluated by `policy.Engine`; zero unhandled security regressions.

### 1.4 Pre-Compaction & Post-Session Decision & Fact Extractor (Weeks 6–10)
- **Problem Statement:** Compaction drops ~74% of precise constraints/decisions, and architectural rationale vanishes when sessions end.
- **Target Users:** All coding agent power users.
- **Evidence:** `r/ClaudeAI` compaction recall experiments (~26% retention); `r/LocalLLaMA` compaction complaints; HN typed-knowledge consensus.
- **Proposed Solution:** Extract typed records (`decision`, `constraint`, `workaround`, `dead_end`) at compaction boundaries and session end, linked to `session_id`, `tool_call_id`, and `file_path`.
- **Existing Modules Reused:** `internal/memory/context.go` (compaction detection), `internal/evaluation/judge` (optional local LLM), `internal/store`.
- **MVP Scope:** `session_memories` + `memory_edges` tables, deterministic rule/directive extractor + optional local-LLM refinement, `chakshu decisions` CLI, and Decision Ledger tab in `GlobalMemoryView`.
- **Dependencies:** OPP-01 (FTS5 search). **Complexity:** Medium.
- **Acceptance Criteria:** Every extracted memory displays exact source `session_id` + timestamp; user can `pin`, `verify`, or `dismiss`.
- **Success Metrics:** `>60%` pin/keep rate on extracted decisions; measurable reduction in repeated constraint prompts.

### 1.5 Cursor IDE Transcript Adapter (Weeks 10–13)
- **Problem Statement:** Chakshu audits `.cursorrules` and Cursor plugins, but cannot ingest Cursor agent/composer transcripts.
- **Target Users:** Cursor + Claude Code hybrid developers.
- **Evidence:** `r/cursor` market scale; `Mantra` cross-tool demand.
- **Proposed Solution:** Implement `internal/adapter/cursor.go` parsing local Cursor workspace/composer state into normalized `ToolCall` records.
- **Existing Modules Reused:** `internal/adapter`, `internal/watcher`, `internal/stats`, `internal/memory`.
- **MVP Scope:** Read-only ingestion of Cursor agent/chat histories into `tool_calls` and `sessions`.
- **Dependencies:** None. **Complexity:** Medium.
- **Acceptance Criteria:** Cursor sessions appear seamlessly in `SessionList`, `chakshu stats`, and `chakshu search`.
- **Success Metrics:** `+30%` addressable developer workflows covered.

---

## Phase 2 — Differentiation (Months 4–6)

1. **Cross-Agent Memory Retrieval via Local MCP Server (`chakshu mcp-memory`):** Expose Phase 1's provenance-backed decisions, file constraints, and staleness warnings to Claude Code, Cursor, Codex, and Gemini CLI over stdio MCP.
2. **Pre-Execution File Snapshots & One-Click Rollback (`ROADMAP.md` v1.1):** Lightweight content-addressed file snapshots before agent edits + `chakshu rollback <call-id>` and UI diff-revert to solve the 66% "almost right" / 45% debugging bottleneck.
3. **Agent Reliability & "Almost-Right" Friction Scoring:** Composite 0–100 session reliability score (tool failure rate, retry loops, approval rejections, post-edit churn) to help developers triage which agent-generated diffs need deep review.
4. **Stale & Contradicted Memory Detection:** Automatically mark extracted decisions `stale` when linked files are refactored/deleted or `contradicted` when conflicting with `CLAUDE.md` / `.cursorrules` (extending `internal/memory/auditor.go`).
5. **Headless Skill & Rule Regression CI (`chakshu eval --ci`):** CLI wrapper around `internal/evaluation/engine` with non-zero exit codes on regression for GitHub Actions.

---

## Phase 3 — Expansion (Months 7–12)

1. **Local OpenTelemetry (OTLP) Receiver:** Optional `/v1/traces` & `/v1/logs` listener to ingest native OTel telemetry from Claude Code and Cursor alongside JSONL tailing.
2. **Scoped Module Decision Timeline & Context Graph UI:** Interactive visualization in `MemoryDetailView` showing how a file's rules, decisions, and past incidents connect.
3. **Aider, Windsurf & Copilot CLI Adapters:** Complete `ROADMAP.md` Milestone 2.
4. **Team Decision & Governance Sync (Commercialization Path):**
   - **OSS Core (Free, Local-First):** Full CLI, single-user dashboard, local search, decision extraction, MCP server, security audit.
   - **Team / Enterprise Tier (Paid):** Git-native or encrypted team sync of architectural decisions, shared MCP/plugin allowlists, centralized policy bundles, and PR review reliability badges.
