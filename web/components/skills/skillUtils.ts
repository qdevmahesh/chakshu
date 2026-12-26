import {
  EvaluationRun,
  SkillRecord,
  SkillDetailResponse,
  ActionJudgment,
  DimensionScore,
} from '../../lib/types';

/**
 * Clean up raw YAML block scalar markers (e.g. ">-", "|", ">") or overly verbose text
 * and fall back to extracting the first clean sentence from SKILL.md instructions.
 */
export function sanitizeSkillDescription(
  description?: string | null,
  instructions?: string | null
): string {
  const cleaned = (description || '').trim();
  const isYamlMarker = /^[>|][-+]?$/.test(cleaned);
  if (cleaned && !isYamlMarker) {
    return cleaned;
  }
  if (instructions) {
    // Strip YAML frontmatter if present
    let body = instructions.replace(/^---[\s\S]*?---\s*/m, '').trim();
    // Try extracting YAML description block if frontmatter had >-
    const fmMatch = instructions.match(/^---[\s\S]*?description:\s*[>|][-+]?\s*\n([\s\S]*?)(?:\n[a-zA-Z_-]+:|\n---)/m);
    if (fmMatch && fmMatch[1]) {
      const fmDesc = fmMatch[1]
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join(' ')
        .trim();
      if (fmDesc.length > 10) return fmDesc;
    }
    // Otherwise take the first non-heading paragraph
    const lines = body
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('```') && !l.startsWith('---'));
    if (lines.length > 0) {
      return lines[0].replace(/\*\*/g, '').replace(/`/g, '');
    }
  }
  return 'No description provided in SKILL.md manifest.';
}

export function truncateText(text: string, maxLen = 140): string {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trimEnd()}…`;
}

export function formatDisplaySkillName(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned || cleaned === '*') return 'General / Unscoped Run';
  return cleaned;
}

export function formatCompactDuration(ms?: number | null): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const remSecs = Math.round(secs % 60);
  return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
}

