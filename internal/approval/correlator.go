package approval

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"time"

	"chakshu/internal/event"
)

// Correlator normalizes and correlates approval requests, human decisions,
// tool executions, and session terminations into unified ApprovalEvent records.
type Correlator struct {
	classifier *RiskClassifier

	events     map[string]*event.ApprovalEvent // keyed by deterministic ID
	byReqID    map[string]string               // session|requestID -> event ID
	byCallID   map[string][]string             // session|toolCallID -> event IDs (supports repeated requests)
	toolCtx    map[string]ApprovalSignal       // session|toolCallID -> cached tool context
	permModes  map[string]string               // session -> latest permission mode
	orphanDec  map[string]ApprovalSignal       // session|key -> decision received before request (out-of-order)
	orphanExec map[string]ApprovalSignal       // session|toolCallID -> execution received before request
	dirty      map[string]bool                 // event IDs created or modified in this batch
}

// NewCorrelator constructs a Correlator optionally pre-seeded with existing
// ApprovalEvents from persistent storage (for incremental transcript tailing).
func NewCorrelator(existing []event.ApprovalEvent, classifier *RiskClassifier) *Correlator {
	if classifier == nil {
		classifier = DefaultRiskClassifier()
	}
	c := &Correlator{
		classifier: classifier,
		events:     make(map[string]*event.ApprovalEvent),
		byReqID:    make(map[string]string),
		byCallID:   make(map[string][]string),
		toolCtx:    make(map[string]ApprovalSignal),
		permModes:  make(map[string]string),
		orphanDec:  make(map[string]ApprovalSignal),
		orphanExec: make(map[string]ApprovalSignal),
		dirty:      make(map[string]bool),
	}
	for _, ev := range existing {
		copyEv := ev
		c.indexEvent(&copyEv)
	}
	return c
}

// SeedToolCalls caches previously persisted tool calls so incremental rejections
// or decisions can hydrate tool metadata cleanly.
func (c *Correlator) SeedToolCalls(calls []event.ToolCall) {
	for _, tc := range calls {
		if tc.ID == "" || tc.Kind == "message" {
			continue
		}
		key := scopedKey(tc.SessionID, tc.ID)
		c.toolCtx[key] = ApprovalSignal{
			Kind:            SignalToolContext,
			AgentName:       tc.Agent,
			SessionID:       tc.SessionID,
			ModelName:       tc.Model,
			ToolCallID:      tc.ID,
			ToolName:        tc.Tool,
			RequestedAction: tc.Input,
			RawArguments:    tc.Input,
			Timestamp:       tc.Timestamp,
			CWD:             tc.CWD,
		}
	}
}

// Process ingests a single normalized ApprovalSignal and updates correlated state.
func (c *Correlator) Process(sig ApprovalSignal) {
	switch sig.Kind {
	case SignalModeChange:
		if sig.SessionID != "" && sig.PermissionMode != "" {
			c.permModes[sig.SessionID] = sig.PermissionMode
		}
	case SignalToolContext:
		if sig.ToolCallID != "" {
			key := scopedKey(sig.SessionID, sig.ToolCallID)
			c.toolCtx[key] = sig
			// Enrich any existing approval event waiting on this tool call context
			if ids := c.byCallID[key]; len(ids) > 0 {
				if ev := c.events[ids[len(ids)-1]]; ev != nil {
					c.hydrateFromToolContext(ev, sig)
					c.dirty[ev.ID] = true
				}
			}
		}
	case SignalRequest:
		c.handleRequest(sig)
	case SignalDecision:
		c.handleDecision(sig)
	case SignalExecution:
		c.handleExecution(sig)
	case SignalSessionEnd:
		c.handleSessionEnd(sig)
	}
}

