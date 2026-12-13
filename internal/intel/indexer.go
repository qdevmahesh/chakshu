package intel

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// IndexConfig configures local workspace code indexing and sensitive-file exclusions.
type IndexConfig struct {
	WorkspaceRoot string
	ExcludeDirs   []string
	ExcludeGlobs  []string
	MaxFileBytes  int64
}

// DefaultIndexConfig returns safe defaults excluding VCS, build artifacts, and secret files.
func DefaultIndexConfig(root string) IndexConfig {
	return IndexConfig{
		WorkspaceRoot: root,
		ExcludeDirs: []string{
			".git", "node_modules", "dist", "out", ".next", "vendor",
			"__pycache__", ".venv", "venv", "target", "build", ".chakshu",
		},
		ExcludeGlobs: []string{
			".env*", "*.pem", "*.key", "*.p12", "*.pfx", "*secret*", "*credentials*",
		},
		MaxFileBytes: 1 << 20, // 1 MiB
	}
}

// IndexSummary reports incremental indexing work performed.
type IndexSummary struct {
	Workspace    string `json:"workspace"`
	ScannedFiles int    `json:"scanned_files"`
	IndexedFiles int    `json:"indexed_files"`
	SkippedFiles int    `json:"skipped_files"`
	DeletedFiles int    `json:"deleted_files"`
	NodesWritten int    `json:"nodes_written"`
	EdgesWritten int    `json:"edges_written"`
	DurationMS   int64  `json:"duration_ms"`
}

