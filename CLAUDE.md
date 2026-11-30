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
./chakshu stats
./chakshu audit
./chakshu plugins
./chakshu audit-plugins
./chakshu ui
```

---

## Architecture & Code Map

- `cmd/chakshu/`: CLI command entry points.
- `internal/adapter/`: Transcript parsers (`codex`, `claudecode`, `gemini`). Implement the `Adapter` interface.
- `internal/watcher/`: Incremental log polling with byte-offset checkpointing.
- `internal/store/`: SQLite storage (`modernc.org/sqlite`, zero CGO).
- `internal/audit/`: Anomaly detection rules (`audit.go`) and chain correlation (`chainer.go`).
- `internal/incident/`: Process discovery and emergency controls.
- `internal/plugin/`: Installed agent plugin discovery, bundle capability cataloging, and supply-chain auditing.
- `internal/ui/`: Embedded dashboard server serving Next.js static build from `dist/`.
- `web/`: Next.js 16 + React 19 + TypeScript dashboard. Statically exported to `internal/ui/dist/`.

---

## Key Constraints

1. **Zero CGO:** Never import CGO packages. Keep backend cross-compilable pure Go.
2. **Local Isolation:** Runtime databases and PID files belong strictly in `~/.chakshu/`.
3. **No Unattended Destructive Ops:** Never run `rm -rf`, `git reset --hard`, or `git push` without user confirmation.
4. **Deterministic Tests:** Never write test files into real user directories. Always use `t.TempDir()`.
5. **Format & Vet:** Always format with `gofmt` and ensure `go vet ./...` passes cleanly before completing tasks.