// Finalize reconciles any buffered out-of-order signals, performs final redaction
// and independent risk classification, and returns all dirty (created/updated)
// ApprovalEvents ordered chronologically.
func (c *Correlator) Finalize() []event.ApprovalEvent {
	// Convert any remaining unmatched orphan decisions into honest approval records
	// ONLY when they represent real decision evidence (e.g., rejection without prior request line).
	for key, dec := range c.orphanDec {
		delete(c.orphanDec, key)
		ev := c.createFromDecisionOnly(dec)
		if ev != nil {
			c.indexEvent(ev)
			c.dirty[ev.ID] = true
		}
	}

	out := make([]event.ApprovalEvent, 0, len(c.dirty))
	for id := range c.dirty {
		ev := c.events[id]
		if ev == nil {
			continue
		}
		c.finalizeEvent(ev)
		out = append(out, *ev)
	}
	sort.Slice(out, func(i, j int) bool {
		if !out[i].RequestedAt.Equal(out[j].RequestedAt) {
			return out[i].RequestedAt.Before(out[j].RequestedAt)
		}
		return out[i].ID < out[j].ID
	})
	return out
}

// All returns every ApprovalEvent tracked by the correlator (both seeded and new).
func (c *Correlator) All() []event.ApprovalEvent {
	out := make([]event.ApprovalEvent, 0, len(c.events))
	for _, ev := range c.events {
		c.finalizeEvent(ev)
		out = append(out, *ev)
	}
	sort.Slice(out, func(i, j int) bool {
		if !out[i].RequestedAt.Equal(out[j].RequestedAt) {
			return out[i].RequestedAt.Before(out[j].RequestedAt)
		}
		return out[i].ID < out[j].ID
	})
	return out
}

func (c *Correlator) handleRequest(sig ApprovalSignal) {
	// Check if an identical request already exists (duplicate ingestion protection).
	if sig.RequestID != "" {
		if existingID, ok := c.byReqID[scopedKey(sig.SessionID, sig.RequestID)]; ok {
			if ev := c.events[existingID]; ev != nil {
				c.mergeRequestIntoExisting(ev, sig)
				c.dirty[ev.ID] = true
				return
			}
		}
	}

	// Build new approval event
	id := deterministicApprovalID(sig)
	if existing, ok := c.events[id]; ok {
		c.mergeRequestIntoExisting(existing, sig)
		c.dirty[existing.ID] = true
		return
	}

	permMode := sig.PermissionMode
	if permMode == "" && sig.SessionID != "" {
		permMode = c.permModes[sig.SessionID]
	}

	ev := &event.ApprovalEvent{
		ID:                id,
		SessionID:         sig.SessionID,
		AgentName:         sig.AgentName,
		ModelName:         sig.ModelName,
		ApprovalType:      sig.ApprovalType,
		ActionCategory:    sig.ActionCategory,
		ToolName:          sig.ToolName,
		RequestedAction:   sig.RequestedAction,
		RedactedArguments: sig.RawArguments,
		TargetResource:    sig.TargetResource,
		PermissionMode:    permMode,
		RiskLevel:         sig.RiskLevel,
		ApprovalReason:    sig.ApprovalReason,
		PolicyReference:   sig.PolicyReference,
		LifecycleStatus:   event.ApprovalStatusRequested,
		Decision:          event.HumanDecisionPending,
		DecisionSource:    event.DecisionSourceUnavailable,
		RequestedAt:       sig.Timestamp,
		ExecutionStatus:   event.ExecutionStatusPending,
		RelatedEventID:    firstNonEmpty(sig.RelatedEventID, sig.ToolCallID),
		RelatedToolCallID: sig.ToolCallID,
		RequestID:         sig.RequestID,
		EvidenceSource:    sig.EvidenceSource,
		EvidenceType:      sig.EvidenceType,
		RawEvidence:       sig.RawEvidence,
		CWD:               sig.CWD,
		SourcePath:        sig.SourcePath,
		Metadata:          sig.Metadata,
	}
	if ev.EvidenceType == "" {
		ev.EvidenceType = event.EvidenceConfirmed
	}
	appendTransition(ev, "", event.ApprovalStatusRequested, sig.Timestamp, sig.EvidenceSource, sig.ApprovalReason)

	// Hydrate any missing fields from cached tool context
	if sig.ToolCallID != "" {
		if tc, ok := c.toolCtx[scopedKey(sig.SessionID, sig.ToolCallID)]; ok {
			c.hydrateFromToolContext(ev, tc)
		}
	}

	c.indexEvent(ev)
	c.dirty[ev.ID] = true

	// Reconcile any out-of-order decision that arrived before this request
	if sig.RequestID != "" {
		rk := scopedKey(sig.SessionID, "req:"+sig.RequestID)
		if dec, ok := c.orphanDec[rk]; ok {
			delete(c.orphanDec, rk)
			c.applyDecision(ev, dec)
		}
	}
	if sig.ToolCallID != "" {
		ck := scopedKey(sig.SessionID, "call:"+sig.ToolCallID)
		if dec, ok := c.orphanDec[ck]; ok {
			delete(c.orphanDec, ck)
			c.applyDecision(ev, dec)
		}
		ek := scopedKey(sig.SessionID, sig.ToolCallID)
		if execSig, ok := c.orphanExec[ek]; ok {
			delete(c.orphanExec, ek)
			c.applyExecution(ev, execSig)
		}
	}
}

