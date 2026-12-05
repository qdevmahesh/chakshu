package approval

import (
	"bufio"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"chakshu/internal/event"
)

func ingestFixture(t *testing.T, agentName, sessionID, fixtureName string) []event.ApprovalEvent {
	t.Helper()
	path := filepath.Join("testdata", fixtureName)
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("failed to read fixture %s: %v", path, err)
	}
	corr := NewCorrelator(nil, DefaultRiskClassifier())
	ctx := ExtractContext{SessionID: sessionID, SourcePath: path}
	scanner := bufio.NewScanner(bytes.NewReader(data))
	for scanner.Scan() {
		line := bytes.TrimSpace(scanner.Bytes())
		if len(line) == 0 {
			continue
		}
		for _, sig := range ExtractLine(agentName, line, ctx) {
			corr.Process(sig)
		}
	}
	return corr.Finalize()
}

func findByRequestOrCall(events []event.ApprovalEvent, needle string) *event.ApprovalEvent {
	for i := range events {
		if events[i].RequestID == needle || events[i].RelatedToolCallID == needle {
			return &events[i]
		}
	}
	return nil
}

func TestCodexFixtureExtractionAndCorrelation(t *testing.T) {
	events := ingestFixture(t, "codex", "codex-sess-0001", "codex_session.jsonl")

	// Normal ls -la must NOT create an approval event.
	if ev := findByRequestOrCall(events, "call-normal-1"); ev != nil {
		t.Fatalf("normal auto-run command should not fabricate an approval event: %+v", ev)
	}

	// Expected 6 approval events: req-1, req-2, req-3, req-sim-a, req-sim-b, esc-call-esc-1
	if len(events) != 6 {
		t.Fatalf("expected 6 codex approval events, got %d", len(events))
	}

	// 1. Approved + Executed Success (git push)
	ev1 := findByRequestOrCall(events, "req-1")
	if ev1 == nil {
		t.Fatal("missing req-1")
	}
	if ev1.LifecycleStatus != event.ApprovalStatusApproved || ev1.Decision != event.HumanDecisionApproved {
		t.Errorf("req-1 status/decision = %s/%s, want APPROVED/APPROVED", ev1.LifecycleStatus, ev1.Decision)
	}
	if ev1.ExecutionStatus != event.ExecutionStatusExecutedSuccess {
		t.Errorf("req-1 execution = %s, want EXECUTED_SUCCESS", ev1.ExecutionStatus)
	}
	if ev1.ActionCategory != event.ActionCategoryGit || ev1.LatencyMS != 2500 {
		t.Errorf("req-1 category=%s latency=%d, want GIT / 2500ms", ev1.ActionCategory, ev1.LatencyMS)
	}
	if ev1.PermissionMode != "on-request / workspace-write" {
		t.Errorf("req-1 permission_mode = %q, want on-request / workspace-write", ev1.PermissionMode)
	}

	// 2. Rejected destructive rm -rf .env
	ev2 := findByRequestOrCall(events, "req-2")
	if ev2 == nil {
		t.Fatal("missing req-2")
	}
	if ev2.LifecycleStatus != event.ApprovalStatusRejected || ev2.ExecutionStatus != event.ExecutionStatusSkipped {
		t.Errorf("req-2 status=%s exec=%s, want REJECTED/SKIPPED", ev2.LifecycleStatus, ev2.ExecutionStatus)
	}
	if ev2.RiskLevel != event.ApprovalRiskHigh && ev2.RiskLevel != event.ApprovalRiskCritical {
		t.Errorf("req-2 risk=%s, want HIGH or CRITICAL", ev2.RiskLevel)
	}

	// 3. Approved CRITICAL terraform destroy whose execution FAILED (must keep CRITICAL risk & EXECUTED_FAILED)
	ev3 := findByRequestOrCall(events, "req-3")
	if ev3 == nil {
		t.Fatal("missing req-3")
	}
	if ev3.LifecycleStatus != event.ApprovalStatusApproved {
		t.Errorf("req-3 status=%s, want APPROVED", ev3.LifecycleStatus)
	}
	if ev3.RiskLevel != event.ApprovalRiskCritical {
		t.Errorf("req-3 risk=%s, want CRITICAL independent of approval", ev3.RiskLevel)
	}
	if ev3.ExecutionStatus != event.ExecutionStatusExecutedFailed {
		t.Errorf("req-3 execution=%s, want EXECUTED_FAILED (never assume approved == succeeded)", ev3.ExecutionStatus)
	}
	if ev3.ActionCategory != event.ActionCategoryInfrastructureDB {
		t.Errorf("req-3 category=%s, want INFRASTRUCTURE_DB", ev3.ActionCategory)
	}

	// 4. Simultaneous requests resolved out of order + secret redaction + missing execution
	evSimA := findByRequestOrCall(events, "req-sim-a")
	evSimB := findByRequestOrCall(events, "req-sim-b")
	if evSimA == nil || evSimB == nil {
		t.Fatal("missing simultaneous approval requests")
	}
	if evSimA.Decision != event.HumanDecisionApproved || evSimB.Decision != event.HumanDecisionApprovedAlways {
		t.Errorf("simultaneous decisions = %s / %s, want APPROVED / APPROVED_ALWAYS", evSimA.Decision, evSimB.Decision)
	}
	if evSimA.ExecutionStatus == event.ExecutionStatusExecutedSuccess {
		t.Errorf("req-sim-a had no execution event and must not be marked EXECUTED_SUCCESS")
	}
	if strings.Contains(evSimA.RequestedAction, "sk-proj-secretvalue") || strings.Contains(evSimA.RawEvidence, "sk-proj-secretvalue") {
		t.Errorf("secret leaked in req-sim-a: action=%q raw=%q", evSimA.RequestedAction, evSimA.RawEvidence)
	}

	// 5. Escalated permission request interrupted by turn_aborted -> EXPIRED + NOT_EXECUTED
	evEsc := findByRequestOrCall(events, "esc-call-esc-1")
	if evEsc == nil {
		t.Fatal("missing escalated call-esc-1")
	}
	if evEsc.LifecycleStatus != event.ApprovalStatusExpired || evEsc.DecisionSource != event.DecisionSourceSessionAbort {
		t.Errorf("evEsc status=%s source=%s, want EXPIRED/SESSION_ABORT", evEsc.LifecycleStatus, evEsc.DecisionSource)
	}
	if evEsc.ExecutionStatus != event.ExecutionStatusNotExecuted {
		t.Errorf("evEsc execution=%s, want NOT_EXECUTED", evEsc.ExecutionStatus)
	}
	if evEsc.RiskLevel != event.ApprovalRiskHigh {
		t.Errorf("evEsc risk=%s, want HIGH", evEsc.RiskLevel)
	}
}

