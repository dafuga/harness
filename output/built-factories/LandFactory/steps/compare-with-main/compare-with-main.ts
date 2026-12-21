export async function executeCompareWithMain(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root: any = input && typeof input === 'object' ? input : {};
  const validated: any = root['validated-request'] && typeof root['validated-request'] === 'object' ? root['validated-request'] : (root['validatedRequest'] && typeof root['validatedRequest'] === 'object' ? root['validatedRequest'] : {});
  const receipt: any = root['unit-receipt'] && typeof root['unit-receipt'] === 'object' ? root['unit-receipt'] : (root['unitReceipt'] && typeof root['unitReceipt'] === 'object' ? root['unitReceipt'] : {});
  const change: any = root['change'] && typeof root['change'] === 'object' ? root['change'] : {};
  const comparedWith = change.baseCommit ?? receipt.baseCommit ?? null;
  try {
    const targets: string[] = Array.isArray(validated.targets) ? validated.targets.map((t: any) => String(t)) : [];
    const acceptTolerances = validated.acceptTolerances === true || validated.acceptTolerance === true;
    const makeEntry = (id: any, reason: string, match: any, baseMatch: any) => ({ id: String(id), reason: String(reason), match: match ?? null, baseMatch: baseMatch ?? null });
    if (receipt.status === 'failed') {
      const reason = receipt.reason ?? receipt.error ?? 'Unit engine failed';
      return { comparison: { status: 'blocked', blocking: [makeEntry('unit-engine', String(reason), null, null)], known: [], tolerated: [], comparedWith } };
    }
    if (receipt.status === 'skipped') {
      const blocking = targets.map((t: string) => makeEntry(t, 'Targeted part was not measured', null, null));
      return { comparison: { status: blocking.length ? 'blocked' : 'clear', blocking, known: [], tolerated: [], comparedWith } };
    }
    const { rows, baseline, missing } = receipt;
    if (receipt.status !== 'completed' || ![rows, baseline, missing].every(Array.isArray)) {
      return { comparison: { status: 'blocked', blocking: [makeEntry('unit-engine', 'The unit receipt could not be read', null, null)], known: [], tolerated: [], comparedWith } };
    }
    const blocking: any[] = [];
    const known: any[] = [];
    const tolerated: string[] = [];
    const handledTargetParts = new Set<string>();
    const errOf = (r: any): string | null => {
      if (!r || r.error === null || r.error === undefined || r.error === '') return null;
      return typeof r.error === 'string' ? r.error : String(r.error);
    };
    const hasMatch = (r: any) => !!r && r.match !== null && r.match !== undefined;
    const isNum = (r: any) => !!r && typeof r.match === 'number';
    const findBase = (row: any) => baseline.find((b: any) => b && String(b.id) === String(row.id) && b.host === row.host) || null;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const base = findBase(row);
      const error = errOf(row);
      const baseError = errOf(base);
      const entryMatch = row.match ?? null;
      const entryBaseMatch = base ? (base.match ?? null) : null;
      const id = row.id ?? row.part ?? 'unknown';
      const isVisual = row.kind === 'visual';
      const targeted = isVisual && targets.includes(String(row.part));
      const failing = !!error || row.designPassed === false;
      const missingCrop = !!error && error.includes('Missing prototype reference');
      const cancelled = !!error && /cancel|abort|timed out|interrupted/i.test(error);
      if (cancelled) {
        blocking.push(makeEntry(id, error as string, entryMatch, entryBaseMatch));
        if (targeted && row.part) handledTargetParts.add(String(row.part));
        continue;
      }
      if (targeted) {
        if (hasMatch(row)) {
          if (row.designPassed === true) {
            continue;
          }
          blocking.push(makeEntry(id, 'Targeted part is below its design target', entryMatch, entryBaseMatch));
          if (row.part) handledTargetParts.add(String(row.part));
          continue;
        }
        if (!error) continue;
        if (missingCrop) {
          known.push(makeEntry(id, error, entryMatch, entryBaseMatch));
        } else {
          blocking.push(makeEntry(id, error, entryMatch, entryBaseMatch));
          if (row.part) handledTargetParts.add(String(row.part));
        }
        continue;
      }
      if (isVisual) {
        if (!hasMatch(row)) {
          if (!failing) continue;
          if (missingCrop) { known.push(makeEntry(id, error as string, entryMatch, entryBaseMatch)); continue; }
          if (base && !hasMatch(base) && !!baseError) { known.push(makeEntry(id, error as string, entryMatch, entryBaseMatch)); continue; }
          blocking.push(makeEntry(id, error ?? 'Failed design check', entryMatch, entryBaseMatch));
          continue;
        }
        let blockReason: string | null = null;
        if (base && hasMatch(base)) {
          if (base.designPassed === true && row.designPassed !== true) {
            blockReason = 'Passed on the base and fails now';
          } else if (typeof base.match === 'number' && typeof row.match === 'number' && (base.match - row.match > 0.5)) {
            blockReason = 'Scores lower than the base';
          }
        }
        if (blockReason) {
          if (acceptTolerances && isNum(row)) {
            tolerated.push(String(id));
          } else {
            blocking.push(makeEntry(id, blockReason, entryMatch, entryBaseMatch));
          }
          continue;
        }
        if (failing) {
          known.push(makeEntry(id, error ?? 'Failed design check', entryMatch, entryBaseMatch));
        }
        continue;
      }
      if (!error) continue;
      if (base && !!baseError) {
        known.push(makeEntry(id, error, entryMatch, entryBaseMatch));
      } else {
        blocking.push(makeEntry(id, error, entryMatch, entryBaseMatch));
      }
    }
    for (const target of targets) {
      const measured = rows.some((r: any) => r && r.kind === 'visual' && String(r.part) === target && hasMatch(r));
      if (!measured && !handledTargetParts.has(target)) {
        blocking.push(makeEntry(target, 'Targeted part was not measured', null, null));
      }
    }
    for (const m of missing) {
      const mid = m && typeof m === 'object' ? (m.id ?? m.part ?? 'unknown') : m;
      if (mid === null || mid === undefined) continue;
      blocking.push(makeEntry(mid, 'No result was returned', null, null));
    }
    return { comparison: { status: blocking.length ? 'blocked' : 'clear', blocking, known, tolerated, comparedWith } };
  } catch {
    const blocking = [{ id: 'unit-engine', reason: 'The results could not be compared', match: null, baseMatch: null }];
    return { comparison: { status: 'blocked', blocking, known: [], tolerated: [], comparedWith } };
  }
}
