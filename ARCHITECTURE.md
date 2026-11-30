# Chakshu Architecture Specification

This document details the architectural design, component interactions, data pipelines, and security mechanisms of **Chakshu**.

---

## High-Level System Architecture

Chakshu is designed as a local-first, zero-proxy, single-binary monitoring and observability system for AI coding agents.

```mermaid
flowchart TD
    subgraph AgentEnvironment["Agent Environment (Local Host)"]
        Codex["OpenAI Codex (~/.codex)"]
        Claude["Claude Code (~/.claude)"]
        Gemini["Gemini CLI / Antigravity (~/.gemini)"]
    end

    subgraph ChakshuDaemon["Chakshu Daemon (Background Process)"]
        Watcher["Watcher / Poller (internal/watcher)"]
        Adapters["Agent Adapters (internal/adapter)"]
        AuditEngine["Audit & Chaining Engine (internal/audit)"]
        PolicyEngine["Policy Engine (internal/policy)"]
        IncidentMgr["Incident Manager (internal/incident)"]
        Store["SQLite Engine (modernc.org/sqlite, ~/.chakshu/chakshu.db)"]
    end

    subgraph UserInterfaces["User Interfaces"]
        CLI["Terminal CLI (cmd/chakshu)"]
        WebUI["Embedded Web UI (internal/ui - Next.js)"]
        Export["JSON / CSV Exporter (internal/exporter)"]
    end

    Codex -->|Append JSONL| Watcher
    Claude -->|Append JSONL| Watcher
    Gemini -->|Append JSONL| Watcher

    Watcher --> Adapters
    Adapters -->|ToolCall records| Store
    Adapters -->|ToolCall records| AuditEngine
    AuditEngine -->|SecurityEvent records| Store
    AuditEngine --> PolicyEngine
    PolicyEngine -->|Violations| IncidentMgr
    IncidentMgr --> Store

    Store --> CLI
    Store --> WebUI
    Store --> Export
```

---

## Core Components

### 1. Watcher (`internal/watcher`)
- Continuously polls known agent transcript directories for file changes.
- Tracks exact byte offsets per file in the SQLite `files` table.
- Tolerates log rotations, file truncation, and daemon restarts with zero event duplication.

### 2. Adapters (`internal/adapter`)
- **Codex Adapter:** Parses Codex session rollout logs, extracts bash execution, skill invocations, and user prompt turns.
- **Claude Code Adapter:** Extracts assistant tool use blocks, tool results, API token usage metadata (`input_tokens`, `output_tokens`), and chat conversations.
- **Gemini CLI / Antigravity Adapter:** Parses multi-agent JSONL transcripts, steps, subagent delegations, and model execution metrics.

### 3. Store (`internal/store`)
- Implemented with pure Go SQLite (`modernc.org/sqlite`), eliminating CGO dependencies and enabling seamless cross-compilation.
- Stores normalized `ToolCall`, `SecurityEvent`, `Incident`, `MCPServerRecord`, `SkillRecord`, `PluginRecord`, and `files` offsets.
- Automatically executes migrations on startup to ensure backwards and forwards schema compatibility.

### 4. Security & Audit Engine (`internal/audit`)
- Analyzes every tool call in real time against high-risk operational patterns:
  - Destructive filesystem operations (`rm -rf`, disk wipes, force git operations).
  - Piped remote shell execution (`curl | bash`, `wget | sh`).
  - Sensitive credential leaks (`.env` file exposure, private keys, API secrets).
  - Path traversal and unauthorized filesystem escape.
- **Chaining Engine (`chainer.go`):** Identifies multi-step attack vectors (e.g., reading a credential file followed immediately by an outbound network call).

### 5. Policy Engine & Incident Management (`internal/policy`, `internal/incident`)
- Evaluates actions against defined security policies.
- Automatically flags incidents and computes risk severity levels (INFO, LOW, MEDIUM, HIGH, CRITICAL).
- Provides agent process discovery (`ps`) and process lifecycle controls (`kill`, `terminate`, `pause`, `resume`) that strictly validate process identity before executing OS signals.

### 6. Embedded Web UI (`internal/ui` & `web/`)
- Modern Next.js 16 (React 19 + TypeScript) dashboard statically compiled and embedded into the Go binary using `embed.FS`.
- Communicates with local REST endpoints (`/api/calls`, `/api/stats`, `/api/sessions`, `/api/session`, `/api/audit`, `/api/mcp`, `/api/skills`, `/api/plugins`, `/api/processes`, `/api/meta`).
- Client-side hash routing (`#/sessions/:id`, `#/calls`, `#/audit`, `#/plugins`) ensuring robust page refreshes on static servers.
- Automatic polling suspension when browser tab is inactive (Pause-on-Blur).

### 7. Plugin Engine & Discovery Catalog (`internal/plugin`)
- Passively discovers installed plugins and extensions across Antigravity, Claude Code, Gemini CLI, Cursor, and workspace environments.
- Parses plugin manifests (`plugin.json`, `gemini-extension.json`, `.claude-plugin/plugin.json`, and declared `plugins.json`).
- Automatically catalogs bundled components:
  - **Skills:** `skills/*/SKILL.md`
  - **Rules:** `rules/*.md`
  - **MCP Servers:** `mcp_config.json`
  - **Lifecycle Hooks:** `hooks.json`
- Executes static supply-chain security analysis (detecting hazardous shell commands, unredacted API secrets, prompt injections) and computes deterministic cryptographic SHA-256 fingerprints.

---

## Data Flow Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Agent as AI Coding Agent
    participant File as Agent Transcript (.jsonl)
    participant Watcher as Chakshu Watcher
    participant Adapter as Agent Adapter
    participant Audit as Security Audit Engine
    participant Store as SQLite Store
    participant UI as Chakshu Web / CLI

    Agent->>File: Write tool call / completion
    Watcher->>File: Poll & read new bytes from saved offset
    Watcher->>Adapter: Parse transcript line
    Adapter-->>Watcher: Return normalized ToolCall
    Watcher->>Audit: Audit ToolCall for security anomalies
    Audit-->>Watcher: Return SecurityEvent / Incident findings
    Watcher->>Store: Commit ToolCalls, SecurityEvents & new offset (Tx)
    UI->>Store: Query calls, stats, or security events
    Store-->>UI: Return formatted results
```

---

## Security Boundaries & Guarantees

1. **Zero External Telemetry:** All database transactions and logs are confined to `~/.chakshu/`.
2. **Read-Only Observation:** The watcher opens agent transcript files in read-only mode (`os.O_RDONLY`).
3. **Safe Redaction:** Secrets detected in tool inputs or outputs are redacted with semantic tokens (e.g. `[SECRET:AUTH_TOKEN]`) before display.
4. **Process Validation:** Agent killswitch mechanisms inspect process executable names and command lines to prevent terminating non-agent processes.