func TestClaudeCodeFixtureExtractionAndOutOfOrder(t *testing.T) {
	events := ingestFixture(t, "claude-code", "claude-sess-0001", "claudecode_session.jsonl")
	if len(events) != 4 {
		t.Fatalf("expected 4 claude-code approval events, got %d", len(events))
	}

	// 1. Confirmed control_request + allow + success + GitHub token redacted
	ev1 := findByRequestOrCall(events, "cc-req-1")
	if ev1 == nil {
		t.Fatal("missing cc-req-1")
	}
	if ev1.LifecycleStatus != event.ApprovalStatusApproved || ev1.ExecutionStatus != event.ExecutionStatusExecutedSuccess {
		t.Errorf("cc-req-1 status=%s exec=%s", ev1.LifecycleStatus, ev1.ExecutionStatus)
	}
	if strings.Contains(ev1.RequestedAction, "ghp_1234567890") || strings.Contains(ev1.RedactedArguments, "ghp_1234567890") || strings.Contains(ev1.RawEvidence, "ghp_1234567890") {
		t.Errorf("GitHub token leaked in cc-req-1")
	}

	// 2. Rejected MCP SQL DROP TABLE derived from user tool_result hydrated with tool_use context
	ev2 := findByRequestOrCall(events, "toolu_02")
	if ev2 == nil {
		t.Fatal("missing toolu_02")
	}
	if ev2.LifecycleStatus != event.ApprovalStatusRejected || ev2.ToolName != "mcp__postgres__query" {
		t.Errorf("toolu_02 status=%s tool=%s, want REJECTED / mcp__postgres__query", ev2.LifecycleStatus, ev2.ToolName)
	}
	if ev2.RiskLevel != event.ApprovalRiskCritical {
		t.Errorf("toolu_02 DROP TABLE risk=%s, want CRITICAL", ev2.RiskLevel)
	}

	// 3. Out-of-order control_response before control_request reconciled cleanly
	ev3 := findByRequestOrCall(events, "cc-req-ooo")
	if ev3 == nil {
		t.Fatal("missing cc-req-ooo")
	}
	if ev3.LifecycleStatus != event.ApprovalStatusRejected || ev3.LatencyMS != 2000 {
		t.Errorf("cc-req-ooo status=%s latency=%d, want REJECTED / 2000ms", ev3.LifecycleStatus, ev3.LatencyMS)
	}
	if ev3.RiskLevel != event.ApprovalRiskHigh {
		t.Errorf("cc-req-ooo git push --force risk=%s, want HIGH", ev3.RiskLevel)
	}

	// 4. ExitPlanMode missing decision -> stays REQUESTED / PENDING
	ev4 := findByRequestOrCall(events, "toolu_04")
	if ev4 == nil {
		t.Fatal("missing toolu_04")
	}
	if ev4.LifecycleStatus != event.ApprovalStatusRequested || ev4.Decision != event.HumanDecisionPending {
		t.Errorf("toolu_04 status=%s decision=%s, want REQUESTED/PENDING", ev4.LifecycleStatus, ev4.Decision)
	}
	if ev4.ApprovalType != event.ApprovalTypePlanApproval {
		t.Errorf("toolu_04 type=%s, want PLAN_APPROVAL", ev4.ApprovalType)
	}
}

