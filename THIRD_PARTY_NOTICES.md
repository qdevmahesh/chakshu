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
| [`elkjs`](https://github.com/kieler/elkjs) | Layered graph layout engine | EPL-2.0 |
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
| `elkjs` | `0.12.2` | EPL-2.0 OR GPL-3.0-or-later |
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

---

## Eclipse Public License 2.0 (EPL-2.0) Notice for `elkjs`

Chakshu bundles unmodified `elkjs` (`0.12.2`) inside the embedded web dashboard (`internal/ui/dist/`), distributed under the terms of the **Eclipse Public License - v 2.0 (EPL-2.0)**.

In accordance with **EPL-2.0 Section 3.1(a)**:
- **Source Code Availability:** The complete Source Code for `elkjs` is available under the EPL-2.0 from the upstream repository at <https://github.com/kieler/elkjs> and via npm at <https://www.npmjs.com/package/elkjs> (version `0.12.2`), as well as in the corresponding `node_modules/elkjs` package when building Chakshu from source.
- **No Warranty & Liability Disclaimer:** All warranties and conditions are disclaimed and all liability for damages is excluded on behalf of all Contributors in accordance with Sections 5 and 6 of the EPL-2.0 below.

### Full Text of Eclipse Public License - v 2.0

THE ACCOMPANYING PROGRAM IS PROVIDED UNDER THE TERMS OF THIS ECLIPSE PUBLIC LICENSE ("AGREEMENT"). ANY USE, REPRODUCTION OR DISTRIBUTION OF THE PROGRAM CONSTITUTES RECIPIENT'S ACCEPTANCE OF THIS AGREEMENT.

#### 1. DEFINITIONS

"Contribution" means:
- a) in the case of the initial Contributor, the initial content Distributed under this Agreement, and
- b) in the case of each subsequent Contributor:
  - i) changes to the Program, and
  - ii) additions to the Program;
  where such changes and/or additions to the Program originate from and are Distributed by that particular Contributor. A Contribution "originates" from a Contributor if it was added to the Program by such Contributor itself or anyone acting on such Contributor's behalf. Contributions do not include changes or additions to the Program that are not Modified Works.

"Contributor" means any person or entity that Distributes the Program.

"Licensed Patents" mean patent claims licensable by a Contributor which are necessarily infringed by the use or sale of its Contribution alone or when combined with the Program.

"Program" means the Contributions Distributed in accordance with this Agreement.

"Recipient" means anyone who receives the Program under this Agreement or any Secondary License (as applicable), including Contributors.

"Derivative Works" shall mean any work, whether in Source Code or other form, that is based on (or derived from) the Program and for which the editorial revisions, annotations, elaborations, or other modifications represent, as a whole, an original work of authorship.

"Modified Works" shall mean any work in Source Code or other form that results from an addition to, deletion from, or modification of the contents of the Program, including, for purposes of clarity any new file in Source Code form that contains any contents of the Program. Modified Works shall not include works that contain only declarations, interfaces, types, classes, structures, or files of the Program solely in each case in order to link to, bind by name, or subclass the Program or Modified Works thereof.

"Distribute" means the acts of a) distributing or b) making available in any manner that enables the transfer of a copy.

"Source Code" means the form of a Program preferred for making modifications, including but not limited to software source code, documentation source, and configuration files.

"Secondary License" means either the GNU General Public License, Version 2.0, or any later versions of that license, including any exceptions or additional permissions as identified by the initial Contributor.

#### 2. GRANT OF RIGHTS

- a) Subject to the terms of this Agreement, each Contributor hereby grants Recipient a non-exclusive, worldwide, royalty-free copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, Distribute and sublicense the Contribution of such Contributor, if any, and such Derivative Works.
- b) Subject to the terms of this Agreement, each Contributor hereby grants Recipient a non-exclusive, worldwide, royalty-free patent license under Licensed Patents to make, use, sell, offer to sell, import and otherwise transfer the Contribution of such Contributor, if any, in Source Code or other form. This patent license shall apply to the combination of the Contribution and the Program if, at the time the Contribution is added by the Contributor, such addition of the Contribution causes such combination to be covered by the Licensed Patents. The patent license shall not apply to any other combinations which include the Contribution. No hardware per se is licensed hereunder.
- c) Recipient understands that although each Contributor grants the licenses to its Contributions set forth herein, no assurances are provided by any Contributor that the Program does not infringe the patent or other intellectual property rights of any other entity. Each Contributor disclaims any liability to Recipient for claims brought by any other entity based on infringement of intellectual property rights or otherwise. As a condition to exercising the rights and licenses granted hereunder, each Recipient hereby assumes sole responsibility to secure any other intellectual property rights needed, if any. For example, if a third party patent license is required to allow Recipient to Distribute the Program, it is Recipient's responsibility to acquire that license before distributing the Program.
- d) Each Contributor represents that to its knowledge it has sufficient copyright rights in its Contribution, if any, to grant the copyright license set forth in this Agreement.
- e) Notwithstanding the terms of any Secondary License, no Contributor makes additional grants to any Recipient (other than those set forth in this Agreement) as a result of such Recipient's receipt of the Program under the terms of a Secondary License (if permitted under the terms of Section 3).

#### 3. REQUIREMENTS

