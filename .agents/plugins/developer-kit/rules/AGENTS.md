# Developer Kit Coding Guidelines

- Always run `gofmt -w .` before committing changes.
- Ensure all exported functions have accompanying Go doc comments.
- Zero external CGO dependencies; use standard library where practical.
