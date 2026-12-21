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
    const readable = (r: any) => !!r && typeof r === 'object' && !Array.isArray(r) && typeof r.id === 'string' && r.id !== '';
    const sameUnit = (row: any) => baseline.filter((b: any) => readable(b) && b.id === row.id);
    // Below its design target is a score, not an error of its own.
    const targetOnly = (r: any) => r.designPassed === false && r.error === 'Prototype target not reached';
    const addKnown = (row: any, base: any, reason: string) => {
      const entry: any = makeEntry(row.id, reason, row.match, base?.match);
      const baseError = errOf(base);
      if (errOf(row) && baseError && baseError !== errOf(row)) entry.baseReason = baseError;
      known.push(entry);
    };
    if (!baseline.every(readable)) blocking.push(makeEntry('unknown', 'A base result could not be read', null, null));
    for (const row of rows) {
      if (!readable(row)) {
        blocking.push(makeEntry('unknown', 'A result could not be read', null, null));
        continue;
      }
      const candidates = sameUnit(row);
      const base = candidates.find((b: any) => b.host === row.host) ?? null;
      const error = errOf(row);
      const baseError = errOf(base);
      const isVisual = row.kind === 'visual';
      const targeted = isVisual && targets.includes(String(row.part));
      const failing = !!error || row.designPassed === false;
      const missingCrop = !!error && error.includes('Missing prototype reference');
      const block = (reason: string, from: any = base) => {
        blocking.push(makeEntry(row.id, reason, row.match, from?.match));
        if (targeted) handledTargetParts.add(String(row.part));
      };
      if (error && /cancel|abort|timed out|interrupted/i.test(error)) {
        block(error);
        continue;
      }
      if (!isVisual) {
        if (!error) continue;
        if (baseError) addKnown(row, base, error);
        else block(error);
        continue;
      }
      if (!hasMatch(row)) {
        const measuredBase = hasMatch(base) ? base : candidates.find(hasMatch);
        if (measuredBase && (missingCrop || !error)) {
          block(missingCrop ? 'The prototype reference is missing but the base was measured' : 'Measured on the base but not now', measuredBase);
        } else if (!targeted && !base && candidates.length) {
          block('Measured on another host', candidates[0]);
        } else if (missingCrop) {
          addKnown(row, base, error as string);
        } else if (failing) {
          if (!targeted && base && baseError) addKnown(row, base, error ?? 'Failed design check');
          else block(error ?? 'Failed design check');
        }
        continue;
      }
      if (targeted && row.designPassed !== true) {
        block('Targeted part is below its design target');
        continue;
      }
      // A targeted part is held to its design target, so it needs no base from this host.
      if (!targeted && !base && candidates.length) {
        block('Measured on another host', candidates[0]);
        continue;
      }
      if (error && !baseError && !targetOnly(row) && (base || row.designPassed !== false)) {
        block(error);
        continue;
      }
      if (!targeted && hasMatch(base)) {
        let worse: string | null = null;
        if (base.designPassed === true && row.designPassed !== true) worse = 'Passed on the base and fails now';
        else if (isNum(base) && isNum(row) && base.match - row.match > 0.5) worse = 'Scores lower than the base';
        if (worse) {
          if (acceptTolerances && isNum(row)) tolerated.push(row.id);
          else block(worse);
          continue;
        }
      }
      if (failing) addKnown(row, base, error ?? 'Failed design check');
    }
    for (const target of targets) {
      const measured = rows.some((r: any) => r && r.kind === 'visual' && String(r.part) === target && hasMatch(r));
      if (!measured && !handledTargetParts.has(target)) {
        blocking.push(makeEntry(target, 'Targeted part was not measured', null, null));
      }
    }
    for (const m of missing) {
      const named = typeof m === 'string' && m !== '';
      blocking.push(named ? makeEntry(m, 'No result was returned', null, null) : makeEntry('unknown', 'A missing result could not be read', null, null));
    }
    return { comparison: { status: blocking.length ? 'blocked' : 'clear', blocking, known, tolerated, comparedWith } };
  } catch {
    const blocking = [{ id: 'unit-engine', reason: 'The results could not be compared', match: null, baseMatch: null }];
    return { comparison: { status: 'blocked', blocking, known: [], tolerated: [], comparedWith } };
  }
}
