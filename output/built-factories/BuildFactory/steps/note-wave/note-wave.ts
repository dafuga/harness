function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
const ALLOWED_CODES: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
function partId(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const keys: string[] = ['id', 'name', 'part', 'path', 'item', 'title', 'key'];
    for (const key of keys) {
      const field = record[key];
      if (typeof field === 'string' && field.trim().length > 0) {
        return field.trim();
      }
    }
  }
  return null;
}
function partPaths(value: unknown): string[] {
  const paths: string[] = [];
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const listed = record['paths'];
    if (Array.isArray(listed)) {
      for (const entry of listed as unknown[]) {
        if (typeof entry === 'string' && entry.trim().length > 0) {
          paths.push(entry.trim());
        }
      }
    } else if (typeof record['path'] === 'string' && record['path'].trim().length > 0) {
      paths.push(record['path'].trim());
    }
  }
  return paths;
}
function passedWord(word: string): boolean {
  return word === 'passed' || word === 'pass' || word === 'ok' || word === 'success' || word === 'succeeded' || word === 'true';
}
function failedWord(word: string): boolean {
  return word === 'failed' || word === 'fail' || word === 'error' || word === 'failure' || word === 'false' || word === 'rejected';
}
function testPassed(value: unknown): boolean {
  if (value === true) {
    return true;
  }
  if (value === false) {
    return false;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return passedWord(normalized);
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const booleanKeys: string[] = ['ok', 'passed', 'success', 'succeeded'];
    for (const key of booleanKeys) {
      if (typeof record[key] === 'boolean') {
        return record[key] as boolean;
      }
    }
    const stringKeys: string[] = ['status', 'result', 'summary', 'outcome', 'verdict', 'state'];
    for (const key of stringKeys) {
      const field = record[key];
      if (typeof field === 'string') {
        const normalized = field.trim().toLowerCase();
        if (passedWord(normalized)) {
          return true;
        }
        if (failedWord(normalized)) {
          return false;
        }
      }
    }
    if (record['result'] !== undefined && typeof record['result'] !== 'string') {
      return testPassed(record['result']);
    }
  }
  return false;
}
function testLabel(value: unknown): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record['status'] === 'string' && record['status'].trim().length > 0) {
      return record['status'].trim();
    }
    if (typeof record['ok'] === 'boolean') {
      return record['ok'] ? 'passed' : 'failed';
    }
    if (typeof record['passed'] === 'boolean') {
      return record['passed'] ? 'passed' : 'failed';
    }
  }
  return 'passed';
}
export async function executeNoteWave(input: Record<string, unknown>, deps: { 'tracker-claim-note': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const landedRaw = input['landed-parts'];
  if (landedRaw === undefined || landedRaw === null) {
    throw makeError('PLAN_NOT_APPROVED', 'landed-parts is required to note a completed wave');
  }
  let landedList: unknown[];
  if (Array.isArray(landedRaw)) {
    landedList = landedRaw as unknown[];
  } else if (landedRaw !== null && typeof landedRaw === 'object') {
    const record = landedRaw as Record<string, unknown>;
    if (Array.isArray(record['parts'])) {
      landedList = record['parts'] as unknown[];
    } else if (Array.isArray(record['items'])) {
      landedList = record['items'] as unknown[];
    } else if (Array.isArray(record['landed-parts'])) {
      landedList = record['landed-parts'] as unknown[];
    } else {
      landedList = [landedRaw];
    }
  } else {
    landedList = [landedRaw];
  }
  if (landedList.length === 0) {
    throw makeError('PLAN_NOT_APPROVED', 'landed-parts must contain at least one landed part');
  }
  const ids: string[] = [];
  const paths: string[] = [];
  for (const part of landedList) {
    const id = partId(part);
    if (id === null) {
      throw makeError('PLAN_NOT_APPROVED', 'each landed part must identify the part');
    }
    ids.push(id);
    for (const path of partPaths(part)) {
      if (!paths.includes(path)) {
        paths.push(path);
      }
    }
  }
  const testRaw = input['part-test-result'];
  if (testRaw === undefined || testRaw === null || (typeof testRaw === 'string' && testRaw.trim().length === 0)) {
    throw makeError('PAGE_TEST_FAILED', 'part-test-result is required to note a completed wave');
  }
  if (!testPassed(testRaw)) {
    throw makeError('PAGE_TEST_FAILED', 'part test result does not show a passed result');
  }
  const item = 'wave:' + ids.join(',');
  const body = 'Completed wave noted for ' + ids.length + ' landed part(s): ' + ids.join(', ') + '. Part test result: ' + testLabel(testRaw) + '.';
  const request: Record<string, unknown> = { item: item, body: body };
  if (paths.length > 0) {
    request['paths'] = paths;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps['tracker-claim-note']('note', request);
  } catch (caught) {
    let code: unknown;
    let message = 'tracker claim note unavailable';
    if (caught instanceof Error) {
      message = caught.message;
      code = (caught as Error & { code?: unknown }).code;
    } else if (caught !== null && typeof caught === 'object') {
      code = (caught as Record<string, unknown>)['code'];
      const caughtMessage = (caught as Record<string, unknown>)['message'];
      if (typeof caughtMessage === 'string' && caughtMessage.length > 0) {
        message = caughtMessage;
      }
    }
    if (typeof code === 'string' && ALLOWED_CODES.includes(code)) {
      throw makeError(code, message);
    }
    throw makeError('HOST_UNAVAILABLE', message);
  }
  if (reply === null || typeof reply !== 'object') {
    throw makeError('HOST_UNAVAILABLE', 'tracker claim note returned an invalid reply');
  }
  if (reply['ok'] === false) {
    throw makeError('HOST_UNAVAILABLE', 'tracker claim note did not confirm the wave note');
  }
  const replyItem = reply['item'];
  const hasReplyItem = typeof replyItem === 'string' && replyItem.trim().length > 0;
  const waveNote = hasReplyItem ? (replyItem as string).trim() : item;
  if (reply['ok'] !== true && !hasReplyItem) {
    throw makeError('HOST_UNAVAILABLE', 'tracker claim note did not confirm the wave note');
  }
  return { 'wave-note': waveNote };
}
