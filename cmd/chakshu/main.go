package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"text/tabwriter"
	"time"

	"chakshu"
	"chakshu/internal/adapter"
	"chakshu/internal/approval"
	"chakshu/internal/audit"
	"chakshu/internal/event"
	"chakshu/internal/exporter"
	"chakshu/internal/formatter"
	"chakshu/internal/importer"
	"chakshu/internal/incident"
	"chakshu/internal/mcp"
	"chakshu/internal/mcpserver"
	"chakshu/internal/memory"
	"chakshu/internal/network"
	"chakshu/internal/pidfile"
	"chakshu/internal/plugin"
	"chakshu/internal/skill"
	"chakshu/internal/snapshot"
	"chakshu/internal/stats"
	"chakshu/internal/store"
	"chakshu/internal/ui"
	"chakshu/internal/watcher"
)

const defaultUIPort = 7777

func printUsage(w io.Writer) {
	formatter.PrintBanner(w)
	fmt.Fprintln(w)
	fmt.Fprintln(w, `usage: chakshu <command>

  start [--host 127.0.0.1] [--port 7777] [--no-network]
                              start daemon, network monitor, and UI dashboard together
  daemon [--network]          watch agent transcripts (and optionally agent network calls)
  stop                        stop the running daemon
  reset [--yes] [--from-now]  clear recorded calls (use --from-now to only record future events)
  count [--by session|agent|tool|kind]
  logs  [N] [-f|--follow] [--limit N] [--session ID] [--agent NAME] [--status ok|fail|pending] [--full|--wide] [--details]
  search <query> [--session ID] [--agent NAME] [--kind KIND] [--limit N] [--full]
  tail  [-n N] [--session ID] [--agent NAME]
  stats [--session ID] [--agent NAME] [--limit N]
  memory [--session ID]       analyze agent context window, memory bank tax & process RAM
  decisions [--session ID]    list extracted decisions, constraints, workarounds & dead ends
  mcp-memory                  run stdio MCP memory server for Claude Code, Cursor, Codex & Gemini
  eval [--suite ID] [--ci]    run headless skill/rule evaluation & regression CI gate
  rollback [<call-id>]        restore a file from a pre-execution snapshot (--list to view)
  snapshot-hook               capture pre-edit snapshot from PreToolUse JSON on stdin
  approvals [--session ID] [--agent NAME] [--risk LEVEL] [--decision DEC] [--limit N]
  audit [--session ID] [--agent NAME] [--level low|medium|high|critical] [--limit N]
  audit-mcp                   audit local MCP configuration manifests & secrets
  audit-skills                audit local skill packages & prompt injection indicators
  plugins                     catalog installed agent plugins and bundled capabilities
  audit-plugins               audit installed plugins for dangerous hooks and injection vectors
  incidents                   list active and resolved security incidents
  ps                          discover running AI agent processes (Claude, Codex, Gemini)
  network [--live] [--spikes] inspect agent-only network connections, providers & upload spikes
  kill <pid> [action]         emergency kill switch with safety validation (action: terminate|kill|pause|resume)
  import <path> [--agent NAME] [--show] [--full]
                              import transcript file(s) from any harness process
  session <id> [--full]       print complete chronological report for a session
  export [--format json|csv] [--session ID] [--agent NAME] [--limit N]
  ui    [--host 127.0.0.1] [--port 7777]
  notices [--license] [--third-party]
                              print embedded LICENSE and third-party open-source notices`)
}

func usage() {
	printUsage(os.Stderr)
	os.Exit(2)
}