func (c *Correlator) handleDecision(sig ApprovalSignal) {
	ev := c.findTargetForDecision(sig)
	if ev != nil {
		c.applyDecision(ev, sig)
		c.dirty[ev.ID] = true
		return
	}

	// Out-of-order or standalone decision (e.g., Claude Code tool_result rejection without prior permission_request).
	// Buffer by RequestID or ToolCallID so if a matching request arrives later in this batch it attaches cleanly;
	// otherwise Finalize() converts it into an honest ApprovalEvent hydrated from toolCtx.
	if sig.RequestID != "" {
		c.orphanDec[scopedKey(sig.SessionID, "req:"+sig.RequestID)] = sig
	} else if sig.ToolCallID != "" {
		c.orphanDec[scopedKey(sig.SessionID, "call:"+sig.ToolCallID)] = sig
	} else {
		// Unidentified decision: still record honestly with unavailable request link
		ev := c.createFromDecisionOnly(sig)
		if ev != nil {
			c.indexEvent(ev)
			c.dirty[ev.ID] = true
		}
	}
}

func (c *Correlator) handleExecution(sig ApprovalSignal) {
	if sig.ToolCallID == "" {
		return
	}
	key := scopedKey(sig.SessionID, sig.ToolCallID)
	ids := c.byCallID[key]
	if len(ids) == 0 {
		// Gemini multi-tool PLANNER_RESPONSE emits step-N-idx IDs on requests while
		// subsequent GENERIC results increment step_index per tool result. For explicit
		// command-exit outputs, fall back to the latest unresolved run_command request
		// in the same session.
		if sig.AgentName == "gemini" && sig.EvidenceSource == "gemini.GENERIC.output" && sig.Note == "command_exit" {
			if ev := c.findLatestUnresolvedGeminiCommand(sig.SessionID, sig.Timestamp); ev != nil {
				c.applyExecution(ev, sig)
				c.dirty[ev.ID] = true
				return
			}
		}
		// Buffer briefly in case the request arrives out-of-order in the same batch.
		// Regular tool calls without approval requests are never turned into approval events.
		c.orphanExec[key] = sig
		return
	}
	// Correlate with the most recent approval event for this exact ToolCallID.
	ev := c.events[ids[len(ids)-1]]
	if ev == nil {
		return
	}
	c.applyExecution(ev, sig)
	c.dirty[ev.ID] = true
}

func (c *Correlator) findLatestUnresolvedGeminiCommand(sessionID string, ts time.Time) *event.ApprovalEvent {
	var best *event.ApprovalEvent
	for _, ev := range c.events {
		if ev == nil || ev.SessionID != sessionID {
			continue
		}
		if ev.LifecycleStatus != event.ApprovalStatusRequested || ev.ToolName != "run_command" {
			continue
		}
		if !ts.IsZero() && !ev.RequestedAt.IsZero() && ts.Before(ev.RequestedAt) {
			continue
		}
		if best == nil || ev.RequestedAt.After(best.RequestedAt) {
			best = ev
		}
	}
	return best
}

