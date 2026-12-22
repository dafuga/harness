function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function round2(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value) * 100 + 1e-7) / 100;
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}
function toNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
function computeStats(cases: unknown[]): { average: number; shortfall: number } {
  let shortfallSum = 0;
  let matchSum = 0;
  for (const item of cases) {
    const c = asRecord(item) ?? {};
    const target = toNumber(c['target']);
    const match = c['match'];
    matchSum += typeof match === 'number' && Number.isFinite(match) ? match : 0;
    let gap = 0;
    if (c['passed'] === true) gap = 0;
    else if (match === null || match === undefined) gap = target;
    else gap = Math.max(0, target - toNumber(match));
    shortfallSum += gap;
  }
  const average = cases.length === 0 ? 0 : round2(matchSum / cases.length);
  const shortfall = round2(shortfallSum);
  return { average, shortfall };
}
export async function executeKeepBetterRound(input: Record<string, unknown>, deps: { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const validatedRequest = asRecord(input['validated-request']);
  const measurements = asRecord(input['measurements']);
  if (!validatedRequest || !measurements) throw makeError('RESTORE_FAILED', 'Missing required input');
  const measuredCasesRaw = measurements['cases'];
  const measuredCases = Array.isArray(measuredCasesRaw) ? (measuredCasesRaw as unknown[]) : [];
  const measuredStats = computeStats(measuredCases);
  const bestRaw = validatedRequest['best'];
  if (bestRaw === null || bestRaw === undefined) {
    const history = [{ round: 0, kind: 'measure', kept: true, gain: 0, average: measuredStats.average, shortfall: measuredStats.shortfall, parts: validatedRequest['parts'] ?? [], edits: [] }];
    const best = { commit: measurements['commit'], cases: measuredCases };
    return { 'round-result': { kept: true, best, history } };
  }
  const best = asRecord(bestRaw);
  if (!best || !Array.isArray(best['cases'])) throw makeError('RESTORE_FAILED', 'Missing validated-request.best');
  const candidateRaw = asRecord(input['candidate']);
  const candidate: Record<string, unknown> = candidateRaw ?? { commit: null, kind: 'style', parts: validatedRequest['parts'] ?? [], edits: [] };
  const priorHistory = Array.isArray(validatedRequest['history']) ? (validatedRequest['history'] as unknown[]) : [];
  const bestCases = best['cases'] as unknown[];
  let kept = false;
  let gain = 0;
  let average = measuredStats.average;
  let shortfall = measuredStats.shortfall;
  let newBest: Record<string, unknown> = { commit: best['commit'], cases: best['cases'] };
  if (candidate['commit'] === null || candidate['commit'] === undefined) {
    const bestStats = computeStats(bestCases);
    kept = false;
    gain = 0;
    average = bestStats.average;
    shortfall = bestStats.shortfall;
  } else {
    const bestStats = computeStats(bestCases);
    gain = round2(bestStats.shortfall - measuredStats.shortfall);
    average = measuredStats.average;
    shortfall = measuredStats.shortfall;
    const measuredById = new Map<string, Record<string, unknown>>();
    for (const item of measuredCases) {
      const c = asRecord(item);
      if (c && typeof c['id'] === 'string') measuredById.set(c['id'] as string, c);
    }
    let passesPreserved = true;
    for (const item of bestCases) {
      const c = asRecord(item);
      if (c && c['passed'] === true) {
        const m = typeof c['id'] === 'string' ? measuredById.get(c['id'] as string) : undefined;
        if (!m || m['passed'] !== true) { passesPreserved = false; break; }
      }
    }
    kept = gain > 0 && passesPreserved;
    if (kept) {
      newBest = { commit: measurements['commit'], cases: measuredCases };
    } else {
      let reply: Record<string, unknown>;
      try {
        reply = await deps['style-files']('restore', { worktree: validatedRequest['worktree'], commit: best['commit'] });
      } catch {
        throw makeError('RESTORE_FAILED', 'Restore failed');
      }
      if (!reply || reply['commit'] !== best['commit']) throw makeError('RESTORE_FAILED', 'Restore failed');
    }
  }
  const entry = { round: validatedRequest['round'], kind: candidate['kind'] ?? 'style', kept, gain, average, shortfall, parts: candidate['parts'] ?? [], edits: candidate['edits'] ?? [] };
  const history = [...priorHistory, entry];
  return { 'round-result': { kept, best: newBest, history } };
}