func reset(args []string) {
	fsFlags := flag.NewFlagSet("reset", flag.ExitOnError)
	yes := fsFlags.Bool("yes", false, "confirm without prompting")
	fromNow := fsFlags.Bool("from-now", false, "skip past transcripts and only record new events going forward")
	fsFlags.Parse(args)

	running, err := pidfile.Running()
	if err != nil {
		log.Fatal(err)
	}
	if running {
		log.Fatal("stop the daemon before resetting logs (run `chakshu stop`)")
	}
	if !*yes {
		promptMsg := "This clears recorded calls and offsets; the next daemon run will rescan transcripts. Continue? [y/N]: "
		if *fromNow {
			promptMsg = "This clears recorded calls and fast-forwards all transcripts to current position; only new events will be recorded. Continue? [y/N]: "
		}
		fmt.Fprint(os.Stderr, promptMsg)
		var answer string
		if _, err := fmt.Fscan(os.Stdin, &answer); err != nil || !(strings.EqualFold(answer, "y") || strings.EqualFold(answer, "yes")) {
			fmt.Fprintln(os.Stderr, "chakshu: reset cancelled")
			return
		}
	}

	path, err := store.DefaultPath()
	if err != nil {
		log.Fatal(err)
	}
	st, err := store.Open(path)
	if err != nil {
		log.Fatal(err)
	}
	defer st.Close()

	if *fromNow {
		// Collect current file sizes across all registered agent transcript paths
		offsets := make(map[string]int64)
		for _, ad := range adapter.All() {
			for _, root := range ad.Roots() {
				_ = filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
					if err != nil || d.IsDir() || !ad.Match(p) {
						return nil
					}
					if fi, err := d.Info(); err == nil {
						offsets[p] = fi.Size()
					}
					return nil
				})
			}
		}

		calls, files, err := st.ResetFromNow(offsets)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Printf("chakshu: cleared %d calls and fast-forwarded %d files to current position; only new events will be recorded\n", calls, files)
		return
	}

	calls, files, err := st.Reset()
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("chakshu: cleared %d calls and %d file offsets; transcripts will be rescanned on next daemon start\n", calls, files)
}

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	if os.Args[1] == "help" || os.Args[1] == "--help" || os.Args[1] == "-h" {
		printUsage(os.Stdout)
		return
	}
	if os.Args[1] == "stop" {
		pid, err := pidfile.Stop(10 * time.Second)
		switch {
		case err == nil:
			fmt.Printf("chakshu: stopped daemon (pid %d)\n", pid)
		case err == pidfile.ErrNotRunning:
			fmt.Println("chakshu: daemon is not running")
		default:
			log.Fatal(err)
		}
		return
	}
	if os.Args[1] == "reset" {
		reset(os.Args[2:])
		return
	}

	path, err := store.DefaultPath()
	if err != nil {
		log.Fatal(err)
	}
	st, err := store.Open(path)
	if err != nil {
		log.Fatal(err)
	}
	defer st.Close()

	switch os.Args[1] {
	case "start":
		startFlags := flag.NewFlagSet("start", flag.ExitOnError)
		host := startFlags.String("host", "127.0.0.1", "host address to bind UI server")
		port := startFlags.Int("port", defaultUIPort, "port number to listen on")
		noNet := startFlags.Bool("no-network", false, "disable passive read-only agent network call polling")
		authToken := startFlags.String("auth-token", os.Getenv("CHAKSHU_UI_TOKEN"), "bearer token required for /api/* requests (recommended when binding non-loopback)")
		allowInsecureRemote := startFlags.Bool("allow-insecure-remote", false, "allow binding UI server to non-loopback host without auth token")
		startFlags.Parse(os.Args[2:])

		formatter.PrintBanner(os.Stdout)
		if err := pidfile.Acquire(); err != nil {
			log.Fatal(err)
		}
		defer pidfile.Release()

		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()

		var wg sync.WaitGroup
		startWatchers(ctx, st, !*noNet, &wg)

		if err := ui.ServeWithOptions(ctx, st, *host, *port, ui.ServeOptions{
			AuthToken:           *authToken,
			AllowInsecureRemote: *allowInsecureRemote,
		}); err != nil {
			stop()
			wg.Wait()
			log.Fatalf("chakshu start: UI server failed: %v", err)
		}
		log.Println("chakshu: stopping, finishing in-flight writes")
		wg.Wait()

	case "daemon":
		daemonFlags := flag.NewFlagSet("daemon", flag.ExitOnError)
		enableNet := daemonFlags.Bool("network", false, "enable passive read-only agent network call polling")
		daemonFlags.Parse(os.Args[2:])

		formatter.PrintBanner(os.Stdout)
		if err := pidfile.Acquire(); err != nil {
			log.Fatal(err)
		}
		defer pidfile.Release()

		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()

		var wg sync.WaitGroup
		startWatchers(ctx, st, *enableNet, &wg)

		<-ctx.Done()
		log.Println("chakshu: stopping, finishing in-flight writes")
		wg.Wait()

	case "count":
		fs := flag.NewFlagSet("count", flag.ExitOnError)
		by := fs.String("by", "tool", "session|agent|tool|kind")
		fs.Parse(os.Args[2:])
		rows, err := st.CountBy(*by)
		if err != nil {
			log.Fatal(err)
		}
		w := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
		total := 0
		for _, r := range rows {
			fmt.Fprintf(w, "%s\t%d\n", r.Key, r.N)
			total += r.N
		}
		fmt.Fprintf(w, "TOTAL\t%d\n", total)
		w.Flush()

	case "logs":
		limitVal := 20
		rawArgs := os.Args[2:]
		var flagArgs []string
		for i, arg := range rawArgs {
			if i == 0 {
				if n, err := strconv.Atoi(arg); err == nil && n > 0 {
					limitVal = n
					continue
				}
			}
			flagArgs = append(flagArgs, arg)
		}

		fs := flag.NewFlagSet("logs", flag.ExitOnError)
		limit := fs.Int("limit", limitVal, "number of recent calls")
		session := fs.String("session", "", "filter by full or short session ID")
		statusFilter := fs.String("status", "", "filter by status (ok|fail|pending|stale)")
		agentFilter := fs.String("agent", "", "filter by agent name")
		full := fs.Bool("full", false, "disable payload truncation")
		wide := fs.Bool("wide", false, "disable payload truncation (alias for --full)")
		details := fs.Bool("details", false, "show redacted input previews and working directories")
		follow := fs.Bool("f", false, "follow real-time incoming events")
		fs.BoolVar(follow, "follow", false, "follow real-time incoming events")
		fs.Parse(flagArgs)

		// Check if positional limit was given after flags
		if fs.NArg() > 0 {
			if n, err := strconv.Atoi(fs.Arg(0)); err == nil && n > 0 {
				*limit = n
			}
		}

		opts := formatter.DefaultOptions()
		opts.FullWidth = *full || *wide

		if *follow {
			ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
			defer stop()
			tailStream(ctx, st, 0, *session, *agentFilter, opts)
			return
		}

		// Query extra rows to ensure filters have enough candidates
		queryLimit := *limit
		if *session != "" || *statusFilter != "" || *agentFilter != "" {
			if queryLimit < 100 {
				queryLimit = 100
			}
		}

		calls, err := st.Recent(queryLimit)
		if err != nil {
			log.Fatal(err)
		}

		now := time.Now()
		var filtered []event.ToolCall
		for _, c := range calls {
			if *session != "" && !formatter.MatchSessionID(*session, c.SessionID) {
				continue
			}
			if *agentFilter != "" && !strings.EqualFold(c.Agent, *agentFilter) {
				continue
			}
			if *statusFilter != "" {
				st, _ := formatter.ResolveCallStatus(c, now, 5*time.Minute)
				want := strings.ToLower(*statusFilter)
				if want == "success" {
					want = "ok"
				} else if want == "failed" || want == "error" {
					want = "fail"
				}
				if string(st) != want {
					continue
				}
			}
			filtered = append(filtered, c)
			if len(filtered) >= *limit {
				break
			}
		}

		opts.Now = now

		if *details {
			// If details requested, show formatted row + extra cwd & output info
			lines := formatter.FormatTable(filtered, opts)
			for i, line := range lines {
				c := filtered[i]
				cwd := formatter.CollapseHome(c.CWD)
				out := formatter.CleanPayload(c.Output, opts.HomeDir)
				fmt.Printf("%s\t%s\t%s\n", line, cwd, out)
			}
		} else {
			lines := formatter.FormatTable(filtered, opts)
			for _, line := range lines {
				fmt.Println(line)
			}
		}

	case "search":
		fs := flag.NewFlagSet("search", flag.ExitOnError)
		limit := fs.Int("limit", 25, "maximum number of results")
		session := fs.String("session", "", "filter by session ID")
		agent := fs.String("agent", "", "filter by agent name")
		kind := fs.String("kind", "", "filter by call kind")
		full := fs.Bool("full", false, "disable payload truncation")
		fs.Parse(reorderFlagsFirst(os.Args[2:], map[string]bool{"limit": true, "session": true, "agent": true, "kind": true}))

		query := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if query == "" {
			log.Fatal("usage: chakshu search <query> [--session ID] [--agent NAME] [--kind KIND] [--limit N]")
		}
		results, total, err := st.SearchCalls(store.SearchOptions{
			Query:     query,
			Agent:     *agent,
			SessionID: *session,
			Kind:      *kind,
			Limit:     *limit,
		})
		if err != nil {
			log.Fatal(err)
		}
		if len(results) == 0 {
			fmt.Printf("chakshu: no matches for %q\n", query)
			return
		}
		opts := formatter.DefaultOptions()
		opts.FullWidth = *full
		calls := make([]event.ToolCall, 0, len(results))
		for _, r := range results {
			calls = append(calls, r.Call)
		}
		fmt.Printf("chakshu: %d match(es) (showing %d)\n", total, len(results))
		for _, line := range formatter.FormatTable(calls, opts) {
			fmt.Println(line)
		}

	case "tail":
		fs := flag.NewFlagSet("tail", flag.ExitOnError)
		n := fs.Int("n", 0, "number of recent matching calls to print before streaming")
		session := fs.String("session", "", "filter by session ID")
		agent := fs.String("agent", "", "filter by agent name")
		full := fs.Bool("full", false, "disable payload truncation")
		fs.Parse(os.Args[2:])

		opts := formatter.DefaultOptions()
		opts.FullWidth = *full

		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		tailStream(ctx, st, *n, *session, *agent, opts)

	case "stats":
		fs := flag.NewFlagSet("stats", flag.ExitOnError)
		limit := fs.Int("limit", 500, "number of recent calls to analyze")
		session := fs.String("session", "", "filter by session ID")
		agent := fs.String("agent", "", "filter by agent name")
		fs.Parse(os.Args[2:])

		calls, err := st.Recent(*limit)
		if err != nil {
			log.Fatal(err)
		}
		var filtered []event.ToolCall
		for _, c := range calls {
			if *session != "" && !formatter.MatchSessionID(*session, c.SessionID) {
				continue
			}
			if *agent != "" && !strings.EqualFold(c.Agent, *agent) {
				continue
			}
			filtered = append(filtered, c)
		}
		summary := stats.ComputeSummary(filtered, time.Now())
		opts := formatter.DefaultOptions()
		fmt.Print(stats.FormatSummary(summary, opts.NoEmoji))

	case "audit":
		fs := flag.NewFlagSet("audit", flag.ExitOnError)
		limit := fs.Int("limit", 200, "number of recent calls to inspect")
		session := fs.String("session", "", "filter by session ID")
		agent := fs.String("agent", "", "filter by agent name")
		level := fs.String("level", "", "minimum risk level: low|medium|high|critical")
		fs.Parse(os.Args[2:])

		calls, err := st.Recent(*limit)
		if err != nil {
			log.Fatal(err)
		}
		opts := formatter.DefaultOptions()

		found := 0
		for _, c := range calls {
			if *session != "" && !formatter.MatchSessionID(*session, c.SessionID) {
				continue
			}
			if *agent != "" && !strings.EqualFold(c.Agent, *agent) {
				continue
			}
			reports := audit.AnalyzeCall(c)
			if len(reports) == 0 {
				continue
			}
			highest := audit.HighestRisk(reports)
			if *level != "" && riskRank(string(highest)) < riskRank(*level) {
				continue
			}
			found++
			badge := highest.Badge(opts.NoEmoji)
			line := formatter.FormatRow(c, opts)
			fmt.Printf("%s %s\n", badge, line)
			for _, r := range reports {
				fmt.Printf("   ↳ [%s] %s\n", r.Category, r.Description)
			}
		}
		if found == 0 {
			fmt.Println("chakshu: no security or safety risks detected in inspected calls")
		}

	case "import":
		fs := flag.NewFlagSet("import", flag.ExitOnError)
		agent := fs.String("agent", "", "restrict ingestion to a specific agent (e.g. claude-code|codex|gemini|cursor|copilot|kiro|vibe|auggie|gitlab-duo|warp|opencode|aider|goose|cline|kilocode|openhands|pi|crush|continue|generic)")
		show := fs.Bool("show", false, "print complete chronological session details after importing")
		full := fs.Bool("full", false, "include full untruncated inputs and outputs when --show is set")
		fs.Parse(os.Args[2:])
		if fs.NArg() < 1 {
			fmt.Fprintln(os.Stderr, "usage: chakshu import <file-or-dir-path> [--agent <name>] [--show] [--full]")
			os.Exit(2)
		}
		targetPath := fs.Arg(0)
		res, err := importer.ImportPath(st, targetPath, *agent)
		if err != nil {
			log.Fatalf("chakshu import failed: %v", err)
		}
		fmt.Printf("chakshu: imported %d events from %d files (skipped %d non-matching files)\n",
			res.CallsImported, res.FilesProcessed, res.FilesSkipped)
		if len(res.DetectedAgents) > 0 {
			fmt.Printf("chakshu: detected harness(es): %s\n", strings.Join(res.DetectedAgents, ", "))
		}
		if len(res.SessionIDs) > 0 {
			fmt.Printf("chakshu: session(s): %s\n", strings.Join(res.SessionIDs, ", "))
		}
		if *show {
			for _, sid := range res.SessionIDs {
				printSessionReport(st, sid, *full)
			}
		}

	case "session":
		fs := flag.NewFlagSet("session", flag.ExitOnError)
		full := fs.Bool("full", false, "print full untruncated inputs and outputs")
		fs.Parse(os.Args[2:])
		if fs.NArg() < 1 {
			fmt.Fprintln(os.Stderr, "usage: chakshu session <session-id> [--full]")
			os.Exit(2)
		}
		printSessionReport(st, fs.Arg(0), *full)

	case "export":
		fs := flag.NewFlagSet("export", flag.ExitOnError)
		format := fs.String("format", "json", "export format: json|csv")
		limit := fs.Int("limit", 1000, "number of recent calls to export")
		session := fs.String("session", "", "filter by session ID")
		agent := fs.String("agent", "", "filter by agent name")
		fs.Parse(os.Args[2:])

		calls, err := st.Recent(*limit)
		if err != nil {
			log.Fatal(err)
		}
		var filtered []event.ToolCall
		for _, c := range calls {
			if *session != "" && !formatter.MatchSessionID(*session, c.SessionID) {
				continue
			}
			if *agent != "" && !strings.EqualFold(c.Agent, *agent) {
				continue
			}
			filtered = append(filtered, c)
		}
		if strings.EqualFold(*format, "csv") {
			if err := exporter.ExportCSV(os.Stdout, filtered); err != nil {
				log.Fatal(err)
			}
		} else {
			if err := exporter.ExportJSON(os.Stdout, filtered, true); err != nil {
				log.Fatal(err)
			}
		}

	case "audit-mcp":
		cwd, _ := os.Getwd()
		servers, err := mcp.ScanAndCatalog(st, cwd)
		if err != nil {
			log.Fatalf("chakshu audit-mcp failed: %v", err)
		}
		if len(servers) == 0 {
			fmt.Println("chakshu: no MCP servers configured in current workspace or standard agent paths")
			return
		}
		fmt.Printf("🔍 AUDITED %d MCP SERVERS:\n", len(servers))
		for _, s := range servers {
			statusTag := "✓ VERIFIED"
			if s.TrustStatus == "untrusted" {
				statusTag = "⚠️ UNTRUSTED"
			} else if s.TrustStatus == "flagged" {
				statusTag = "⚠️ FLAGGED"
			}
			fmt.Printf("  • %-16s %-12s (cmd: %s)\n", s.ServerName, statusTag, s.Command)
			if s.EnvSecretsCount > 0 {
				fmt.Printf("    ↳ Warning: %d credentials/secrets detected in env configuration\n", s.EnvSecretsCount)
			}
		}

	case "audit-skills":
		cwd, _ := os.Getwd()
		skills, err := skill.ScanAndCatalogSkills(st, cwd)
		if err != nil {
			log.Fatalf("chakshu audit-skills failed: %v", err)
		}
		if len(skills) == 0 {
			fmt.Println("chakshu: no SKILL.md instruction packages found in workspace or standard skill directories")
			return
		}
		fmt.Printf("📦 AUDITED %d AGENT SKILLS:\n", len(skills))
		for _, sk := range skills {
			statusTag := "✓ VERIFIED"
			if sk.TrustStatus == "untrusted" {
				statusTag = "🚨 UNTRUSTED"
			} else if sk.TrustStatus == "flagged" {
				statusTag = "⚠️ FLAGGED"
			}
			hashPreview := sk.SHA256Hash
			if len(hashPreview) > 12 {
				hashPreview = hashPreview[:12] + "..."
			}
			fmt.Printf("  • %-24s %-12s sha256:%s (%s)\n", sk.SkillName, statusTag, hashPreview, sk.ManifestPath)
			if sk.FindingsCount > 0 {
				fmt.Printf("    ↳ Warning: %d security/prompt-injection findings detected\n", sk.FindingsCount)
			}
		}

	case "plugins":
		cwd, _ := os.Getwd()
		plugins, err := plugin.ScanAndCatalogPlugins(st, cwd)
		if err != nil {
			log.Fatalf("chakshu plugins failed: %v", err)
		}
		if len(plugins) == 0 {
			fmt.Println("chakshu: no installed agent plugins found in workspace or global plugin directories")
			return
		}
		fmt.Printf("🔌 INSTALLED AGENT PLUGINS (%d):\n", len(plugins))
		w := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "  NAME\tAGENT\tVERSION\tSTATUS\tTRUST\tSKILLS\tMCP\tHOOKS\tLOCATION")
		for _, p := range plugins {
			statusTag := "ENABLED"
			if !p.Enabled {
				statusTag = "DISABLED"
			}
			trustTag := "✓ VERIFIED"
			if p.TrustStatus == "untrusted" {
				trustTag = "🚨 UNTRUSTED"
			} else if p.TrustStatus == "flagged" {
				trustTag = "⚠️ FLAGGED"
			}
			dispName := p.DisplayName
			if dispName == "" {
				dispName = p.PluginName
			}
			ver := p.Version
			if ver == "" {
				ver = "latest"
			}
			fmt.Fprintf(w, "  %s\t%s\t%s\t%s\t%s\t%d\t%d\t%d\t%s\n",
				dispName, p.Agent, ver, statusTag, trustTag,
				p.SkillsCount, p.MCPServersCount, p.HooksCount, p.InstallPath)
		}
		w.Flush()

	case "audit-plugins":
		cwd, _ := os.Getwd()
		plugins, err := plugin.ScanAndCatalogPlugins(st, cwd)
		if err != nil {
			log.Fatalf("chakshu audit-plugins failed: %v", err)
		}
		if len(plugins) == 0 {
			fmt.Println("chakshu: no installed agent plugins found in workspace or global plugin directories")
			return
		}
		fmt.Printf("🛡️ AUDITED %d INSTALLED AGENT PLUGINS:\n", len(plugins))
		for _, p := range plugins {
			trustTag := "✓ VERIFIED"
			if p.TrustStatus == "untrusted" {
				trustTag = "🚨 UNTRUSTED"
			} else if p.TrustStatus == "flagged" {
				trustTag = "⚠️ FLAGGED"
			}
			hashPreview := p.SHA256Hash
			if len(hashPreview) > 12 {
				hashPreview = hashPreview[:12] + "..."
			}
			dispName := p.DisplayName
			if dispName == "" {
				dispName = p.PluginName
			}
			fmt.Printf("  • %-24s [%s] %-12s sha256:%s (%s)\n", dispName, p.Agent, trustTag, hashPreview, p.ManifestPath)
			if p.FindingsCount > 0 {
				for _, finding := range p.Findings {
					fmt.Printf("    ↳ Alert: %s\n", finding)
				}
			}
		}

	case "incidents":
		incidents, err := st.ListIncidents(50)
		if err != nil {
			log.Fatalf("chakshu incidents failed: %v", err)
		}
		if len(incidents) == 0 {
			// Auto-ingest from existing flagged calls
			calls, _ := st.Recent(5000)
			mgr := incident.NewManager(st)
			for _, c := range calls {
				reports := audit.AnalyzeCall(c)
				highest := audit.HighestRisk(reports)
				if highest == audit.RiskCritical || highest == audit.RiskHigh {
					secEvt := event.FromToolCall(c, "")
					sev := event.SeverityHigh
					if highest == audit.RiskCritical {
						sev = event.SeverityCritical
					}
					secEvt.Security.Severity = sev
					secEvt.Security.ThreatCategory = "SENSITIVE_RESOURCE_ACCESS"
					for _, r := range reports {
						secEvt.Security.PolicyViolations = append(secEvt.Security.PolicyViolations, event.PolicyViolation{
							PolicyID:    "POL-SEC-001",
							Name:        r.Description,
							Description: r.Category,
							Severity:    string(sev),
						})
					}
					_, _ = mgr.IngestEvent(secEvt)
				}
			}
			incidents, _ = st.ListIncidents(50)
		}

		if len(incidents) == 0 {
			fmt.Println("chakshu: zero active or recorded security incidents")
			return
		}

		fmt.Printf("🚨 TRACKED SECURITY INCIDENTS (%d):\n", len(incidents))
		for _, inc := range incidents {
			statusTag := "[" + inc.Status + "]"
			if inc.Status == "OPEN" {
				statusTag = "🚨 [OPEN]"
			} else {
				statusTag = "✓ [RESOLVED]"
			}
			fmt.Printf("  • %-12s %-10s %s (session #%s)\n", statusTag, inc.Severity, inc.Title, inc.SessionID[:min(8, len(inc.SessionID))])
			if inc.TargetResource != "" {
				fmt.Printf("    📁 Target Modified: %s (via %s)\n", inc.TargetResource, inc.Tool)
			}
			if len(inc.Lineage) > 0 {
				fmt.Printf("    🔗 Lineage: %s\n", strings.Join(inc.Lineage, " ➔ "))
			}
			fmt.Printf("    ↳ Summary: %s (updated: %s)\n", inc.Summary, inc.UpdatedAt.Format(time.RFC822))
		}

	case "memory":
		fs := flag.NewFlagSet("memory", flag.ExitOnError)
		session := fs.String("session", "", "filter by session ID")
		fs.Parse(os.Args[2:])

		cwd, _ := os.Getwd()
		home, _ := os.UserHomeDir()
		bank, err := memory.DiscoverMemoryBank(cwd, home)
		if err != nil {
			log.Fatalf("failed to discover memory bank: %v", err)
		}
		totalRuleTokens, ruleTax := memory.CalculateMemoryTax(bank, "claude-code")

		fmt.Println("🧠 CHAKSHU AGENT MEMORY ANALYTICS")
		fmt.Println("=================================")

		// 1. Persistent Memory Bank
		fmt.Println()
		fmt.Println("📁 Persistent Knowledge & Rule Memories:")
		if len(bank) == 0 {
			fmt.Println("  (no persistent memory files found in workspace or ~/.claude, ~/.gemini)")
		} else {
			for _, item := range bank {
				statusIcon := "✅"
				if item.AuditStatus == "flagged" {
					statusIcon = "⚠️"
				}
				fmt.Printf("  • %-24s [%s/%s] %-10s (%s, %d tokens, ~$%.4f/100 turns) %s %s\n",
					item.Name, item.Scope, item.MemoryTier, item.AgentTarget, item.ActivationMode, item.TokenCount, item.TokenTaxPer100Turns, statusIcon, item.AuditStatus)
				if len(item.Sections) > 0 {
					fmt.Printf("    ↳ Sections: %s\n", strings.Join(item.Sections, " • "))
				}
				if len(item.AuditFindings) > 0 {
					for _, f := range item.AuditFindings {
						fmt.Printf("    ↳ Warning: %s\n", f)
					}
				}
			}
			fmt.Printf("  Total Persistent Rules: %d tokens (~$%.4f tax per 100 turns)\n", totalRuleTokens, ruleTax)
		}

		// Check cross memory conflicts
		conflicts := memory.AuditCrossMemoryConflicts(bank)
		if len(conflicts) > 0 {
			fmt.Println("\n⚠️  Cross-Memory Conflicts:")
			for _, conf := range conflicts {
				fmt.Printf("  • %s\n", conf)
			}
		}

		// 2. Session Context Window Analytics
		var calls []event.ToolCall
		if *session != "" {
			calls, _ = st.BySession(*session)
		} else {
			recent, _ := st.Recent(500)
			if len(recent) > 0 {
				lastSID := recent[0].SessionID
				for _, c := range recent {
					if c.SessionID == lastSID {
						calls = append(calls, c)
					}
				}
			}
		}

		if len(calls) > 0 {
			memDetail := memory.AnalyzeSessionWorkingContext(calls, totalRuleTokens)
			report := memDetail.ContextReport
			comp := memDetail.Composition
			hotspots := memDetail.BloatHotspots
			shortSID := calls[0].SessionID
			if len(shortSID) > 8 {
				shortSID = shortSID[:8]
			}
			fmt.Println()
			fmt.Printf("🎯 Working Context Window (Session #%s):\n", shortSID)
			fmt.Printf("  Model:               %s (Capacity: %d tokens)\n", report.Model, report.ContextCapacityTokens)
			fmt.Printf("  Current Context:     %d tokens\n", report.CurrentContextTokens)
			fmt.Printf("  Peak Context:        %d tokens\n", report.PeakContextTokens)

			// Ascii progress bar
			barWidth := 20
			filled := int((report.UtilizationPercent / 100.0) * float64(barWidth))
			if filled > barWidth {
				filled = barWidth
			}
			bar := strings.Repeat("█", filled) + strings.Repeat("░", barWidth-filled)
			statusBadge := "Optimal"
			if report.Status == "critical" {
				statusBadge = "🚨 Critical (>75% Context Fatigue)"
			} else if report.Status == "elevated" {
				statusBadge = "⚠️ Elevated (>50%)"
			}
			fmt.Printf("  Saturation:          [%s] %.1f%% (%s)\n", bar, report.UtilizationPercent, statusBadge)
			if report.TurnsToExhaustion >= 0 {
				fmt.Printf("  Turns to Exhaustion: ~%d turns\n", report.TurnsToExhaustion)
			}
			if report.CompactionEventsCount > 0 {
				fmt.Printf("  Compaction Events:   %d detected\n", report.CompactionEventsCount)
			}

			// Composition
			fmt.Println()
			fmt.Println("📊 Context Composition:")
			fmt.Printf("  • Tool Outputs/Files: %d tokens (%.1f%%)\n", comp.ToolOutputTokens, comp.ToolOutputPercent)
			fmt.Printf("  • Persistent Rules:   %d tokens (%.1f%%)\n", comp.RulesAndSystemTokens, comp.RulesSystemPercent)
			fmt.Printf("  • User Prompts:       %d tokens (%.1f%%)\n", comp.UserPromptTokens, comp.UserPromptPercent)
			fmt.Printf("  • Assistant Output:   %d tokens (%.1f%%)\n", comp.AgentOutputTokens, comp.AgentOutputPercent)

			if len(hotspots) > 0 {
				fmt.Println()
				fmt.Println("🔥 Top Memory Ingestion Spikes (Context Bloat Hotspots):")
				for _, h := range hotspots {
					targetInfo := ""
					if h.Target != "" {
						targetInfo = " [" + h.Target + "]"
					}
					fmt.Printf("  • Turn #%-2d %-16s +%d tokens%s  (%s)\n", h.StepIndex, h.Tool, h.TurnTokens, targetInfo, h.SpikeReason)
				}
			}

			if len(memDetail.FilesInContext) > 0 {
				fmt.Println()
				fmt.Printf("📄 Files in Working Context (%d files, %d redundant re-read tokens):\n", len(memDetail.FilesInContext), memDetail.RedundantReadTokens)
				limit := len(memDetail.FilesInContext)
				if limit > 8 {
					limit = 8
				}
				for _, f := range memDetail.FilesInContext[:limit] {
					fmt.Printf("  • %-40s %d tokens (%dx read)\n", f.Path, f.Tokens, f.ReadCount)
				}
			}

			if len(memDetail.MemoryMutations) > 0 {
				fmt.Println()
				fmt.Println("✍️  In-Session Memory Updates:")
				for _, m := range memDetail.MemoryMutations {
					fmt.Printf("  • Turn #%-2d %-8s %s (%s)\n", m.StepIndex, m.Action, m.TargetPath, m.Tool)
				}
			}

			if len(memDetail.Recommendations) > 0 {
				fmt.Println()
				fmt.Println("💡 Recommendations:")
				for _, rec := range memDetail.Recommendations {
					fmt.Printf("  • %s\n", rec)
				}
			}
		}

		// 3. Process Memory
		procs, _ := incident.DiscoverAgentProcesses()
		if len(procs) > 0 {
			fmt.Println()
			fmt.Println("🖥️  Agent OS Process Memory (RAM):")
			for _, p := range procs {
				statusBadge := "Normal"
				if p.MemoryStatus == "leak_warning" {
					statusBadge = "🚨 Leak Warning (>1GB)"
				} else if p.MemoryStatus == "elevated" {
					statusBadge = "⚠️ Elevated (>400MB)"
				}
				fmt.Printf("  • PID %-7d %-14s RSS: %6.1f MB  VSZ: %6.1f MB  (%s)\n", p.PID, p.Name, p.RSSMB, p.VSZMB, statusBadge)
			}
		}

	case "ps":
		procs, err := incident.DiscoverAgentProcesses()
		if err != nil {
			log.Fatalf("chakshu ps failed: %v", err)
		}
		if len(procs) == 0 {
			fmt.Println("chakshu: no active AI coding agent processes found on this system")
			return
		}
		fmt.Printf("🤖 DISCOVERED %d ACTIVE AI AGENT PROCESSES:\n", len(procs))
		for _, p := range procs {
			cmdPreview := p.Command
			if len(cmdPreview) > 60 {
				cmdPreview = cmdPreview[:60] + "..."
			}
			fmt.Printf("  • PID %-7d %-14s %6.1f MB RAM (%s)  %s\n", p.PID, p.Name, p.RSSMB, p.MemoryStatus, cmdPreview)
		}

	case "network", "net":
		netFlags := flag.NewFlagSet("network", flag.ExitOnError)
		agentFilter := netFlags.String("agent", "", "filter by agent name")
		provFilter := netFlags.String("provider", "", "filter by destination provider")
		spikesOnly := netFlags.Bool("spikes", false, "show only upload spike events")
		liveMode := netFlags.Bool("live", false, "collect live OS socket snapshot")
		limit := netFlags.Int("limit", 50, "maximum records to display")
		netFlags.Parse(os.Args[2:])

		var recs []store.NetworkConnectionRecord
		var err error
		if *liveMode {
			recs, _, err = network.CollectOnce(nil)
			if err != nil {
				log.Fatalf("chakshu network failed: %v", err)
			}
		} else {
			recs, err = st.ListNetworkConnections(*agentFilter, *provFilter, *spikesOnly, *limit)
			if err != nil {
				log.Fatalf("chakshu network failed: %v", err)
			}
			if len(recs) == 0 {
				recs, _, err = network.CollectOnce(nil)
				if err != nil {
					log.Fatalf("chakshu network failed: %v", err)
				}
			}
		}

		var filtered []store.NetworkConnectionRecord
		for _, r := range recs {
			if *agentFilter != "" && !strings.EqualFold(r.Agent, *agentFilter) {
				continue
			}
			if *provFilter != "" && !strings.EqualFold(r.Provider, *provFilter) {
				continue
			}
			if *spikesOnly && !r.IsSpike {
				continue
			}
			filtered = append(filtered, r)
		}
		if len(filtered) > *limit && *limit > 0 {
			filtered = filtered[:*limit]
		}
		if len(filtered) == 0 {
			fmt.Println("chakshu: no agent-attributed network connections found")
			return
		}

		w := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "AGENT\tPID\tPROCESS\tPROVIDER\tDESTINATION\tSTATE\tSENT\tRECV\tSPIKE")
		for _, r := range filtered {
			dest := fmt.Sprintf("%s:%d", r.RemoteAddr, r.RemotePort)
			if r.ResolvedHost != "" {
				dest = fmt.Sprintf("%s:%d (%s)", r.ResolvedHost, r.RemotePort, r.RemoteAddr)
			}
			spikeFlag := "-"
			if r.IsSpike {
				spikeFlag = "SPIKE"
			}
			fmt.Fprintf(w, "%s\t%d\t%s\t%s\t%s\t%s\t%d\t%d\t%s\n",
				r.Agent, r.PID, r.ProcessName, r.Provider, dest, r.State, r.BytesSent, r.BytesRecv, spikeFlag)
		}
		w.Flush()

	case "kill":
		if len(os.Args) < 3 {
			fmt.Fprintln(os.Stderr, "usage: chakshu kill <pid> [terminate|kill|pause|resume] [--force]")
			os.Exit(2)
		}
		pidStr := os.Args[2]
		pid, err := strconv.Atoi(pidStr)
		if err != nil || pid <= 0 {
			log.Fatalf("invalid process id %q: must be a positive integer", pidStr)
		}

		force := false
		action := incident.ActionTerminate
		for _, arg := range os.Args[3:] {
			switch strings.ToLower(arg) {
			case "--force", "-f":
				force = true
			case "kill":
				action = incident.ActionKill
			case "pause":
				action = incident.ActionPause
			case "resume":
				action = incident.ActionResume
			}
		}

		// Safety check: verify PID belongs to an AI agent before killing
		proc, err := incident.ValidateAgentPID(pid)
		if err != nil && !force {
			log.Fatalf("⚠️  Safety Block: %v.\nTo prevent accidental system damage, Chakshu only terminates verified AI agent processes.\nPass --force to override.", err)
		}

		if proc != nil {
			fmt.Printf("Targeting verified agent: %s (PID %d)\n", proc.Name, proc.PID)
		}

		res := incident.EnforceKillSwitch(pid, action)
		if res.Success {
			fmt.Printf("✓ %s\n", res.Message)
		} else {
			log.Fatalf("chakshu kill failed: %s", res.Message)
		}

	case "decisions":
		fs := flag.NewFlagSet("decisions", flag.ExitOnError)
		session := fs.String("session", "", "filter by session ID")
		memType := fs.String("type", "all", "filter by type: all|constraint|decision|workaround|dead_end")
		userState := fs.String("state", "all", "filter by state: all|pinned|verified|unreviewed|dismissed")
		limit := fs.Int("limit", 50, "maximum number of entries")
		pinID := fs.String("pin", "", "pin a memory ID")
		verifyID := fs.String("verify", "", "verify a memory ID")
		dismissID := fs.String("dismiss", "", "dismiss a memory ID")
		fs.Parse(os.Args[2:])

		if *pinID != "" {
			if err := st.UpdateSessionMemoryState(*pinID, "pinned"); err != nil {
				log.Fatal(err)
			}
			fmt.Printf("chakshu: pinned %s\n", *pinID)
			return
		}
		if *verifyID != "" {
			if err := st.UpdateSessionMemoryState(*verifyID, "verified"); err != nil {
				log.Fatal(err)
			}
			fmt.Printf("chakshu: verified %s\n", *verifyID)
			return
		}
		if *dismissID != "" {
			if err := st.UpdateSessionMemoryState(*dismissID, "dismissed"); err != nil {
				log.Fatal(err)
			}
			fmt.Printf("chakshu: dismissed %s\n", *dismissID)
			return
		}

		items, err := st.ListSessionMemories(*session, *memType, *userState, *limit)
		if err != nil {
			log.Fatal(err)
		}
		if len(items) == 0 {
			fmt.Println("chakshu: no extracted session decisions or constraints found")
			return
		}
		cwd, _ := os.Getwd()
		items = memory.ReconcileSessionMemories(st, items, cwd)
		for _, m := range items {
			fmt.Printf("[%s] (%s/%s/%s) %s\n  session=%s call=%s triggered_by=%s file=%s\n",
				strings.ToUpper(m.MemoryType), m.Status, m.UserState, m.Agent, m.Title, m.SessionID, m.SourceCallID, m.TriggeredBy, m.FilePath)
		}

	case "mcp-memory":
		srv := mcpserver.New(st)
		if err := srv.ServeStdio(os.Stdin, os.Stdout); err != nil {
			log.Fatal(err)
		}

	case "eval":
		fs := flag.NewFlagSet("eval", flag.ExitOnError)
		suiteID := fs.String("suite", "", "optional benchmark suite ID to execute")
		minScore := fs.Float64("min-score", 70.0, "minimum passing average score (0-100)")
		ciMode := fs.Bool("ci", false, "exit non-zero if regressions or suite failures are detected")
		jsonOut := fs.Bool("json", false, "print machine-readable JSON result")
		fs.Parse(os.Args[2:])

		res, err := runEvalCI(st, *suiteID, *minScore)
		if err != nil {
			log.Fatal(err)
		}
		if *jsonOut {
			enc := json.NewEncoder(os.Stdout)
			enc.SetIndent("", "  ")
			_ = enc.Encode(res)
		} else {
			status := "PASS"
			if !res.Passed {
				status = "FAIL"
			}
			fmt.Printf("chakshu eval: %s (regressions=%d)\n", status, len(res.Regressions))
			for _, r := range res.FailureReasons {
				fmt.Printf("  - %s\n", r)
			}
		}
		if *ciMode && !res.Passed {
			os.Exit(1)
		}

	case "snapshot-hook":
		raw, err := io.ReadAll(os.Stdin)
		if err != nil || len(bytes.TrimSpace(raw)) == 0 {
			return
		}
		_, _ = snapshot.CaptureFromHook(st, "", raw)

	case "rollback":
		fs := flag.NewFlagSet("rollback", flag.ExitOnError)
		listOnly := fs.Bool("list", false, "list captured snapshots")
		session := fs.String("session", "", "filter listed snapshots by session ID")
		fs.Parse(os.Args[2:])

		if *listOnly || fs.NArg() == 0 {
			snaps, err := st.ListFileSnapshots(*session, 50)
			if err != nil {
				log.Fatal(err)
			}
			if len(snaps) == 0 {
				fmt.Println("chakshu: no file snapshots recorded yet")
				return
			}
			for _, s := range snaps {
				state := "ready"
				if s.RolledBack {
					state = "rolled_back"
				}
				fmt.Printf("%s  [%s]  %s  (session=%s)\n", s.CallID, state, s.FilePath, s.SessionID)
			}
			return
		}

		targetID := fs.Arg(0)
		restored, err := snapshot.Rollback(st, targetID)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Printf("chakshu: rolled back %s (call=%s)\n", restored.FilePath, restored.CallID)

	case "approvals":
		fs := flag.NewFlagSet("approvals", flag.ExitOnError)
		session := fs.String("session", "", "filter by full or short session ID")
		agentName := fs.String("agent", "", "filter by agent name")
		risk := fs.String("risk", "", "filter by risk level (INFO|LOW|MEDIUM|HIGH|CRITICAL)")
		decision := fs.String("decision", "", "filter by decision (APPROVED|REJECTED|PENDING|CANCELLED|TIMED_OUT|EXPIRED)")
		category := fs.String("category", "", "filter by action category")
		limit := fs.Int("limit", 50, "maximum approval events to display")
		scan := fs.Bool("scan", false, "force backfill scan across all tracked transcripts")
		fs.Parse(os.Args[2:])

		if *scan {
			watcher.ScanAll(st)
			watcher.BackfillTrackedApprovals(st)
		} else if cnt, err := st.ApprovalCount(); err == nil && cnt == 0 {
			watcher.ScanAll(st)
			watcher.BackfillTrackedApprovals(st)
		}

		items, total, err := st.ListApprovalEvents(store.ApprovalFilter{
			SessionID:      *session,
			Agent:          *agentName,
			RiskLevel:      *risk,
			Decision:       *decision,
			ActionCategory: *category,
			Limit:          *limit,
		})
		if err != nil {
			log.Fatal(err)
		}
		summary := approval.ComputeSummary(items)
		fmt.Printf("Human Approvals (%d shown / %d total): Approved=%d  Rejected=%d  Pending=%d  ApprovalRate=%.1f%%  AvgLatency=%dms\n\n",
			len(items), total, summary.Approved, summary.Rejected, summary.Pending, summary.ApprovalRate, summary.AvgLatencyMS)
		if len(items) == 0 {
			fmt.Println("chakshu: no human approval events recorded for the selected filters")
			return
		}
		w := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "TIME\tAGENT\tSESSION\tRISK\tDECISION\tEXECUTION\tTOOL\tACTION")
		for _, a := range items {
			ts := "-"
			if !a.RequestedAt.IsZero() {
				ts = a.RequestedAt.Local().Format("2006-01-02 15:04:05")
			}
			act := approval.RedactText(a.RequestedAction, 72)
			fmt.Fprintf(w, "%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n",
				ts, a.AgentName, formatter.ShortSessionID(a.SessionID),
				a.RiskLevel, a.Decision, a.ExecutionStatus, a.ToolName, act)
		}
		w.Flush()

	case "ui":
		fs := flag.NewFlagSet("ui", flag.ExitOnError)
		host := fs.String("host", "127.0.0.1", "host address to bind UI server")
		port := fs.Int("port", defaultUIPort, "port number to listen on")
		authToken := fs.String("auth-token", os.Getenv("CHAKSHU_UI_TOKEN"), "bearer token required for /api/* requests (recommended when binding non-loopback)")
		allowInsecureRemote := fs.Bool("allow-insecure-remote", false, "allow binding UI server to non-loopback host without auth token")
		fs.Parse(os.Args[2:])

		formatter.PrintBanner(os.Stdout)
		if err := ui.StartWithOptions(st, *host, *port, ui.ServeOptions{
			AuthToken:           *authToken,
			AllowInsecureRemote: *allowInsecureRemote,
		}); err != nil {
			log.Fatalf("chakshu ui failed: %v", err)
		}

	case "notices":
		fs := flag.NewFlagSet("notices", flag.ExitOnError)
		onlyLicense := fs.Bool("license", false, "print only the project LICENSE")
		onlyThirdParty := fs.Bool("third-party", false, "print only THIRD_PARTY_NOTICES.md")
		fs.Parse(os.Args[2:])

		showBoth := !*onlyLicense && !*onlyThirdParty
		if *onlyLicense || showBoth {
			fmt.Print(chakshu.LicenseText)
			if showBoth {
				fmt.Print("\n---\n\n")
			}
		}
		if *onlyThirdParty || showBoth {
			fmt.Print(chakshu.ThirdPartyNoticesText)
		}

	default:
		usage()
	}
}

