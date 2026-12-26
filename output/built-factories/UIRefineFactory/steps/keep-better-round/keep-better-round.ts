type Rec = Record<string, unknown>;
type Case = { id?: unknown; target?: unknown; match?: unknown; passed?: unknown };
type StyleDeps = { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };
type Stats = { average: number; shortfall: number };
type RoundContext = { validated: Rec; measurements: Rec; candidate: Rec; best: Rec; history: unknown[] };

function err(code: string): Error {
  const e = new Error(code) as Error & { code: string };
  e.code = code;
  return e;
}

function round2(n: number): number {
  return Math.round((n + 1e-9) * 100) / 100;
}

function isRecord(value: unknown): value is Rec {
  return Boolean(value) && typeof value === 'object';
}

function caseGap(c: Case, match: number | null): number {
  const target = typeof c?.target === 'number' ? c.target : 0;
  if (c?.passed === true) return 0;
  if (match === null) return target;
  return Math.max(0, target - match);
}

function stats(cases: unknown): Stats {
  const arr = Array.isArray(cases) ? (cases as Case[]) : [];
  if (arr.length === 0) return { average: 0, shortfall: 0 };
  let sumMatch = 0;
  let sumGap = 0;
  for (const c of arr) {
    const match = typeof c?.match === 'number' ? c.match : null;
    sumMatch += match === null ? 0 : match;
    sumGap += caseGap(c, match);
  }
  return { average: round2(sumMatch / arr.length), shortfall: round2(sumGap) };
}

function roundEntry(round: unknown, candidate: Rec, score: Stats & { kept: boolean; gain: number }): Rec {
  return { round, kind: candidate['kind'], kept: score.kept, gain: score.gain, average: score.average, shortfall: score.shortfall, parts: candidate['parts'], edits: candidate['edits'], skipped: candidate['skipped'] };
}

function readInputs(input: unknown): { validated: Rec; measurements: Rec; candidateRaw: unknown } {
  if (!isRecord(input)) throw err('RESTORE_FAILED');
  const validated = input['validated-request'];
  const measurements = input['measurements'];
  if (!isRecord(validated) || !isRecord(measurements)) throw err('RESTORE_FAILED');
  return { validated, measurements, candidateRaw: input['candidate'] };
}

function firstRound(validated: Rec, measurements: Rec): Rec {
  const cases = measurements['cases'];
  const s = stats(cases);
  const best = { commit: measurements['commit'], cases };
  const history = [{ round: 0, kind: 'measure', kept: true, gain: 0, average: s.average, shortfall: s.shortfall, parts: validated['parts'], edits: [], skipped: [] }];
  return { 'round-result': { kept: true, best, history } };
}

function keepsPassedCases(bestCases: unknown, measuredCases: Case[]): boolean {
  const arr = Array.isArray(bestCases) ? (bestCases as Case[]) : [];
  return arr.filter((c) => c?.passed === true).every((bc) => measuredCases.some((mc) => mc?.id === bc?.id && mc?.passed === true));
}

async function restoreBest(deps: StyleDeps, validated: Rec, best: Rec): Promise<void> {
  let result: Rec;
  try {
    const fn = deps?.['style-files'];
    if (typeof fn !== 'function') throw err('RESTORE_FAILED');
    result = await fn('restore', { worktree: validated['worktree'], commit: best['commit'] });
  } catch {
    throw err('RESTORE_FAILED');
  }
  if (!result || result['commit'] !== best['commit']) throw err('RESTORE_FAILED');
}

async function compareRound(ctx: RoundContext, deps: StyleDeps): Promise<Rec> {
  const { validated, measurements, candidate, best } = ctx;
  const measuredCases = Array.isArray(measurements['cases']) ? (measurements['cases'] as Case[]) : [];
  const sMeasured = stats(measuredCases);
  const gain = round2(stats(best['cases']).shortfall - sMeasured.shortfall);
  const kept = gain > 0 && keepsPassedCases(best['cases'], measuredCases);
  const history = [...ctx.history, roundEntry(validated['round'], candidate, { kept, gain, ...sMeasured })];
  if (kept) return { 'round-result': { kept: true, best: { commit: measurements['commit'], cases: measurements['cases'] }, history } };
  await restoreBest(deps, validated, best);
  return { 'round-result': { kept: false, best, history } };
}

export async function executeKeepBetterRound(input: Record<string, unknown>, deps: StyleDeps): Promise<Record<string, unknown>> {
  const { validated, measurements, candidateRaw } = readInputs(input);
  const best = validated['best'];
  if (best === null) return firstRound(validated, measurements);
  if (!isRecord(best) || !isRecord(candidateRaw)) throw err('RESTORE_FAILED');
  const history = Array.isArray(validated['history']) ? [...(validated['history'] as unknown[])] : [];
  if (candidateRaw['commit'] === null) {
    const s = stats(best['cases']);
    const entry = roundEntry(validated['round'], candidateRaw, { kept: false, gain: 0, ...s });
    return { 'round-result': { kept: false, best, history: [...history, entry] } };
  }
  return compareRound({ validated, measurements, candidate: candidateRaw, best, history }, deps);
}
