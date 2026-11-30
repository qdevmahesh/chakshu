# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- Installed Plugin Store & Supply-Chain Discovery Catalog (`internal/plugin`): passive multi-agent plugin discovery (Antigravity, Claude Code, Gemini CLI, Cursor), manifest parsing (`plugin.json`, `gemini-extension.json`, `.claude-plugin/plugin.json`), bundled capability inspection (Skills, Rules, MCP, Hooks), and static security auditing.
- CLI subcommands `chakshu plugins` and `chakshu audit-plugins` for terminal inventory and integrity audits.
- SQLite `plugin_inventory` persistence table with automated schema migrations.
- REST API endpoints `/api/plugins` and `/api/plugins/detail`.
- Interactive App-Store web dashboard (`web/components/PluginStoreView.tsx`) with search, agent/trust/capability filters, and deep-dive inspection modals.
- Verified sample plugins under `.agents/plugins/` (Developer Toolkit, Security Sentinel, Gemini Code Assist, Claude Git Companion).
- Complete open-source governance suite (`CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`, `GOVERNANCE.md`, `ARCHITECTURE.md`, `ROADMAP.md`).
- Multi-agent specifications for OpenAI Codex, Claude Code (`CLAUDE.md`), Cursor IDE (`.cursor/rules/`), and GitHub Copilot (`.github/copilot-instructions.md`).
- Structured `.agents/` directory containing role definitions, reusable skills, guardrails, and operational workflows.
- Developer experience tooling: `Makefile`, `.editorconfig`, `.env.example`, and `.githooks/pre-commit`.
- Unit tests for `internal/watcher`, `internal/pidfile`, and `internal/event` achieving 100% package test presence.
- GitHub Actions workflows for multi-platform CI, CodeQL static security analysis, dependency review, and automated releases.

### Fixed
- Fixed unreachable code error in `internal/audit/audit.go` reported by `go vet`.
- Standardized Go code formatting across all packages with `gofmt`.

---

## [1.0.0] - 2026-11-30

### Added
- Local-first background watcher daemon with transactional byte-offset checkpointing (`chakshu daemon`, `chakshu stop`, `chakshu reset`).
- Multi-agent transcript adapters for Codex, Claude Code, and Gemini CLI / Antigravity.
- Real token accounting (`input_tokens`, `output_tokens`) and blended model pricing estimation.
- Terminal CLI inspection commands (`logs`, `tail`, `stats`, `count`, `import`, `export`).
- Security and safety audit engine (`chakshu audit`, `audit-mcp`, `audit-skills`) detecting destructive shell commands, credential leaks, remote scripts, and chained attack events.
- Agent process discovery and emergency lifecycle controls (`chakshu ps`, `chakshu kill`).
- Embedded single-binary Next.js web dashboard (`chakshu ui`) with client-side hash routing, model-wise telemetry breakdown, and dark/light mode themes.
