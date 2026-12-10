---
title: Contributors
description: Meet the people behind Chakshu and learn how to contribute code, documentation, and issue reports.
---

# Contributors

Chakshu is built in the open under the [MIT License](https://github.com/qdevmahesh/chakshu/blob/chakshu/LICENSE). Every bug report, documentation fix, adapter improvement, and security audit helps make AI coding agents safer and easier to observe.

## Maintainers & contributors

- **Live contributor graph:** [github.com/qdevmahesh/chakshu/graphs/contributors](https://github.com/qdevmahesh/chakshu/graphs/contributors)
- **Open pull requests:** [github.com/qdevmahesh/chakshu/pulls](https://github.com/qdevmahesh/chakshu/pulls)
- **Good first issues:** [Open issues](https://github.com/qdevmahesh/chakshu/issues)

<div class="grid cards" markdown>

-   **Code & Adapters**

    ---

    Add or refine transcript adapters (`Codex`, `Claude Code`, `Gemini CLI`, `Cursor`), CLI commands, or embedded UI views.

    [Contributing guide](handbook/contributing.md) · [Architecture](handbook/architecture.md)

-   **Documentation & Guides**

    ---

    Improve getting-started pages in `docs-site/content/` or canonical feature guides under `docs/guides/` and `docs/reference/`.

    [Publish this site](publishing.md) · [Community](community.md)

-   **Security & Governance**

    ---

    Report vulnerabilities privately through GitHub Security Advisories and review project decision-making standards.

    [Security policy](handbook/security.md) · [Governance](handbook/governance.md)

</div>

## Before opening a pull request

1. Read the [Contributing guide](handbook/contributing.md) and [Code of conduct](handbook/code-of-conduct.md).
2. Run the Go and web verification gates from the repository root:

```bash
gofmt -w .
go vet ./...
go test -race -count=1 ./...
```

3. If you edited `docs-site/` or `docs/`, verify the strict documentation build:

```bash
make docs
```
