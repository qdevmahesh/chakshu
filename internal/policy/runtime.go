package policy

import (
	"os"
	"path/filepath"
	"sync"

	"chakshu/internal/audit"
	"chakshu/internal/event"
	"chakshu/internal/incident"
	"chakshu/internal/store"
)

var (
	runtimeMu     sync.Mutex
	runtimeEngine *Engine
)

// DefaultRuntimeEngine returns a cached policy.Engine loaded with DefaultPolicySet
// and any JSON policy files under ~/.chakshu/policies.
func DefaultRuntimeEngine() *Engine {
	runtimeMu.Lock()
	defer runtimeMu.Unlock()
	if runtimeEngine != nil {
		return runtimeEngine
	}
	eng := NewEngine()
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		_ = eng.LoadPoliciesFromDir(filepath.Join(home, ".chakshu", "policies"))
	}
	runtimeEngine = eng
	return eng
}

// ProcessCalls evaluates newly ingested ToolCalls against audit rules and policy.Engine,
// chains any flagged events into security_events, and feeds incident.Manager continuously.
func ProcessCalls(st *store.Store, eng *Engine, calls []event.ToolCall) {
	if st == nil || len(calls) == 0 {
		return
	}
	if eng == nil {
		eng = DefaultRuntimeEngine()
	}

	prevHash, _ := st.GetLatestEventHash()
	incMgr := incident.NewManager(st)

	for _, c := range calls {
		if c.ID == "" {
			continue
		}
		reports := audit.AnalyzeCall(c)
		evt := event.FromToolCall(c, prevHash)
		eng.Evaluate(&evt)

		for _, rep := range reports {
			sev := mapAuditRisk(rep.Level)
			if severityRank(sev) > severityRank(evt.Security.Severity) {
				evt.Security.Severity = sev
			}
			evt.Security.PolicyViolations = append(evt.Security.PolicyViolations, event.PolicyViolation{
				PolicyID:    rep.Category,
				Name:        rep.Category,
				Description: rep.Description,
				Severity:    string(sev),
			})
		}

		if evt.Security.Severity == event.SeverityInfo && len(evt.Security.PolicyViolations) == 0 {
			continue
		}

		prevHash = audit.ChainEvent(prevHash, &evt)
		_ = st.SaveSecurityEvent(evt)
		_, _ = incMgr.IngestEvent(evt)
	}
}

func mapAuditRisk(lvl audit.RiskLevel) event.Severity {
	switch lvl {
	case audit.RiskCritical:
		return event.SeverityCritical
	case audit.RiskHigh:
		return event.SeverityHigh
	case audit.RiskMedium:
		return event.SeverityMedium
	case audit.RiskLow:
		return event.SeverityLow
	default:
		return event.SeverityInfo
	}
}

func severityRank(s event.Severity) int {
	switch s {
	case event.SeverityCritical:
		return 4
	case event.SeverityHigh:
		return 3
	case event.SeverityMedium:
		return 2
	case event.SeverityLow:
		return 1
	default:
		return 0
	}
}
