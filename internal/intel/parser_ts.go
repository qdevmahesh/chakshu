package intel

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var (
	reTSImport    = regexp.MustCompile(`(?m)^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]`)
	reTSFunction  = regexp.MustCompile(`(?m)^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(`)
	reTSConstFn   = regexp.MustCompile(`(?m)^\s*(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|React\.memo|dynamic\()`)
	reTSClass     = regexp.MustCompile(`(?m)^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)`)
	reTSInterface = regexp.MustCompile(`(?m)^\s*(?:export\s+)?(?:interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)`)

	rePyImport = regexp.MustCompile(`(?m)^\s*(?:from\s+([A-Za-z0-9_.]+)\s+import|import\s+([A-Za-z0-9_.]+))`)
	rePyClass  = regexp.MustCompile(`(?m)^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)`)
	rePyDef    = regexp.MustCompile(`(?m)^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(`)
)

// ParseTSFile extracts structural symbols and imports from TypeScript/JavaScript files without CGO.
func ParseTSFile(workspace, relPath string, src []byte, now time.Time) ([]GraphNode, []GraphEdge) {
	relSlash := filepath.ToSlash(relPath)
	fileID := MakeNodeID(NodeFile, relSlash)
	text := string(src)
	lines := strings.Count(text, "\n") + 1
	isTest := strings.Contains(relSlash, ".test.") || strings.Contains(relSlash, ".spec.")

	lang := "typescript"
	ext := strings.ToLower(filepath.Ext(relSlash))
	if ext == ".js" || ext == ".jsx" || ext == ".mjs" {
		lang = "javascript"
	}

	nodes := []GraphNode{{
		ID:        fileID,
		Kind:      NodeFile,
		Name:      filepath.Base(relSlash),
		Label:     relSlash,
		Workspace: workspace,
		FilePath:  relSlash,
		StartLine: 1,
		EndLine:   lines,
		Metadata:  map[string]any{"language": lang, "is_test": isTest},
		CreatedAt: now,
		UpdatedAt: now,
	}}
	var edges []GraphEdge

	for _, m := range reTSImport.FindAllStringSubmatchIndex(text, -1) {
		imp := text[m[2]:m[3]]
		line := lineNumberAt(text, m[0])
		targetID := resolveTSImportID(relSlash, imp)
		targetKind := NodePackage
		if strings.HasPrefix(imp, ".") {
			targetKind = NodeFile
		}
		nodes = append(nodes, GraphNode{
			ID:        targetID,
			Kind:      targetKind,
			Name:      filepath.Base(imp),
			Label:     imp,
			Workspace: workspace,
			Metadata:  map[string]any{"import_path": imp, "language": lang},
			CreatedAt: now,
			UpdatedAt: now,
		})
		edges = append(edges, GraphEdge{
			SourceID:      fileID,
			TargetID:      targetID,
			Relation:      RelImports,
			Deterministic: true,
			Confidence:    1.0,
			Source:        "code-indexer:" + lang,
			Evidence:      fmt.Sprintf("%s:%d imports %s", relSlash, line, imp),
			CreatedAt:     now,
			UpdatedAt:     now,
		})
	}

	seen := make(map[string]bool)
	addDecl := func(kind NodeKind, name string, offset int) {
		if name == "" || seen[string(kind)+":"+name] {
			return
		}
		seen[string(kind)+":"+name] = true
		line := lineNumberAt(text, offset)
		id := MakeNodeID(kind, relSlash+"#"+name)
		nodes = append(nodes, GraphNode{
			ID:        id,
			Kind:      kind,
			Name:      name,
			Label:     name,
			Workspace: workspace,
			FilePath:  relSlash,
			StartLine: line,
			EndLine:   line,
			Metadata:  map[string]any{"language": lang},
			CreatedAt: now,
			UpdatedAt: now,
		})
		edges = append(edges, GraphEdge{
			SourceID:      fileID,
			TargetID:      id,
			Relation:      RelDefines,
			Deterministic: true,
			Confidence:    1.0,
			Source:        "code-indexer:" + lang,
			Evidence:      fmt.Sprintf("%s:%d", relSlash, line),
			CreatedAt:     now,
			UpdatedAt:     now,
		})
	}

	for _, m := range reTSFunction.FindAllStringSubmatchIndex(text, -1) {
		addDecl(NodeFunction, text[m[2]:m[3]], m[0])
	}
	for _, m := range reTSConstFn.FindAllStringSubmatchIndex(text, -1) {
		addDecl(NodeFunction, text[m[2]:m[3]], m[0])
	}
	for _, m := range reTSClass.FindAllStringSubmatchIndex(text, -1) {
		addDecl(NodeClass, text[m[2]:m[3]], m[0])
	}
	for _, m := range reTSInterface.FindAllStringSubmatchIndex(text, -1) {
		addDecl(NodeInterface, text[m[2]:m[3]], m[0])
	}

	return nodes, edges
}