func reorderFlagsFirst(args []string, valueFlags map[string]bool) []string {
	var flags, pos []string
	for i := 0; i < len(args); i++ {
		a := args[i]
		if strings.HasPrefix(a, "-") && a != "-" && a != "--" {
			flags = append(flags, a)
			name := strings.TrimLeft(a, "-")
			if !strings.Contains(name, "=") && valueFlags[name] && i+1 < len(args) {
				i++
				flags = append(flags, args[i])
			}
		} else {
			pos = append(pos, a)
		}
	}
	return append(flags, pos...)
}

func riskRank(level string) int {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "low":
		return 1
	case "medium":
		return 2
	case "high":
		return 3
	case "critical":
		return 4
	default:
		return 0
	}
}

func tailStream(ctx context.Context, st *store.Store, initialN int, sessionFilter, agentFilter string, opts formatter.FormatOptions) {
	seen := make(map[string]bool)
	fetchLimit := 20
	if initialN > fetchLimit {
		fetchLimit = initialN * 4
	}
	recent, err := st.Recent(fetchLimit)
	lastTS := time.Now().Add(-10 * time.Second)
	var initial []event.ToolCall
	if err == nil {
		for _, c := range recent {
			seen[c.ID] = true
			if !c.Timestamp.IsZero() && c.Timestamp.After(lastTS) {
				lastTS = c.Timestamp
			}
			if sessionFilter != "" && !formatter.MatchSessionID(sessionFilter, c.SessionID) {
				continue
			}
			if agentFilter != "" && !strings.EqualFold(c.Agent, agentFilter) {
				continue
			}
			if initialN > 0 && len(initial) < initialN {
				initial = append(initial, c)
			}
		}
	}
	if len(initial) > 0 {
		// Reverse so initial lines print oldest-to-newest before live tailing.
		for i, j := 0, len(initial)-1; i < j; i, j = i+1, j-1 {
			initial[i], initial[j] = initial[j], initial[i]
		}
		for _, line := range formatter.FormatTable(initial, opts) {
			fmt.Println(line)
		}
	}

	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			calls, err := st.Since(lastTS, 50)
			if err != nil {
				continue
			}
			var toPrint []event.ToolCall
			for _, c := range calls {
				if !seen[c.ID] {
					seen[c.ID] = true
					if !c.Timestamp.IsZero() && c.Timestamp.After(lastTS) {
						lastTS = c.Timestamp
					}
					if sessionFilter != "" && !formatter.MatchSessionID(sessionFilter, c.SessionID) {
						continue
					}
					if agentFilter != "" && !strings.EqualFold(c.Agent, agentFilter) {
						continue
					}
					toPrint = append(toPrint, c)
				}
			}
			if len(toPrint) > 0 {
				lines := formatter.FormatTable(toPrint, opts)
				for _, line := range lines {
					fmt.Println(line)
				}
				checkedSessions := make(map[string]bool)
				for _, c := range toPrint {
					if c.SessionID == "" || checkedSessions[c.SessionID] {
						continue
					}
					checkedSessions[c.SessionID] = true
					if sc, err := st.BySession(c.SessionID); err == nil {
						for _, alert := range watcher.DetectRunawayGuardrails(sc, time.Now()) {
							fmt.Fprintf(os.Stderr, "[GUARDRAIL ALERT] [%s] %s (session %s) — run `chakshu ps` / `chakshu kill <pid>` to intervene\n", alert.Severity, alert.Summary, alert.SessionID)
						}
					}
				}
			}
		}
	}
}

