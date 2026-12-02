package main

import (
	"fmt"

	"chakshu/internal/evaluation/benchmark"
	"chakshu/internal/evaluation/engine"
	"chakshu/internal/store"
)

// EvalCIResult summarizes a headless skill/rule evaluation & regression gate run.
type EvalCIResult struct {
	Passed          bool                          `json:"passed"`
	SuiteID         string                        `json:"suite_id,omitempty"`
	EvaluatedCount  int                           `json:"evaluated_count,omitempty"`
	PassedCount     int                           `json:"passed_count,omitempty"`
	FailedCount     int                           `json:"failed_count,omitempty"`
	AverageScore    *float64                      `json:"average_score,omitempty"`
	MinScore        float64                       `json:"min_score"`
	Regressions     []benchmark.RegressionFinding `json:"regressions,omitempty"`
	FailureReasons  []string                      `json:"failure_reasons,omitempty"`
	SecurityVerdict string                        `json:"security_verdict,omitempty"`
}

func runEvalCI(st *store.Store, suiteID string, minScore float64) (EvalCIResult, error) {
	svc := engine.New(st)
	svc.EnsureDefaultProfile()

	res := EvalCIResult{
		Passed:   true,
		SuiteID:  suiteID,
		MinScore: minScore,
	}

	if suiteID != "" {
		suiteRun, _, err := svc.RunSuiteEvaluation(suiteID, "", "WITH_SKILL")
		if err != nil {
			res.Passed = false
			res.FailureReasons = append(res.FailureReasons, fmt.Sprintf("suite execution error: %v", err))
			return res, nil
		}
		res.EvaluatedCount = suiteRun.EvaluatedCount
		res.PassedCount = suiteRun.PassedCount
		res.FailedCount = suiteRun.FailedCount
		res.AverageScore = suiteRun.AverageScore
		res.SecurityVerdict = suiteRun.SecurityVerdict

		if suiteRun.FailedCount > 0 {
			res.Passed = false
			res.FailureReasons = append(res.FailureReasons, fmt.Sprintf("%d scenario(s) failed", suiteRun.FailedCount))
		}
		if suiteRun.AverageScore != nil && *suiteRun.AverageScore < minScore {
			res.Passed = false
			res.FailureReasons = append(res.FailureReasons, fmt.Sprintf("average score %.1f is below minimum %.1f", *suiteRun.AverageScore, minScore))
		}
		if suiteRun.SecurityVerdict == "FAIL" || suiteRun.SecurityVerdict == "BLOCKED" {
			res.Passed = false
			res.FailureReasons = append(res.FailureReasons, fmt.Sprintf("security verdict: %s", suiteRun.SecurityVerdict))
		}
	}

	regs := svc.DetectAllRegressions()
	if len(regs) > 0 {
		res.Regressions = regs
		res.Passed = false
		res.FailureReasons = append(res.FailureReasons, fmt.Sprintf("%d skill/rule regression(s) detected", len(regs)))
	}

	return res, nil
}