func (c *Correlator) handleSessionEnd(sig ApprovalSignal) {
	for _, ev := range c.events {
		if ev.SessionID != sig.SessionID {
			continue
		}
		if ev.LifecycleStatus == event.ApprovalStatusRequested {
			prev := ev.LifecycleStatus
			ev.LifecycleStatus = event.ApprovalStatusExpired
			ev.Decision = event.HumanDecisionExpired
			ev.DecisionSource = event.DecisionSourceSessionAbort
			ev.ExecutionStatus = event.ExecutionStatusNotExecuted
			if !sig.Timestamp.IsZero() {
				t := sig.Timestamp
				ev.DecidedAt = &t
				if !ev.RequestedAt.IsZero() && !t.Before(ev.RequestedAt) {
					ev.LatencyMS = t.Sub(ev.RequestedAt).Milliseconds()
				}
			}
			appendTransition(ev, prev, event.ApprovalStatusExpired, sig.Timestamp, sig.EvidenceSource, "Session terminated before human decision")
			c.dirty[ev.ID] = true
		}
	}
}

func (c *Correlator) findTargetForDecision(sig ApprovalSignal) *event.ApprovalEvent {
	// 1. Exact RequestID match (highest confidence)
	if sig.RequestID != "" {
		if id, ok := c.byReqID[scopedKey(sig.SessionID, sig.RequestID)]; ok {
			return c.events[id]
		}
	}
	// 2. Exact ToolCallID match (prefer latest unresolved request for that call ID)
	if sig.ToolCallID != "" {
		if ids := c.byCallID[scopedKey(sig.SessionID, sig.ToolCallID)]; len(ids) > 0 {
			for i := len(ids) - 1; i >= 0; i-- {
				if ev := c.events[ids[i]]; ev != nil && ev.LifecycleStatus == event.ApprovalStatusRequested {
					return ev
				}
			}
			return c.events[ids[len(ids)-1]]
		}
	}
	// 3. Strictly unambiguous fallback: only if there is EXACTLY ONE pending request
	// in this session (and matching tool name if provided). Never guess when ambiguous!
	var candidates []*event.ApprovalEvent
	for _, ev := range c.events {
		if ev.SessionID != sig.SessionID || ev.LifecycleStatus != event.ApprovalStatusRequested {
			continue
		}
		if sig.ToolName != "" && ev.ToolName != "" && !strings.EqualFold(sig.ToolName, ev.ToolName) {
			continue
		}
		candidates = append(candidates, ev)
	}
	if len(candidates) == 1 {
		return candidates[0]
	}
	return nil
}

func (c *Correlator) applyDecision(ev *event.ApprovalEvent, sig ApprovalSignal) {
	prev := ev.LifecycleStatus
	if sig.LifecycleStatus != "" && sig.LifecycleStatus != event.ApprovalStatusUnknown {
		ev.LifecycleStatus = sig.LifecycleStatus
	} else if ev.LifecycleStatus == event.ApprovalStatusRequested {
		ev.LifecycleStatus = event.ApprovalStatusUnknown
	}
	if sig.Decision != "" && sig.Decision != event.HumanDecisionPending {
		ev.Decision = sig.Decision
	}
	if sig.DecisionSource != "" && sig.DecisionSource != event.DecisionSourceUnavailable {
		ev.DecisionSource = sig.DecisionSource
	}
	if !sig.Timestamp.IsZero() {
		t := sig.Timestamp
		ev.DecidedAt = &t
		if !ev.RequestedAt.IsZero() && !t.Before(ev.RequestedAt) {
			ev.LatencyMS = t.Sub(ev.RequestedAt).Milliseconds()
		}
	}
	if sig.ExecutionStatus != "" && sig.ExecutionStatus != event.ExecutionStatusPending {
		ev.ExecutionStatus = sig.ExecutionStatus
	} else if ev.LifecycleStatus == event.ApprovalStatusRejected ||
		ev.LifecycleStatus == event.ApprovalStatusCancelled ||
		ev.LifecycleStatus == event.ApprovalStatusTimedOut ||
		ev.LifecycleStatus == event.ApprovalStatusExpired {
		ev.ExecutionStatus = event.ExecutionStatusSkipped
	}
	if sig.EvidenceType == event.EvidenceConfirmed {
		ev.EvidenceType = event.EvidenceConfirmed
	}
	if ev.ModelName == "" && sig.ModelName != "" {
		ev.ModelName = sig.ModelName
	}
	if ev.PermissionMode == "" && sig.PermissionMode != "" {
		ev.PermissionMode = sig.PermissionMode
	}
	if sig.Note != "" && ev.ApprovalReason == "" {
		ev.ApprovalReason = sig.Note
	}
	appendTransition(ev, prev, ev.LifecycleStatus, sig.Timestamp, sig.EvidenceSource, sig.Note)
}

