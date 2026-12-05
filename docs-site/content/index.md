---
title: Chakshu
description: Local-first observability and security monitoring for Codex, Claude Code, Gemini CLI, and Cursor. Install the single binary and open the dashboard.
---

<div class="hero" markdown="1">

![Chakshu logo](assets/chakshu.svg){ width="96" height="96" }

# Chakshu (चक्षु)

Sanskrit for "eye": a guardian eye for your AI agents.

[Quick start](quick-start.md){ .md-button .md-button--primary }
[Install](installation.md){ .md-button }
[GitHub](https://github.com/qdevmahesh/chakshu){ .md-button }

</div>

Chakshu is a local-first, single-binary observability and security monitor for AI coding agents (**Codex**, **Claude Code**, **Gemini CLI / Antigravity**, and **Cursor IDE**). It reads the transcripts those agents already write to disk and records tool calls, skill use, shell commands, token and cost estimates, network connections, memory footprint, and security findings in a local SQLite database.

Zero config per agent. Zero CGO. The database stays at `~/.chakshu/chakshu.db`.

## Start here

<div class="grid cards" markdown>

-   :material-rocket-launch-outline:{ .lg .middle } **New to the project**

    ---

    Install Go, build the single binary, and open the local dashboard on port 7777.

    [:octicons-arrow-right-24: Prerequisites](prerequisites.md) · [Install](installation.md) · [Quick start](quick-start.md)

-   :material-console:{ .lg .middle } **Day-to-day use**

    ---

    Search tool calls, inspect token cost, and review security findings from CLI or UI.

    [:octicons-arrow-right-24: Features](features.md) · [Workflows](usage.md) · [CLI reference](handbook/reference/CLI_REFERENCE.md)

-   :material-book-open-variant:{ .lg .middle } **Going deeper**

    ---

    Explore system architecture, contributor standards, and troubleshooting guides.

    [:octicons-arrow-right-24: Architecture](handbook/architecture.md) · [Contributing](handbook/contributing.md) · [Support](handbook/support.md)

</div>

## How Chakshu works

```mermaid
flowchart LR
    A["Agent Logs<br/>Codex · Claude Code · Gemini · Cursor"] -->|"1s poll + byte-offset"| B["chakshu start / daemon<br/>Policy · Audit · Guardrails"]
    B --> C[("SQLite<br/>~/.chakshu/chakshu.db")]
    C --> D["Terminal CLI<br/>logs · search · stats · audit"]
    C --> E["Embedded Web UI<br/>http://127.0.0.1:7777"]
```

## Why Chakshu?

After an agent runs, it is hard to answer basic questions:

- What did it execute, and what output did it produce?
- Did it touch `.env` or SSH keys, run `rm -rf` or `git reset --hard`, or leak a credential?
- How many tokens and how much estimated cost did each model use?
- Is it stuck in a retry loop, growing its context, or opening outbound connections?
- When did it ask for approval, and what happened next?

Chakshu records, correlates, and audits that activity in one place on your machine.

## Design principles

- **Not a proxy.** Chakshu does not intercept or proxy agent traffic. It reads transcripts and local process and socket state.
- **Agent-agnostic.** Adapters discover logs for Codex, Claude Code, Gemini CLI / Antigravity, and Cursor.
- **Local only.** Data stays in `~/.chakshu/`. Chakshu does not upload telemetry.
- **One binary.** The backend is pure Go (`modernc.org/sqlite`, no CGO). The Next.js dashboard is embedded in that binary.

## What to read next

| Goal | Page |
| :--- | :--- |
| Check that your machine can build Chakshu | [Prerequisites](prerequisites.md) |
| Build and run it | [Installation](installation.md) and [Quick start](quick-start.md) |
| Change the port, database path, or colors | [Configuration](configuration.md) |
| Fix a stale daemon or empty logs | [Troubleshooting and FAQ](handbook/support.md) |
| Change the code | [Contributing](handbook/contributing.md) |
| Publish this website | [Publish this site](publishing.md) |
