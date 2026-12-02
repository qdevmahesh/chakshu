# Chakshu Product Metrics & Continuous Discovery Framework

**Principle:** Respect Chakshu's strict local-first, zero-telemetry-by-default philosophy. Never phone home user code, prompts, or transcripts. All product analytics must be either **100% local self-analytics** (visible to the user on their own machine) or **explicitly opt-in, anonymized, aggregate feature counts**.

---

## 1. North Star & Core KPIs

**North Star Metric:** **Weekly Verified Actions Saved / Protected** — the sum of:
- Successful cross-agent search retrievals (`chakshu search` / UI search),
- Runaway loops intercepted before quota exhaustion,
- Pinned/reused architectural decisions across sessions, and
- Caught high-risk security/MCP violations or rolled-back broken edits.

### 1.1 Product Funnel Metrics

| Stage | Metric | Definition | Target (90-Day) |
|---|---|---|---|
| **Activation** | Time to First Insight | Time from binary install to first ingested session visible in `chakshu stats` or `chakshu ui` | `< 2 minutes` |
| **Activation** | Multi-Agent Discovery Rate | % of users with `>= 2` adapters/memory sources discovered on initial scan | `> 50%` |
| **Engagement** | Feature Adoption (Search / Guardrails / Decisions) | % of WAU using `search`, `memory/decisions`, or `audit` at least 2x/week | `> 45%` for Search; `> 30%` for Decisions |
| **Retention** | WAU / MAU & 4-Week Retention | Users launching `chakshu ui` or CLI commands in Week 4 after install | `> 40%` 4-week retention (local dev tools benchmark) |
| **Task Success** | Search Click-Through / Resolution Rate | % of searches resulting in opening a session turn or copying a decision | `> 65%` |
| **Time Saved** | Loop & Debugging Time Avoided | Estimated tokens/minutes saved via intercepted loops + fast decision lookup | Tracked locally per user in `stats` |
| **Satisfaction** | Decision Precision (Pin vs. Dismiss) | `pinned / (pinned + dismissed)` ratio on extracted memories | `> 70%` |
| **Monetization (Phase 3)** | Team Conversion Rate | % of active OSS organizations adopting Team Decision Sync / Governance | `3–5%` of active orgs |

---

## 2. Separating Public Market Data from First-Party Chakshu Data

| Data Source | What It Tells Us | How We Use It | Limitation |
|---|---|---|---|
| **Public Market Research** (Reddit, HN, GitHub Issues, Stack Overflow/METR/JetBrains) | Broad industry pain points, competitor gaps, emerging workarounds (`CASS`, `Mantra`). | Shapes initial roadmap hypotheses and problem prioritization. | Does not measure *Chakshu-specific* UX friction or retention. |
| **First-Party Chakshu Telemetry** (Opt-in CLI/UI usage, GitHub Issues, Discord/Discussions) | Which Chakshu views are ignored, where adapters fail to parse, which extracted decisions get dismissed. | Drives weekly UX fixes, adapter prioritization, and feature pruning. | Requires explicit user opt-in to avoid violating local-first trust. |

---

## 3. Continuous Product Discovery Process

### 3.1 Privacy-Preserving Feedback & Usage Signals
1. **Local Self-Diagnostics (`chakshu doctor` / UI Diagnostics):** Tracks adapter parse error rates, unparsed JSONL line ratios, and slow SQLite queries locally so users can share sanitized diagnostic bundles on GitHub Issues without leaking code.
2. **In-App Micro-Feedback:** Subtle thumbs-up/down (`pin` / `dismiss`) on extracted decisions (OPP-02) and runaway loop alerts (OPP-03) stored locally in SQLite to tune local heuristics immediately.
3. **Explicitly Opt-In Aggregate Telemetry (Off by Default):** If enabled by user consent, sends only anonymous command/tab invocation counts (e.g., `view_memory_opened: 4`, `adapter_codex_active: true`)—never paths, prompts, or code.

### 3.2 Cadence & Reprioritization Loop
- **Weekly (Triage):** Review GitHub Issues, adapter parse-failure reports (crucial as Claude Code, Cursor, and Codex ship frequent JSONL format changes), and community feedback.
- **Bi-Weekly (Competitor Watch):** Track changelogs for Claude Code, Cursor, OpenAI Codex, Gemini CLI, Langfuse, and MCP spec updates to spot breaking format changes or newly commoditized features.
- **Monthly (Roadmap & Pruning Review):**
  - Identify **unused or confusing features** (e.g., if `Benchmark Studio` or `Plugins` has `<5%` engagement among solo users, simplify navigation or hide advanced tabs behind an "Advanced" toggle).
  - Re-score `FEATURE_OPPORTUNITIES.md` using first-party adoption and retention evidence before committing the next sprint.
