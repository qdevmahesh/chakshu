"""Copy canonical Markdown into the MkDocs tree and fix links for the site.

The files under docs/ and the repository root stay the source of truth.
This hook runs before every build and serve, and only rewrites a file when
its rendered contents change.
"""

from __future__ import annotations

import re
from pathlib import Path

DOCS_SITE = Path(__file__).resolve().parent
ROOT = DOCS_SITE.parent
CONTENT = DOCS_SITE / "content"
HANDBOOK = CONTENT / "handbook"
GITHUB = "https://github.com/qdevmahesh/chakshu/blob/main/"

COPY_DIRS = (
    (ROOT / "docs" / "guides", HANDBOOK / "guides"),
    (ROOT / "docs" / "reference", HANDBOOK / "reference"),
)

COPY_FILES = (
    ("ARCHITECTURE.md", "architecture.md"),
    ("CONTRIBUTING.md", "contributing.md"),
    ("SUPPORT.md", "support.md"),
    ("SECURITY.md", "security.md"),
    ("CODE_OF_CONDUCT.md", "code-of-conduct.md"),
    ("GOVERNANCE.md", "governance.md"),
    ("DISCLAIMER.md", "disclaimer.md"),
    ("CHANGELOG.md", "changelog.md"),
    ("ROADMAP.md", "roadmap.md"),
    ("THIRD_PARTY_NOTICES.md", "third-party-notices.md"),
)

RENAMES = {
    "ARCHITECTURE.md": "architecture.md",
    "CONTRIBUTING.md": "contributing.md",
    "SUPPORT.md": "support.md",
    "SECURITY.md": "security.md",
    "CODE_OF_CONDUCT.md": "code-of-conduct.md",
    "GOVERNANCE.md": "governance.md",
    "DISCLAIMER.md": "disclaimer.md",
    "CHANGELOG.md": "changelog.md",
    "ROADMAP.md": "roadmap.md",
    "THIRD_PARTY_NOTICES.md": "third-party-notices.md",
    "README.md": GITHUB + "README.md",
    "LICENSE": GITHUB + "LICENSE",
}

LINK = re.compile(r"(\]\()([^)\s]+)(\))")
FENCE = re.compile(r"(^```.*?^```)", re.M | re.S)


def _rewrite_url(url: str) -> str:
    if url.startswith(("http://", "https://", "mailto:")):
        return url
    fragment = ""
    if "#" in url:
        url, fragment = url.split("#", 1)
        fragment = "#" + fragment
    if url.startswith("docs/guides/"):
        url = "guides/" + url[len("docs/guides/") :]
    elif url.startswith("docs/reference/"):
        url = "reference/" + url[len("docs/reference/") :]
    elif url.startswith("product/"):
        return GITHUB + "docs/" + url + fragment
    parts = url.split("/")
    mapped = RENAMES.get(parts[-1])
    if mapped:
        if mapped.startswith("http://") or mapped.startswith("https://"):
            return mapped + fragment
        parts[-1] = mapped
        url = "/".join(parts)
    return url + fragment


def _rewrite_markdown(text: str) -> str:
    chunks = FENCE.split(text)
    for index, chunk in enumerate(chunks):
        if chunk.startswith("```"):
            continue
        chunks[index] = LINK.sub(
            lambda match: match.group(1) + _rewrite_url(match.group(2)) + match.group(3),
            chunk,
        )
    return "".join(chunks)


def _with_source_note(text: str, repo_path: str) -> str:
    note = (
        "\n> This page is copied from "
        f"[`{repo_path}`]({GITHUB}{repo_path}) when the documentation site is built. "
        "Edit that file in the repository.\n"
    )
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        if line.startswith("# "):
            lines.insert(index + 1, note)
            return "".join(lines)
    return note + text


def _write_if_changed(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return
    path.write_text(text, encoding="utf-8")


def _sync_handbook() -> set[Path]:
    written: set[Path] = set()
    for source_dir, dest_dir in COPY_DIRS:
        for source in sorted(source_dir.glob("*.md")):
            repo_path = source.relative_to(ROOT).as_posix()
            text = _with_source_note(_rewrite_markdown(source.read_text(encoding="utf-8")), repo_path)
            dest = dest_dir / source.name
            _write_if_changed(dest, text)
            written.add(dest)
    for source_name, dest_name in COPY_FILES:
        source = ROOT / source_name
        text = _with_source_note(_rewrite_markdown(source.read_text(encoding="utf-8")), source_name)
        dest = HANDBOOK / dest_name
        _write_if_changed(dest, text)
        written.add(dest)
    logo_dest = CONTENT / "assets" / "chakshu.svg"
    _write_if_changed(logo_dest, (ROOT / "assets" / "chakshu.svg").read_text(encoding="utf-8"))
    if HANDBOOK.is_dir():
        for existing in HANDBOOK.rglob("*.md"):
            if existing not in written:
                existing.unlink()
    return written


def on_pre_build(config) -> None:
    _sync_handbook()


def on_serve(server, config, builder) -> None:
    # Generated pages are rewritten in on_pre_build. Watching them retriggers serve.
    handbook = str(HANDBOOK)
    logo = str(CONTENT / "assets" / "chakshu.svg")
    for path in (handbook, logo):
        try:
            server.unwatch(path)
        except Exception:
            pass
