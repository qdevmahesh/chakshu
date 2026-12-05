package network

import (
	"context"
	"net"
	"strings"
	"sync"
	"time"
)

type providerRule struct {
	provider string
	suffixes []string
}

var knownProviders = []providerRule{
	{provider: "anthropic", suffixes: []string{"anthropic.com", "claude.ai"}},
	{provider: "openai", suffixes: []string{"openai.com", "chatgpt.com", "oaistatic.com"}},
	{provider: "google", suffixes: []string{"googleapis.com", "google.com", "gstatic.com", "1e100.net"}},
	{provider: "github", suffixes: []string{"github.com", "githubusercontent.com", "githubcopilot.com"}},
	{provider: "cursor", suffixes: []string{"cursor.sh", "cursor.com", "anysphere.co"}},
	{provider: "windsurf", suffixes: []string{"codeium.com", "windsurf.com"}},
	{provider: "huggingface", suffixes: []string{"huggingface.co", "hf.co"}},
	{provider: "aws", suffixes: []string{"amazonaws.com"}},
	{provider: "azure", suffixes: []string{"azure.com", "openai.azure.com", "microsoft.com"}},
	{provider: "cloudflare", suffixes: []string{"cloudflare.com", "workers.dev"}},
	{provider: "npm", suffixes: []string{"npmjs.org", "npmjs.com"}},
	{provider: "pypi", suffixes: []string{"pypi.org", "pythonhosted.org"}},
}

type dnsCacheEntry struct {
	host      string
	expiresAt time.Time
}

var (
	dnsMu    sync.RWMutex
	dnsCache = make(map[string]dnsCacheEntry)
)

// ResolveHostCached performs a short-timeout reverse DNS lookup with a 10-minute in-memory TTL cache.
func ResolveHostCached(ip string) string {
	clean := strings.Trim(ip, "[]")
	if clean == "" || clean == "*" {
		return ""
	}
	if parsed := net.ParseIP(clean); parsed == nil {
		return clean
	}

	dnsMu.RLock()
	if ent, ok := dnsCache[clean]; ok && time.Now().Before(ent.expiresAt) {
		dnsMu.RUnlock()
		return ent.host
	}
	dnsMu.RUnlock()

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()

	var resolver net.Resolver
	names, err := resolver.LookupAddr(ctx, clean)
	host := ""
	if err == nil && len(names) > 0 {
		host = strings.TrimSuffix(names[0], ".")
	}

	dnsMu.Lock()
	dnsCache[clean] = dnsCacheEntry{
		host:      host,
		expiresAt: time.Now().Add(10 * time.Minute),
	}
	dnsMu.Unlock()

	return host
}

// ClassifyEndpoint maps a remote IP/host/port to a known AI provider or "local" / "unclassified".
func ClassifyEndpoint(remoteAddr string, port int, resolvedHost string) string {
	cleanIP := strings.Trim(remoteAddr, "[]")
	if ip := net.ParseIP(cleanIP); ip != nil && (ip.IsLoopback() || ip.IsPrivate()) {
		switch port {
		case 11434:
			return "ollama"
		case 1234:
			return "lmstudio"
		default:
			return "local"
		}
	}

	host := strings.ToLower(strings.TrimSuffix(resolvedHost, "."))
	if host == "" && net.ParseIP(cleanIP) == nil {
		host = strings.ToLower(cleanIP)
	}

	if host != "" {
		for _, rule := range knownProviders {
			for _, s := range rule.suffixes {
				if host == s || strings.HasSuffix(host, "."+s) {
					return rule.provider
				}
			}
		}
	}

	return "unclassified"
}
