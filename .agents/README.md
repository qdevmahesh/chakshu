# Agentic Development Directory (.agents/)

This directory houses specialized agent definitions, reusable automation skills, operational guardrails, and repeatable engineering workflows for AI coding agents operating on **Chakshu**.

---

## Directory Organization

```
.agents/
├── README.md               # Overview of agentic architecture
├── rules/                  # Hard constraints and shared guardrails
│   ├── security-boundaries.md
│   ├── coding-standards.md
│   └── git-conventions.md
├── agents/                 # Specialized agent persona definitions
│   ├── architect.md        # Architecture, modular design, and contracts
│   ├── developer.md        # Core Go backend and Next.js feature development
│   ├── reviewer.md         # Code review and compliance verification
│   ├── test-engineer.md    # Test coverage, edge-cases, and regression testing
│   ├── security-auditor.md # Security audit, risk detection, and threat modeling
│   └── doc-engineer.md     # Technical documentation and synchronization
├── skills/                 # Reusable, task-specific operational skills
│   ├── docs-refresh/       # Skill for auditing, adding, and syncing documentation
│   ├── run-tests/          # Skill for running deterministic Go and TypeScript tests
│   ├── security-audit/     # Skill for auditing tool calls and MCP manifests
│   ├── format-check/       # Skill for enforcing gofmt, go vet, and linting
│   └── ui-build/           # Skill for compiling and syncing the Next.js UI
└── workflows/              # Repeatable multi-step lifecycle procedures
    ├── feature-development.md
    ├── bug-fix.md
    ├── security-review.md
    └── release-prep.md
```
