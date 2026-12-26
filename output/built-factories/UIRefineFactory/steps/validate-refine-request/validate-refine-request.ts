type Rec = Record<string, any>;
type Budget = { maxUsd: number; maxMinutes: number; remainingUsd: number; remainingMs: number };

const HEX40 = /^[0-9a-f]{40}$/;

function fail(code: string): never {
  const e: any = new Error(code);
  e.code = code;
  throw e;
}

function check(ok: boolean): void {
  if (!ok) fail('INVALID_REQUEST');
}

function trimmedText(value: unknown): string {
  check(typeof value === 'string' && value.trim().length > 0);
  return (value as string).trim();
}

function uniqueParts(raw: unknown): string[] {
  check(Array.isArray(raw) && raw.length > 0);
  return [...new Set((raw as unknown[]).map(trimmedText))];
}

function boundedNumber(value: unknown, fallback: number, ok: (n: number) => boolean): number {
  const v = value === undefined || value === null ? fallback : value;
  check(typeof v === 'number' && ok(v));
  return v as number;
}

const nonNegative = (n: number): boolean => Number.isFinite(n) && n >= 0;

function readBudget(get: (k: string) => unknown): Budget {
  const maxUsd = boundedNumber(get('max-usd'), 2, (n) => Number.isFinite(n) && n > 0 && n <= 5);
  const maxMinutes = boundedNumber(get('max-minutes'), 10, (n) => Number.isFinite(n) && n >= 1 && n <= 30);
  const spentUsd = boundedNumber(get('spent-usd'), 0, nonNegative);
  const elapsedMs = boundedNumber(get('elapsed-ms'), 0, nonNegative);
  const remainingUsd = Math.max(0, Math.round((maxUsd - spentUsd) * 10000) / 10000);
  const remainingMs = Math.max(0, maxMinutes * 60000 - elapsedMs);
  return { maxUsd, maxMinutes, remainingUsd, remainingMs };
}

function readBest(raw: unknown): Rec | null {
  if (raw === undefined || raw === null) return null;
  check(typeof raw === 'object' && !Array.isArray(raw));
  const best = raw as Rec;
  check(typeof best.commit === 'string' && HEX40.test(best.commit) && Array.isArray(best.cases));
  return best;
}

function readHistory(raw: unknown): any[] {
  if (raw === undefined || raw === null) return [];
  check(Array.isArray(raw));
  return raw as any[];
}

function readDecision(raw: unknown): { decision: string | null; reason: string | null } {
  if (raw === undefined || raw === null) return { decision: null, reason: null };
  check(typeof raw === 'string');
  const m = /^(land|review)(?:: ([\s\S]+))?$/.exec(raw as string);
  if (!m) return fail('INVALID_REQUEST');
  if (m[2] !== undefined) check(m[2].trim().length > 0);
  return { decision: m[1], reason: m[2] ?? null };
}

function checkRoundState(decision: string | null, round: number, best: Rec | null, budget: Budget): void {
  if (decision !== null || round >= 1) check(best !== null);
  if (decision !== null || round < 1) return;
  if (budget.remainingUsd === 0 || budget.remainingMs === 0) fail('PAGE_CAP_REACHED');
}

export async function executeValidateRefineRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  check(Boolean(input) && typeof input === 'object' && !Array.isArray(input));
  const get = (k: string): any => (input as Rec)[k];
  const page = trimmedText(get('page'));
  const worktree = trimmedText(get('worktree'));
  const item = get('item');
  check(typeof item === 'string' && /^[\w.-]+$/.test(item));
  const parts = uniqueParts(get('parts'));
  const commit = get('commit');
  check(typeof commit === 'string' && HEX40.test(commit));
  const maxRounds = boundedNumber(get('max-rounds'), 5, (n) => Number.isInteger(n) && n >= 1 && n <= 20);
  const round = get('round');
  check(typeof round === 'number' && Number.isInteger(round) && round >= 0 && round <= maxRounds);
  const budget = readBudget(get);
  const best = readBest(get('best'));
  const history = readHistory(get('history'));
  const { decision, reason } = readDecision(get('decision'));
  checkRoundState(decision, round, best, budget);
  const { maxUsd, maxMinutes, remainingUsd, remainingMs } = budget;
  return { 'validated-request': { page, parts, item, worktree, commit, round, maxRounds, maxUsd, maxMinutes, remainingUsd, remainingMs, best, history, decision, reason } };
}