3.1 If a Contributor Distributes the Program in any form, then:
- a) the Program must also be made available as Source Code, in accordance with section 3.2, and the Contributor must accompany the Program with a statement that the Source Code for the Program is available under this Agreement, and informs Recipients how to obtain it in a reasonable manner on or through a medium customarily used for software exchange; and
- b) the Contributor may Distribute the Program under a license different than this Agreement, provided that such license:
  - i) effectively disclaims on behalf of all other Contributors all warranties and conditions, express and implied, including warranties or conditions of title and non-infringement, and implied warranties or conditions of merchantability and fitness for a particular purpose;
  - ii) effectively excludes on behalf of all other Contributors all liability for damages, including direct, indirect, special, incidental and consequential damages, such as lost profits;
  - iii) does not attempt to limit or alter the recipients' rights in the Source Code under section 3.2; and
  - iv) requires any subsequent distribution of the Program by any party to be under a license that satisfies the requirements of this section 3.

3.2 When the Program is Distributed as Source Code:
- a) it must be made available under this Agreement, or if the Program (i) is combined with other material in a separate file or files made available under a Secondary License, and (ii) the initial Contributor attached to the Source Code the notice described in Exhibit A of this Agreement, then the Program may be made available under the terms of such Secondary Licenses, and
- b) a copy of this Agreement must be included with each copy of the Program.

3.3 Contributors may not remove or alter any copyright, patent, trademark, attribution notices, disclaimers of warranty, or limitations of liability ('notices') contained within the Program from any copy of the Program which they Distribute, provided that Contributors may add their own appropriate notices.

#### 4. COMMERCIAL DISTRIBUTION

Commercial distributors of software may accept certain responsibilities with respect to end users, business partners and the like. While this license is intended to facilitate the commercial use of the Program, the Contributor who includes the Program in a commercial product offering should do so in a manner which does not create potential liability for other Contributors. Therefore, if a Contributor includes the Program in a commercial product offering, such Contributor ("Commercial Contributor") hereby agrees to defend and indemnify every other Contributor ("Indemnified Contributor") against any losses, damages and costs (collectively "Losses") arising from claims, lawsuits and other legal actions brought by a third party against the Indemnified Contributor to the extent caused by the acts or omissions of such Commercial Contributor in connection with its distribution of the Program in a commercial product offering. The obligations in this section do not apply to any claims or Losses relating to any actual or alleged intellectual property infringement. In order to qualify, an Indemnified Contributor must: a) promptly notify the Commercial Contributor in writing of such claim, and b) allow the Commercial Contributor to control, and cooperate with the Commercial Contributor in, the defense and any related settlement negotiations. The Indemnified Contributor may participate in any such claim at its own expense.

#### 5. NO WARRANTY

EXCEPT AS EXPRESSLY SET FORTH IN THIS AGREEMENT, AND TO THE EXTENT PERMITTED BY APPLICABLE LAW, THE PROGRAM IS PROVIDED ON AN "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, EITHER EXPRESS OR IMPLIED INCLUDING, WITHOUT LIMITATION, ANY WARRANTIES OR CONDITIONS OF TITLE, NON-INFRINGEMENT, MERCHANTABILITY OR FITNESS FOR A PARTICULAR PURPOSE. Each Recipient is solely responsible for determining the appropriateness of using and distributing the Program and assumes all risks associated with its exercise of rights under this Agreement, including but not limited to the risks and costs of program errors, compliance with applicable laws, damage to or loss of data, programs or equipment, and unavailability or interruption of operations.

#### 6. DISCLAIMER OF LIABILITY

EXCEPT AS EXPRESSLY SET FORTH IN THIS AGREEMENT, AND TO THE EXTENT PERMITTED BY APPLICABLE LAW, NEITHER RECIPIENT NOR ANY CONTRIBUTORS SHALL HAVE ANY LIABILITY FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING WITHOUT LIMITATION LOST PROFITS), HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OR DISTRIBUTION OF THE PROGRAM OR THE EXERCISE OF ANY RIGHTS GRANTED HEREUNDER, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.

#### 7. GENERAL

If any provision of this Agreement is invalid or unenforceable under applicable law, it shall not affect the validity or enforceability of the remainder of the terms of this Agreement, and without further action by the parties hereto, such provision shall be reformed to the minimum extent necessary to make such provision valid and enforceable.

If Recipient institutes patent litigation against any entity (including a cross-claim or counterclaim in a lawsuit) alleging that the Program itself (excluding combinations of the Program with other software or hardware) infringes such Recipient's patent(s), then such Recipient's rights granted under Section 2(b) shall terminate as of the date such litigation is filed.

All Recipient's rights under this Agreement shall terminate if it fails to comply with any of the material terms or conditions of this Agreement and does not cure such failure in a reasonable period of time after becoming aware of such noncompliance. If all Recipient's rights under this Agreement terminate, Recipient agrees to cease use and distribution of the Program as soon as reasonably practicable. However, Recipient's obligations under this Agreement and any licenses granted by Recipient relating to the Program shall continue and survive.

Everyone is permitted to copy and distribute copies of this Agreement, but in order to avoid inconsistency the Agreement is copyrighted and may only be modified in the following manner. The Agreement Steward reserves the right to publish new versions (including revisions) of this Agreement from time to time. No one other than the Agreement Steward has the right to modify this Agreement. The Eclipse Foundation is the initial Agreement Steward. The Eclipse Foundation may assign the responsibility to serve as the Agreement Steward to a suitable separate entity. Each new version of the Agreement will be given a distinguishing version number. The Program (including Contributions) may always be Distributed subject to the version of the Agreement under which it was received. In addition, after a new version of the Agreement is published, Contributor may elect to Distribute the Program (including its Contributions) under the new version.

Except as expressly stated in Sections 2(a) and 2(b) above, Recipient receives no rights or licenses to the intellectual property of any Contributor under this Agreement, whether expressly, by implication, estoppel or otherwise. All rights in the Program not expressly granted under this Agreement are reserved. Nothing in this Agreement is intended to be enforceable by any entity that is not a Contributor or Recipient. No third-party beneficiary rights are created under this Agreement.
