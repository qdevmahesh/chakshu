# Chakshu Feature Opportunities & Prioritization Backlog

**Scoring Methodology:**  
Every opportunity is scored from `1–10` across six weighted dimensions:
- **User Value & Pain Severity (UV):** 25%
- **Market Demand & Evidence (MD):** 20%
- **Business Impact (BI):** 20%
- **Strategic Alignment (SA):** 15%
- **Technical Feasibility (TF):** 10%
- **Time to Value (TTV):** 10%

$$\text{Score} = 0.25(\text{UV}) + 0.20(\text{MD}) + 0.20(\text{BI}) + 0.15(\text{SA}) + 0.10(\text{TF}) + 0.10(\text{TTV})$$

**Evidence Confidence** (`High`, `Medium`, `Low`) is tracked separately from Priority Score so high-potential hypotheses without strong public evidence are never artificially inflated.

---

## 1. Prioritized Opportunity Scorecard

| Rank | ID | Opportunity | UV (25%) | MD (20%) | BI (20%) | SA (15%) | TF (10%) | TTV (10%) | **Weighted Score** | **Evidence Confidence** | Complexity |
|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **1** | **OPP-01** | Cross-Agent Full-Text Session & Decision Search (`SQLite FTS5`) | 9.0 | 9.0 | 8.0 | 9.5 | 9.0 | 9.0 | **8.88** | **High** | Low-Med |
| **2** | **OPP-03** | Runaway Loop & Token Burn Real-Time Guardrails | 9.0 | 8.5 | 8.0 | 9.0 | 9.0 | 9.5 | **8.75** | **High** | Low |
| **3** | **OPP-02** | Pre-Compaction & Post-Session Decision & Fact Extractor | 9.5 | 8.5 | 9.0 | 9.5 | 7.5 | 7.0 | **8.75** | **High** | Medium |
| **4** | **OPP-05** | Cursor IDE & Aider Transcript Adapters | 8.5 | 9.0 | 9.0 | 8.5 | 7.5 | 7.5 | **8.50** | **High** | Medium |
| **5** | **OPP-06** | Runtime Policy Wiring, `security_events` Hash Chain & MCP Pinning | 8.0 | 7.5 | 8.0 | 9.5 | 9.5 | 9.0 | **8.38** | **High** | Low |
| **6** | **OPP-04** | Pre-Execution File Snapshots & One-Click Rollback | 9.0 | 8.5 | 8.0 | 8.5 | 7.0 | 6.5 | **8.18** | **High** | Med-High |
| **7** | **OPP-08** | Cross-Agent Memory Retrieval via Local MCP Server | 8.5 | 8.0 | 8.5 | 9.0 | 8.0 | 7.5 | **8.33** | **Medium-High** | Medium |
| **8** | **OPP-07** | Agent Reliability & "Almost-Right" Friction Scoring | 8.5 | 8.0 | 8.0 | 8.5 | 8.0 | 7.5 | **8.15** | **Medium-High** | Medium |
| **9** | **OPP-09** | Headless Skill & Rule Regression CI Gate (`chakshu eval --ci`) | 7.0 | 6.5 | 7.5 | 8.5 | 9.0 | 8.5 | **7.58** | **Medium** | Low-Med |
| **10** | **OPP-11** | Local OpenTelemetry (OTLP) Receiver Ingestion | 7.0 | 7.0 | 7.5 | 8.0 | 7.5 | 7.0 | **7.30** | **Medium** | Medium |
| **11** | **OPP-10** | Memory Knowledge Graph & Mind-Map Visualization | 6.5 | 5.5 | 7.0 | 7.5 | 6.5 | 5.5 | **6.45** | **Low-Medium** | Med-High |
| **12** | **OPP-12** | Team Decision & Governance Sync (Git/Encrypted) | 7.0 | 6.0 | 8.5 | 7.0 | 5.5 | 4.5 | **6.70** | **Medium** | High |

