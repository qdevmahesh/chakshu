---
title: Supported agents
description: Transcript paths and adapter names for Codex, Claude Code, Gemini CLI, and Cursor.
---

# Supported agents

Chakshu discovers logs itself. You do not add an agent config file. Point `chakshu import` at a file only when the transcript lives outside these directories.

| Agent | Adapter name | Where logs are read | Status |
| :--- | :--- | :--- | :--- |
| Codex | `codex` | `~/.codex/sessions/**/rollout-*.jsonl` | Implemented |
| Claude Code | `claude-code` | `~/.claude/projects/*/*.jsonl` | Implemented |
| Gemini CLI / Antigravity | `gemini` | `~/.gemini/antigravity-cli/brain/**/*.jsonl`, `~/.gemini/sessions/**/*.jsonl` | Implemented |
| Cursor IDE & CLI | `cursor` | `~/.cursor/projects/**/*.jsonl`, `~/.cursor/chats/*/*/store.db`, `$XDG_CONFIG_HOME/cursor/chats/*/*/store.db` | Implemented |
| GitHub Copilot CLI | `copilot` | `~/.copilot/session-state/**/events.jsonl` | Implemented |
| AWS Kiro CLI | `kiro` | `~/.kiro/sessions/cli/*.jsonl`, `kiro-cli/data.sqlite3` | Implemented |
| Mistral Vibe CLI | `vibe` | `~/.vibe/logs/session(s)/*.jsonl`, `$VIBE_HOME/logs/session/*.jsonl` | Implemented |
| Augment Code CLI (Auggie) | `auggie` | `~/.augment/*.jsonl` | Implemented |
| GitLab Duo CLI | `gitlab-duo` | `~/.gitlab/duo/*.json` (`/export` bundles) | Implemented |
| Warp Agent | `warp` | `warp.sqlite` (`dev.warp.Warp-Stable` / `warp-terminal`) | Implemented |
| OpenCode | `opencode` | `~/.local/share/opencode/opencode.db` | Implemented |
| Aider | `aider` | `.aider.chat.history.md` (CWD / `CHAKSHU_WORKSPACE_ROOTS`) | Implemented |
| Goose | `goose` | `~/.local/share/goose/sessions/sessions.db`, `*.jsonl` | Implemented |
| Cline CLI | `cline` | `~/.cline/data/sessions/*/*.messages.json`, `tasks/*/api_conversation_history.json` | Implemented |
| Kilo Code CLI | `kilocode` | `~/.local/share/kilo/kilo.db`, `~/.kilocode/cli/global/tasks/*/api_conversation_history.json` | Implemented |
| OpenHands | `openhands` | `~/.openhands/conversations/*/base_state.json` + `events/event-*.json` | Implemented |
| Pi | `pi` | `~/.pi/agent/sessions/**/*.jsonl` | Implemented |
| Crush (Charm) | `crush` | `~/.local/share/crush/*.db` | Implemented |
| Continue CLI (`cn`) | `continue` | `~/.continue/sessions/*.json` | Implemented |

`chakshu start` and `chakshu daemon` poll every registered adapter root once a second and store a byte offset per file so restarts do not duplicate events.

## Import a file or directory

```bash
./chakshu import ~/.codex/sessions/
./chakshu import ~/.cursor/projects/ --agent cursor
./chakshu import /path/to/transcript.jsonl --agent claude-code --show
./chakshu import /path/to/custom-harness.jsonl --agent generic
```

If `--agent` is omitted, Chakshu matches files against all built-in adapters and falls back to the universal `generic` JSON/JSONL parser for other harnesses.

Captured fields, token handling, and export columns are documented in [Agents and telemetry](handbook/guides/AGENTS_AND_TELEMETRY.md). Adding another agent means implementing `adapter.Adapter` and registering it in `adapter.All()`, which that guide also describes.
