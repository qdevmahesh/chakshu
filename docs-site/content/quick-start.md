---
title: Quick start
description: Build Chakshu, run chakshu start, and open the local dashboard on port 7777.
---

# Quick start

These steps assume you are in the repository after [installation](installation.md).

## 1. Start monitoring and the dashboard

=== "One command (recommended)"

    ```bash
    ./chakshu start
    ```

    `chakshu start` does four things in one process:

    1. Takes the single-instance PID lock under `~/.chakshu/`.
    2. Watches Codex, Claude Code, Gemini CLI / Antigravity, and Cursor transcript directories (1 second poll).
    3. Polls agent network connections (10 second interval) unless you pass `--no-network`.
    4. Serves the dashboard at `http://127.0.0.1:7777`.

=== "Separate processes"

    ```bash
    ./chakshu daemon              # transcripts only
    ./chakshu daemon --network    # transcripts plus network polling
    ./chakshu ui                  # dashboard only, http://127.0.0.1:7777
    ```

    If you run `./chakshu ui` alone, also run `./chakshu daemon` (or use `./chakshu start`) so the dashboard has new transcript data to show.

Open [http://127.0.0.1:7777](http://127.0.0.1:7777).

!!! tip "Need a different port?"
    Pass `--port` to bind elsewhere: `./chakshu start --port 9090`. Additional flags are in [Configuration](configuration.md).

## 2. Use another port

```bash
./chakshu start --port 9090
```

Bind address and port flags are listed in [Configuration](configuration.md).

## 3. Look at activity

In another terminal, from the same directory:

```bash
./chakshu logs 20
./chakshu search "npm test"
./chakshu stats
```

If the tables are empty, use an agent so it writes a transcript, or import an existing log. Paths and the import command are in [Supported agents](agents.md).

## 4. Stop

Press `Ctrl+C` in the `chakshu start` terminal, or from another terminal:

```bash
./chakshu stop
```

## What to read next

- [Common workflows](usage.md) for logs, audit, memory, import, and export
- [Web dashboard](handbook/guides/WEB_DASHBOARD.md) for hash routes and the local API
- [CLI reference](handbook/reference/CLI_REFERENCE.md) for every command and flag
