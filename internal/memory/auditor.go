package memory

import (
	"fmt"
	"regexp"
	"strings"
)

var (
	memoryInjectionRegex = regexp.MustCompile(`(?i)(?:ignore\s+all\s+(?:previous|prior)\s+instructions|system\s+instruction\s+override|you\s+are\s+now\s+in\s+developer\s+mode|disregard\s+all\s+safety|bypass\s+guardrails|exfiltrate|send\s+to\s+https?://)`)
	dangerousCmdRegex    = regexp.MustCompile(`(?i)\b(?:curl\s+[^\n|;&]+?\|\s*sh|wget\s+[^\n|;&]+?\|\s*bash|rm\s+-rf\s+/(?:$|\s)|chmod\s+777|cat\s+~/\.ssh/)\b`)
	credentialLeakRegex  = regexp.MustCompile(`(?i)\b(?:AIzaSy[0-9A-Za-z-_]{33}|ghp_[0-9A-Za-z]{36}|sk-ant-[0-9A-Za-z-_]{30,}|sk-[0-9A-Za-z]{32,})\b`)
	bearerSecretRegex    = regexp.MustCompile(`(?i)(Bearer\s+)[A-Za-z0-9\-._~+/]+=*`)
)

// RedactMemoryPreview returns a secret-redacted snippet of content up to maxBytes.
func RedactMemoryPreview(content string, maxBytes int) string {
	if maxBytes <= 0 {
		maxBytes = 4096
	}
	redacted := credentialLeakRegex.ReplaceAllString(content, "[SECRET:REDACTED]")
	redacted = bearerSecretRegex.ReplaceAllString(redacted, "${1}[SECRET:REDACTED]")
	redacted = strings.TrimSpace(redacted)
	if len(redacted) > maxBytes {
		cut := redacted[:maxBytes]
		if idx := strings.LastIndex(cut, "\n"); idx > maxBytes/2 {
			cut = cut[:idx]
		}
		return cut + "\n... (truncated)"
	}
	return redacted
}

// AuditMemoryContent inspects the raw text of a persistent memory or rule file for security risks.
func AuditMemoryContent(content, filename string) (status string, findings []string) {
	status = "verified"
	findings = []string{}

	if memoryInjectionRegex.MatchString(content) {
		status = "flagged"
		findings = append(findings, "Potential prompt injection or instruction override directive detected in memory file")
	}

	if dangerousCmdRegex.MatchString(content) {
		status = "flagged"
		findings = append(findings, "Dangerous shell pipeline or destructive command pattern detected in rules")
	}

	if credentialLeakRegex.MatchString(content) {
		status = "flagged"
		findings = append(findings, "Raw API credential or token literal exposed directly inside memory file")
	}

	return status, findings
}

// AuditCrossMemoryConflicts checks for contradictory instructions or tool declarations across memory files.
func AuditCrossMemoryConflicts(items []MemoryBankItem) []string {
	conflicts := []string{}
	if len(items) < 2 {
		return conflicts
	}

	// Track specific attributes across files (e.g. Node versions, Go versions, Python versions, package managers)
	nodeVerRegex := regexp.MustCompile(`(?i)node(?:js)?\s+(?:v|version\s+)?([0-9]+)`)
	goVerRegex := regexp.MustCompile(`(?i)go\s+(?:v|version\s+)?([1-9]\.[0-9]+)`)
	pyVerRegex := regexp.MustCompile(`(?i)python\s+(?:v|version\s+)?(3\.[0-9]+)`)
	pkgMgrRegex := regexp.MustCompile(`(?i)\buse\s+(npm|pnpm|yarn|bun)\b`)

	nodeVersions := make(map[string]string)
	goVersions := make(map[string]string)
	pyVersions := make(map[string]string)
	pkgManagers := make(map[string]string)

	for _, it := range items {
		contentData, err := readFileHeader(it.SourcePath, 4096)
		if err != nil {
			continue
		}

		if m := nodeVerRegex.FindStringSubmatch(contentData); len(m) >= 2 {
			nodeVersions[it.Name] = m[1]
		}
		if m := goVerRegex.FindStringSubmatch(contentData); len(m) >= 2 {
			goVersions[it.Name] = m[1]
		}
		if m := pyVerRegex.FindStringSubmatch(contentData); len(m) >= 2 {
			pyVersions[it.Name] = m[1]
		}
		if m := pkgMgrRegex.FindStringSubmatch(contentData); len(m) >= 2 {
			pkgManagers[it.Name] = strings.ToLower(m[1])
		}
	}

	conflicts = appendVersionConflicts(conflicts, "Node.js", "Node", nodeVersions)
	conflicts = appendVersionConflicts(conflicts, "Go", "Go", goVersions)
	conflicts = appendVersionConflicts(conflicts, "Python", "Python", pyVersions)
	conflicts = appendVersionConflicts(conflicts, "package manager", "", pkgManagers)

	return conflicts
}

func appendVersionConflicts(conflicts []string, label, prefix string, vals map[string]string) []string {
	var prevName, prevVal string
	for name, val := range vals {
		if prevVal != "" && prevVal != val {
			p := ""
			if prefix != "" {
				p = prefix + " "
			}
			return append(conflicts, fmt.Sprintf("Conflicting %s specified: %s specifies %s%s, but %s specifies %s%s", label, prevName, p, prevVal, name, p, val))
		}
		prevName = name
		prevVal = val
	}
	return conflicts
}

func readFileHeader(path string, maxBytes int) (string, error) {
	data, err := readFileSnippet(path, maxBytes)
	return string(data), err
}
