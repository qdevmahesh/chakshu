# Claude Code Instructions (CLAUDE.md)

This file contains concise instructions and project standards for Claude Code.

---

## Commands

```bash
# Build
go build -o chakshu ./cmd/chakshu

# Test
go test -count=1 ./...
go test -race ./...

# Code Quality & Format
gofmt -w .
go vet ./...

# Frontend (web/)
cd web && npx tsc --noEmit && npm run build && cd ..

# Run CLI Commands
./chakshu daemon
./chakshu logs 20
./chakshu search "query"
./chakshu stats
./chakshu memory
./chakshu decisions
./chakshu mcp-memory
./chakshu eval --ci
./chakshu rollback --list
./chakshu approvals
./chakshu audit
./chakshu plugins
./chakshu audit-plugins
./chakshu ui
```

---

## Architecture & Code Map

- `cmd/chakshu/`: CLI command entry points (`main.go`, `eval_ci.go`).
- `internal/adapter/`: Transcript parsers (`codex`, `claudecode`, `gemini`, `cursor`, plus `generic` universal JSON/JSONL fallback). Implement the `Adapter` interface.
- `internal/approval/`: Passive approval extraction, correlation, and risk classification.
- `internal/watcher/`: Incremental log polling with byte-offset checkpointing and runaway-loop/token-burn guardrails.
- `internal/store/`: SQLite storage (`modernc.org/sqlite`, zero CGO, `FTS5` full-text search).
- `internal/audit/`: Anomaly detection rules (`audit.go`) and SHA-256 chain correlation (`chainer.go`).
- `internal/evaluation/`: Skill intelligence, benchmarks, deterministic scoring, comparisons, and judge.
- `internal/incident/`: Process discovery (RSS RAM tracking) and emergency controls.
- `internal/mcpserver/`: Local stdio JSON-RPC 2.0 MCP memory server (`chakshu mcp-memory`).
- `internal/memory/`: 3-tier memory engine (context saturation, growth trajectory, bloat hotspots, persistent rule discovery, token tax, and decision ledger reconciliation).
- `internal/network/`: Passive agent-only OS socket attribution, provider classification, and upload-spike detection (`chakshu network`).
- `internal/plugin/`: Installed agent plugin discovery, bundle capability cataloging, and supply-chain auditing.
- `internal/snapshot/`: Content-addressed pre-execution file snapshots (`snapshot-hook`) and `rollback`.
- `internal/ui/`: Embedded dashboard server serving Next.js static build from `dist/`.
- `web/`: Next.js 16 + React 19 + TypeScript dashboard. Statically exported to `internal/ui/dist/`.

---

## Key Constraints

1. **Zero CGO:** Never import CGO packages. Keep backend cross-compilable pure Go.
2. **Local Isolation:** Runtime databases and PID files belong strictly in `~/.chakshu/`.
3. **No Unattended Destructive Ops:** Never run `rm -rf`, `git reset --hard`, or `git push` without user confirmation.
4. **Deterministic Tests:** Never write test files into real user directories. Always use `t.TempDir()`.
5. **Format & Vet:** Always format with `gofmt` and ensure `go vet ./...` passes cleanly before completing tasks.