// startWatchers backfills tracked approvals and launches transcript watchers
// and optional passive network monitoring until ctx is cancelled.
func startWatchers(ctx context.Context, st *store.Store, enableNet bool, wg *sync.WaitGroup) {
	watcher.BackfillTrackedApprovals(st)
	for _, ad := range adapter.All() {
		log.Printf("chakshu: watching %s %v", ad.Name(), ad.Roots())
		wg.Add(1)
		go func(ad adapter.Adapter) {
			defer wg.Done()
			watcher.Run(ctx, st, ad, time.Second)
		}(ad)
	}
	if enableNet {
		log.Println("chakshu: passive agent network monitoring enabled (10s interval)")
		wg.Add(1)
		go func() {
			defer wg.Done()
			network.PollLoop(ctx, st, 10*time.Second)
		}()
	}
}

func printSessionReport(st *store.Store, sessionID string, full bool) {
	calls, err := st.BySession(sessionID)
	if err != nil {
		log.Fatalf("chakshu session: %v", err)
	}
	if len(calls) == 0 {
		fmt.Fprintf(os.Stderr, "chakshu: no events found for session %q\n", sessionID)
		return
	}

	now := time.Now()
	detail := stats.ComputeSessionDetail(sessionID, calls, now)
	if detail == nil {
		return
	}
	opts := formatter.DefaultOptions()
	opts.FullWidth = full

	fmt.Println(strings.Repeat("=", 78))
	fmt.Printf("SESSION: %s (%s)\n", detail.Summary.SessionID, detail.Summary.ShortSessionID)
	fmt.Printf("Agent:   %s | Status: %s | Reliability: %d/100 (%s)\n",
		detail.Summary.Agent, detail.Summary.Status, detail.Summary.ReliabilityScore, detail.Summary.ReliabilityLabel)
	if detail.Summary.PrimaryModel != "" {
		fmt.Printf("Model:   %s\n", detail.Summary.PrimaryModel)
	}
	if detail.Summary.CWD != "" {
		fmt.Printf("CWD:     %s\n", detail.Summary.CWD)
	}
	fmt.Printf("Time:    %s -> %s (wall: %s)\n",
		detail.Summary.StartTime,
		detail.Summary.EndTime,
		time.Duration(detail.Summary.WallDurationMS)*time.Millisecond)
	fmt.Printf("Tokens:  %d total (in: %d, out: %d) | Est. Cost: $%.4f\n",
		detail.Summary.TotalTokens, detail.Summary.InputTokens, detail.Summary.OutputTokens, detail.Summary.EstimatedCost)
	fmt.Printf("Calls:   %d total (%d ok, %d failed, %d pending) | Files: %d | Risks: %d\n",
		detail.Summary.TotalCalls, detail.Summary.CompletedCalls, detail.Summary.FailedCalls,
		detail.Summary.PendingCalls, len(detail.Files), len(detail.Risks))

	seenSources := map[string]bool{}
	for _, c := range calls {
		if c.Source != "" && !seenSources[c.Source] {
			seenSources[c.Source] = true
			fmt.Printf("Source:  %s\n", sanitizeCLI(c.Source))
		}
	}

	fmt.Println(strings.Repeat("-", 78))
	fmt.Println("CHRONOLOGICAL TIMELINE:")
	for i, c := range detail.Calls {
		ts := "-"
		if !c.Timestamp.IsZero() {
			ts = c.Timestamp.Local().Format("15:04:05")
		}
		if c.Kind == "message" {
			role := "ASSISTANT"
			if c.Tool == "user_prompt" {
				role = "USER"
			} else if c.Tool == "system_event" {
				role = "SYSTEM"
			}
			body := strings.TrimSpace(c.Input)
			if !full && len(body) > 220 {
				body = body[:220] + "..."
			}
			fmt.Printf("%3d. [%s] [%s] %s\n", i+1, ts, role, sanitizeCLI(body))
			continue
		}
		status := c.Status
		if status == "" {
			status = "pending"
		}
		line := formatter.FormatRow(c, opts)
		fmt.Printf("%3d. [%s] %s (%s)\n", i+1, ts, sanitizeCLI(line), sanitizeCLI(status))
		if full && strings.TrimSpace(c.Output) != "" {
			fmt.Printf("     ↳ Output: %s\n", sanitizeCLI(strings.TrimSpace(c.Output)))
		}
		for _, r := range audit.AnalyzeCall(c) {
			fmt.Printf("     ↳ [RISK:%s] %s\n", sanitizeCLI(string(r.Category)), sanitizeCLI(r.Description))
		}
		for _, acc := range audit.CredentialAccesses(c) {
			fmt.Printf("     ↳ [SECRET:%s] %s via %s\n", sanitizeCLI(acc.AccessType), sanitizeCLI(acc.Variable), sanitizeCLI(acc.Tool))
		}
	}

	approvals, _ := st.ApprovalsBySession(detail.Summary.SessionID)
	if len(approvals) > 0 {
		fmt.Println(strings.Repeat("-", 78))
		fmt.Printf("HUMAN APPROVALS (%d):\n", len(approvals))
		for _, ap := range approvals {
			fmt.Printf("  - [%s] %s (%s) -> %s\n", ap.RiskLevel, ap.ToolName, ap.RequestedAction, ap.Decision)
		}
	}

	if len(detail.Files) > 0 {
		fmt.Println(strings.Repeat("-", 78))
		fmt.Printf("TOUCHED FILES (%d):\n", len(detail.Files))
		for _, f := range detail.Files {
			fmt.Printf("  - %s\n", sanitizeCLI(f))
		}
	}

	if len(detail.Risks) > 0 {
		fmt.Println(strings.Repeat("-", 78))
		fmt.Printf("SECURITY RISKS (%d):\n", len(detail.Risks))
		for _, r := range detail.Risks {
			fmt.Printf("  - %s\n", sanitizeCLI(r))
		}
	}
	fmt.Println(strings.Repeat("=", 78))
}

func sanitizeCLI(s string) string {
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, "\n", " ")
	return s
}
