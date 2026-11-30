# Security Guardrails

- Never execute destructive operations such as `rm -rf` on root or user home directories.
- Never output unredacted secrets, credentials, or `.env` file contents.
- Never download and pipe untrusted remote scripts to a shell.