func TestGeminiFixtureExtractionAndHonesty(t *testing.T) {
	events := ingestFixture(t, "gemini", "gem-sess-0001", "gemini_session.jsonl")

	// Normal read_file at step 1 must NOT create an approval event.
	if ev := findByRequestOrCall(events, "gem-sess-0001-gemini-step-1"); ev != nil {
		t.Fatalf("normal auto-run read_file fabricated approval event: %+v", ev)
	}
	if len(events) != 4 {
		t.Fatalf("expected 4 gemini approval events, got %d", len(events))
	}

	// 1. BypassSandbox followed by GENERIC exit code 0 -> INFERRED approval + EXECUTED_SUCCESS
	evBypass := findByRequestOrCall(events, "bypass-gem-sess-0001-gemini-step-3")
	if evBypass == nil {
		t.Fatal("missing BypassSandbox event")
	}
	if evBypass.LifecycleStatus != event.ApprovalStatusApproved || evBypass.EvidenceType != event.EvidenceInferred || evBypass.DecisionSource != event.DecisionSourceInferred {
		t.Errorf("bypass event = status:%s evidence:%s source:%s, want APPROVED/INFERRED/INFERRED", evBypass.LifecycleStatus, evBypass.EvidenceType, evBypass.DecisionSource)
	}
	if evBypass.ExecutionStatus != event.ExecutionStatusExecutedSuccess {
		t.Errorf("bypass execution=%s, want EXECUTED_SUCCESS", evBypass.ExecutionStatus)
	}
	if evBypass.RiskLevel != event.ApprovalRiskHigh {
		t.Errorf("bypass kubectl apply risk=%s, want HIGH", evBypass.RiskLevel)
	}

	// 2. Confirmed MCP TOOL_CONFIRMATION + proceed_always
	evMCP := findByRequestOrCall(events, "gem-req-1")
	if evMCP == nil {
		t.Fatal("missing gem-req-1")
	}
	if evMCP.Decision != event.HumanDecisionApprovedAlways || evMCP.EvidenceType != event.EvidenceConfirmed {
		t.Errorf("gem-req-1 decision=%s evidence=%s, want APPROVED_ALWAYS/CONFIRMED", evMCP.Decision, evMCP.EvidenceType)
	}
	if evMCP.ActionCategory != event.ActionCategoryMCPTool {
		t.Errorf("gem-req-1 category=%s, want MCP_TOOL", evMCP.ActionCategory)
	}

	// 3. SafeToAutoRun=false rejected by user
	evRej := findByRequestOrCall(events, "confirm-gem-sess-0001-gemini-step-7")
	if evRej == nil {
		t.Fatal("missing SafeToAutoRun rejection")
	}
	if evRej.LifecycleStatus != event.ApprovalStatusRejected || evRej.ExecutionStatus != event.ExecutionStatusSkipped {
		t.Errorf("evRej status=%s exec=%s, want REJECTED/SKIPPED", evRej.LifecycleStatus, evRej.ExecutionStatus)
	}

	// 4. Gemini CLI confirmationDetails cancelled on .env.production
	evCli := findByRequestOrCall(events, "gem-cli-1")
	if evCli == nil {
		t.Fatal("missing gem-cli-1")
	}
	if evCli.LifecycleStatus != event.ApprovalStatusCancelled {
		t.Errorf("gem-cli-1 status=%s, want CANCELLED", evCli.LifecycleStatus)
	}
	if evCli.RiskLevel != event.ApprovalRiskHigh {
		t.Errorf("gem-cli-1 .env.production risk=%s, want HIGH", evCli.RiskLevel)
	}
}

