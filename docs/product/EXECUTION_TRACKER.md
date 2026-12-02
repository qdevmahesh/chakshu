# Chakshu Phase 1 Execution Tracker

**Status:** Planning Complete — Ready for Stage 0 / Stage 1 Kickoff  
**Reference:** [PRODUCT_ROADMAP.md](PRODUCT_ROADMAP.md) · [FEATURE_OPPORTUNITIES.md](FEATURE_OPPORTUNITIES.md) · [AGENTS.md](../../AGENTS.md)

---

## Milestone Overview

| Milestone | Stages | Target Window | Status |
|---|---|---|---|
| **v1.1 — Search & Loop Guardrails** | Stage 0, Stage 1, Stage 2 | Weeks 1–4 | Complete |
| **v1.2 — Runtime Security & Memory Intelligence** | Stage 3, Stage 4 | Weeks 4–10 | Complete |
| **v1.3 — Cursor Adapter** | Stage 5 | Weeks 10–13 | Complete |
| **v2.0 (Phase 2) — Cross-Agent MCP Memory & Reliability** | `OPP-08`, `OPP-07`, `OPP-09`, `OPP-04` | Months 4–6 | Complete |

---

## Stage 0: Baseline & CLI Hygiene (Days 1–2)
- [x] Verify clean baseline (`gofmt -w .`, `go vet ./...`, `go test -race -count=1 ./...`)
- [x] Fix `chakshu tail -n` flag discrepancy in `cmd/chakshu/main.go` (documented in `printUsage`, missing flag definition)
- [x] Align `chakshu audit --level` behavior/help text in `cmd/chakshu/main.go`
- [ ] Create GitHub Milestones (`v1.1`, `v1.2`, `v1.3`)

## Stage 1: Cross-Agent Full-Text Search — `OPP-01` (Weeks 1–3)
- [x] Verify `FTS5` support in `modernc.org/sqlite` via unit test in `internal/store/`
- [x] Add `tool_calls_fts` virtual table, transactional sync, and legacy backfill in `internal/store/queries.go` & `store.go`
- [x] Implement `SearchCalls` with secret redaction (`internal/audit` / `internal/formatter`)
- [x] Add `GET /api/search` endpoint in `internal/ui/server.go` (+ handler tests)
- [x] Add `chakshu search <query>` CLI subcommand in `cmd/chakshu/main.go`
- [x] Add global search bar and jump-to-turn navigation in `web/`
- [x] **Exit Gate:** `go test -race -count=1 ./...` & `web/` build green

## Stage 2: Runaway Loop & Token Burn Guardrails — `OPP-03` (Weeks 2–4)
- [x] Add sliding-window loop & token-velocity detector in `internal/watcher/guardrails.go`
- [x] Persist loop alerts to `incidents` & surface via `/api/meta` (`guardrail_alerts`)
- [x] Display live loop alert banner in `web/` with session jump, `Processes / Kill`, and `Dismiss`
- [x] Surface loop warning in `chakshu logs --follow` / `chakshu tail`
- [x] **Exit Gate:** `<10s` detection latency in simulated loop tests; zero automatic/unintended process kills

## Stage 3: Runtime Policy Wiring, Hash Chain & MCP Pinning — `OPP-06` (Weeks 4–6)
- [x] Wire `internal/policy` into `internal/watcher/watcher.go` and `internal/importer/importer.go`
- [x] Persist `SecurityEvent` records via `st.SaveSecurityEvent` with `audit.ChainEvent`
- [x] Feed `incident.Manager` continuously during `daemon` and `import` ingestion
- [x] Add SHA-256 tool-definition schema pinning to `mcp_inventory` (`internal/mcp/`) to detect "rug pulls"
- [x] Wire `web/lib/api.ts` to `GET /api/security/events` and render hash-chain verification + MCP drift alerts in `AuditView.tsx`
- [x] **Exit Gate:** `audit.VerifyChain` passes on live ingested DB; simulated MCP schema mutation triggers `HIGH` event

