---
name: docs-refresh
description: Audit, add, and synchronize repository documentation, guides, MkDocs site, and freshness checks with the current implementation.
---

# Documentation Refresh & Authoring Skill

Use this skill when adding new documentation or synchronizing existing docs with recent code changes in **Chakshu**.

## Procedure

1. **Inspect Recent Code Changes:**
   Review recent commits and changed files against the base branch (`chakshu`):
   ```bash
   git log -n 10 --stat --oneline
   git diff --stat origin/chakshu...HEAD
   ```

2. **Verify Source-of-Truth Surfaces:**
   Cross-check the implementation before writing or updating any documentation:
   - **CLI commands & flags:** `cmd/chakshu/main.go` and `cmd/chakshu/eval_ci.go` -> `docs/reference/CLI_REFERENCE.md`, `AGENTS.md`, `CONTRIBUTING.md`
   - **Environment variables:** `os.Getenv("CHAKSHU_*")` across `cmd/` and `internal/` -> `docs/reference/CLI_REFERENCE.md`, `docs-site/content/configuration.md`
   - **REST API routes & Web UI views:** `HandleFunc("/api/...")` in `internal/ui/` and routes/subtabs in `web/lib/router.ts` -> `docs/guides/WEB_DASHBOARD.md`, `ARCHITECTURE.md`
   - **Agent adapters & store tables:** `internal/adapter/` and `internal/store/` -> `docs/guides/AGENTS_AND_TELEMETRY.md`, `ARCHITECTURE.md`, `CLAUDE.md`, `CONTRIBUTING.md`

3. **Add or Update Documentation:**
   - Keep edits minimal, accurate, and aligned with verified code behavior—never document unverified features.
   - Update existing guides under `docs/guides/` and `docs/reference/` rather than creating duplicate files.
   - Keep `docs-site/content/` consistent (`docs-site/hooks.py` copies `docs/` into `docs-site/content/handbook/` at build time).

4. **Validate Documentation Freshness:**
   Run the repository freshness checker to validate Go version, CLI commands, environment variables, API routes, and relative Markdown links:
   ```bash
   python3 scripts/check-docs.py
   ```

5. **Rebuild MkDocs Site (when `.venv` is available):**
   ```bash
   docs-site/.venv/bin/mkdocs build -f docs-site/mkdocs.yml
   ```
