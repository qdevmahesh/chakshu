# Getting Support for Chakshu

Thank you for using Chakshu! This document explains how to seek help, report bugs, ask questions, and troubleshoot common issues.

---

## Channels for Help

### 1. Documentation & Architecture
Before opening an issue, check if your question is covered in the project documentation:
- [README.md](README.md): Quick start, CLI commands, and dashboard guide.
- [ARCHITECTURE.md](ARCHITECTURE.md): Internal design, data flows, and subsystem architecture.
- [CONTRIBUTING.md](CONTRIBUTING.md): Build instructions and contribution guidelines.

### 2. GitHub Issues
- **Bug Reports:** If you encountered unexpected behavior or a crash, please submit a [Bug Report](https://github.com/qdevmahesh/chakshu/issues/new?template=bug_report.yml).
- **Feature Requests:** If you want to request a new adapter, command, or dashboard feature, please submit a [Feature Request](https://github.com/qdevmahesh/chakshu/issues/new?template=feature_request.yml).
- **Security Inquiries:** For potential vulnerabilities, follow [SECURITY.md](SECURITY.md) and use GitHub Private Vulnerability Reporting.

---

## Troubleshooting Common Issues

### 1. "daemon already running (pid XXXX)"
If a previous daemon crashed or left a stale PID file:
```bash
./chakshu stop
# If the process is no longer running, delete the stale pid file:
rm -f ~/.chakshu/chakshu.pid
./chakshu daemon
```

### 2. Dashboard port already in use
By default, `chakshu start` and `chakshu ui` bind to port `7777`. If port 7777 is busy:
```bash
./chakshu start --port 9090
```

### 3. Agent transcript logs not appearing
Check that your agent is writing logs to its default path:
- **Codex:** `~/.codex/sessions/**/rollout-*.jsonl`
- **Claude Code:** `~/.claude/projects/*/*.jsonl`
- **Gemini CLI / Antigravity:** `~/.gemini/antigravity-cli/brain/**/*.jsonl`, `~/.gemini/sessions/**/*.jsonl`
- **Cursor IDE:** `~/.cursor/{projects,chats,sessions}/**/*.jsonl`

`chakshu start` watches those directories and serves the dashboard. `chakshu daemon` watches transcripts only; add `--network` if you also want passive network polling. You can manually import past transcripts anytime:

```bash
./chakshu import <path-to-transcript.jsonl> --agent <codex|claude-code|gemini|cursor>
```

### 4. Where did my data go?
Chakshu writes its SQLite database, PID file, and snapshots under `~/.chakshu/`. The database path is `~/.chakshu/chakshu.db` unless `CHAKSHU_DB` is set. Nothing is uploaded.

---

## FAQ

### Does Chakshu sit between my agent and the model API?
No. Chakshu is not a proxy. It reads local transcript files and local process or socket state. It does not intercept agent traffic.

### Do I need an API key to run it?
No. Install, `chakshu start`, logs, search, audit, and the dashboard all work offline. API keys are used only if you turn on the optional LLM-as-a-Judge in Skill Intelligence, which is disabled by default. See the [Skill Intelligence guide](docs/guides/SKILL_INTELLIGENCE_GUIDE.md).

### How do I stop it?
Press `Ctrl+C` in the terminal running `chakshu start` or `chakshu daemon`, or run `./chakshu stop` from another terminal.

### Which agents are supported?
Codex, Claude Code, Gemini CLI / Antigravity, and Cursor IDE. Paths and adapter names are listed in [Agent Adapters, Telemetry, Import & Export](docs/guides/AGENTS_AND_TELEMETRY.md).
