# Documentation site

MkDocs Material source for the GitHub Pages site.

- Beginner pages: `content/`
- Copied handbook (generated, gitignored): `content/handbook/`
- Copy hook: `hooks.py`
- Config: `mkdocs.yml`
- Dependencies: `requirements.txt`

From the repository root:

```bash
python3 -m pip install -r docs-site/requirements.txt
make docs-serve
```

Publishing and contribution rules for the site are in `content/publishing.md`.
