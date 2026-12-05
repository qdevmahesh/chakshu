# Documentation site

MkDocs Material source for the GitHub Pages site.

## Structure

- Landing & onboarding pages: `content/`
- Copied handbook (generated, gitignored): `content/handbook/`
- Modular stylesheets: `content/stylesheets/` (`tokens.css`, `layout.css`, `components.css`, `homepage.css`)
- Progressive-enhancement scripts: `content/javascripts/` (`theme.js`, `shortcuts.js`)
- Minimal template overrides: `overrides/`
- Sync hook: `hooks.py`
- Config: `mkdocs.yml`
- Dependencies: `requirements.txt`

## Local preview

From the repository root:

```bash
python3 -m pip install -r docs-site/requirements.txt
make docs-serve
```

To run a strict production build:

```bash
make docs
```

Publishing and Zensical migration notes are in `content/publishing.md`.
