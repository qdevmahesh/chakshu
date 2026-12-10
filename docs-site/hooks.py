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
GITHUB_BLOB = "https://github.com/qdevmahesh/chakshu/blob/chakshu/"
GITHUB_EDIT = "https://github.com/qdevmahesh/chakshu/edit/chakshu/"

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
    "PRIVACY.md": GITHUB_BLOB + "PRIVACY.md",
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
    og_src = ROOT / "assets" / "chakshu-og.png"
    og_dest = CONTENT / "assets" / "chakshu-og.png"
    if og_src.is_file():
        _write_bytes_if_changed(og_dest, og_src.read_bytes())
    demo_src = ROOT / "assets" / "chakshu-demo.mov"
    demo_dest = CONTENT / "assets" / "chakshu-demo.mov"
    if demo_src.is_file():
        _write_bytes_if_changed(demo_dest, demo_src.read_bytes())
    elif demo_dest.is_file():
        demo_dest.unlink()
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


def _strip_markdown(text: str) -> str:
    """Convert a Markdown snippet into clean single-line plain text."""
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("`", "")
    text = re.sub(r"[*_~]+", "", text)
    return re.sub(r"\s+", " ", text).strip()


def _extract_description(markdown: str, limit: int = 155) -> str:
    """Extract a concise meta description from the first prose paragraph."""
    in_fence = False
    paragraph: list[str] = []
    for raw_line in markdown.splitlines():
        line = raw_line.strip()
        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        if not line:
            if paragraph:
                break
            continue
        if line.startswith(("#", "---", "===", ">", "|", "<", "- ", "* ")):
            if paragraph:
                break
            continue
        paragraph.append(line)

    cleaned = _strip_markdown(" ".join(paragraph))
    if len(cleaned) <= limit:
        return cleaned
    truncated = cleaned[: limit - 1].rsplit(" ", 1)[0].rstrip(".,;:")
    return f"{truncated}…"


def _doc_url(site_url: str, rel_md: str) -> str:
    """Resolve a relative Markdown path to its published directory URL."""
    base = site_url.rstrip("/") + "/"
    if rel_md == "index.md":
        return base
    if rel_md.endswith("/index.md"):
        return base + rel_md[: -len("index.md")]
    if rel_md.endswith(".md"):
        return base + rel_md[: -len(".md")] + "/"
    return base + rel_md


def _format_nav_entries(items: list, site_url: str, lines: list[str]) -> None:
    """Recursively format MkDocs nav entries as Markdown links for llms.txt."""
    for item in items:
        if isinstance(item, dict):
            for title, target in item.items():
                if isinstance(target, list):
                    lines.append(f"\n## {title}\n")
                    _format_nav_entries(target, site_url, lines)
                elif isinstance(target, str):
                    lines.append(f"- [{title}]({_doc_url(site_url, target)})")
        elif isinstance(item, str):
            lines.append(f"- [{item}]({_doc_url(site_url, item)})")


def on_page_markdown(markdown: str, page, config, files) -> str:
    src_path = Path(page.file.src_path).as_posix()
    repo_path = HANDBOOK_SOURCE_MAP.get(src_path, f"docs-site/content/{src_path}")
    page.edit_url = GITHUB_EDIT + repo_path
    page.meta["source_url"] = GITHUB_BLOB + repo_path
    page.meta["source_repo_path"] = repo_path
    if not page.meta.get("description"):
        desc = _extract_description(markdown)
        if desc:
            page.meta["description"] = desc
    return markdown


def on_post_build(config) -> None:
    """Generate llms.txt in the built site root for AI/LLM crawlers."""
    site_dir = Path(config["site_dir"])
    site_url = config.get("site_url") or "https://qdevmahesh.github.io/chakshu/"
    site_name = config.get("site_name") or "Chakshu"
    site_desc = config.get("site_description") or ""
    repo_url = config.get("repo_url") or ""

    lines = [
        f"# {site_name}",
        "",
        f"> {site_desc}",
        "",
        f"- Source repository: {repo_url}",
        f"- Documentation site: {site_url}",
    ]
    nav = config.get("nav") or []
    _format_nav_entries(nav, site_url, lines)
    _write_if_changed(site_dir / "llms.txt", "\n".join(lines).strip() + "\n")


def on_serve(server, config, builder) -> None:
    # Generated pages are rewritten in on_pre_build. Watching them retriggers serve.
    handbook = str(HANDBOOK)
    logo = str(CONTENT / "assets" / "chakshu.svg")
    og_image = str(CONTENT / "assets" / "chakshu-og.png")
    demo_video = str(CONTENT / "assets" / "chakshu-demo.mov")
    screenshots = str(CONTENT / "assets" / "screenshots")
    for path in (handbook, logo, og_image, demo_video, screenshots):
        try:
            server.unwatch(path)
        except Exception:
            pass
