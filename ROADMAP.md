# Chakshu Project Roadmap

This document outlines the current status, planned milestones, and future directions for the Chakshu project.

---

## Current Status (v1.0.0)

- [x] Local-first watcher daemon with transactional byte-offset checkpointing
- [x] Transcripts adapters for Codex, Claude Code, and Gemini CLI / Antigravity
- [x] Real token accounting (`input_tokens`, `output_tokens`) and blended model cost estimation
- [x] Security and safety audit engine detecting destructive operations, credential leaks, and remote scripts
- [x] Multi-step event chaining and correlation for complex security incidents
- [x] Passive MCP server configuration auditing and Skill supply-chain hash/directive checks
- [x] Agent process discovery (`chakshu ps` with real-time RSS RAM metrics) and validated emergency process controls (`chakshu kill`)
- [x] 3-tier Agent Memory Observability (context window saturation, growth trajectory, bloat hotspots, persistent rule discovery, and token tax)
- [x] High-performance CLI with aligned tables, unwrapped commands, and short collision-resistant session IDs
- [x] Embedded single-binary Next.js 16 web dashboard with client-side hash routing and theme toggle
- [x] Skill Intelligence & Benchmarking (content-addressed skill versioning, Benchmark Studio, deterministic offline scoring `chakshu-eval-v1.0`, paired comparisons, and optional consent-gated LLM-as-a-Judge)
- [x] Comprehensive agentic development guidelines, skills, and native agent configurations

---

## Milestone 1: Automated File Snapshots & Rollback (v1.1)

- [x] **Pre-Execution File Snapshots:** Lightweight content-addressed snapshots via `chakshu snapshot-hook` (`internal/snapshot`).
- [x] **Interactive CLI Rollback (`chakshu rollback <call-id>`):** Allow developers to revert specific tool file modifications with a single command.
- [x] **Web UI Rollback Trigger:** Visual one-click rollback trigger in the Session Detail `Files` view.

---

## Milestone 2: Additional Agent Adapters (v1.2)

- [x] **Cursor IDE Adapter:** Ingest Cursor agent session transcripts and composer logs (`internal/adapter/cursor.go`).
- [ ] **Aider Adapter:** Parse `.aider.chat.history.md` and analytics logs.
- [ ] **Windsurf / Cascade Adapter:** Native support for Cascade log formats.
- [ ] **GitHub Copilot CLI Adapter:** Monitor Copilot CLI session history.

---

## Milestone 3: Real-Time Active Interception & Sandboxing (v2.0)

- [ ] **Pre-Tool Policy Hook (Sidecar):** Optional opt-in interceptor hook for tools requiring human approval prior to execution.
- [ ] **Filesystem Quarantine Mode:** Automatically sandbox agents that execute high-risk operations until approved.
- [ ] **MCP Proxy Gateway:** Optional proxy mode for MCP servers with schema validation and rate limiting.
