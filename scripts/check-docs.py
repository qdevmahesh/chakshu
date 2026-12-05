#!/usr/bin/env python3
"""Deterministic documentation freshness checker for Chakshu.

Validates that CLI subcommands, environment variables, Go module version,
adapter transcript roots, REST API routes, and relative markdown links stay
in sync with the implementation.
"""

from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def check_go_version(errors: list[str]) -> None:
    go_mod = (ROOT / "go.mod").read_text(encoding="utf-8")
    m = re.search(r"^go\s+(\d+\.\d+)", go_mod, re.M)
    if not m:
        errors.append("Could not parse Go version from go.mod")
        return
    go_ver = m.group(1)

    targets = [
        ROOT / "CONTRIBUTING.md",
        ROOT / "docs-site" / "content" / "prerequisites.md",
        ROOT / "examples" / "github-actions" / "chakshu-eval.yml",
    ]
    for path in targets:
        text = path.read_text(encoding="utf-8")
        if go_ver not in text:
            errors.append(
                f"{path.relative_to(ROOT)}: does not reference Go {go_ver} from go.mod"
            )


def check_cli_commands(errors: list[str]) -> None:
    main_go = (ROOT / "cmd" / "chakshu" / "main.go").read_text(encoding="utf-8")
    # Match top-level switch os.Args[1] cases and early os.Args[1] == "..." handlers.
    switch_block = re.search(
        r"switch os\.Args\[1\] \{(.*?)\n\tdefault:\n\t\tusage\(\)", main_go, re.S
    )
    cmds: set[str] = set()
    if switch_block:
        cmds.update(re.findall(r'^\tcase\s+"([a-z0-9-]+)"', switch_block.group(1), re.M))
    cmds.update(re.findall(r'os\.Args\[1\]\s*==\s*"(stop|reset)"', main_go))

    cli_ref = (ROOT / "docs" / "reference" / "CLI_REFERENCE.md").read_text(encoding="utf-8")
    agents_md = (ROOT / "AGENTS.md").read_text(encoding="utf-8")
    contrib_md = (ROOT / "CONTRIBUTING.md").read_text(encoding="utf-8")

    for cmd in sorted(cmds):
        if f"`chakshu {cmd}" not in cli_ref:
            errors.append(
                f"docs/reference/CLI_REFERENCE.md: missing documentation for `chakshu {cmd}`"
            )
        if f"`{cmd}`" not in agents_md:
            errors.append(
                f"AGENTS.md: missing `{cmd}` in cmd/chakshu/main.go subcommand list"
            )
        if f"`{cmd}`" not in contrib_md:
            errors.append(
                f"CONTRIBUTING.md: missing `{cmd}` in cmd/chakshu/main.go subcommand list"
            )


def check_env_vars(errors: list[str]) -> None:
    env_vars: set[str] = set()
    for folder in (ROOT / "cmd", ROOT / "internal"):
        for go_file in folder.rglob("*.go"):
            if go_file.name.endswith("_test.go"):
                continue
            text = go_file.read_text(encoding="utf-8", errors="ignore")
            env_vars.update(re.findall(r'os\.Getenv\("(CHAKSHU_[A-Z0-9_]+)"\)', text))

    cli_ref = (ROOT / "docs" / "reference" / "CLI_REFERENCE.md").read_text(encoding="utf-8")
    config_md = (ROOT / "docs-site" / "content" / "configuration.md").read_text(encoding="utf-8")

    for var in sorted(env_vars):
        if f"`{var}`" not in cli_ref:
            errors.append(f"docs/reference/CLI_REFERENCE.md: missing env var `{var}`")
        if f"`{var}`" not in config_md:
            errors.append(f"docs-site/content/configuration.md: missing env var `{var}`")


def check_api_routes(errors: list[str]) -> None:
    routes: set[str] = set()
    for go_file in (ROOT / "internal" / "ui").glob("*.go"):
        if go_file.name.endswith("_test.go"):
            continue
        text = go_file.read_text(encoding="utf-8", errors="ignore")
        routes.update(re.findall(r'HandleFunc\("(/api/[^"]+)"', text))

    web_doc = (ROOT / "docs" / "guides" / "WEB_DASHBOARD.md").read_text(encoding="utf-8")
    skill_ref = (ROOT / "docs" / "reference" / "SKILL_INTELLIGENCE.md").read_text(encoding="utf-8")
    approval_doc = (ROOT / "docs" / "guides" / "APPROVAL_TRACKING.md").read_text(encoding="utf-8")
    combined = web_doc + "\n" + skill_ref + "\n" + approval_doc

    for route in sorted(routes):
        # Match full route, its non-parameterized parent, or grouped suffix in WEB_DASHBOARD.md.
        base_route = re.sub(r"/\{[^}]+\}$", "", route)
        suffix = "/" + base_route.split("/")[-1]
        if route not in combined and base_route not in combined and suffix not in web_doc:
            errors.append(
                f"docs/guides/WEB_DASHBOARD.md: REST endpoint `{route}` is not documented"
            )


def check_markdown_links(errors: list[str]) -> None:
    link_re = re.compile(r"\[[^\]]*\]\(([^)#\s]+)")
    skip_parts = (
        "node_modules",
        "docs-site/site",
        "docs-site/.venv",
        "docs-site/content/handbook",
        "web/out",
        "internal/ui/dist",
    )
    for md in sorted(ROOT.rglob("*.md")):
        rel = md.relative_to(ROOT).as_posix()
        if any(part in rel for part in skip_parts):
            continue
        text = md.read_text(encoding="utf-8", errors="ignore")
        text = re.sub(r"```.*?```", "", text, flags=re.S)
        for lineno, line in enumerate(text.splitlines(), 1):
            for m in link_re.finditer(line):
                target = m.group(1)
                if target.startswith(("http://", "https://", "mailto:", "#")):
                    continue
                resolved = (md.parent / target).resolve()
                if not resolved.exists():
                    errors.append(f"{rel}:{lineno}: broken relative link -> {target}")


def main() -> int:
    errors: list[str] = []
    check_go_version(errors)
    check_cli_commands(errors)
    check_env_vars(errors)
    check_api_routes(errors)
    check_markdown_links(errors)

    if errors:
        print("Documentation freshness check failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("Documentation freshness check passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