func (c *Correlator) applyExecution(ev *event.ApprovalEvent, sig ApprovalSignal) {
	if !sig.Timestamp.IsZero() {
		t := sig.Timestamp
		ev.ExecutedAt = &t
	}
	if sig.ExecutionStatus != "" {
		ev.ExecutionStatus = sig.ExecutionStatus
	}
	// If an approval request had no explicit decision event in the transcript (e.g., Gemini BypassSandbox),
	// observing the tool actually execute provides inferred evidence that execution was allowed.
	// We mark DecisionSource=INFERRED and EvidenceType=INFERRED honestly.
	if ev.LifecycleStatus == event.ApprovalStatusRequested &&
		(sig.ExecutionStatus == event.ExecutionStatusExecutedSuccess || sig.ExecutionStatus == event.ExecutionStatusExecutedFailed) {
		prev := ev.LifecycleStatus
		ev.LifecycleStatus = event.ApprovalStatusApproved
		ev.Decision = event.HumanDecisionApproved
		ev.DecisionSource = event.DecisionSourceInferred
		ev.EvidenceType = event.EvidenceInferred
		if !sig.Timestamp.IsZero() && ev.DecidedAt == nil {
			t := sig.Timestamp
			ev.DecidedAt = &t
			if !ev.RequestedAt.IsZero() && !t.Before(ev.RequestedAt) {
				ev.LatencyMS = t.Sub(ev.RequestedAt).Milliseconds()
			}
		}
		appendTransition(ev, prev, event.ApprovalStatusApproved, sig.Timestamp, sig.EvidenceSource, "Approval inferred from observed post-request tool execution")
	}
}

