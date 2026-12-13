// Package mcpserver implements a local-first stdio JSON-RPC 2.0 Model Context Protocol (MCP)
// server exposing Chakshu's cross-agent decisions, constraints, file context, and FTS5 search.
package mcpserver

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"time"

	"chakshu/internal/formatter"
	"chakshu/internal/store"
)

const protocolVersion = "2025-03-26"

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type toolAnnotations struct {
	ReadOnlyHint    bool `json:"readOnlyHint"`
	DestructiveHint bool `json:"destructiveHint"`
	IdempotentHint  bool `json:"idempotentHint"`
	OpenWorldHint   bool `json:"openWorldHint"`
}

type toolDefinition struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	InputSchema map[string]any  `json:"inputSchema"`
	Annotations toolAnnotations `json:"annotations"`
}

// Server serves MCP JSON-RPC requests over an io.Reader/io.Writer pair (typically os.Stdin/os.Stdout).
type Server struct {
	store *store.Store
}

// New creates a new local MCP memory server backed by st.
func New(st *store.Store) *Server {
	return &Server{store: st}
}

// ServeStdio reads newline-delimited JSON-RPC requests from in and writes responses to out.
func (s *Server) ServeStdio(in io.Reader, out io.Writer) error {
	scanner := bufio.NewScanner(in)
	// Allow up to 4MB JSON-RPC payloads
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	enc := json.NewEncoder(out)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var req rpcRequest
		if err := json.Unmarshal([]byte(line), &req); err != nil {
			_ = enc.Encode(rpcResponse{
				JSONRPC: "2.0",
				Error:   &rpcError{Code: -32700, Message: "parse error"},
			})
			continue
		}
		// Notifications (no id) do not receive a response.
		if len(req.ID) == 0 || string(req.ID) == "null" {
			continue
		}
		resp := s.handleRequest(req)
		if err := enc.Encode(resp); err != nil {
			return err
		}
	}
	return scanner.Err()
}

func (s *Server) handleRequest(req rpcRequest) rpcResponse {
	switch req.Method {
	case "initialize":
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": protocolVersion,
				"capabilities": map[string]any{
					"tools": map[string]any{},
				},
				"serverInfo": map[string]any{
					"name":    "chakshu-memory",
					"version": "1.0.0",
				},
			},
		}
	case "ping":
		return rpcResponse{JSONRPC: "2.0", ID: req.ID, Result: map[string]any{}}
	case "tools/list":
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"tools": s.toolDefinitions(),
			},
		}
	case "tools/call":
		var params struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil {
			return rpcResponse{
				JSONRPC: "2.0",
				ID:      req.ID,
				Error:   &rpcError{Code: -32602, Message: "invalid params"},
			}
		}
		res, isErr := s.callTool(params.Name, params.Arguments)
		textBytes, _ := json.MarshalIndent(res, "", "  ")
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"content": []map[string]any{
					{"type": "text", "text": string(textBytes)},
				},
				"isError": isErr,
			},
		}
	default:
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &rpcError{Code: -32601, Message: fmt.Sprintf("method not found: %s", req.Method)},
		}
	}
}