func TestCorrelatorDoesNotGuessAmbiguousDecision(t *testing.T) {
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	corr := NewCorrelator(nil, DefaultRiskClassifier())
	corr.Process(ApprovalSignal{
		Kind: SignalRequest, AgentName: "codex", SessionID: "s1", RequestID: "r1",
		ToolName: "exec_command", RequestedAction: "echo one", Timestamp: now,
	})
	corr.Process(ApprovalSignal{
		Kind: SignalRequest, AgentName: "codex", SessionID: "s1", RequestID: "r2",
		ToolName: "exec_command", RequestedAction: "echo two", Timestamp: now.Add(time.Second),
	})
	// Decision with NO RequestID and NO ToolCallID while 2 pending requests exist must NOT guess either!
	corr.Process(ApprovalSignal{
		Kind: SignalDecision, AgentName: "codex", SessionID: "s1",
		ToolName: "exec_command", LifecycleStatus: event.ApprovalStatusApproved,
		Decision: event.HumanDecisionApproved, DecisionSource: event.DecisionSourceUserExplicit,
		Timestamp: now.Add(2 * time.Second),
	})
	events := corr.Finalize()
	r1 := findByRequestOrCall(events, "r1")
	r2 := findByRequestOrCall(events, "r2")
	if r1.LifecycleStatus != event.ApprovalStatusRequested || r2.LifecycleStatus != event.ApprovalStatusRequested {
		t.Fatalf("ambiguous decision must not mutate pending requests: r1=%s r2=%s", r1.LifecycleStatus, r2.LifecycleStatus)
	}
}

func TestDuplicateIngestionIdempotency(t *testing.T) {
	first := ingestFixture(t, "codex", "codex-sess-0001", "codex_session.jsonl")
	// Re-ingest the exact same fixture seeded with existing events
	path := filepath.Join("testdata", "codex_session.jsonl")
	data, _ := os.ReadFile(path)
	corr := NewCorrelator(first, DefaultRiskClassifier())
	ctx := ExtractContext{SessionID: "codex-sess-0001", SourcePath: path}
	scanner := bufio.NewScanner(bytes.NewReader(data))
	for scanner.Scan() {
		for _, sig := range ExtractLine("codex", bytes.TrimSpace(scanner.Bytes()), ctx) {
			corr.Process(sig)
		}
	}
	all := corr.All()
	if len(all) != len(first) {
		t.Fatalf("duplicate ingestion changed event count: got %d, want %d", len(all), len(first))
	}
}

func TestSecretRedactionComprehensive(t *testing.T) {
	raw := `curl -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature1234567890" https://admin:superpass123@api.internal/v1 --api-key=sk-ant-abcdef1234567890abcdef123456 AWS_SECRET_ACCESS_KEY=mysecretval`
	redacted := RedactText(raw, 0)
	for _, secret := range []string{"eyJhbGci", "superpass123", "sk-ant-abcdef", "mysecretval"} {
		if strings.Contains(redacted, secret) {
			t.Errorf("RedactText failed to mask %q: %s", secret, redacted)
		}
	}

	jsonRaw := `{"command":"echo ok","password":"topsecretpassword","token":"ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaa","nested":{"api_key":"AIzaSyD-123456789012345678901234567890123"}}`
	redactedJSON := RedactJSON(jsonRaw, 0)
	for _, secret := range []string{"topsecretpassword", "ghp_aaaaaaaa", "AIzaSyD-"} {
		if strings.Contains(redactedJSON, secret) {
			t.Errorf("RedactJSON failed to mask %q: %s", secret, redactedJSON)
		}
	}
}

