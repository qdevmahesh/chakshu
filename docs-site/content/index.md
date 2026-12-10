---
title: Chakshu — Guardian Eye for AI Agents
description: Local-first observability and security monitoring for Codex, Claude Code, Gemini CLI, and Cursor. Install the single binary and open the dashboard.
hide:
  - navigation
  - toc
---

<div class="ck-home-hero">
  <div>
    <span class="ck-home-eyebrow">Local-first · Single Go binary · Zero CGO</span>
    <h1>Observability and security for AI coding agents</h1>
    <p class="ck-home-lead">
      Chakshu (<strong>चक्षु</strong>) reads local transcripts from <strong>Codex</strong>, <strong>Claude Code</strong>, <strong>Gemini CLI / Antigravity</strong>, and <strong>Cursor IDE</strong>—recording tool calls, shell commands, token cost, memory growth, approvals, and security findings in <code>~/.chakshu/chakshu.db</code>.
    </p>
    <div class="ck-home-actions">
      <a class="md-button md-button--primary" href="quick-start/">Quick start</a>
      <a class="md-button" href="installation/">Install</a>
      <a class="md-button" href="handbook/reference/CLI_REFERENCE/">CLI reference</a>
    </div>
  </div>
  <div class="ck-home-terminal">
    <div class="ck-home-terminal__bar">
      <span>Quick install &amp; launch</span>
      <span>bash</span>
    </div>
    <div class="ck-home-terminal__body" markdown="1">

```bash
brew install qdevmahesh/tap/chakshu
chakshu start
# Dashboard live at http://127.0.0.1:7777
```

    </div>
  </div>
</div>

<div class="ck-home-strip">
  <div class="ck-home-stat">
    <div class="ck-home-stat__label">Supported Agents</div>
    <div class="ck-home-stat__value">Codex · Claude · Gemini · Cursor</div>
  </div>
  <div class="ck-home-stat">
    <div class="ck-home-stat__label">Storage</div>
    <div class="ck-home-stat__value">Local SQLite + FTS5</div>
  </div>
  <div class="ck-home-stat">
    <div class="ck-home-stat__label">Architecture</div>
    <div class="ck-home-stat__value">Pure Go + Embedded UI</div>
  </div>
  <div class="ck-home-stat">
    <div class="ck-home-stat__label">Network Model</div>
    <div class="ck-home-stat__value">Zero proxy · Disk-only tailing</div>
  </div>
</div>

## Choose your path

<div class="ck-pathways">
  <div class="ck-pathway">
    <div>
      <h3>Getting Started</h3>
      <p>Verify Go prerequisites, compile the single binary with zero CGO, and launch the local watcher and web dashboard on port 7777.</p>
    </div>
    <div class="ck-pathway__links">
      <a href="prerequisites/">Prerequisites</a>
      <a href="installation/">Installation</a>
      <a href="quick-start/">Quick start</a>
      <a href="configuration/">Configuration</a>
    </div>
  </div>
  <div class="ck-pathway">
    <div>
      <h3>Core Observability</h3>
      <p>Search tool calls across agents, track human approvals, inspect context memory saturation, and audit security findings.</p>
    </div>
    <div class="ck-pathway__links">
      <a href="features/">Features</a>
      <a href="usage/">Workflows</a>
      <a href="handbook/guides/SECURITY_AND_INCIDENTS/">Security</a>
      <a href="handbook/guides/MEMORY_ANALYTICS/">Memory</a>
    </div>
  </div>
  <div class="ck-pathway">
    <div>
      <h3>Reference &amp; Project</h3>
      <p>Browse every CLI flag, explore the system architecture, review release history, and read contributor guidelines.</p>
    </div>
    <div class="ck-pathway__links">
      <a href="handbook/reference/CLI_REFERENCE/">CLI Reference</a>
      <a href="handbook/architecture/">Architecture</a>
      <a href="handbook/changelog/">Changelog</a>
      <a href="handbook/support/">FAQ</a>
    </div>
  </div>
</div>

## How Chakshu works

```mermaid
flowchart LR
    A["Agent Logs<br/>Codex · Claude Code · Gemini · Cursor"] -->|"1s poll + byte-offset"| B["chakshu start / daemon<br/>Policy · Audit · Guardrails"]
    B --> C[("SQLite<br/>~/.chakshu/chakshu.db")]
    C --> D["Terminal CLI<br/>logs · search · stats · audit"]
    C --> E["Embedded Web UI<br/>http://127.0.0.1:7777"]
```

## 45-second demo

<figure class="ck-screenshot">
  <video controls preload="metadata" poster="assets/screenshots/workspace.png">
    <source src="assets/chakshu-demo.mov" type="video/quicktime" />
    <source src="assets/chakshu-demo.mov" type="video/mp4" />
    Your browser does not support embedded QuickTime/MP4 video. <a href="assets/chakshu-demo.mov">Download the 45-second demo video</a>.
  </video>
  <figcaption><strong>Chakshu in 45 seconds</strong> — Live agent tracing, token &amp; cost telemetry, security audits, and the embedded web dashboard.</figcaption>
</figure>

## Embedded dashboard showcase

<figure class="ck-screenshot">
  <img src="assets/screenshots/workspace.png" alt="Chakshu Workspace & Session Cockpit" />
  <figcaption><strong>Workspace &amp; Session Cockpit</strong> — Session timeline, execution trace, token/cost breakdown, and live context saturation rail. <a href="features/">Explore all 7 views →</a></figcaption>
</figure>

## Design principles

- **Not a proxy.** Chakshu does not intercept or proxy agent traffic. It reads transcripts and local process and socket state from disk.
- **Agent-agnostic.** Dedicated adapters normalize transcripts for Codex, Claude Code, Gemini CLI / Antigravity, and Cursor IDE.
- **Local only.** Telemetry stays in `~/.chakshu/chakshu.db`. Nothing is uploaded to external servers.
- **One binary.** The backend is pure Go (`modernc.org/sqlite`, zero CGO) with the Next.js dashboard embedded directly in the binary.

## Jump to a task

| Goal | Page |
| :--- | :--- |
| Check that your machine can build Chakshu | [Prerequisites](prerequisites.md) |
| Build and run it | [Installation](installation.md) and [Quick start](quick-start.md) |
| Change the port, database path, or colors | [Configuration](configuration.md) |
| Fix a stale daemon or empty logs | [Troubleshooting and FAQ](handbook/support.md) |
| See recent changes and releases | [Changelog](handbook/changelog.md) |
| Contribute code, docs, or bug reports | [Contributors](contributors.md) |
| Publish or customize this site | [Publish this site](publishing.md) |
