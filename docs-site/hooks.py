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
GITHUB_BLOB = "https://github.com/qdevmahesh/chakshu/blob/main/"
GITHUB_EDIT = "https://github.com/qdevmahesh/chakshu/edit/main/"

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
    "README.md": GITHUB_BLOB + "README.md",
    "LICENSE": GITHUB_BLOB + "LICENSE",
}

LINK = re.compile(r"(\]\()([^)\s]+)(\))")
FENCE = re.compile(r"(^```.*?^```)", re.M | re.S)

# Maps relative MkDocs src_path (e.g. "handbook/architecture.md") -> canonical repo path.
HANDBOOK_SOURCE_MAP: dict[str, str] = {}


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
        return GITHUB_BLOB + "docs/" + url + fragment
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


def _write_if_changed(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_text(encoding="utf-8") == text:
        return
    path.write_text(text, encoding="utf-8")


def _write_bytes_if_changed(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_file() and path.read_bytes() == data:
        return
    path.write_bytes(data)


def _sync_handbook() -> set[Path]:
    written: set[Path] = set()
    HANDBOOK_SOURCE_MAP.clear()
    for source_dir, dest_dir in COPY_DIRS:
        for source in sorted(source_dir.glob("*.md")):
            repo_path = source.relative_to(ROOT).as_posix()
            text = _rewrite_markdown(source.read_text(encoding="utf-8"))
            dest = dest_dir / source.name
            _write_if_changed(dest, text)
            written.add(dest)
            HANDBOOK_SOURCE_MAP[dest.relative_to(CONTENT).as_posix()] = repo_path
    for source_name, dest_name in COPY_FILES:
        source = ROOT / source_name
        text = _rewrite_markdown(source.read_text(encoding="utf-8"))
        dest = HANDBOOK / dest_name
        _write_if_changed(dest, text)
        written.add(dest)
        HANDBOOK_SOURCE_MAP[dest.relative_to(CONTENT).as_posix()] = source_name
    logo_dest = CONTENT / "assets" / "chakshu.svg"
    _write_if_changed(logo_dest, (ROOT / "assets" / "chakshu.svg").read_text(encoding="utf-8"))
    screenshots_src = ROOT / "assets" / "screenshots"
    screenshots_dest = CONTENT / "assets" / "screenshots"
    synced_shots: set[Path] = set()
    if screenshots_src.is_dir():
        for img in sorted(screenshots_src.glob("*.png")):
            dest = screenshots_dest / img.name
            _write_bytes_if_changed(dest, img.read_bytes())
            synced_shots.add(dest)
    if screenshots_dest.is_dir():
        for existing in screenshots_dest.glob("*.png"):
            if existing not in synced_shots:
                existing.unlink()
    if HANDBOOK.is_dir():
        for existing in HANDBOOK.rglob("*.md"):
            if existing not in written:
                existing.unlink()
    return written


def on_pre_build(config) -> None:
    _sync_handbook()


def on_page_markdown(markdown: str, page, config, files) -> str:
    src_path = Path(page.file.src_path).as_posix()
    repo_path = HANDBOOK_SOURCE_MAP.get(src_path, f"docs-site/content/{src_path}")
    page.edit_url = GITHUB_EDIT + repo_path
    page.meta["source_url"] = GITHUB_BLOB + repo_path
    page.meta["source_repo_path"] = repo_path
    return markdown


def on_serve(server, config, builder) -> None:
    # Generated pages are rewritten in on_pre_build. Watching them retriggers serve.
    handbook = str(HANDBOOK)
    logo = str(CONTENT / "assets" / "chakshu.svg")
    screenshots = str(CONTENT / "assets" / "screenshots")
    for path in (handbook, logo, screenshots):
        try:
            server.unwatch(path)
        except Exception:
            pass
