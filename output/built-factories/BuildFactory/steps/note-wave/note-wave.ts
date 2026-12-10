export async function executeNoteWave(input: Record<string, unknown>, deps: { 'tracker-claim-note': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const asRecord = (value: unknown): Record<string, unknown> | null => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  };
  const str = (...values: unknown[]): string | undefined => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    }
    return undefined;
  };
  const strList = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string' && entry.trim().length > 0) {
        out.push(entry.trim());
      } else {
        const record = asRecord(entry);
        if (record !== null) {
          const found = str(record.id, record.partId, record.item, record.name);
          if (found !== undefined) out.push(found);
        }
      }
    }
    return out;
  };
  const landed = asRecord(input['landed-parts']);
  if (landed === null) throw fail('REGISTRY_SETTLE_FAILED', 'landed-parts is missing or is not an object.');
  const testResult = asRecord(input['part-test-result']);
  if (testResult === null) throw fail('PAGE_TEST_FAILED', 'part-test-result is missing or is not an object.');
  const landedStatus = str(landed.status)?.toLowerCase();
  if (landed.landed === false || landed.ok === false || landedStatus === 'failed' || landedStatus === 'error' || landedStatus === 'rejected') {
    throw fail('REGISTRY_SETTLE_FAILED', 'landed-parts does not show a landed wave.');
  }
  const testStatus = str(testResult.status)?.toLowerCase();
  if (testResult.passed === false || testResult.ready === false || testStatus === 'failed' || testStatus === 'error' || testStatus === 'blocked' || testStatus === 'rejected') {
    throw fail('PAGE_TEST_FAILED', 'part-test-result does not show a passed part test.');
  }
  const checksRaw: unknown[] = Array.isArray(testResult.checks) ? testResult.checks : [];
  const checkLines: string[] = [];
  for (const entry of checksRaw) {
    const check = asRecord(entry);
    if (check === null) continue;
    if (check.passed === false) throw fail('PAGE_TEST_FAILED', 'part-test-result contains a failed check.');
    const checkName = str(check.name) ?? 'check';
    const checkState = check.passed === true ? 'passed' : (str(check.status)?.toLowerCase() ?? 'unknown');
    if (checkState === 'failed' || checkState === 'error') throw fail('PAGE_TEST_FAILED', 'part-test-result contains a failed check.');
    const summary = str(check.summary);
    checkLines.push(summary !== undefined ? summary : checkName + ': ' + checkState);
  }
  const planId = str(landed.planId, testResult.planId);
  const waveId = str(landed.waveId, testResult.waveId);
  const buildId = str(landed.buildId, testResult.buildId);
  const host = str(landed.host, testResult.host);
  const title = str(testResult.title, landed.title);
  const partId = str(landed.partId, landed.id, testResult.partId, testResult.id);
  const branch = str(landed.branch, landed.buildBranch, testResult.branch, testResult.buildBranch);
  let branchItem: string | undefined;
  if (branch !== undefined) {
    const match = branch.match(/[A-Z]{2,}-[0-9]+/);
    if (match !== null) branchItem = match[0];
  }
  const item = str(landed.trackerItem, landed.trackerId, landed.item, testResult.trackerItem, testResult.trackerId, testResult.item, planId, branchItem, partId);
  if (item === undefined) throw fail('PLAN_NOT_APPROVED', 'No tracker item or plan identifier is present in the inputs.');
  const landedParts: string[] = [];
  const seen = new Set<string>();
  const addParts = (values: string[]): void => {
    for (const value of values) {
      if (!seen.has(value)) {
        seen.add(value);
        landedParts.push(value);
      }
    }
  };
  addParts(strList(landed.landedParts));
  addParts(strList(landed.partIds));
  addParts(strList(landed.parts));
  addParts(strList(landed.items));
  if (landedParts.length === 0 && partId !== undefined) landedParts.push(partId);
  const pathsFromLanded = strList(landed.paths);
  const paths = pathsFromLanded.length > 0 ? pathsFromLanded : [...landedParts];
  const testCommit = str(testResult.commit);
  const landedCommit = str(landed.commit);
  const bodySegments: string[] = [];
  bodySegments.push(waveId !== undefined ? 'Wave ' + waveId + ' completed.' : 'Wave completed.');
  if (buildId !== undefined) bodySegments.push('Build: ' + buildId + '.');
  if (planId !== undefined) bodySegments.push('Plan: ' + planId + '.');
  if (title !== undefined) bodySegments.push('Title: ' + title + '.');
  if (landedParts.length > 0) bodySegments.push('Landed parts: ' + landedParts.join(', ') + '.');
  bodySegments.push(partId !== undefined ? 'Part test passed for ' + partId + (host !== undefined ? ' on ' + host : '') + '.' : 'Part test passed.');
  if (testCommit !== undefined) bodySegments.push('Test commit: ' + testCommit + '.');
  if (landedCommit !== undefined && landedCommit !== testCommit) bodySegments.push('Landed commit: ' + landedCommit + '.');
  if (checkLines.length > 0) bodySegments.push('Checks: ' + checkLines.join('; ') + '.');
  const body = bodySegments.join(' ');
  let reply: Record<string, unknown> = {};
  let noteError: string | undefined;
  let noteErrorMessage: string | undefined;
  // Non-fatal note: record a tracker failure on the note instead of aborting the wave.
  try {
    const trackerNote = deps['tracker-claim-note'];
    if (typeof trackerNote !== 'function') {
      noteError = 'HOST_UNAVAILABLE';
      noteErrorMessage = 'tracker-claim-note is unavailable.';
    } else {
      const resultRecord = asRecord(await trackerNote('note', { item, body, paths }));
      if (resultRecord !== null) reply = resultRecord;
    }
  } catch (caught) {
    const codeValue = asRecord(caught)?.code;
    noteError = typeof codeValue === 'string' && codeValue.length > 0 ? codeValue : 'HOST_UNAVAILABLE';
    noteErrorMessage = caught instanceof Error ? caught.message : undefined;
  }
  const noted = noteError === undefined && reply.ok !== false;
  const waveNote: Record<string, unknown> = {
    ok: noted,
    noted,
    status: noted ? 'noted' : 'note-failed',
    item: str(reply.item) ?? item,
    landedParts,
    paths,
    body,
  };
  if (waveId !== undefined) waveNote.waveId = waveId;
  if (buildId !== undefined) waveNote.buildId = buildId;
  if (planId !== undefined) waveNote.planId = planId;
  if (host !== undefined) waveNote.host = host;
  if (title !== undefined) waveNote.title = title;
  if (partId !== undefined) waveNote.partId = partId;
  if (testCommit !== undefined) waveNote.commit = testCommit;
  if (landedCommit !== undefined) waveNote.landedCommit = landedCommit;
  if (checkLines.length > 0) waveNote.checks = checkLines;
  if (noteError !== undefined) waveNote.error = noteError;
  if (noteErrorMessage !== undefined && noteErrorMessage.length > 0) waveNote.errorMessage = noteErrorMessage;
  return { 'wave-note': waveNote };
}