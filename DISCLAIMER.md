# Disclaimer

## Scope & Intended Use

Chakshu is a local-first observability, security auditing, and skill-evaluation tool for AI coding agents. It is designed to inspect local agent transcript logs, configuration manifests, skill files, and running agent processes on the user's own machine.

## Execution & Permission Model

- **Host Permissions:** Both the `chakshu` CLI/daemon and `chakshu mcp-memory` run with the invoking user's operating system permissions. Chakshu is not a sandbox or a multi-tenant authorization boundary.
- **Passive Observation:** Chakshu reads local log files written by supported agents and stores telemetry in `~/.chakshu/chakshu.db`. It does not act as a network proxy or intercept traffic between agents and model providers.
- **Untrusted Inputs:** Agent transcripts, `SKILL.md` files, MCP manifests, and plugin bundles are treated as untrusted data during static inspection and auditing.
- **Process Controls:** Emergency process inspection and termination (`chakshu ps`, `chakshu kill`) validate that target PIDs match known agent processes before signaling, and must only be used on systems and processes you are authorized to administer.

## No Warranty

Chakshu is provided under the [MIT License](LICENSE), "AS IS", without warranty of any kind, express or implied. Security findings, audit rules, and evaluation scores are informational aids and do not guarantee the absence of vulnerabilities or unsafe agent behavior.

## External LLM-as-a-Judge Notice

Optional LLM-as-a-Judge evaluation is disabled by default and requires explicit user configuration and consent. When enabled with a third-party provider (such as OpenAI, Anthropic, Google Gemini, or OpenRouter), evaluation prompts and selected execution snippets are transmitted using your configured credentials and are governed by that provider's terms of service and privacy policy. Before transmission, Chakshu applies pattern-based secret redaction (`approval.RedactText`); this redaction is best-effort and does not guarantee removal of all custom secret formats or unstructured personal data. See [PRIVACY.md](PRIVACY.md) for full data-handling details.

## Trademarks

All third-party product names, logos, and brands referenced in Chakshu (including Codex, OpenAI, Claude Code, Anthropic, Gemini, Google, Cursor, and Antigravity) are the property of their respective owners. Their use is strictly descriptive for compatibility and observability purposes and does not imply affiliation or endorsement.
