# Privacy Policy & Data Handling

## 1. Local-First Architecture (Zero Telemetry by Default)

Chakshu is a local-first observability and security auditing tool. By default:
- All parsed agent transcripts, tool calls, security events, snapshots, and evaluation records are stored strictly locally in `~/.chakshu/chakshu.db` (inside `~/.chakshu/`, created with `0700` permissions) or the path specified by `CHAKSHU_DB`.
- Chakshu does **not** send telemetry, analytics, crash reports, prompts, or source code to the project maintainer or any remote server.
- The embedded web dashboard (`chakshu ui` / `chakshu start`) binds to `127.0.0.1:7777` by default and includes no external analytics or third-party font/CDN requests.

---

## 2. Data Processed Locally

When running locally, Chakshu reads:
- Local AI agent transcript files (`~/.codex/`, `~/.claude/`, `~/.gemini/`, `~/.cursor/`).
- Local OS process and socket metadata (`ps`, `lsof`) for agent process discovery and passive network attribution.
- Local configuration manifests, skill definitions (`SKILL.md`), persistent memory files (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`), and plugin bundles.

Because agent transcripts may contain user prompts, file paths, code snippets, or credentials, Chakshu stores data under the invoking user's local OS account. Note that SQLite storage in `~/.chakshu/chakshu.db` (including optional judge API keys if persisted via UI rather than environment variables) is **not** encrypted at rest by Chakshu itself and relies on your operating system's filesystem permissions and full-disk encryption.

---

## 3. Optional External LLM-as-a-Judge

Optional LLM-as-a-Judge evaluation is **disabled by default** and requires explicit user configuration and consent (`consent_granted = true`).
- When enabled with a third-party provider (e.g., OpenAI, Anthropic, Google Gemini, OpenRouter), Chakshu transmits selected evaluation prompts and execution snippets directly from your machine to your configured endpoint using your credentials.
- Before transmission, Chakshu applies pattern-based secret redaction (`approval.RedactText`). **Pattern-based redaction is best-effort** and cannot guarantee removal of all custom secret formats or unstructured personal data.
- Data transmitted to a third-party LLM provider is governed by that provider's terms of service, privacy policy, and any Data Processing Agreement (DPA) between you and the provider.

---

## 4. Enterprise & Employer Deployments

If an organization deploys Chakshu on employee, contractor, or shared developer workstations, **the deploying organization—not the Chakshu project maintainer—acts as the Data Controller / Data Fiduciary** under applicable data-protection laws (such as the EU/UK GDPR, India's Digital Personal Data Protection Act, 2023, or CCPA/CPRA). Deploying organizations are responsible for providing appropriate notices, establishing a lawful basis for workplace telemetry, configuring retention limits, and fulfilling data-subject rights.

---

## 5. Data Retention & Deletion

You retain full control over all locally stored data:
- **Clear recorded telemetry and reset offsets:** Run `chakshu reset --yes`
- **Delete all local Chakshu state:** Stop the daemon (`chakshu stop`) and remove `~/.chakshu/` (`rm -rf ~/.chakshu/`).
