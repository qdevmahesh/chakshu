## Summary

<!-- Briefly describe what this PR changes and why it is needed. -->

- **What:**
- **Why:**
- **Related Issue / PR:** Fixes #

---

## Change Type

- [ ] Feature (`feat:`)
- [ ] Bug fix (`fix:`)
- [ ] Refactoring (`refactor:`)
- [ ] Performance improvement (`perf:`)
- [ ] Documentation (`docs:`)
- [ ] Tests (`test:`)
- [ ] Infrastructure / DevOps (`chore:` / `ci:`)
- [ ] Security
- [ ] Breaking change

---

## Implementation Details

<!-- Explain the technical approach, key architectural decisions, and any dependency or configuration changes. -->

### Subsystems Affected

- [ ] `cmd/chakshu` (CLI commands & flags)
- [ ] `internal/adapter` / `internal/watcher` / `internal/importer` (Transcript ingestion & guardrails)
- [ ] `internal/store` (SQLite persistence & FTS5)
- [ ] `internal/intel` / `internal/ingest` / `internal/memory` (Context graph & 3-tier memory)
- [ ] `internal/mcp` / `internal/mcpserver` / `internal/plugin` / `internal/skill` (MCP, plugins & skills)
- [ ] `internal/audit` / `internal/policy` / `internal/incident` / `internal/network` (Security, policy & process controls)
- [ ] `internal/approval` / `internal/evaluation` / `internal/snapshot` (Approvals, benchmarking & rollback)
- [ ] `internal/ui` / `web/` (Embedded HTTP API, Next.js dashboard & `internal/ui/dist/`)
- [ ] `docs/` / `docs-site/` / `.github/` (Documentation, MkDocs & workflows)

---

## Testing

- [ ] Unit tests added/updated (`*_test.go`)
- [ ] Integration / API tests added/updated
- [ ] Existing tests passing
- [ ] Manual testing completed
- [ ] Edge cases considered (deterministic tests using `t.TempDir()` / `t.Setenv()`, no user home-dir assumptions)

<details>
<summary>Verification commands for this repository</summary>

```bash
# Go formatting, static analysis, and race-enabled test suite
gofmt -w .
go vet ./...
go test -race -count=1 ./...

# Pure Go build (zero CGO)
CGO_ENABLED=0 go build -o chakshu ./cmd/chakshu

# Web UI (required when modifying web/; syncs internal/ui/dist/)
cd web && npx tsc --noEmit && npm run build && cd ..

# Documentation freshness & MkDocs strict build (when modifying docs or APIs)
python3 scripts/check-docs.py
```

</details>

---

## Screenshots / Logs

<!-- Attach UI screenshots, CLI output, or benchmark/test logs where applicable. -->

---

## Breaking Changes

<!-- Describe any breaking changes, migration requirements, or backward compatibility considerations. Leave "None" if not applicable. -->

None.

---

## Security & Performance

- [ ] No secrets, credentials, `.env` keys, or machine-specific paths committed (Gitleaks clean)
- [ ] Untrusted transcript/skill/MCP/plugin inputs handled safely with secret redaction
- [ ] Zero CGO dependencies introduced (`modernc.org/sqlite` preserved)
- [ ] Performance impact, resource cleanup, and error handling evaluated

---

## Documentation & Compliance

- [ ] Documentation updated (`README.md`, `ARCHITECTURE.md`, `docs/`, or `AGENTS.md` where applicable)
- [ ] REST API (`docs/guides/WEB_DASHBOARD.md`) / CLI (`docs/reference/CLI_REFERENCE.md`) docs updated if routes or flags changed
- [ ] All commits use Conventional Commits (`feat:`, `fix:`, `docs:`, etc.) and include DCO sign-off (`git commit -s`)
- [ ] I have the right to submit this contribution and agree it is licensed under the project's [MIT License](../LICENSE)

---

## Reviewer Checklist

- [ ] Code follows repository Go (`gofmt`, doc comments) and TypeScript conventions
- [ ] Changes are scoped appropriately with no unrelated or unnecessary dependencies
- [ ] Tests provide sufficient coverage without relying on external state or network access
- [ ] CI checks pass (`CI`, `Compliance & Secret Scanning`, `Deploy GitHub Pages`)