// IndexWorkspace incrementally parses supported source files in cfg.WorkspaceRoot
// into the unified context graph, skipping unchanged files and pruning deleted ones.
func IndexWorkspace(gw GraphWriter, cfg IndexConfig) (*IndexSummary, error) {
	start := time.Now()
	if cfg.WorkspaceRoot == "" {
		var err error
		cfg.WorkspaceRoot, err = os.Getwd()
		if err != nil {
			return nil, err
		}
	}
	absRoot, err := filepath.Abs(cfg.WorkspaceRoot)
	if err != nil {
		return nil, err
	}
	if cfg.MaxFileBytes <= 0 {
		cfg.MaxFileBytes = 1 << 20
	}

	prevStates, err := gw.GetIntelIndexStates()
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	wsName := filepath.Base(absRoot)
	wsID := MakeNodeID(NodeWorkspace, absRoot)
	goModule := readGoModuleName(absRoot)

	var hierNodes []GraphNode
	var hierEdges []GraphEdge
	hierNodes = append(hierNodes, GraphNode{
		ID:        wsID,
		Kind:      NodeWorkspace,
		Name:      wsName,
		Label:     wsName,
		Workspace: absRoot,
		CreatedAt: now,
		UpdatedAt: now,
	})

	dirSeen := make(map[string]bool)
	seenFiles := make(map[string]bool)
	summary := &IndexSummary{Workspace: absRoot}

	excludeDirSet := make(map[string]bool, len(cfg.ExcludeDirs))
	for _, d := range cfg.ExcludeDirs {
		excludeDirSet[d] = true
	}

	err = filepath.WalkDir(absRoot, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		base := d.Name()
		if d.IsDir() {
			if excludeDirSet[base] || (strings.HasPrefix(base, ".") && path != absRoot) {
				return filepath.SkipDir
			}
			return nil
		}
		if isExcludedFile(base, cfg.ExcludeGlobs) {
			return nil
		}
		lang := detectLanguage(base)
		if lang == "" {
			return nil
		}

		info, err := d.Info()
		if err != nil || info.Size() > cfg.MaxFileBytes {
			return nil
		}
		rel, err := filepath.Rel(absRoot, path)
		if err != nil {
			return nil
		}
		relSlash := filepath.ToSlash(rel)
		seenFiles[relSlash] = true
		summary.ScannedFiles++

		mtimeNS := info.ModTime().UnixNano()
		if prev, ok := prevStates[relSlash]; ok && prev.MtimeNS == mtimeNS {
			summary.SkippedFiles++
			return nil
		}

		src, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		sum := sha256.Sum256(src)
		hashHex := hex.EncodeToString(sum[:])
		if prev, ok := prevStates[relSlash]; ok && prev.SHA256 == hashHex {
			summary.SkippedFiles++
			return nil
		}

		var nodes []GraphNode
		var edges []GraphEdge
		switch lang {
		case "go":
			nodes, edges, err = ParseGoFile(absRoot, goModule, relSlash, src, now)
			if err != nil {
				return nil
			}
		case "typescript", "javascript":
			nodes, edges = ParseTSFile(absRoot, relSlash, src, now)
		case "python":
			nodes, edges = ParsePythonFile(absRoot, relSlash, src, now)
		}

		// Ensure directory hierarchy nodes & CONTAINS edges
		dirSlash := filepath.ToSlash(filepath.Dir(relSlash))
		fileID := MakeNodeID(NodeFile, relSlash)
		if dirSlash == "." {
			hierEdges = append(hierEdges, GraphEdge{
				SourceID: wsID, TargetID: fileID, Relation: RelContains,
				Deterministic: true, Confidence: 1.0, Source: "code-indexer",
				CreatedAt: now, UpdatedAt: now,
			})
		} else {
			dirID := MakeNodeID(NodeDirectory, dirSlash)
			if !dirSeen[dirID] {
				dirSeen[dirID] = true
				hierNodes = append(hierNodes, GraphNode{
					ID: dirID, Kind: NodeDirectory, Name: filepath.Base(dirSlash), Label: dirSlash,
					Workspace: absRoot, FilePath: dirSlash, CreatedAt: now, UpdatedAt: now,
				})
				hierEdges = append(hierEdges, GraphEdge{
					SourceID: wsID, TargetID: dirID, Relation: RelContains,
					Deterministic: true, Confidence: 1.0, Source: "code-indexer",
					CreatedAt: now, UpdatedAt: now,
				})
			}
			edges = append(edges, GraphEdge{
				SourceID: dirID, TargetID: fileID, Relation: RelContains,
				Deterministic: true, Confidence: 1.0, Source: "code-indexer",
				CreatedAt: now, UpdatedAt: now,
			})
		}

		st := FileIndexState{
			FilePath:  relSlash,
			SHA256:    hashHex,
			MtimeNS:   mtimeNS,
			Language:  lang,
			NodeCount: len(nodes),
			EdgeCount: len(edges),
			IndexedAt: now,
		}
		if err := gw.ReplaceIntelFileGraph(relSlash, st, nodes, edges); err != nil {
			return err
		}
		summary.IndexedFiles++
		summary.NodesWritten += len(nodes)
		summary.EdgesWritten += len(edges)
		return nil
	})
	if err != nil {
		return nil, err
	}

	if err := gw.UpsertGraphBatch(hierNodes, hierEdges); err != nil {
		return nil, err
	}

	// Prune deleted files
	for oldPath := range prevStates {
		if !seenFiles[oldPath] {
			if err := gw.DeleteFileCodeGraph(oldPath); err == nil {
				summary.DeletedFiles++
			}
		}
	}

	summary.DurationMS = time.Since(start).Milliseconds()
	return summary, nil
}

func detectLanguage(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".go":
		return "go"
	case ".ts", ".tsx":
		return "typescript"
	case ".js", ".jsx", ".mjs":
		return "javascript"
	case ".py":
		return "python"
	default:
		return ""
	}
}

func isExcludedFile(name string, globs []string) bool {
	lower := strings.ToLower(name)
	for _, g := range globs {
		if ok, _ := filepath.Match(strings.ToLower(g), lower); ok {
			return true
		}
	}
	return false
}

func readGoModuleName(root string) string {
	data, err := os.ReadFile(filepath.Join(root, "go.mod"))
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "module ") {
			return strings.TrimSpace(strings.TrimPrefix(line, "module "))
		}
	}
	return ""
}
