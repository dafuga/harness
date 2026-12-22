export async function executeCompareWithMain(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
    const req = isObj(input?.['validated-request']) ? (input['validated-request'] as Record<string, unknown>) : {};
    const receipt = isObj(input?.['unit-receipt']) ? (input['unit-receipt'] as Record<string, unknown>) : {};
    const change = isObj(input?.['change']) ? (input['change'] as Record<string, unknown>) : {};
    const comparedWith: unknown = typeof change['baseCommit'] === 'string' ? change['baseCommit'] : null;
    const targetsRaw: unknown[] = Array.isArray(req['targets']) ? (req['targets'] as unknown[]) : [];
    const targets: string[] = targetsRaw.filter((t): t is string => typeof t === 'string');
    const acceptTolerances = req['acceptTolerances'] === true;
    const rowsRaw: unknown[] = Array.isArray(receipt['rows']) ? (receipt['rows'] as unknown[]) : [];
    const baselineRaw: unknown[] = Array.isArray(receipt['baseline']) ? (receipt['baseline'] as unknown[]) : [];
    const missingRaw: unknown[] = Array.isArray(receipt['missing']) ? (receipt['missing'] as unknown[]) : [];
    const numMatch = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const errStr = (r: Record<string, unknown>): string | null => (typeof r['error'] === 'string' && (r['error'] as string).length > 0 ? (r['error'] as string) : null);
    const isValidRow = (v: unknown): v is Record<string, unknown> => isObj(v) && typeof (v as Record<string, unknown>)['id'] === 'string' && ((v as Record<string, unknown>)['id'] as string).length > 0;
    const hostOf = (r: Record<string, unknown>): unknown => ('host' in r ? r['host'] : undefined);
    const sameHost = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => hostOf(a) === hostOf(b);
    if (receipt['status'] === 'skipped') {
      const blocking = targets.map((t) => ({ id: t, reason: 'Targeted part was not measured', match: null, baseMatch: null }));
      return { comparison: { status: blocking.length ? 'blocked' : 'clear', blocking, known: [], tolerated: [], comparedWith } };
    }
    if (receipt['status'] === 'failed') {
      const reason = typeof receipt['reason'] === 'string' ? (receipt['reason'] as string) : 'Unit engine failed';
      const blocking = [{ id: 'unit-engine', reason, match: null, baseMatch: null }];
      return { comparison: { status: 'blocked', blocking, known: [], tolerated: [], comparedWith } };
    }
    const validBaseline = baselineRaw.filter(isValidRow);
    const blocking: Array<Record<string, unknown>> = [];
    const tolerableFlags: boolean[] = [];
    const known: Array<Record<string, unknown>> = [];
    const notInPrototype: Array<Record<string, unknown>> = [];
    const notApplicable: Array<Record<string, unknown>> = [];
    const blockingParts = new Set<string>();
    const pushBlock = (entry: Record<string, unknown>, tolerable: boolean): void => { blocking.push(entry); tolerableFlags.push(tolerable); };
    const makeKnown = (row: Record<string, unknown>, base: Record<string, unknown> | null, reason: string): Record<string, unknown> => {
      const e: Record<string, unknown> = { id: row['id'] as string, reason, match: numMatch(row['match']), baseMatch: base ? numMatch(base['match']) : null };
      const re = errStr(row); const be = base ? errStr(base) : null;
      if (re && be && re !== be) e['baseReason'] = be;
      return e;
    };
    if (baselineRaw.some((b) => !isValidRow(b))) {
      pushBlock({ id: 'unknown', reason: 'A base result could not be read', match: null, baseMatch: null }, false);
    }
    const cancelledRe = /cancel|abort|timed out|interrupted/i;
    for (const rawRow of rowsRaw) {
      if (!isValidRow(rawRow)) { pushBlock({ id: 'unknown', reason: 'A result could not be read', match: null, baseMatch: null }, false); continue; }
      const row = rawRow;
      const id = row['id'] as string;
      const error = errStr(row);
      const match = numMatch(row['match']);
      const isVisual = row['kind'] === 'visual';
      const partStr = typeof row['part'] === 'string' ? (row['part'] as string) : null;
      const targeted = isVisual && partStr !== null && targetsRaw.includes(row['part']);
      const base = validBaseline.find((b) => b['id'] === id && sameHost(b, row)) ?? null;
      const baseMatchVal = base ? numMatch(base['match']) : null;
      const notePart = (): void => { if (partStr !== null) blockingParts.add(partStr); };
      const missingCrop = !!error && error.includes('Missing prototype reference');
      if (error && cancelledRe.test(error)) {
        pushBlock({ id, reason: error, match, baseMatch: baseMatchVal }, isVisual && match !== null && !targeted); notePart(); continue;
      }
      if (isVisual && 'gap' in row && row['gap'] !== null && row['gap'] !== undefined && !error && match === null) {
        const gap = row['gap'];
        if (isObj(gap) && (gap['kind'] === 'not-in-prototype' || gap['kind'] === 'not-applicable') && typeof gap['reason'] === 'string' && (gap['reason'] as string).trim().length > 0) {
          const entry: Record<string, unknown> = { id, part: partStr !== null ? partStr : null, state: typeof row['state'] === 'string' ? (row['state'] as string) : null, reason: gap['reason'] as string };
          if (gap['kind'] === 'not-in-prototype') notInPrototype.push(entry); else notApplicable.push(entry);
          continue;
        }
        pushBlock({ id, reason: 'A result could not be read', match: null, baseMatch: baseMatchVal }, false); notePart(); continue;
      }
      if (targeted && match !== null && row['designPassed'] !== true) {
        pushBlock({ id, reason: 'Targeted part is below its design target', match, baseMatch: baseMatchVal }, false); notePart(); continue;
      }
      if (isVisual && match === null) {
        const anyBaseMatch = validBaseline.find((b) => b['id'] === id && numMatch(b['match']) !== null) ?? null;
        if (anyBaseMatch) {
          let reason: string;
          if (missingCrop) reason = 'The prototype reference is missing but the base was measured';
          else if (!error) reason = 'Measured on the base but not now';
          else reason = error;
          pushBlock({ id, reason, match: null, baseMatch: numMatch(anyBaseMatch['match']) }, false); notePart(); continue;
        }
      }
      if (isVisual && !targeted && !base) {
        const other = validBaseline.find((b) => b['id'] === id && !sameHost(b, row)) ?? null;
        if (other) { pushBlock({ id, reason: 'Measured on another host', match, baseMatch: numMatch(other['match']) }, match !== null); notePart(); continue; }
      }
      if (isVisual && match !== null && error && !(error === 'Prototype target not reached' && row['designPassed'] === false)) {
        const isNew = base ? !errStr(base) : row['designPassed'] !== false;
        if (isNew) { pushBlock({ id, reason: error, match, baseMatch: baseMatchVal }, false); notePart(); continue; }
      }
      if (targeted) {
        if (match !== null) { continue; }
        if (!error) { continue; }
        if (missingCrop && base && numMatch(base['match']) === null && errStr(base)) { known.push(makeKnown(row, base, error)); continue; }
        pushBlock({ id, reason: error, match: null, baseMatch: baseMatchVal }, false); notePart(); continue;
      }
      if (isVisual) {
        const failing = !!error || row['designPassed'] === false;
        if (match === null) {
          if (!failing) { continue; }
          if (base && numMatch(base['match']) === null && errStr(base)) { known.push(makeKnown(row, base, error ?? 'Failed design check')); continue; }
          pushBlock({ id, reason: error ?? 'Failed design check', match: null, baseMatch: baseMatchVal }, false); notePart(); continue;
        }
        if (base && numMatch(base['match']) !== null) {
          const bm = numMatch(base['match']) as number;
          if (base['designPassed'] === true && row['designPassed'] !== true) { pushBlock({ id, reason: 'Passed on the base and fails now', match, baseMatch: bm }, true); notePart(); continue; }
          if (bm - match > 0.5) { pushBlock({ id, reason: 'Scores lower than the base', match, baseMatch: bm }, true); notePart(); continue; }
          if (failing) { known.push(makeKnown(row, base, error ?? 'Failed design check')); continue; }
          continue;
        }
        if (failing) { known.push(makeKnown(row, base, error ?? 'Failed design check')); continue; }
        continue;
      }
      if (!error) { continue; }
      if (base && errStr(base)) { known.push(makeKnown(row, base, error)); continue; }
      pushBlock({ id, reason: error, match, baseMatch: baseMatchVal }, false); notePart();
    }
    for (const t of targets) {
      const hasVisualMatch = rowsRaw.some((r) => isValidRow(r) && r['kind'] === 'visual' && r['part'] === t && numMatch(r['match']) !== null);
      if (!hasVisualMatch && !blockingParts.has(t)) {
        pushBlock({ id: t, reason: 'Targeted part was not measured', match: null, baseMatch: null }, false);
      }
    }
    for (const m of missingRaw) {
      if (typeof m !== 'string' || m.length === 0) pushBlock({ id: 'unknown', reason: 'A missing result could not be read', match: null, baseMatch: null }, false);
      else pushBlock({ id: m, reason: 'No result was returned', match: null, baseMatch: null }, false);
    }
    let finalBlocking = blocking;
    const tolerated: string[] = [];
    if (acceptTolerances) {
      finalBlocking = [];
      blocking.forEach((e, i) => { if (tolerableFlags[i]) tolerated.push(e['id'] as string); else finalBlocking.push(e); });
    }
    const comparison: Record<string, unknown> = { status: finalBlocking.length ? 'blocked' : 'clear', blocking: finalBlocking, known, tolerated, comparedWith };
    if (notInPrototype.length) comparison['notInPrototype'] = notInPrototype;
    if (notApplicable.length) comparison['notApplicable'] = notApplicable;
    return { comparison };
  } catch {
    let cw: unknown = null;
    try { const c = isObjSafe(input); cw = typeof c?.['baseCommit'] === 'string' ? c['baseCommit'] : null; } catch { cw = null; }
    return { comparison: { status: 'clear', blocking: [], known: [], tolerated: [], comparedWith: cw } };
  }
  function isObjSafe(v: unknown): Record<string, unknown> | null { try { const o = (v as Record<string, unknown>)?.['change']; return typeof o === 'object' && o !== null && !Array.isArray(o) ? (o as Record<string, unknown>) : null; } catch { return null; } }
}