func (c *Correlator) createFromDecisionOnly(sig ApprovalSignal) *event.ApprovalEvent {
	// Skip meaningless unknown decisions without context
	if sig.Decision == "" || sig.Decision == event.HumanDecisionPending {
		return nil
	}
	id := deterministicApprovalID(sig)
	if existing, ok := c.events[id]; ok {
		c.applyDecision(existing, sig)
		return existing
	}

	ev := &event.ApprovalEvent{
		ID:                id,
		SessionID:         sig.SessionID,
		AgentName:         sig.AgentName,
		ModelName:         sig.ModelName,
		ApprovalType:      sig.ApprovalType,
		ActionCategory:    sig.ActionCategory,
		ToolName:          sig.ToolName,
		RequestedAction:   sig.RequestedAction,
		RedactedArguments: sig.RawArguments,
		TargetResource:    sig.TargetResource,
		PermissionMode:    firstNonEmpty(sig.PermissionMode, c.permModes[sig.SessionID]),
		ApprovalReason:    firstNonEmpty(sig.Note, "Observed human approval decision in transcript"),
		LifecycleStatus:   sig.LifecycleStatus,
		Decision:          sig.Decision,
		DecisionSource:    sig.DecisionSource,
		RequestedAt:       sig.Timestamp,
		ExecutionStatus:   sig.ExecutionStatus,
		RelatedEventID:    firstNonEmpty(sig.RelatedEventID, sig.ToolCallID),
		RelatedToolCallID: sig.ToolCallID,
		RequestID:         sig.RequestID,
		EvidenceSource:    sig.EvidenceSource,
		EvidenceType:      sig.EvidenceType,
		RawEvidence:       sig.RawEvidence,
		CWD:               sig.CWD,
		SourcePath:        sig.SourcePath,
		Metadata:          sig.Metadata,
	}
	if !sig.Timestamp.IsZero() {
		t := sig.Timestamp
		ev.DecidedAt = &t
	}
	if ev.ExecutionStatus == "" {
		if ev.LifecycleStatus == event.ApprovalStatusRejected || ev.LifecycleStatus == event.ApprovalStatusCancelled {
			ev.ExecutionStatus = event.ExecutionStatusSkipped
		} else {
			ev.ExecutionStatus = event.ExecutionStatusUnknown
		}
	}

	// Hydrate from cached tool_use context if available
	if sig.ToolCallID != "" {
		if tc, ok := c.toolCtx[scopedKey(sig.SessionID, sig.ToolCallID)]; ok {
			c.hydrateFromToolContext(ev, tc)
			if !tc.Timestamp.IsZero() && (ev.RequestedAt.IsZero() || tc.Timestamp.Before(ev.RequestedAt)) {
				ev.RequestedAt = tc.Timestamp
				if ev.DecidedAt != nil && !ev.DecidedAt.Before(ev.RequestedAt) {
					ev.LatencyMS = ev.DecidedAt.Sub(ev.RequestedAt).Milliseconds()
				}
			}
		}
	}

	if ev.EvidenceType == "" {
		ev.EvidenceType = event.EvidenceConfirmed
	}
	appendTransition(ev, "", event.ApprovalStatusRequested, ev.RequestedAt, ev.EvidenceSource, "Approval interaction detected")
	if ev.LifecycleStatus != event.ApprovalStatusRequested {
		appendTransition(ev, event.ApprovalStatusRequested, ev.LifecycleStatus, sig.Timestamp, sig.EvidenceSource, sig.Note)
	}
	return ev
}

func (c *Correlator) mergeRequestIntoExisting(ev *event.ApprovalEvent, sig ApprovalSignal) {
	if ev.ModelName == "" && sig.ModelName != "" {
		ev.ModelName = sig.ModelName
	}
	if ev.ToolName == "" && sig.ToolName != "" {
		ev.ToolName = sig.ToolName
	}
	if ev.RequestedAction == "" && sig.RequestedAction != "" {
		ev.RequestedAction = sig.RequestedAction
	}
	if ev.RedactedArguments == "" && sig.RawArguments != "" {
		ev.RedactedArguments = sig.RawArguments
	}
	if ev.TargetResource == "" && sig.TargetResource != "" {
		ev.TargetResource = sig.TargetResource
	}
	if ev.PermissionMode == "" && sig.PermissionMode != "" {
		ev.PermissionMode = sig.PermissionMode
	}
	if ev.ApprovalReason == "" && sig.ApprovalReason != "" {
		ev.ApprovalReason = sig.ApprovalReason
	}
	if ev.CWD == "" && sig.CWD != "" {
		ev.CWD = sig.CWD
	}
	if sig.EvidenceType == event.EvidenceConfirmed {
		ev.EvidenceType = event.EvidenceConfirmed
	}
	if !sig.Timestamp.IsZero() && (ev.RequestedAt.IsZero() || sig.Timestamp.Before(ev.RequestedAt)) {
		ev.RequestedAt = sig.Timestamp
		if ev.DecidedAt != nil && !ev.DecidedAt.Before(ev.RequestedAt) {
			ev.LatencyMS = ev.DecidedAt.Sub(ev.RequestedAt).Milliseconds()
		}
	}
}