type customAgentExtractor struct{}

func (customAgentExtractor) AgentName() string { return "custom-agent" }
func (customAgentExtractor) ExtractLine(line []byte, ctx ExtractContext) []ApprovalSignal {
	if strings.Contains(string(line), "CUSTOM_APPROVAL") {
		return []ApprovalSignal{{
			Kind:            SignalRequest,
			AgentName:       "custom-agent",
			SessionID:       ctx.SessionID,
			RequestID:       "cust-1",
			ToolName:        "custom_deploy",
			RequestedAction: "deploy prod",
			Timestamp:       time.Now().UTC(),
			EvidenceSource:  "custom.log",
			EvidenceType:    event.EvidenceConfirmed,
		}}
	}
	return nil
}

func TestExtensibleExtractorRegistry(t *testing.T) {
	RegisterExtractor(customAgentExtractor{})
	if ForAgent("custom-agent") == nil {
		t.Fatal("custom extractor was not registered")
	}
	sigs := ExtractLine("custom-agent", []byte("CUSTOM_APPROVAL"), ExtractContext{SessionID: "s-custom"})
	if len(sigs) != 1 || sigs[0].ToolName != "custom_deploy" {
		t.Fatalf("unexpected custom signals: %+v", sigs)
	}
}

func TestAnalyticsCalculations(t *testing.T) {
	codexEvents := ingestFixture(t, "codex", "codex-sess-0001", "codex_session.jsonl")
	claudeEvents := ingestFixture(t, "claude-code", "claude-sess-0001", "claudecode_session.jsonl")
	geminiEvents := ingestFixture(t, "gemini", "gem-sess-0001", "gemini_session.jsonl")
	all := append(append(codexEvents, claudeEvents...), geminiEvents...)

	an := ComputeGlobalAnalytics(all)
	if an.Summary.TotalRequests != len(all) {
		t.Errorf("TotalRequests = %d, want %d", an.Summary.TotalRequests, len(all))
	}
	if an.Summary.Approved == 0 || an.Summary.Rejected == 0 || an.Summary.Pending == 0 {
		t.Errorf("expected non-zero approved/rejected/pending counts: %+v", an.Summary)
	}
	if len(an.Agents) != 3 {
		t.Errorf("expected 3 agents in analytics, got %d", len(an.Agents))
	}
	if len(an.Tools.MCPTools) == 0 {
		t.Errorf("expected MCP tool intelligence entries")
	}
	if len(an.Tools.RepeatedRequests) == 0 {
		t.Errorf("expected repeated git push request to be detected")
	}
	if an.Security.CriticalRiskApproved == 0 || len(an.Security.UnusualPatterns) == 0 {
		t.Errorf("expected critical-risk approved and unusual patterns (sub-second approval): %+v", an.Security)
	}
}

func TestAntigravityStringEncodedBypassSandboxTranscript(t *testing.T) {
	line1 := []byte(`{"step_index":190,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-01T14:36:17Z","model":"gemini-4-neon-high","tool_calls":[{"name":"run_command","args":{"BypassSandbox":"true","CommandLine":"\"echo \\\"Testing Chakshu Human Approval Tracking\\\"\"","WaitMsBeforeAsync":"5000"}}]}`)
	line2 := []byte(`{"step_index":191,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-01T14:36:29Z","content":"Command exited with code 0.\nTesting Chakshu Human Approval Tracking\n"}`)

	corr := NewCorrelator(nil, DefaultRiskClassifier())
	ctx := ExtractContext{SessionID: "12d49a72-a336-4608-bb62-ca574c1ab1fe", SourcePath: "transcript.jsonl"}
	for _, sig := range ExtractLine("gemini", line1, ctx) {
		corr.Process(sig)
	}
	for _, sig := range ExtractLine("gemini", line2, ctx) {
		corr.Process(sig)
	}
	events := corr.Finalize()
	if len(events) != 1 {
		t.Fatalf("expected 1 approval event, got %d", len(events))
	}
	ev := events[0]
	if ev.RequestedAction != `echo "Testing Chakshu Human Approval Tracking"` {
		t.Errorf("RequestedAction = %q", ev.RequestedAction)
	}
	if ev.LifecycleStatus != event.ApprovalStatusApproved || ev.ExecutionStatus != event.ExecutionStatusExecutedSuccess || ev.LatencyMS != 12000 {
		t.Errorf("unexpected approval correlation: status=%s exec=%s latency=%d", ev.LifecycleStatus, ev.ExecutionStatus, ev.LatencyMS)
	}
	if ev.RiskLevel != event.ApprovalRiskHigh {
		t.Errorf("expected HIGH risk for BypassSandbox escalation, got %s", ev.RiskLevel)
	}
}