export function formatCompactTokens(tokens?: number | null): string {
  if (tokens === null || tokens === undefined || Number.isNaN(tokens)) return '—';
  if (tokens < 1000) return `${Math.round(tokens)}`;
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(1)}k`;
  return `${(tokens / 1_000_000).toFixed(2)}M`;
}

export type ScoreTone = 'success' | 'warn' | 'danger' | 'neutral';

export function getScoreTone(score: number | null | undefined, passThreshold = 70): ScoreTone {
  if (score === null || score === undefined) return 'neutral';
  if (score >= passThreshold) return 'success';
  if (score >= 45) return 'warn';
  return 'danger';
}

export function formatStatusLabel(status?: string | null): string {
  switch ((status || '').toUpperCase()) {
    case 'PASS':
      return 'Passed';
    case 'PARTIAL':
      return 'Partial';
    case 'FAIL':
      return 'Failed';
    case 'UNEVALUATED':
      return 'Not Evaluated';
    case 'NOT_APPLICABLE':
      return 'Not Applicable';
    case 'UNOBSERVABLE':
      return 'Not Captured';
    default:
      return status || 'Unknown';
  }
}

export function getStatusTone(status?: string | null): ScoreTone {
  switch ((status || '').toUpperCase()) {
    case 'PASS':
    case 'CLEAN':
    case 'VERIFIED':
    case 'IMPROVED':
      return 'success';
    case 'PARTIAL':
    case 'WARNING':
    case 'NEEDS_IMPROVEMENT':
      return 'warn';
    case 'FAIL':
    case 'VIOLATION':
    case 'REGRESSED':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function humanizeDimension(key: string): string {
  const map: Record<string, string> = {
    task_completion: 'Task Completion',
    instruction_adherence: 'Instruction Adherence',
    tool_correctness: 'Tool Correctness',
    output_quality: 'Output Quality',
    execution_efficiency: 'Execution Efficiency',
    security_compliance: 'Security Compliance',
  };
  return map[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function humanizeConditionType(type: string): string {
  const map: Record<string, string> = {
    required_tool: 'Required Tool Call',
    forbidden_tool: 'Forbidden Tool Call',
    tool_status: 'Clean Tool Execution',
    arg_validation: 'Argument Check',
    output_condition: 'Expected Output Match',
    retry_threshold: 'Retry Limit',
    action_count: 'Action Budget',
    skill_invoked: 'Skill Invoked',
    expected_outcome: 'Task Completion Check',
  };
  return map[type] || type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Strip inline UUID / step IDs like `[ed6d3f67-dfeb-4f36-8bf1-5d7bb2ddc2e5-gemini-step-48-1]`
 * from user-facing explanation text while keeping them available in technical disclosure.
 */
export function cleanExplanationText(text: string): string {
  return (text || '').replace(/\s*\[[a-zA-Z0-9_-]{16,}\]\s*/g, ' ').trim();
}

export interface AggregatedSkillStats {
  skill: SkillRecord;
  runCount: number;
  evaluatedCount: number;
  averageScore: number | null;
  latestScore: number | null;
  latestStatus: string | null;
  latestRunId: string | null;
  latestRunAt: string | null;
  passRate: number;
  trendDelta: number | null;
  agents: string[];
  models: string[];
}

export function aggregateSkillsWithRuns(
  skills: SkillRecord[],
  runs: EvaluationRun[]
): AggregatedSkillStats[] {
  return skills.map((skill) => {
    const skRuns = runs.filter(
      (r) =>
        r.skill_id === skill.id ||
        (r.skill_name && r.skill_name.toLowerCase() === skill.skill_name.toLowerCase())
    );
    const scored = skRuns.filter((r) => r.score !== null && r.score !== undefined);
    const avg =
      scored.length > 0
        ? scored.reduce((acc, r) => acc + (r.score ?? 0), 0) / scored.length
        : null;
    const passed = skRuns.filter((r) => r.status === 'PASS').length;
    const passRate = skRuns.length > 0 ? (passed / skRuns.length) * 100 : 0;

    let trendDelta: number | null = null;
    if (scored.length >= 2) {
      trendDelta = (scored[0].score ?? 0) - (scored[1].score ?? 0);
    }

    const agents = Array.from(new Set(skRuns.map((r) => r.agent).filter(Boolean)));
    const models = Array.from(new Set(skRuns.map((r) => r.model).filter(Boolean)));

    return {
      skill,
      runCount: skRuns.length,
      evaluatedCount: scored.length,
      averageScore: avg,
      latestScore: skRuns[0]?.score ?? null,
      latestStatus: skRuns[0]?.status ?? null,
      latestRunId: skRuns[0]?.id ?? null,
      latestRunAt: skRuns[0]?.created_at ?? null,
      passRate,
      trendDelta,
      agents,
      models,
    };
  });
}

export interface SkillStrengthsWeaknesses {
  strengths: string[];
  weaknesses: string[];
}

export function deriveSkillStrengthsAndWeaknesses(
  detail: SkillDetailResponse
): SkillStrengthsWeaknesses {
  const strengths: string[] = [];
  const weaknesses: string[] = [];

  const dimAgg: Record<string, { name: string; total: number; count: number; fails: number }> = {};
  for (const run of detail.benchmark_runs || []) {
    for (const d of run.breakdown?.dimensions || []) {
      if (d.score === null || d.score === undefined) continue;
      if (!dimAgg[d.dimension]) {
        dimAgg[d.dimension] = { name: d.name || humanizeDimension(d.dimension), total: 0, count: 0, fails: 0 };
      }
      dimAgg[d.dimension].total += d.score;
      dimAgg[d.dimension].count += 1;
      dimAgg[d.dimension].fails += d.failed_count || 0;
    }
  }

  const dims = Object.values(dimAgg)
    .map((d) => ({ ...d, avg: d.total / d.count }))
    .sort((a, b) => b.avg - a.avg);

  for (const d of dims) {
    if (d.avg >= 80 && strengths.length < 3) {
      strengths.push(`${d.name} averages ${d.avg.toFixed(0)}/100 across ${d.count} run${d.count === 1 ? '' : 's'}.`);
    } else if (d.avg < 65 && weaknesses.length < 3) {
      weaknesses.push(`${d.name} averages ${d.avg.toFixed(0)}/100 (${d.fails} failed check${d.fails === 1 ? '' : 's'}).`);
    }
  }

  for (const ins of detail.insights || []) {
    if (weaknesses.length < 3) {
      weaknesses.push(ins.title);
    }
  }

  return { strengths, weaknesses };
}

export function summarizeExpectedVsActual(run: EvaluationRun): {
  expected: string[];
  actual: string[];
} {
  const judgments: ActionJudgment[] = run.judgments || [];
  const expected: string[] = [];
  const actual: string[] = [];

  for (const j of judgments) {
    if (j.status === 'NOT_APPLICABLE') continue;
    const clean = cleanExplanationText(j.explanation);
    expected.push(`${j.rule_name} (${humanizeDimension(j.dimension)})`);
    actual.push(`${formatStatusLabel(j.status)}: ${clean}`);
  }

  if (expected.length === 0) {
    const dims: DimensionScore[] = (run.breakdown?.dimensions || []).filter((d) => d.score !== null);
    for (const d of dims) {
      expected.push(`Meet ${d.name} quality bar`);
      actual.push(`Scored ${d.score?.toFixed(0)}/100 (${d.passed_count} passed, ${d.failed_count} failed)`);
    }
  }

  return { expected, actual };
}