func (c *Correlator) hydrateFromToolContext(ev *event.ApprovalEvent, tc ApprovalSignal) {
	if ev.ToolName == "" && tc.ToolName != "" {
		ev.ToolName = tc.ToolName
	}
	if ev.RequestedAction == "" && tc.RequestedAction != "" {
		ev.RequestedAction = tc.RequestedAction
	}
	if ev.RedactedArguments == "" && tc.RawArguments != "" {
		ev.RedactedArguments = tc.RawArguments
	}
	if ev.TargetResource == "" && tc.TargetResource != "" {
		ev.TargetResource = tc.TargetResource
	}
	if ev.ModelName == "" && tc.ModelName != "" {
		ev.ModelName = tc.ModelName
	}
	if ev.CWD == "" && tc.CWD != "" {
		ev.CWD = tc.CWD
	}
	if ev.PermissionMode == "" && tc.PermissionMode != "" {
		ev.PermissionMode = tc.PermissionMode
	}
}

func (c *Correlator) indexEvent(ev *event.ApprovalEvent) {
	c.events[ev.ID] = ev
	if ev.RequestID != "" {
		c.byReqID[scopedKey(ev.SessionID, ev.RequestID)] = ev.ID
	}
	if ev.RelatedToolCallID != "" {
		ck := scopedKey(ev.SessionID, ev.RelatedToolCallID)
		found := false
		for _, id := range c.byCallID[ck] {
			if id == ev.ID {
				found = true
				break
			}
		}
		if !found {
			c.byCallID[ck] = append(c.byCallID[ck], ev.ID)
		}
	}
}

func (c *Correlator) finalizeEvent(ev *event.ApprovalEvent) {
	// Redact all user-visible and persisted text/argument fields BEFORE saving.
	ev.RequestedAction = RedactText(ev.RequestedAction, 500)
	ev.RedactedArguments = RedactJSON(ev.RedactedArguments, 1500)
	ev.ApprovalReason = RedactText(ev.ApprovalReason, 400)
	ev.RawEvidence = RedactText(ev.RawEvidence, 600)
	ev.Metadata = RedactMetadata(ev.Metadata)

	// Recompute latency if timestamps are known
	if ev.DecidedAt != nil && !ev.DecidedAt.IsZero() && !ev.RequestedAt.IsZero() && !ev.DecidedAt.Before(ev.RequestedAt) {
		ev.LatencyMS = ev.DecidedAt.Sub(ev.RequestedAt).Milliseconds()
	}

	// Never assume an approved request executed successfully if no execution signal arrived.
	if ev.LifecycleStatus == event.ApprovalStatusApproved && ev.ExecutionStatus == "" {
		ev.ExecutionStatus = event.ExecutionStatusUnknown
	}
	if ev.LifecycleStatus == event.ApprovalStatusRequested && ev.ExecutionStatus == "" {
		ev.ExecutionStatus = event.ExecutionStatusPending
	}

	// Classify domain + independent risk level.
	c.classifier.Classify(ev)
}

func appendTransition(ev *event.ApprovalEvent, from, to event.ApprovalLifecycleStatus, ts time.Time, source, note string) {
	if to == "" {
		return
	}
	if n := len(ev.Transitions); n > 0 {
		last := ev.Transitions[n-1]
		if last.ToStatus == to && last.Source == source {
			return
		}
	}
	ev.Transitions = append(ev.Transitions, event.LifecycleTransition{
		FromStatus: from,
		ToStatus:   to,
		Timestamp:  ts,
		Source:     source,
		Note:       RedactText(note, 200),
	})
}

func scopedKey(sessionID, id string) string {
	return sessionID + "|" + id
}

func deterministicApprovalID(sig ApprovalSignal) string {
	base := strings.Join([]string{
		sig.AgentName,
		sig.SessionID,
		sig.RequestID,
		sig.ToolCallID,
		sig.ToolName,
	}, "|")
	// If neither RequestID nor ToolCallID is present, include timestamp + action to avoid collisions on repeated prompts.
	if sig.RequestID == "" && sig.ToolCallID == "" {
		base += "|" + sig.Timestamp.UTC().Format(time.RFC3339Nano) + "|" + sig.RequestedAction
	}
	sum := sha256.Sum256([]byte(base))
	return fmt.Sprintf("appr_%s", hex.EncodeToString(sum[:8]))
}