func TestGeminiMultiToolBypassSandboxAndAskQuestion(t *testing.T) {
	ctx := ExtractContext{SessionID: "f6eba0e6-ca3f-4668-8e26-8b53c6fe4f39", SourcePath: "transcript.jsonl"}
	corr := NewCorrelator(nil, DefaultRiskClassifier())

	lines := [][]byte{
		// 1. ask_question HITL followed by user answer A1:
		[]byte(`{"step_index":230,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-05T10:16:10Z","model":"gemini-4-hydrogen-medium","tool_calls":[{"name":"ask_question","args":{"questions":"[{\"question\":\"Which changes should be included in the PR commit?\"}]"}}]}`),
		[]byte(`{"step_index":231,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-05T10:16:15Z","content":"Created At: 2026-12-05T15:46:15+05:30\nCompleted At: 2026-12-05T15:47:06+05:30\nA1: Commit all current changes"}`),
		// 2. Multi-tool PLANNER_RESPONSE (update_steps + BypassSandbox run_command)
		[]byte(`{"step_index":240,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-05T10:17:44Z","model":"gemini-4-hydrogen-medium","tool_calls":[{"name":"update_steps","args":{"steps":"[]"}},{"name":"run_command","args":{"BypassSandbox":"true","CommandLine":"\"git push -u origin feat/ui-perf-layout-enhancements\""}}]}`),
		// update_steps result ("OK") must NOT resolve run_command
		[]byte(`{"step_index":241,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-05T10:17:51Z","content":"OK"}`),
		// run_command result ("Command exited with code 0.") MUST resolve run_command
		[]byte(`{"step_index":242,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-05T10:17:51Z","content":"Created At: 2026-12-05T15:47:51+05:30\nCompleted At: 2026-12-05T15:48:25+05:30\nCommand exited with code 0.\n"}`),
	}

	for _, line := range lines {
		for _, sig := range ExtractLine("gemini", line, ctx) {
			corr.Process(sig)
		}
	}

	events := corr.Finalize()
	if len(events) != 2 {
		t.Fatalf("expected 2 approval events (ask_question + run_command), got %d", len(events))
	}

	var askEv, pushEv *event.ApprovalEvent
	for i := range events {
		ev := &events[i]
		switch ev.ToolName {
		case "ask_question":
			askEv = ev
		case "run_command":
			pushEv = ev
		}
	}
	if askEv == nil {
		t.Fatal("missing ask_question HITL event")
	}
	if askEv.LifecycleStatus != event.ApprovalStatusApproved || askEv.DecisionSource != event.DecisionSourceUserExplicit || askEv.EvidenceType != event.EvidenceConfirmed {
		t.Errorf("unexpected ask_question status: lifecycle=%s source=%s evidence=%s", askEv.LifecycleStatus, askEv.DecisionSource, askEv.EvidenceType)
	}
	if pushEv == nil {
		t.Fatal("missing run_command BypassSandbox event")
	}
	if pushEv.LifecycleStatus != event.ApprovalStatusApproved || pushEv.ExecutionStatus != event.ExecutionStatusExecutedSuccess {
		t.Errorf("expected git push to be APPROVED / EXECUTED_SUCCESS, got lifecycle=%s exec=%s", pushEv.LifecycleStatus, pushEv.ExecutionStatus)
	}
	if pushEv.LatencyMS != 41000 {
		t.Errorf("expected latency 41000ms (from Completed At), got %d", pushEv.LatencyMS)
	}
}
