# Memory Intelligence Strategy & Mind-Map Investigation

**Purpose:** Dedicated investigation into whether AI coding agent users need semantic memory intelligence, technical decision tracking, knowledge graphs/mind maps, staleness/contradiction detection, and cross-agent retrieval—and how Chakshu should approach them.

---

## 1. The Core Thesis

Developers do **not** want "AI memory for memory's sake." Research across `r/ClaudeCode`, `r/LocalLLaMA`, Hacker News, and `anthropics/claude-code` issues shows two opposing truths:
1. **The Pain is Real:** Context compaction drops ~74% of precise constraints in long sessions; cross-session amnesia forces developers to re-explain architectural rationale (*"why is the pool size 16?"*); switching between Cursor, Claude Code, and Codex loses context.
2. **Auto-Memory Often Backfires:** On Hacker News, developers explicitly criticize naive auto-memory systems for surfacing stale, unverified facts that hijack the agent's focus (*"Agent memory needs its OpenTelemetry moment"*).

**Strategic Conclusion:** Chakshu should build **Provenance-Backed Decision & Constraint Intelligence**—deterministic, typed, searchable, and tied to exact session/file evidence—rather than an opaque black-box memory bank.

---

## 2. Hypothesis-by-Hypothesis Evaluation

| Hypothesis | Verdict | Evidence & Rationale |
|---|---|---|
| **1. Searchable Historical Agent Memories** | **VALIDATED (Build First)** | Proven by adoption of `CASS`, `Mantra`, `recall`, `cc-sessions`. Developers urgently need to find *"that bug fix from Tuesday's Claude Code session."* |
| **2. Technical Decision History** | **VALIDATED (High Value)** | Users repeatedly cite losing architectural rationale ("why we chose X over Y") during `/compact` or across sessions. |
| **3. Knowledge Extraction from Sessions** | **VALIDATED (With Guardrails)** | Must extract **typed** items (`Decision`, `Constraint`, `Workaround`, `DeadEnd`) rather than generic summaries, triggered at compaction or session end. |
| **4. Evidence & Provenance for Every Memory** | **CRITICAL REQUIREMENT** | Without `session_id`, `tool_call_id`, `file_path`, and `timestamp`, developers distrust extracted memories and cannot verify if they are still valid. |
| **5. Stale Memory Detection** | **VALIDATED (High Differentiator)** | A decision referencing `internal/foo.go` or a dependency version becomes stale when that file is deleted/refactored or a newer decision supersedes it. Chakshu already sees file touches in `tool_calls`! |
| **6. Contradiction Detection** | **VALIDATED (Extend Existing Code)** | `internal/memory/auditor.go` (`AuditCrossMemoryConflicts`) already audits conflicts across `CLAUDE.md` / `.cursorrules`. Extending this to dynamic decisions vs. static rules is a natural, high-value step. |
| **7. Cross-Agent Knowledge Sharing** | **VALIDATED (Strong Moat)** | Developers using Cursor + Claude Code + Codex need one local source of truth exposed via a local MCP server (`chakshu mcp-memory`). |
| **8. Memory Evolution Timelines** | **USEFUL SECONDARY VIEW** | Valuable when inspecting *how* an architectural choice changed over time on a specific file or module, once extraction & supersession exist. |
| **9. Relationship Graphs & Mind Maps** | **VISUALIZATION ONLY (Not the Core Solution)** | See Section 3 below. |

---

## 3. Are Mind Maps / Knowledge Graphs the Actual Solution?

**Short Answer:** **No.** A mind map is **one optional visualization** of a deeper knowledge intelligence system—not the primary product.

- **What developers actually do in the middle of coding:** They want a `<50ms` CLI/UI search (`chakshu search "redis timeout"`) or an automatic MCP lookup by their agent (`get_decisions_for_file("internal/store/store.go")`) that returns 3 concise, provenance-linked bullets with timestamps.
- **Why standalone mind-map UIs fail:** Without high-precision extraction, temporal supersession, and file-level linking, a node-and-edge graph quickly turns into an unreadable hairball ("graph-slop") that developers open once for novelty and never use in daily engineering.
- **When a graph *does* add value:**
  1. **Under the hood (Data Model):** Storing lightweight relational edges in SQLite (`decision -> touches -> file`, `decision -> supersedes -> decision`, `decision -> originated_in -> session`) enables fast multi-hop queries without Neo4j.
  2. **In the UI (Phase 2/3):** A scoped **File/Module Decision Timeline & Context Graph** inside `MemoryDetailView`—showing how a specific module's constraints, rules (`CLAUDE.md`), and past bug-fix decisions connect—is genuinely useful for onboarding and architectural review.

---

## 4. Recommended 3-Layer Memory Intelligence Architecture

Chakshu already has **Tier 1 (Working Context)** and **Tier 2/3 (Persistent Static Rules & Security Audit)** in `internal/memory/`. Adding **Dynamic Decision Intelligence** completes the system without heavy external dependencies:

1. **Layer A — Unified Index (`SQLite FTS5`):** Zero-LLM, deterministic full-text indexing of all `tool_calls`, user prompts, and static rules. (Immediate value, zero hallucination risk).
2. **Layer B — Typed Decision & Constraint Store (`session_memories` + `memory_edges` in SQLite):**
   - Triggered on compaction events (already detected by `internal/memory/context.go`) or session completion.
   - Uses deterministic heuristics first (e.g., explicit user directives like *"never use..."*, *"always..."*, git commit/error-resolution pairs) with optional consent-gated local LLM distillation (reusing `internal/evaluation/judge` provider discovery).
   - Tracks `status`: `active | superseded | stale | contradicted`, with `source_session_id`, `source_call_id`, and `linked_files`.
3. **Layer C — Cross-Agent Retrieval & Surfaces:**
   - **CLI:** `chakshu search` / `chakshu decisions --file <path>`
   - **MCP Server:** `chakshu mcp-memory` exposing read/search tools to Claude Code, Cursor, Codex, and Gemini CLI.
   - **Web UI:** Searchable Decision Ledger + Stale/Contradiction alerts in `GlobalMemoryView`, plus optional scoped relationship graph in Phase 2/3.