## Stage 4: Pre-Compaction & Post-Session Decision Extractor — `OPP-02` (Weeks 6–10)
- [x] Add `session_memories` and `memory_edges` tables in `internal/store/`
- [x] Hook deterministic directive/decision extractor into `internal/memory/extractor.go`, `watcher`, and `importer`
- [x] Add `chakshu decisions` CLI and `/api/memory/decisions` + `/api/memory/decisions/state` REST endpoints
- [x] Add Decision & Constraint Ledger in `web/components/GlobalMemoryView.tsx` (`pin` / `verify` / `dismiss`)
- [x] **Exit Gate:** 100% of extracted items linked to `session_id` + `source_call_id` provenance

## Stage 5: Cursor IDE Transcript Adapter — `OPP-05` (Weeks 10–13)
- [x] Implement `internal/adapter/cursor.go` parsing local Cursor composer/agent transcripts
- [x] Register `Cursor` adapter in `internal/adapter/adapter.go` (`All()`) and exclude `/.cursor/` from `ClaudeCode.Match`
- [x] Add comprehensive unit tests (`internal/adapter/cursor_test.go`)
- [x] **Exit Gate:** Cursor sessions ingest into `tool_calls`, `SessionList`, `chakshu stats`, and `chakshu search`

## Phase 2 — Cross-Agent Memory Retrieval via Local MCP Server (`OPP-08`)
- [x] Implement zero-dependency stdio JSON-RPC 2.0 MCP server in `internal/mcpserver/server.go`
- [x] Expose `search_decisions`, `get_file_context`, `search_sessions`, and `record_constraint` tools
- [x] Wire `chakshu mcp-memory` CLI subcommand in `cmd/chakshu/main.go`
- [x] Add round-trip unit tests in `internal/mcpserver/server_test.go`

## Phase 2 — Agent Reliability & Friction Scoring (`OPP-07`)
- [x] Add `ComputeReliabilityScore` (0–100, `clean | moderate | fragile`) in `internal/stats/stats.go`
- [x] Expose `reliability_score` and `reliability_label` in `SessionSummary` (`/api/sessions`, `/api/session`)
- [x] Display reliability badges in `SessionList.tsx` and `SessionDetail.tsx`
- [x] Add unit tests in `internal/stats/reliability_test.go`

## Phase 2 — Headless Skill & Rule Regression CI Gate (`OPP-09`)
- [x] Implement `runEvalCI` in `cmd/chakshu/eval_ci.go` wrapping `engine.Service`
- [x] Wire `chakshu eval [--suite ID] [--min-score N] [--ci] [--json]` in `cmd/chakshu/main.go`
- [x] Add unit tests in `cmd/chakshu/eval_ci_test.go`

## Phase 2 — Stale & Contradicted Memory Detection
- [x] Implement `ReconcileSessionMemories` in `internal/memory/reconcile.go` (`stale`, `superseded`, `contradicted`)
- [x] Add `UpdateSessionMemoryStatus` in `internal/store/memories.go`
- [x] Wire reconciliation & status badges into `/api/memory/decisions`, `chakshu decisions`, and `GlobalMemoryView.tsx`
- [x] Add unit tests in `internal/memory/reconcile_test.go`

## Phase 2 — Pre-Execution File Snapshots & Rollback (`OPP-04`)
- [x] Add `file_snapshots` schema & store CRUD in `internal/store/snapshots.go`
- [x] Implement content-addressed capture, rollback, and `PreToolUse` hook parser in `internal/snapshot/snapshot.go`
- [x] Wire `chakshu snapshot-hook`, `chakshu rollback`, `/api/snapshots`, and `/api/rollback`
- [x] Add Pre-Execution Snapshots & Rollback UI in `web/components/SessionDetail.tsx`

---

## Quality Gate Checklist (Run Before Every Merge)
```bash
gofmt -w . && git diff --exit-code
go vet ./...
go test -race -count=1 ./...
cd web && npx tsc --noEmit && npm run build && cd ..
```
