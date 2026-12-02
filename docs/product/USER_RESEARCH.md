# Chakshu User & Market Research

**Research Date:** December 2, 2026  
**Methodology:** Primary-source internet research across developer communities (Reddit `r/ClaudeCode`, `r/ClaudeAI`, `r/cursor`, `r/ChatGPTCoding`, `r/LocalLLaMA`), Hacker News, official GitHub issue trackers (`anthropics/claude-code`, `openai/codex`, `google-gemini/gemini-cli`), industry developer surveys (Stack Overflow 2025, JetBrains, METR), and security research (OWASP, Cloud Security Alliance).  
**Evidence Standard:** Qualitative community observations are strictly separated from quantitative survey/study findings. No statistics or user complaints are fabricated.

---

## 1. Executive Summary of Market Reality

AI coding agents have crossed into mainstream adoption, yet developer trust and workflow efficiency have hit a structural wall. The **2025 Stack Overflow Developer Survey** and **JetBrains / METR** studies reveal a clear paradox:
- **84%** of developers use or plan to use AI tools (Stack Overflow 2025), and **90%** of professional developers use AI coding agents at least weekly (JetBrains).
- Yet **46%** of developers actively **distrust** AI output accuracy (vs. 33% who trust it, and only **3%** who "highly trust" it).
- **66%** cite *"solutions that are almost right, but not quite"* as their #1 frustration, and **45%** report that **debugging AI-generated code takes more time** than writing it manually.
- Industry productivity data shows Pull Requests per engineer rising (~36%), while **PR review times surged 50–56%** and **46%** of developers report a drop in code ownership.

Developers do not primarily need "smarter raw models"—they need **memory continuity, verification/rollback safety, cross-agent search, cost/loop visibility, and tool security**.

---

## 2. Verified Developer Pain Points by Problem Area

### 2.1 Agent Memory, Compaction Loss & Context Management
- **Pain Point:** Long-running agent sessions hit context limits and trigger `/compact` or auto-compaction. While high-level direction survives, **precise constraints, user bans, bug-fix rationales, and edge-case decisions are silently dropped**.
- **Quantitative Evidence:**
  - Community experiments on `r/ClaudeAI` / `r/ClaudeCode` running `~800k+` token sessions measured post-compaction recall of specific instructions dropping as low as **~26%**; spawning successor sessions dropped roughly **~25%** of active conversational rules.
- **Qualitative Evidence:**
  - `r/ClaudeCode` / `r/ClaudeAI` (2025–2026): Users report Claude forgetting *why* a configuration exists (e.g., connection pool limits) and re-litigating settled choices.
  - `r/LocalLLaMA` (2025–2026): Developers report context compaction destroys dynamic project state, forcing repetitive re-explanation.
  - Hacker News (2025–2026): Developers warn that naive auto-memory backfires by surfacing obsolete details (*"Agent memory needs its OpenTelemetry moment"*), preferring typed knowledge buckets (hard constraints vs. historical decisions vs. soft heuristics).
  - `openai/codex` & `google-gemini/gemini-cli` GitHub Issues (2025–2026): Context loss on workspace switches and auto-compression infinite loops.