// ParsePythonFile extracts structural symbols and imports from Python files without CGO.
func ParsePythonFile(workspace, relPath string, src []byte, now time.Time) ([]GraphNode, []GraphEdge) {
	relSlash := filepath.ToSlash(relPath)
	fileID := MakeNodeID(NodeFile, relSlash)
	text := string(src)
	lines := strings.Count(text, "\n") + 1
	isTest := strings.HasPrefix(filepath.Base(relSlash), "test_") || strings.HasSuffix(relSlash, "_test.py")

	nodes := []GraphNode{{
		ID:        fileID,
		Kind:      NodeFile,
		Name:      filepath.Base(relSlash),
		Label:     relSlash,
		Workspace: workspace,
		FilePath:  relSlash,
		StartLine: 1,
		EndLine:   lines,
		Metadata:  map[string]any{"language": "python", "is_test": isTest},
		CreatedAt: now,
		UpdatedAt: now,
	}}
	var edges []GraphEdge

	for _, m := range rePyImport.FindAllStringSubmatchIndex(text, -1) {
		var imp string
		if m[2] >= 0 {
			imp = text[m[2]:m[3]]
		} else if m[4] >= 0 {
			imp = text[m[4]:m[5]]
		}
		if imp == "" {
			continue
		}
		line := lineNumberAt(text, m[0])
		pkgID := MakeNodeID(NodePackage, imp)
		nodes = append(nodes, GraphNode{
			ID:        pkgID,
			Kind:      NodePackage,
			Name:      imp,
			Label:     imp,
			Workspace: workspace,
			Metadata:  map[string]any{"language": "python"},
			CreatedAt: now,
			UpdatedAt: now,
		})
		edges = append(edges, GraphEdge{
			SourceID:      fileID,
			TargetID:      pkgID,
			Relation:      RelImports,
			Deterministic: true,
			Confidence:    1.0,
			Source:        "code-indexer:python",
			Evidence:      fmt.Sprintf("%s:%d imports %s", relSlash, line, imp),
			CreatedAt:     now,
			UpdatedAt:     now,
		})
	}

	for _, m := range rePyClass.FindAllStringSubmatchIndex(text, -1) {
		name := text[m[2]:m[3]]
		line := lineNumberAt(text, m[0])
		id := MakeNodeID(NodeClass, relSlash+"#"+name)
		nodes = append(nodes, GraphNode{
			ID: id, Kind: NodeClass, Name: name, Label: name,
			Workspace: workspace, FilePath: relSlash, StartLine: line, EndLine: line,
			Metadata: map[string]any{"language": "python"}, CreatedAt: now, UpdatedAt: now,
		})
		edges = append(edges, GraphEdge{
			SourceID: fileID, TargetID: id, Relation: RelDefines,
			Deterministic: true, Confidence: 1.0, Source: "code-indexer:python",
			Evidence: fmt.Sprintf("%s:%d", relSlash, line), CreatedAt: now, UpdatedAt: now,
		})
	}

	for _, m := range rePyDef.FindAllStringSubmatchIndex(text, -1) {
		name := text[m[2]:m[3]]
		line := lineNumberAt(text, m[0])
		kind := NodeFunction
		if isTest && strings.HasPrefix(name, "test_") {
			kind = NodeTest
		}
		id := MakeNodeID(kind, relSlash+"#"+name)
		nodes = append(nodes, GraphNode{
			ID: id, Kind: kind, Name: name, Label: name,
			Workspace: workspace, FilePath: relSlash, StartLine: line, EndLine: line,
			Metadata: map[string]any{"language": "python"}, CreatedAt: now, UpdatedAt: now,
		})
		edges = append(edges, GraphEdge{
			SourceID: fileID, TargetID: id, Relation: RelDefines,
			Deterministic: true, Confidence: 1.0, Source: "code-indexer:python",
			Evidence: fmt.Sprintf("%s:%d", relSlash, line), CreatedAt: now, UpdatedAt: now,
		})
	}

	return nodes, edges
}

func resolveTSImportID(fromRelPath, imp string) string {
	if !strings.HasPrefix(imp, ".") {
		return MakeNodeID(NodePackage, imp)
	}
	dir := filepath.Dir(fromRelPath)
	resolved := filepath.ToSlash(filepath.Clean(filepath.Join(dir, imp)))
	return MakeNodeID(NodeFile, resolved)
}

func lineNumberAt(text string, offset int) int {
	if offset <= 0 || offset > len(text) {
		return 1
	}
	return strings.Count(text[:offset], "\n") + 1
}
