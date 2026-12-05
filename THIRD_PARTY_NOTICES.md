# Third-Party Notices

Chakshu incorporates or depends on the following third-party open-source software. Full license texts and copyright notices are retained in the respective upstream packages (`go.mod` / `web/package-lock.json`).

## Go Dependencies (`go.mod`)

| Package | Purpose | License |
|---|---|---|
| [`modernc.org/sqlite`](https://gitlab.com/cznic/sqlite) | Pure-Go, zero-CGO SQLite engine | BSD-3-Clause |
| [`modernc.org/libc`](https://gitlab.com/cznic/libc) | Pure-Go C runtime support for SQLite | BSD-3-Clause |
| [`modernc.org/mathutil`](https://gitlab.com/cznic/mathutil) | Math utilities for `modernc.org` | BSD-3-Clause |
| [`modernc.org/memory`](https://gitlab.com/cznic/memory) | Memory allocator utilities for `modernc.org` | BSD-3-Clause |
| [`github.com/google/uuid`](https://github.com/google/uuid) | UUID generation & parsing | BSD-3-Clause |
| [`github.com/dustin/go-humanize`](https://github.com/dustin/go-humanize) | Human-readable formatting utilities | MIT |
| [`github.com/mattn/go-isatty`](https://github.com/mattn/go-isatty) | Terminal TTY detection | MIT |
| [`github.com/ncruces/go-strftime`](https://github.com/ncruces/go-strftime) | C99 `strftime` formatting | MIT |
| [`github.com/remyoudompheng/bigfft`](https://github.com/remyoudompheng/bigfft) | Fast big-integer multiplication | BSD-3-Clause |
| [`golang.org/x/sys`](https://pkg.go.dev/golang.org/x/sys) | Low-level OS/syscall interfaces | BSD-3-Clause |

## Web Dashboard Dependencies (`web/package.json`)

The compiled static web dashboard (`internal/ui/dist/`) is embedded into the `chakshu` binary and includes bundled code from the following runtime packages:

| Package | Purpose | License |
|---|---|---|
| [`next`](https://github.com/vercel/next.js) | React framework & static export | MIT |
| [`react` / `react-dom`](https://github.com/facebook/react) | UI rendering library | MIT |
| [`@xyflow/react`](https://github.com/xyflow/xyflow) | Interactive node/graph visualizations | MIT |
| [`@dagrejs/dagre`](https://github.com/dagrejs/dagre) | Directed graph layout | MIT |
| [`lucide-react`](https://github.com/lucide-icons/lucide) | SVG icon set | ISC |
| [`zustand`](https://github.com/pmndrs/zustand) | Lightweight state management | MIT |

### Transitive Runtime Web Dependencies (`web/package-lock.json`)

The static web dashboard build (`internal/ui/dist/`) also includes or depends at build time on the following transitive runtime packages:

| Package | Version | License |
|---|---|---|
| `@dagrejs/dagre` | `3.1.4` | MIT |
| `@dagrejs/graphlib` | `4.0.8` | MIT |
| `@next/env` | `16.4.6` | MIT |
| `@swc/helpers` | `0.5.23` | Apache-2.0 |
| `@types/d3-color` | `3.1.3` | MIT |
| `@types/d3-drag` | `3.0.7` | MIT |
| `@types/d3-interpolate` | `3.0.4` | MIT |
| `@types/d3-selection` | `3.0.14` | MIT |
| `@types/d3-transition` | `3.0.9` | MIT |
| `@types/d3-zoom` | `3.0.9` | MIT |
| `@xyflow/react` | `13.0.3` | MIT |
| `@xyflow/system` | `1.0.1` | MIT |
| `baseline-browser-mapping` | `2.11.40` | Apache-2.0 |
| `caniuse-lite` | `1.0.30001829` | CC-BY-4.0 |
| `classcat` | `5.0.5` | MIT |
| `client-only` | `0.0.1` | MIT |
| `d3-color` | `3.1.1` | ISC |
| `d3-dispatch` | `3.0.2` | ISC |
| `d3-drag` | `3.0.1` | ISC |
| `d3-ease` | `3.0.2` | BSD-3-Clause |
| `d3-interpolate` | `3.0.2` | ISC |
| `d3-selection` | `3.0.1` | ISC |
| `d3-timer` | `3.0.2` | ISC |
| `d3-transition` | `3.0.2` | ISC |
| `d3-zoom` | `3.0.1` | ISC |
| `lucide-react` | `1.84.0` | ISC |
| `nanoid` | `3.3.20` | MIT |
| `next` | `16.4.6` | MIT |
| `picocolors` | `1.1.1` | ISC |
| `postcss` | `8.5.23` | MIT |
| `react` | `19.3.1` | MIT |
| `react-compiler-runtime` | `1.0.0` | MIT |
| `react-dom` | `19.3.1` | MIT |
| `scheduler` | `0.28.0` | MIT |
| `source-map-js` | `1.2.4` | BSD-3-Clause |
| `styled-jsx` | `5.1.6` | MIT |
| `tslib` | `2.9.1` | 0BSD |
| `zustand` | `5.1.0` | MIT |

> **Note on optional `sharp` / `libvips` packages:** `web/package-lock.json` records `sharp` (`Apache-2.0`) and `@img/sharp-libvips-*` (`LGPL-3.0-or-later`) as optional dependencies of `next`. Because `web/next.config.js` configures `output: 'export'` with `images: { unoptimized: true }`, `sharp` and `libvips` are not bundled into `internal/ui/dist/` or the `chakshu` binary.

## Documentation Site Dependencies (`docs-site/`)

The static documentation site published to GitHub Pages uses:
- [`mkdocs`](https://github.com/mkdocs/mkdocs) (`1.6.1`) — BSD-2-Clause
- [`mkdocs-material`](https://github.com/squidfunk/mkdocs-material) (`9.7.7`) — MIT
- [Twemoji](https://github.com/jdecked/twemoji) graphics via `pymdownx.emoji` — CC-BY-4.0 (graphics) / MIT (code)