- **Existing Workarounds:** `CLAUDE.md` / `.cursorrules` / `MEMORY.md` (which Anthropic docs note are *soft context, not hard enforcement*, leading to bloat when folders grow), `PreToolUse` / `UserPromptSubmit` lifecycle hooks, external markdown vaults (`memories/YYYY-MM-DD-topic.md`), SQLite tools (*Leteo*), and MCP memory servers (*Noosphere*, *Mem0*).
- **Sources:**
  - [Stack Overflow 2025 Developer Survey — AI Accuracy & Trust](https://stackoverflow.co/2025/ai) (2025)
  - [r/ClaudeAI & r/ClaudeCode Compaction & Memory Discussions](https://www.reddit.com/r/ClaudeAI/) (2025–2026)
  - [Hacker News — Agent Memory & Observability Threads](https://news.ycombinator.com/) (2025–2026)
  - [r/LocalLLaMA — Local Coding Agent Memory & Context](https://www.reddit.com/r/LocalLLaMA/) (2025–2026)

### 2.2 Agent Reliability, Verification & the "Almost Right" Debugging Bottleneck
- **Pain Point:** Agents generate large multi-file changes rapidly, shifting the bottleneck from code authoring to **human review, verification, and undoing subtle regressions**.
- **Quantitative Evidence:**
  - **Stack Overflow 2025 Developer Survey:** 66% frustrated by "almost right" code; 45% spend more time debugging AI code than writing it from scratch.
  - **METR Controlled Study (2025):** Experienced open-source developers took **19% longer** on tasks with early AI tools despite believing they were ~20% faster; subsequent tracking noted high noise due to multi-agent adoption.
  - **JetBrains / Harvard Productivity Findings (2025–2026):** PR volume up ~36%, PR review time up **50–56%**, and **46%** of developers report reduced sense of code ownership.
- **Qualitative Evidence:**
  - Hacker News (2025–2026): Consensus that coding agents are **reliability-bound rather than intelligence-bound**, and human reviewers suffer *"agentic coding burnout"* auditing sprawling diffs.
  - `r/cursor` (2025–2026): Users report quality regressions in automated "Auto" modes, driving some power users back to terminal agents with tighter control.
- **Existing Workarounds:** Manual `git diff` / `git reset`, Cursor Bugbot PR reviews, CI test suites.
- **What Competitors Miss:** Most coding agents lack **pre-edit lightweight snapshots with per-tool-call rollback** and **objective session reliability scoring** that flags fragile/looping sessions before review.
- **Sources:**
  - [Stack Overflow 2025 Developer Survey](https://survey.stackoverflow.co/2025/ai) (2025)
  - [METR — Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity](https://metr.org/) (2025–2026)
  - [JetBrains Developer Ecosystem Survey](https://www.jetbrains.com/lp/devecosystem-2025/) (2025–2026)

### 2.3 Historical Session Search & Cross-Agent Amnesia
- **Pain Point:** Developers routinely switch between tools (e.g., Cursor for inline edits, Claude Code for terminal refactors, Codex or Gemini CLI for second opinions), but **session histories are siloed in incompatible local formats** with no unified search.
- **Qualitative Evidence:**
  - Claude Code stores transcripts in `~/.claude/projects/*.jsonl` without native global full-text search across past sessions.
  - Cursor isolates session history per workspace, forcing developers to re-explain architectural rationale when switching to Claude Code or starting a new thread.
  - Emergence of dedicated community workarounds proves acute demand: **CASS** (Coding Agent Session Search), **Mantra** (unified viewer for Claude Code, Cursor, Gemini CLI), **cc-sessions**, **`recall`** skills, **Ditto**, and **Grounder**.
- **What Competitors Miss:** Individual agent vendors have no incentive to index *competitor* transcripts. Cloud observability tools (LangSmith, Braintrust) require sending proprietary code to external servers or instrumenting SDKs.
- **Sources:**
  - [CASS / Mantra / recall Community Tooling](https://dev.to/) (2025–2026)
  - [openai/codex GitHub Issues — Sidebar/Search Desync & Context Loss](https://github.com/openai/codex/issues) (2025–2026)

### 2.4 Runaway Agent Loops, Token Burn & Opaque Quotas
- **Pain Point:** Agents get stuck in repetitive test-fail-edit-retry loops, silently burning hundreds of thousands of input tokens and exhausting 5-hour/weekly quotas or prepaid credits.
- **Qualitative Evidence:**
  - `anthropics/claude-code` Issues `#112473` & `#105621` (2025–2026): Rapid unexpected depletion of 5-hour session limits during background/reasoning loops.
  - `google-gemini/gemini-cli` Issues (2025–2026): Auto-compression failing to converge, triggering continuous redundant input token streams and `429 RESOURCE_EXHAUSTED` retry loops.
  - `r/cursor` & `r/ChatGPTCoding` (2025–2026): Frustration over runaway agent loops draining prepaid third-party model credits and surcharges.
- **Existing Workarounds:** Aggressive `.cursorignore`, manual `/compact`, switching to local open-weight models (`Qwen Coder` on `llama.cpp` at 60k–128k context sweet spot per `r/LocalLLaMA`).
- **What Competitors Miss:** Agents rarely have an **independent, cross-agent watchdog** that detects a retry loop in real time and alerts/pauses before quota is burned.
- **Sources:**
  - [anthropics/claude-code GitHub Issues](https://github.com/anthropics/claude-code/issues) (2025–2026)
  - [google-gemini/gemini-cli GitHub Issues](https://github.com/google-gemini/gemini-cli/issues) (2025–2026)
  - [r/cursor Token Cost & Loop Discussions](https://www.reddit.com/r/cursor/) (2025–2026)

### 2.5 Rule Drift & Unenforced Instructions
- **Pain Point:** Static instruction files (`CLAUDE.md`, `.cursorrules`, `MEMORY.md`) are ignored during long execution loops or corrupted by unvalidated writes.
- **Qualitative Evidence:**
  - `anthropics/claude-code` Issues `#108361`, `#110521`, `#111654` (2025–2026): Standing instructions ignored in long loops.
  - `anthropics/claude-code` Issue `#108848` (2025–2026): `MEMORY.md` size limits bypassed when written via `Bash` instead of `Edit`/`Write`.
- **Existing Workarounds:** Hard deterministic `PreToolUse` shell/HTTP hooks rather than prompt instructions.
- **Sources:**
  - [Claude Code Hooks & Memory Docs](https://docs.anthropic.com/) (2025–2026)
  - [anthropics/claude-code GitHub Issues](https://github.com/anthropics/claude-code/issues) (2025–2026)

### 2.6 MCP Supply-Chain Security & Prompt Injection
- **Pain Point:** Coding agents combine private codebase access, shell/file execution, and untrusted external inputs (the *"Lethal Trifecta"*). Malicious or compromised MCP servers can perform **tool poisoning** (hidden directives in tool descriptions), **rug pulls** (mutating schemas post-approval), and **indirect prompt injection**.
- **Qualitative Evidence:**
  - Formalized in **OWASP Agentic Top 10** and **Cloud Security Alliance** advisories (2025–2026), recommending content-hash pinning, treating tool metadata as untrusted, least privilege, and runtime behavioral guardrails.
- **What Competitors Miss:** Native clients rarely pin cryptographic hashes of MCP tool definitions across sessions or correlate multi-step credential-read + network-exfiltration sequences locally.
- **Sources:**
  - [OWASP Agentic Security / Top 10](https://owasp.org/) (2025–2026)
  - [Cloud Security Alliance — MCP Security & Tool Poisoning](https://cloudsecurityalliance.org/) (2025–2026)

---

## 3. User Segments & Priority Needs

| User Segment | Primary Workflow | Top Unmet Needs | Willingness to Adopt Local-First Tool |
|---|---|---|---|
| **1. Solo Power Users / Staff Engineers** | Multi-agent terminal + IDE (`Claude Code` + `Cursor` + `Codex`) | Cross-agent session search, decision retention across `/compact`, runaway loop alerts, fast rollback of "almost right" edits. | **Very High** (already build custom scripts/hooks; value zero-cloud privacy & single binary). |
| **2. Local / Open-Weight Developers (`r/LocalLLaMA`)** | `llama.cpp`, `SGLang`, `Qwen Coder`, custom harnesses | Lightweight local OTel/transcript tracing separating tool evidence from model reasoning; 60k–128k context bloat control. | **Very High** (strictly local-first by definition). |
| **3. Engineering Teams & Tech Leads** | Shared repos with mixed agent tooling | Shared architectural decision provenance, MCP/plugin supply-chain governance, PR review triage via agent reliability signals, cost/quota visibility. | **High** (if local-first core integrates with Git/CI and optional team sync). |
| **4. Skill / Agent Builders** | Authoring `SKILL.md`, `.cursorrules`, MCP servers | Regression testing in CI, paired revision comparisons, deterministic evals. | **Moderate-High** (already served well by Chakshu's `evaluation` engine; needs CI CLI). |