func (s *Server) toolDefinitions() []toolDefinition {
	return []toolDefinition{
		{
			Name:        "search_decisions",
			Description: "Search extracted cross-agent architectural decisions, constraints, workarounds, and dead ends with provenance.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"query":       map[string]any{"type": "string", "description": "Optional keyword filter across title, content, and file path"},
					"memory_type": map[string]any{"type": "string", "description": "Optional type: constraint, decision, workaround, dead_end"},
					"session_id":  map[string]any{"type": "string", "description": "Optional session ID filter"},
					"limit":       map[string]any{"type": "integer", "description": "Max results (default 20)"},
				},
			},
			Annotations: toolAnnotations{
				ReadOnlyHint:    true,
				DestructiveHint: false,
				IdempotentHint:  true,
				OpenWorldHint:   false,
			},
		},
		{
			Name:        "get_file_context",
			Description: "Retrieve decisions, constraints, and recent FTS5 session hits associated with a file path before editing it.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"file_path"},
				"properties": map[string]any{
					"file_path": map[string]any{"type": "string", "description": "Relative or absolute file path"},
					"limit":     map[string]any{"type": "integer", "description": "Max results per category (default 10)"},
				},
			},
			Annotations: toolAnnotations{
				ReadOnlyHint:    true,
				DestructiveHint: false,
				IdempotentHint:  true,
				OpenWorldHint:   false,
			},
		},
		{
			Name:        "search_sessions",
			Description: "Full-text SQLite FTS5 search across all past Claude Code, Cursor, Codex, and Gemini transcripts.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"query"},
				"properties": map[string]any{
					"query":      map[string]any{"type": "string", "description": "Search query"},
					"agent":      map[string]any{"type": "string", "description": "Optional agent filter (claude-code, cursor, codex, gemini)"},
					"session_id": map[string]any{"type": "string", "description": "Optional session ID filter"},
					"limit":      map[string]any{"type": "integer", "description": "Max results (default 15)"},
				},
			},
			Annotations: toolAnnotations{
				ReadOnlyHint:    true,
				DestructiveHint: false,
				IdempotentHint:  true,
				OpenWorldHint:   false,
			},
		},
		{
			Name:        "record_constraint",
			Description: "Persist a pinned architectural decision or constraint into Chakshu's cross-agent memory store.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"title", "content"},
				"properties": map[string]any{
					"title":       map[string]any{"type": "string"},
					"content":     map[string]any{"type": "string"},
					"memory_type": map[string]any{"type": "string", "description": "constraint or decision (default: constraint)"},
					"file_path":   map[string]any{"type": "string"},
					"session_id":  map[string]any{"type": "string"},
					"agent":       map[string]any{"type": "string"},
				},
			},
			Annotations: toolAnnotations{
				ReadOnlyHint:    false,
				DestructiveHint: false,
				IdempotentHint:  true,
				OpenWorldHint:   false,
			},
		},
		{
			Name:        "search_context",
			Description: "Hybrid search across context graph entities (code, agents, decisions) and FTS5 session logs.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"query"},
				"properties": map[string]any{
					"query":      map[string]any{"type": "string"},
					"node_kinds": map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
					"limit":      map[string]any{"type": "integer"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_context_graph",
			Description: "Retrieve a bounded neighborhood subgraph around a node ID or file path without loading the full graph.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"target"},
				"properties": map[string]any{
					"target":             map[string]any{"type": "string", "description": "Node ID or file path"},
					"max_depth":          map[string]any{"type": "integer", "description": "Traversal hops (1-4, default 2)"},
					"max_nodes":          map[string]any{"type": "integer", "description": "Max nodes to return (default 60)"},
					"deterministic_only": map[string]any{"type": "boolean"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_code_dependencies",
			Description: "Inspect deterministic imports, callers, callees, and circular dependencies for a file or symbol.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"target"},
				"properties": map[string]any{
					"target": map[string]any{"type": "string"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_file_impact",
			Description: "Analyze direct/transitive dependents, related tests, decisions, constraints, and modifying sessions for a file or symbol.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"target"},
				"properties": map[string]any{
					"target":    map[string]any{"type": "string"},
					"max_depth": map[string]any{"type": "integer"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_related_decisions",
			Description: "Retrieve architectural decisions and constraints linked to a file or symbol via the context graph.",
			InputSchema: map[string]any{
				"type":     "object",
				"required": []string{"target"},
				"properties": map[string]any{
					"target": map[string]any{"type": "string"},
					"limit":  map[string]any{"type": "integer"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_agent_activity",
			Description: "Inspect active and recent agent sessions, accessed/modified files, and potential modification conflicts.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"window_minutes": map[string]any{"type": "integer", "description": "Active window in minutes (default 15)"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_knowledge_gaps",
			Description: "Identify files with high agent activity lacking linked decisions/instructions, plus stale or conflicting decisions.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_project_instructions",
			Description: "List discovered project instruction files (AGENTS.md, CLAUDE.md, rules) from the context graph.",
			InputSchema: map[string]any{
				"type":       "object",
				"properties": map[string]any{},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
		{
			Name:        "get_historical_sessions",
			Description: "Retrieve historical agent sessions linked to a file path, symbol, or agent.",
			InputSchema: map[string]any{
				"type": "object",
				"properties": map[string]any{
					"file_path": map[string]any{"type": "string"},
					"agent":     map[string]any{"type": "string"},
					"limit":     map[string]any{"type": "integer"},
				},
			},
			Annotations: toolAnnotations{ReadOnlyHint: true, IdempotentHint: true},
		},
	}
}

func (s *Server) callTool(name string, args map[string]any) (any, bool) {
	switch name {
	case "search_decisions":
		query := strings.ToLower(strArg(args, "query"))
		memType := strArg(args, "memory_type")
		sessionID := strArg(args, "session_id")
		limit := intArg(args, "limit", 20)

		items, err := s.store.ListSessionMemories(sessionID, memType, "", 200)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		var matched []store.SessionMemoryRecord
		for _, it := range items {
			if strings.EqualFold(it.UserState, "dismissed") {
				continue
			}
			if query != "" {
				hay := strings.ToLower(it.Title + " " + it.Content + " " + it.FilePath)
				if !strings.Contains(hay, query) {
					continue
				}
			}
			matched = append(matched, it)
			if len(matched) >= limit {
				break
			}
		}
		return map[string]any{"count": len(matched), "decisions": matched}, false

	case "get_file_context":
		fp := strings.TrimSpace(strArg(args, "file_path"))
		if fp == "" {
			return map[string]string{"error": "file_path is required"}, true
		}
		limit := intArg(args, "limit", 10)
		items, err := s.store.ListSessionMemories("", "", "", 200)
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		fpLower := strings.ToLower(fp)
		var memMatches []store.SessionMemoryRecord
		for _, it := range items {
			if strings.EqualFold(it.UserState, "dismissed") {
				continue
			}
			if strings.Contains(strings.ToLower(it.FilePath), fpLower) ||
				strings.Contains(strings.ToLower(it.Content), fpLower) {
				memMatches = append(memMatches, it)
				if len(memMatches) >= limit {
					break
				}
			}
		}
		ftsHits, _, _ := s.store.SearchCalls(store.SearchOptions{Query: fp, Limit: limit})
		type hitSummary struct {
			SessionID string `json:"session_id"`
			Agent     string `json:"agent"`
			Tool      string `json:"tool"`
			Snippet   string `json:"snippet"`
		}
		var callHits []hitSummary
		for _, h := range ftsHits {
			callHits = append(callHits, hitSummary{
				SessionID: h.Call.SessionID,
				Agent:     h.Call.Agent,
				Tool:      h.Call.Tool,
				Snippet:   formatter.RedactSecrets(h.Snippet),
			})
		}
		return map[string]any{
			"file_path":    fp,
			"decisions":    memMatches,
			"session_hits": callHits,
		}, false

	case "search_sessions":
		q := strings.TrimSpace(strArg(args, "query"))
		if q == "" {
			return map[string]string{"error": "query is required"}, true
		}
		limit := intArg(args, "limit", 15)
		hits, total, err := s.store.SearchCalls(store.SearchOptions{
			Query:     q,
			Agent:     strArg(args, "agent"),
			SessionID: strArg(args, "session_id"),
			Limit:     limit,
		})
		if err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		for i := range hits {
			hits[i].Snippet = formatter.RedactSecrets(hits[i].Snippet)
			hits[i].Call.Input = formatter.RedactSecrets(hits[i].Call.Input)
			hits[i].Call.Output = formatter.RedactSecrets(hits[i].Call.Output)
		}
		return map[string]any{"total": total, "results": hits}, false

	case "record_constraint":
		title := strings.TrimSpace(formatter.RedactSecrets(strArg(args, "title")))
		content := strings.TrimSpace(formatter.RedactSecrets(strArg(args, "content")))
		if title == "" || content == "" {
			return map[string]string{"error": "title and content are required"}, true
		}
		memType := strArg(args, "memory_type")
		if memType == "" {
			memType = "constraint"
		}
		now := time.Now().UTC()
		sum := sha256.Sum256([]byte(memType + "|" + title + "|" + content))
		id := "mem_" + hex.EncodeToString(sum[:8])
		rec := store.SessionMemoryRecord{
			ID:          id,
			SessionID:   strArg(args, "session_id"),
			Agent:       strArg(args, "agent"),
			MemoryType:  memType,
			Title:       title,
			Content:     content,
			FilePath:    strArg(args, "file_path"),
			Status:      "active",
			UserState:   "pinned",
			Confidence:  1.0,
			TriggeredBy: "mcp",
			CreatedAt:   now,
			UpdatedAt:   now,
		}
		if err := s.store.UpsertSessionMemories([]store.SessionMemoryRecord{rec}, nil); err != nil {
			return map[string]string{"error": err.Error()}, true
		}
		return map[string]any{"status": "recorded", "memory": rec}, false

	case "search_context", "get_context_graph", "get_code_dependencies", "get_file_impact",
		"get_related_decisions", "get_agent_activity", "get_knowledge_gaps",
		"get_project_instructions", "get_historical_sessions":
		return s.callGraphTool(name, args)

	default:
		return map[string]string{"error": fmt.Sprintf("unknown tool: %s", name)}, true
	}
}

func strArg(args map[string]any, key string) string {
	if args == nil {
		return ""
	}
	if v, ok := args[key].(string); ok {
		return v
	}
	return ""
}

func intArg(args map[string]any, key string, def int) int {
	if args == nil {
		return def
	}
	if v, ok := args[key].(float64); ok && int(v) > 0 {
		return int(v)
	}
	return def
}
