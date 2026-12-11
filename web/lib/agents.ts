export interface HarnessOption {
  value: string;
  label: string;
}

export const SUPPORTED_HARNESSES: HarnessOption[] = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'codex', label: 'OpenAI Codex' },
  { value: 'gemini', label: 'Gemini / Antigravity' },
  { value: 'cursor', label: 'Cursor' },
  { value: 'copilot', label: 'GitHub Copilot CLI' },
  { value: 'kiro', label: 'AWS Kiro CLI' },
  { value: 'vibe', label: 'Mistral Vibe CLI' },
  { value: 'auggie', label: 'Augment Auggie CLI' },
  { value: 'gitlab-duo', label: 'GitLab Duo CLI' },
  { value: 'warp', label: 'Warp Agent' },
  { value: 'opencode', label: 'OpenCode' },
  { value: 'aider', label: 'Aider' },
  { value: 'goose', label: 'Goose' },
  { value: 'cline', label: 'Cline CLI' },
  { value: 'kilocode', label: 'Kilo Code CLI' },
  { value: 'openhands', label: 'OpenHands' },
  { value: 'pi', label: 'Pi Coding Agent' },
  { value: 'crush', label: 'Crush (Charm)' },
  { value: 'continue', label: 'Continue CLI (cn)' },
];
