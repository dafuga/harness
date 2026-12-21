export async function executeRecordReceipt(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const asRecord = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const validatedRequest = asRecord(input['validated-request'] ?? input.validatedRequest ?? input.request);
  const change = asRecord(input.change);
  const unitReceipt = asRecord(input['unit-receipt'] ?? input.unitReceipt);
  const comparison = asRecord(input.comparison);
  const blockingRaw: unknown = input['blocking-parts'] ?? input.blockingParts ?? [];
  const mergeResult = asRecord(input['merge-result'] ?? input.mergeResult);

  const status: unknown = mergeResult.status ?? null;
  const mode: unknown = change.mode ?? null;
  const pr: unknown = change.pr ?? null;
  const itemRaw: unknown = validatedRequest.item ?? validatedRequest.itemId ?? null;
  const item: unknown = itemRaw === '' ? null : itemRaw;
  const baseBranch: unknown = change.baseBranch ?? null;
  const baseCommit: unknown = mergeResult.baseCommit ?? change.baseCommit ?? null;
  const headCommit: unknown = mergeResult.headCommit ?? unitReceipt.headCommit ?? change.headCommit ?? null;
  const mergeCommit: unknown = mergeResult.mergeCommit ?? null;

  const rows: unknown[] = Array.isArray(unitReceipt.rows) ? (unitReceipt.rows as unknown[]) : [];
  const unitsRun = rows.length;

  const cachedRaw: unknown = unitReceipt.cached ?? unitReceipt.reused ?? unitReceipt.cacheHits ?? unitReceipt.cachedCount ?? unitReceipt.cachedUnits ?? unitReceipt.cache ?? 0;
  const reused: unknown = Array.isArray(cachedRaw) ? cachedRaw.length : cachedRaw;

  const unitsMs: unknown = unitReceipt.elapsedMs ?? unitReceipt.unitsMs ?? unitReceipt.elapsed ?? 0;

  const knownRaw: unknown = comparison.known;
  const known: number = Array.isArray(knownRaw) ? knownRaw.length : typeof knownRaw === 'number' ? knownRaw : 0;
  const tolerated: unknown = comparison.tolerated ?? [];
  const blocking: unknown = blockingRaw;
  const blockingList: unknown[] = Array.isArray(blockingRaw) ? (blockingRaw as unknown[]) : blockingRaw !== null && blockingRaw !== undefined && !(typeof blockingRaw === 'object' && Object.keys(blockingRaw as Record<string, unknown>).length === 0) ? [blockingRaw] : Array.isArray((comparison as Record<string, unknown>).blocking) ? ((comparison as Record<string, unknown>).blocking as unknown[]) : [];

  const by: unknown = validatedRequest.by ?? null;
  const skippedBy: unknown = validatedRequest.skipTests === true ? by : null;
  const skipReason: unknown = validatedRequest.skipTests === true ? (validatedRequest.skipReason ?? null) : null;
  const acceptedBy: unknown = validatedRequest.acceptTolerances === true ? by : null;

  const statusStr = typeof status === 'string' ? status : status === null || status === undefined ? '' : String(status);
  const statusLower = statusStr.toLowerCase();
  const isMerged = statusLower.includes('merg');
  const isBlocked = statusLower.includes('block');
  const isRetry = !isMerged && !isBlocked && (statusLower.includes('retry') || statusLower.includes('retried') || statusLower.includes('fail'));
  const prLabel = pr !== null && pr !== undefined && pr !== '' ? '#' + String(pr) : 'sweep';
  const mergeShort = mergeCommit !== null && mergeCommit !== undefined && String(mergeCommit) !== '' ? String(mergeCommit).slice(0, 12) : '';
  const reason: unknown = mergeResult.reason ?? null;
  const reasonStr = reason !== null && reason !== undefined && String(reason) !== '' ? String(reason) : '';

  let firstLine = '';
  if (isMerged) {
    firstLine = 'Merged ' + prLabel + (mergeShort ? ' ' + mergeShort : '');
  } else if (isBlocked) {
    firstLine = 'Blocked ' + prLabel + (reasonStr ? ': ' + reasonStr : '');
  } else if (isRetry) {
    firstLine = 'Must be retried ' + prLabel + (reasonStr ? ': ' + reasonStr : '');
  } else if (statusStr !== '') {
    firstLine = statusStr + ' ' + prLabel + (mergeShort ? ' ' + mergeShort : '') + (reasonStr ? ': ' + reasonStr : '');
  } else {
    firstLine = 'Must be retried ' + prLabel + (reasonStr ? ': ' + reasonStr : '');
  }

  const lines: string[] = [];
  lines.push(firstLine);
  lines.push('Units checked: ' + String(unitsRun) + ', reused from earlier runs: ' + String(reused) + ', known failures: ' + String(known));
  if (skippedBy !== null && skippedBy !== undefined && String(skippedBy) !== '') lines.push('Tests skipped by ' + String(skippedBy) + ': ' + String(skipReason ?? 'no reason given'));
  if (acceptedBy !== null && acceptedBy !== undefined && String(acceptedBy) !== '') lines.push('Tolerances accepted by ' + String(acceptedBy));

  const formatPull = (p: unknown): string => {
    if (typeof p === 'number') return '#' + String(p);
    if (typeof p === 'string' && p !== '') return p.startsWith('#') ? p : '#' + p;
    if (p !== null && typeof p === 'object') { const r = p as Record<string, unknown>; const n: unknown = r.number ?? r.pr ?? r.id ?? r.pull; if (n !== null && n !== undefined) return '#' + String(n); return String(p); }
    return String(p);
  };
  const formatList = (v: unknown): string => {
    if (Array.isArray(v)) return v.map((x) => String(typeof x === 'object' && x !== null ? formatPull(x) : x)).join(', ');
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'object') return formatPull(v);
    return String(v);
  };

  if (isBlocked) {
    const shown = blockingList.slice(0, 20);
    for (const entry of shown) {
      if (typeof entry === 'string') { lines.push('- ' + entry); continue; }
      if (entry === null || typeof entry !== 'object') { lines.push('- ' + String(entry)); continue; }
      const rec = entry as Record<string, unknown>;
      const id: unknown = rec.id ?? rec.unit ?? rec.unitId ?? rec.name ?? rec.part ?? 'unit';
      const partsVal: unknown = rec.parts ?? rec.part ?? rec.files ?? rec.file ?? [];
      const pullsVal: unknown = rec.pulls ?? rec.prs ?? rec.pullRequests ?? rec.pr ?? rec.pull ?? [];
      const entryReason: unknown = rec.reason ?? rec.message ?? rec.error ?? '';
      const partsStr = formatList(partsVal);
      const pullsStr = Array.isArray(pullsVal) ? pullsVal.map(formatPull).join(', ') : pullsVal !== null && pullsVal !== undefined && pullsVal !== '' ? formatPull(pullsVal) : '';
      let line = '- ' + String(id) + ': ' + partsStr;
      if (pullsStr !== '') line += '; pulls ' + pullsStr;
      if (entryReason !== null && entryReason !== undefined && String(entryReason) !== '') line += '; ' + String(entryReason);
      lines.push(line);
    }
    if (blockingList.length > 20) lines.push('and ' + String(blockingList.length - 20) + ' more');
  }

  const oneLine = (v: unknown): string => String(v).replace(/\s+/g, ' ').trim().slice(0, 300);
  const changed = (Array.isArray(knownRaw) ? knownRaw : []).map(asRecord).filter((entry) => typeof entry.baseReason === 'string');
  for (const entry of changed.slice(0, 20)) lines.push('- ' + String(entry.id) + ' fails here and on the base with different errors. Now: ' + oneLine(entry.reason) + ' Base: ' + oneLine(entry.baseReason));
  if (changed.length > 20) lines.push('and ' + String(changed.length - 20) + ' more with different errors');

  const note = lines.join('\n');

  let noteRecorded = false;
  if (item !== null && item !== undefined && item !== '') {
    try {
      const result: unknown = await deps.tracker('note', { item: item as never, body: note });
      if (result !== null && typeof result === 'object' && 'ok' in (result as Record<string, unknown>)) {
        noteRecorded = (result as Record<string, unknown>).ok === true;
      } else {
        noteRecorded = true;
      }
    } catch {
      noteRecorded = false;
    }
  }

  const receipt = {
    status,
    mode,
    pr,
    item,
    baseBranch,
    baseCommit,
    headCommit,
    mergeCommit,
    unitsRun,
    reused,
    unitsMs,
    known,
    blocking,
    tolerated,
    skippedBy,
    skipReason,
    acceptedBy,
    noteRecorded,
    note,
  };
  return { receipt };
}
