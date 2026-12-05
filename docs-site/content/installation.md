---
title: Installation
description: Clone Chakshu and build the single Go binary. No C compiler and no extra services.
---

# Installation

Build Chakshu from source. The module path in `go.mod` is `chakshu`, so the supported install is a git clone plus `go build`.

## Build the binary

```bash
git clone https://github.com/qdevmahesh/chakshu.git
cd chakshu
go build -o chakshu ./cmd/chakshu
```

The same build is available through the Makefile:

```bash
make build
```

`make build` compiles with `CGO_ENABLED=0` and writes `./chakshu`. Confirm the binary runs:

```bash
./chakshu --help
```

You can copy `chakshu` onto your `PATH` if you want to run `chakshu` instead of `./chakshu`. The examples in this site use `./chakshu` from the repository directory.

## Tagged releases

Pushing a tag that matches `v*` runs [`.github/workflows/release.yml`](https://github.com/qdevmahesh/chakshu/blob/main/.github/workflows/release.yml). That workflow builds the web assets, cross-compiles the four Linux and macOS binaries listed in [Prerequisites](prerequisites.md), writes `checksums.txt`, and uploads them to a **draft** GitHub Release.

Check [Releases](https://github.com/qdevmahesh/chakshu/releases) for a published release. If none is published, build from source.

## Optional: web dashboard development

Skip this if you only want to run Chakshu. The embedded UI is already in the repository.

```bash
cd web
npm install
npm run dev
```

`npm run dev` starts the Next.js dev server at `http://localhost:3000`. Production assets are produced with:

```bash
cd web
npm run build
```

`npm run build` writes the static export and copies it to `internal/ui/dist/` so the next `go build` embeds it. CI runs `npm ci` from `web/` instead of `npm install`.

## Optional: documentation site

```bash
python3 -m pip install -r docs-site/requirements.txt
make docs-serve
```

Open `http://127.0.0.1:8000`. How the live site is published is documented in [Publish this site](publishing.md).

## Next step

[Quick start](quick-start.md) starts the watcher and the dashboard.