*(Note: OPP-08 scores 8.33 numerically but depends on OPP-02's extracted decision store, so OPP-02 sequences before it.)*

---

## 2. Detailed Opportunity Briefs

### OPP-01: Cross-Agent Full-Text Session & Decision Search (`SQLite FTS5`)
- **Problem:** Developers cannot search past Claude Code, Codex, and Gemini sessions for how a bug was fixed or why a technical choice was made.
- **Who & Frequency:** Solo power users & teams; occurs multiple times per week.
- **Severity:** High (wasted time re-debugging solved issues or re-explaining context).
- **Current Workarounds:** `grep` over `~/.claude/projects`, installing single-purpose tools (`CASS`, `Mantra`, `recall`).
- **Why Insufficient:** Siloed, unparsed raw JSONL, no cost/risk/file metadata alongside results.
- **Chakshu Advantage & Reuse:** `modernc.org/sqlite` supports `FTS5` natively; reuses `tool_calls`, `adapter`, `formatter`, and `web/components/CallsTable`.
- **Smallest MVP:** SQLite `FTS5` virtual table indexing `input`, `output`, `cwd`, `session_id` + `chakshu search <query>` CLI + global search bar in `web/`.
- **Success Metrics:** Search query latency `<50ms` locally; weekly active searchers `%` of active CLI/UI users.

### OPP-02: Pre-Compaction & Post-Session Decision & Fact Extractor
- **Problem:** `/compact` and auto-compaction drop ~74% of precise constraints/decisions in long sessions, and session knowledge vanishes on close.
- **Who & Frequency:** Daily Claude Code, Codex, and Gemini CLI users running multi-hour sessions.
- **Severity:** Critical (agents re-litigate settled architecture or violate explicit user bans).
- **Current Workarounds:** Manually editing `CLAUDE.md` / `.cursorrules` (causes prompt bloat), external markdown journals.
- **Chakshu Advantage & Reuse:** `internal/memory/context.go` already detects compaction/truncation events and >75% context fatigue! Reuses `watcher` + `memory` + `store`.
- **Smallest MVP:** Deterministic + optional local-LLM extractor triggered on compaction/session-end that saves typed records (`decision`, `constraint`, `workaround`, `dead_end`) with exact `session_id` + `tool_call_id` provenance and staleness status.
- **Success Metrics:** Decisions extracted per session; user acceptance/pin rate (`>60%`); reduction in repeated constraint violations.

### OPP-03: Runaway Loop & Token Burn Real-Time Guardrails
- **Problem:** Agents enter failing test/edit retry loops, silently burning 5-hour quotas or prepaid credits.
- **Who & Frequency:** Daily Cursor, Claude Code, and Gemini CLI users.
- **Severity:** High (direct financial/quota loss and wasted wall-clock time).
- **Current Workarounds:** Watching terminal output manually, hitting `Ctrl+C` too late.
- **Chakshu Advantage & Reuse:** `internal/watcher` polls every 1s; `internal/memory` already tracks bloat hotspots; `internal/incident` has `EnforceKillSwitch` (`pause`/`terminate`).
- **Smallest MVP:** Sliding-window detector in `watcher` (e.g., `>=4` identical failing tool/command invocations or `>3x` token spike in 2 minutes) emitting a desktop/CLI/UI alert with one-click `pause`/`kill` via `internal/incident`.
- **Success Metrics:** Mean time to detect runaway loop (`<10s`); tokens/cost saved per intercepted loop.

### OPP-04: Pre-Execution File Snapshots & One-Click Rollback
- **Problem:** 66% of developers struggle with "almost right" AI code and 45% spend more time debugging it than writing it; multi-file agent edits pollute dirty git working trees.
- **Chakshu Advantage & Reuse:** Extends `ROADMAP.md` v1.1; pairs with `approval_events` and `SessionDetail` trace view.
- **Smallest MVP:** Lightweight content-addressed file backup in `~/.chakshu/snapshots/` (or git-tree) triggered when `watcher` or an optional `PreToolUse` hook sees file-mutating tools, plus `chakshu rollback <call-id>`.

### OPP-05: Cursor IDE & Aider Transcript Adapters
- **Problem:** `r/cursor` is one of the largest AI coding communities, and Chakshu already audits `.cursorrules` and Cursor plugins—yet `internal/adapter` cannot ingest Cursor composer/agent transcripts.
- **Chakshu Advantage & Reuse:** Drop-in `Adapter` implementations in `internal/adapter/adapter.go` automatically unlock all existing `stats`, `memory`, `audit`, `approval`, and `ui` views.

### OPP-06: Runtime Policy Wiring, `security_events` Hash Chain & MCP Pinning
- **Problem:** `internal/policy` and `security_events` hash-chaining are built in Chakshu but unwired, while OWASP/CSA highlight MCP tool-poisoning "rug pulls" as an active threat.
- **Chakshu Advantage & Reuse:** Wire `internal/policy` into `watcher`/`importer`, persist `security_events` with `audit.ComputeEventHash`, populate `incidents` continuously, and store SHA-256 hashes of MCP tool schemas in `mcp_inventory` to flag post-approval mutations.

### OPP-07: Agent Reliability & "Almost-Right" Friction Scoring
- **Problem:** Developers lack an objective signal for which agent sessions produced clean work vs. fragile, loop-heavy, high-rejection code that needs heavy PR review.
- **Chakshu Advantage & Reuse:** Combines `stats` (tool failure rate), `approval` (rejection/escalation rate), `memory` (compaction/bloat count), and `audit` (risks) into a 0–100 Reliability Score per session/agent.

### OPP-08: Cross-Agent Memory Retrieval via Local MCP Server (`chakshu mcp-memory`)
- **Problem:** Decisions captured in Claude Code aren't accessible to Cursor or Codex without manual copy-paste.
- **Chakshu Advantage & Reuse:** Expose `search_decisions`, `get_file_context`, and `record_constraint` over a local stdio MCP server backed by `chakshu.db` (OPP-01 + OPP-02).

### OPP-09: Headless Skill & Rule Regression CI Gate (`chakshu eval --ci`)
- **Problem:** Teams editing `SKILL.md` or `CLAUDE.md` have no automated way to verify they didn't regress agent behavior.
- **Chakshu Advantage & Reuse:** `internal/evaluation/engine` and `benchmark` already exist; expose a non-interactive CLI exit-code gate for CI.

### OPP-10: Memory Knowledge Graph & Mind-Map Visualization
- **Assessment:** Valuable *only as a secondary exploration lens* over verified decisions, files, and sessions (OPP-02). Building a graph UI before extraction and provenance are rock-solid risks creating visual clutter with low developer utility.

### OPP-11: Local OpenTelemetry (OTLP) Receiver Ingestion
- **Problem:** Both Claude Code and Cursor now emit native OTLP metrics/logs; supporting an optional local OTLP HTTP/gRPC listener future-proofs Chakshu against proprietary JSONL format drift.

### OPP-12: Team Decision & Governance Sync
- **Problem:** Teammates' agents repeat the same mistakes and re-litigate settled architecture.
- **Smallest MVP (Phase 3):** Git-committed `.chakshu/decisions.jsonl` export/import + shared MCP allowlist policies, with optional encrypted team sync.

---

## 3. Features Chakshu Should Explicitly Avoid Building

1. **Hosted Cloud Trace Storage / SaaS Clone of LangSmith/Langfuse:** Violates Chakshu's local-first privacy moat and competes head-on with well-funded cloud incumbents.
2. **Yet Another Generic LLM Chatbot / Coding Agent:** Chakshu's value is being the *neutral control plane* across Claude Code, Cursor, Codex, and Gemini—not competing with them.
3. **Opaque "Black-Box" Auto-Memory Injection:** HN/Reddit evidence shows developers distrust unverified auto-memory that silently injects stale facts. Every memory in Chakshu must have explicit provenance and user control.
4. **Heavy Graph-DB / Vector-DB Runtime Dependencies (Neo4j, Docker, Python sidecars):** Would destroy Chakshu's zero-CGO single-binary distribution advantage.
