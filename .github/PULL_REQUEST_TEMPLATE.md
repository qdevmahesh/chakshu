## Description

<!-- Provide a brief description of the changes introduced by this pull request. -->

Fixes #(issue)

## Type of Change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that would cause existing functionality to not work as expected)
- [ ] Documentation update
- [ ] Code refactoring or performance optimization
- [ ] CI/CD or developer tooling improvement

## Subsystems Affected

- [ ] `cmd/chakshu` (CLI entry point)
- [ ] `internal/adapter` (Agent transcript parsers)
- [ ] `internal/audit` (Security audit engine)
- [ ] `internal/store` (SQLite persistence)
- [ ] `internal/incident` (Agent killswitch & incident tracking)
- [ ] `internal/ui` / `web/` (Web dashboard & REST API)
- [ ] Documentation & Agent configurations

## Quality Checklist

- [ ] Code follows project Go formatting (`gofmt -w .`) and static analysis (`go vet ./...`).
- [ ] Unit tests added or updated for all modified packages (`go test -race ./...`).
- [ ] If modifying `web/`, TypeScript typecheck (`npx tsc --noEmit`) and static build (`npm run build`) pass.
- [ ] Zero CGO dependencies introduced.
- [ ] No secrets, credentials, or machine-specific paths committed.
- [ ] Relevant documentation updated (`README.md`, `ARCHITECTURE.md`, `CHANGELOG.md`).
- [ ] Conventional Commit message used (`feat:`, `fix:`, `docs:`, etc.).
- [ ] I have the right to submit this contribution and agree it is licensed under the project's [MIT License](../LICENSE).
