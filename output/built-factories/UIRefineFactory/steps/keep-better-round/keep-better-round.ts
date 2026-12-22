export async function executeKeepBetterRound(input: Record<string, unknown>, deps: { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const err = (code: string): Error => { const e = new Error(code) as Error & { code: string }; e.code = code; return e; };
  const round2 = (n: number): number => Math.round((n + 1e-9) * 100) / 100;
  type Case = { id?: unknown; target?: unknown; match?: unknown; passed?: unknown };
  const stats = (cases: unknown): { average: number; shortfall: number } => {
    const arr = Array.isArray(cases) ? (cases as Case[]) : [];
    if (arr.length === 0) return { average: 0, shortfall: 0 };
    let sumMatch = 0;
    let sumGap = 0;
    for (const c of arr) {
      const target = typeof c?.target === 'number' ? c.target : 0;
      const match = typeof c?.match === 'number' ? c.match : null;
      sumMatch += match === null ? 0 : match;
      let gap = 0;
      if (c?.passed === true) gap = 0;
      else if (match === null) gap = target;
      else gap = Math.max(0, target - match);
      sumGap += gap;
    }
    return { average: round2(sumMatch / arr.length), shortfall: round2(sumGap) };
  };
  if (!input || typeof input !== 'object') throw err('RESTORE_FAILED');
  const validatedRaw = (input as Record<string, unknown>)['validated-request'];
  const measurementsRaw = (input as Record<string, unknown>)['measurements'];
  const candidateRaw = (input as Record<string, unknown>)['candidate'];
  if (!validatedRaw || typeof validatedRaw !== 'object' || !measurementsRaw || typeof measurementsRaw !== 'object') throw err('RESTORE_FAILED');
  const validated = validatedRaw as Record<string, unknown>;
  const measurements = measurementsRaw as Record<string, unknown>;
  const bestRaw = validated['best'];
  if (bestRaw === null) {
    const cases = measurements['cases'];
    const s = stats(cases);
    const best = { commit: measurements['commit'], cases };
    const history = [{ round: 0, kind: 'measure', kept: true, gain: 0, average: s.average, shortfall: s.shortfall, parts: validated['parts'], edits: [], skipped: [] }];
    return { 'round-result': { kept: true, best, history } };
  }
  if (bestRaw === undefined || bestRaw === null || typeof bestRaw !== 'object') throw err('RESTORE_FAILED');
  if (!candidateRaw || typeof candidateRaw !== 'object') throw err('RESTORE_FAILED');
  const candidate = candidateRaw as Record<string, unknown>;
  const bestOrig = bestRaw as Record<string, unknown>;
  const historyBase = Array.isArray(validated['history']) ? [...(validated['history'] as unknown[])] : [];
  const round = validated['round'];
  if (candidate['commit'] === null) {
    const s = stats(bestOrig['cases']);
    const entry = { round, kind: candidate['kind'], kept: false, gain: 0, average: s.average, shortfall: s.shortfall, parts: candidate['parts'], edits: candidate['edits'], skipped: candidate['skipped'] };
    return { 'round-result': { kept: false, best: bestOrig, history: [...historyBase, entry] } };
  }
  const measuredCases = Array.isArray(measurements['cases']) ? (measurements['cases'] as Case[]) : [];
  const sMeasured = stats(measuredCases);
  const sBest = stats(bestOrig['cases']);
  const gain = round2(sBest.shortfall - sMeasured.shortfall);
  const bestCases = Array.isArray(bestOrig['cases']) ? (bestOrig['cases'] as Case[]) : [];
  const passedKept = bestCases.filter((c) => c?.passed === true).every((bc) => measuredCases.some((mc) => mc?.id === bc?.id && mc?.passed === true));
  const kept = gain > 0 && passedKept;
  const entry = { round, kind: candidate['kind'], kept, gain, average: sMeasured.average, shortfall: sMeasured.shortfall, parts: candidate['parts'], edits: candidate['edits'], skipped: candidate['skipped'] };
  const history = [...historyBase, entry];
  if (kept) {
    const best = { commit: measurements['commit'], cases: measurements['cases'] };
    return { 'round-result': { kept: true, best, history } };
  }
  let result: Record<string, unknown>;
  try {
    const fn = deps?.['style-files'];
    if (typeof fn !== 'function') throw err('RESTORE_FAILED');
    result = await fn('restore', { worktree: validated['worktree'], commit: bestOrig['commit'] });
  } catch {
    throw err('RESTORE_FAILED');
  }
  if (!result || result['commit'] !== bestOrig['commit']) throw err('RESTORE_FAILED');
  return { 'round-result': { kept: false, best: bestOrig, history } };
}
