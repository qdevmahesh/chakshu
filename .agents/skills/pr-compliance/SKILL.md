---
name: pr-compliance
description: Enforce DCO Signed-off-by trailers, Conventional Commits, and pre-PR checks before committing or raising pull requests.
---

# PR & Commit Compliance Skill

Use this skill whenever creating commits or raising pull requests in this repository to ensure the `Compliance & Secret Scanning` DCO workflow passes.

## Procedure

1. **Always Sign Off Commits (DCO):**
   Every commit in a PR must include a `Signed-off-by: Name <email>` trailer. Always pass `-s` / `--signoff`:
   ```bash
   git commit -s -m "fix(scope): concise description"
   ```

2. **Follow Conventional Commits:**
   Use standard prefixes: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.

3. **Verify DCO Before Pushing:**
   Confirm every commit ahead of the base branch has a `Signed-off-by` trailer:
   ```bash
   git log --no-merges --format='%H %B' origin/chakshu..HEAD
   ```

4. **Fixing Missing Sign-Off:**
   If an unmerged PR commit is missing `Signed-off-by`, amend it locally and (with explicit maintainer approval per `AGENTS.md`) force-push with lease:
   ```bash
   git commit --amend --no-edit -s
   git push --force-with-lease origin <branch>
   ```
