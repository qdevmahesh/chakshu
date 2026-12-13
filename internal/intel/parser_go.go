package intel

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"strings"
	"time"
)

// ParseGoFile performs deterministic, zero-CGO AST extraction on a Go source file.
func ParseGoFile(workspace, moduleName, relPath string, src []byte, now time.Time) ([]GraphNode, []GraphEdge, error) {
	fset := token.NewFileSet()
	fileAST, err := parser.ParseFile(fset, relPath, src, parser.ParseComments)
	if err != nil {
		return nil, nil, err
	}

	relSlash := filepath.ToSlash(relPath)
	fileID := MakeNodeID(NodeFile, relSlash)
	isTestFile := strings.HasSuffix(relSlash, "_test.go")

	var nodes []GraphNode
	var edges []GraphEdge

	fileNode := GraphNode{
		ID:        fileID,
		Kind:      NodeFile,
		Name:      filepath.Base(relSlash),
		Label:     relSlash,
		Workspace: workspace,
		FilePath:  relSlash,
		StartLine: 1,
		EndLine:   fset.Position(fileAST.End()).Line,
		Metadata: map[string]any{
			"language": "go",
			"package":  fileAST.Name.Name,
			"is_test":  isTestFile,
		},
		CreatedAt: now,
		UpdatedAt: now,
	}
	nodes = append(nodes, fileNode)

	// Package node
	pkgDir := filepath.ToSlash(filepath.Dir(relSlash))
	pkgID := MakeNodeID(NodePackage, pkgDir)
	nodes = append(nodes, GraphNode{
		ID:        pkgID,
		Kind:      NodePackage,
		Name:      fileAST.Name.Name,
		Label:     pkgDir,
		Workspace: workspace,
		FilePath:  pkgDir,
		Metadata:  map[string]any{"language": "go", "package": fileAST.Name.Name},
		CreatedAt: now,
		UpdatedAt: now,
	})
	edges = append(edges, GraphEdge{
		SourceID:      pkgID,
		TargetID:      fileID,
		Relation:      RelContains,
		Deterministic: true,
		Confidence:    1.0,
		Source:        "code-indexer:go",
		Evidence:      "package " + fileAST.Name.Name,
		CreatedAt:     now,
		UpdatedAt:     now,
	})

	// Imports
	for _, imp := range fileAST.Imports {
		impPath := strings.Trim(imp.Path.Value, `"`)
		normImp := impPath
		if moduleName != "" && strings.HasPrefix(impPath, moduleName+"/") {
			normImp = strings.TrimPrefix(impPath, moduleName+"/")
		}
		impNodeID := MakeNodeID(NodePackage, normImp)
		nodes = append(nodes, GraphNode{
			ID:        impNodeID,
			Kind:      NodePackage,
			Name:      filepath.Base(impPath),
			Label:     normImp,
			Workspace: workspace,
			Metadata:  map[string]any{"import_path": impPath, "language": "go"},
			CreatedAt: now,
			UpdatedAt: now,
		})
		line := fset.Position(imp.Pos()).Line
		edges = append(edges, GraphEdge{
			SourceID:      fileID,
			TargetID:      impNodeID,
			Relation:      RelImports,
			Deterministic: true,
			Confidence:    1.0,
			Source:        "code-indexer:go",
			Evidence:      fmt.Sprintf("%s:%d imports %s", relSlash, line, impPath),
			CreatedAt:     now,
			UpdatedAt:     now,
		})
	}

	// Top-level declarations
	for _, decl := range fileAST.Decls {
		switch d := decl.(type) {
		case *ast.FuncDecl:
			startLine := fset.Position(d.Pos()).Line
			endLine := fset.Position(d.End()).Line
			name := d.Name.Name
			kind := NodeFunction
			label := name
			if d.Recv != nil && len(d.Recv.List) > 0 {
				kind = NodeMethod
				recv := exprString(d.Recv.List[0].Type)
				label = fmt.Sprintf("(%s).%s", recv, name)
			} else if isTestFile && (strings.HasPrefix(name, "Test") || strings.HasPrefix(name, "Benchmark")) {
				kind = NodeTest
			}
			fnID := MakeNodeID(kind, relSlash+"#"+label)
			nodes = append(nodes, GraphNode{
				ID:        fnID,
				Kind:      kind,
				Name:      name,
				Label:     label,
				Workspace: workspace,
				FilePath:  relSlash,
				StartLine: startLine,
				EndLine:   endLine,
				Metadata:  map[string]any{"language": "go", "exported": ast.IsExported(name)},
				CreatedAt: now,
				UpdatedAt: now,
			})
			edges = append(edges, GraphEdge{
				SourceID:      fileID,
				TargetID:      fnID,
				Relation:      RelDefines,
				Deterministic: true,
				Confidence:    1.0,
				Source:        "code-indexer:go",
				Evidence:      fmt.Sprintf("%s:%d-%d", relSlash, startLine, endLine),
				CreatedAt:     now,
				UpdatedAt:     now,
			})

			// Extract call sites inside function body
			if d.Body != nil {
				seenCalls := make(map[string]bool)
				ast.Inspect(d.Body, func(n ast.Node) bool {
					call, ok := n.(*ast.CallExpr)
					if !ok {
						return true
					}
					callee := exprString(call.Fun)
					if callee == "" || seenCalls[callee] {
						return true
					}
					seenCalls[callee] = true
					symID := MakeNodeID(NodeSymbol, callee)
					nodes = append(nodes, GraphNode{
						ID:        symID,
						Kind:      NodeSymbol,
						Name:      callee,
						Label:     callee,
						Workspace: workspace,
						Metadata:  map[string]any{"language": "go"},
						CreatedAt: now,
						UpdatedAt: now,
					})
					edges = append(edges, GraphEdge{
						SourceID:      fnID,
						TargetID:      symID,
						Relation:      RelCalls,
						Deterministic: true,
						Confidence:    1.0,
						Source:        "code-indexer:go",
						Evidence:      fmt.Sprintf("%s:%d calls %s", relSlash, fset.Position(call.Pos()).Line, callee),
						CreatedAt:     now,
						UpdatedAt:     now,
					})
					return true
				})
			}

		case *ast.GenDecl:
			for _, spec := range d.Specs {
				ts, ok := spec.(*ast.TypeSpec)
				if !ok {
					continue
				}
				startLine := fset.Position(ts.Pos()).Line
				endLine := fset.Position(ts.End()).Line
				kind := NodeSymbol
				switch ts.Type.(type) {
				case *ast.StructType:
					kind = NodeStruct
				case *ast.InterfaceType:
					kind = NodeInterface
				}
				typeID := MakeNodeID(kind, relSlash+"#"+ts.Name.Name)
				nodes = append(nodes, GraphNode{
					ID:        typeID,
					Kind:      kind,
					Name:      ts.Name.Name,
					Label:     ts.Name.Name,
					Workspace: workspace,
					FilePath:  relSlash,
					StartLine: startLine,
					EndLine:   endLine,
					Metadata:  map[string]any{"language": "go", "exported": ast.IsExported(ts.Name.Name)},
					CreatedAt: now,
					UpdatedAt: now,
				})
				edges = append(edges, GraphEdge{
					SourceID:      fileID,
					TargetID:      typeID,
					Relation:      RelDefines,
					Deterministic: true,
					Confidence:    1.0,
					Source:        "code-indexer:go",
					Evidence:      fmt.Sprintf("%s:%d-%d", relSlash, startLine, endLine),
					CreatedAt:     now,
					UpdatedAt:     now,
				})
			}
		}
	}

	return nodes, edges, nil
}

func exprString(e ast.Expr) string {
	switch x := e.(type) {
	case *ast.Ident:
		return x.Name
	case *ast.StarExpr:
		return "*" + exprString(x.X)
	case *ast.SelectorExpr:
		left := exprString(x.X)
		if left == "" {
			return x.Sel.Name
		}
		return left + "." + x.Sel.Name
	default:
		return ""
	}
}
