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
| Cursor IDE | `cursor` | `~/.cursor/{projects,chats,sessions}/**/*.jsonl` | Implemented |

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
