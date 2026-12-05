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
- **Gemini CLI / Antigravity:** `~/.gemini/antigravity-cli/brain/**/*.jsonl`

You can manually import past transcripts anytime:
```bash
./chakshu import <path-to-transcript.jsonl> --agent <codex|claude-code|gemini>
```
