export async function executeLoadWeeklyNotes(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    throw e;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('MALFORMED_REQUEST', 'input must be an object');
  }
  const request = (input as Record<string, unknown>).weeklyNotesRequest;
  if (request === undefined || request === null) {
    fail('MALFORMED_REQUEST', 'weeklyNotesRequest is required');
  }
  const sensitive = /(secret|token|password|passwd|api[_-]?key|credential|private[_-]?key|authorization)/i;
  function checkSensitive(value: unknown): void {
    if (Array.isArray(value)) {
      for (const v of value) checkSensitive(v);
      return;
    }
    if (value && typeof value === 'object') {
      for (const k of Object.keys(value as Record<string, unknown>)) {
        if (sensitive.test(k)) {
          fail('UNAUTHORIZED_RESPONSE_DATA', 'unauthorized field in weeklyNotesRequest: ' + k);
        }
        checkSensitive((value as Record<string, unknown>)[k]);
      }
    }
  }
  checkSensitive(request);
  let reqObj: Record<string, unknown>;
  let rawNotes: unknown[] = [];
  if (Array.isArray(request)) {
    rawNotes = request;
    reqObj = {};
  } else if (typeof request === 'object') {
    reqObj = request as Record<string, unknown>;
    const candidates = ['notes', 'weeklyNotes', 'items', 'entries', 'records'];
    let found: unknown = undefined;
    for (const c of candidates) {
      if (c in reqObj) { found = reqObj[c]; break; }
    }
    if (found === undefined) {
      // Derive a single-note result from the request itself when it looks like a note.
      const noteLike = ['id', 'title', 'content', 'body', 'text', 'week', 'date'].some((k) => k in reqObj);
      rawNotes = noteLike ? [reqObj] : [];
    } else if (Array.isArray(found)) {
      rawNotes = found as unknown[];
    } else if (found && typeof found === 'object') {
      rawNotes = [found];
    } else {
      fail('MALFORMED_REQUEST', 'weeklyNotesRequest.notes must be an array');
    }
  } else {
    fail('MALFORMED_REQUEST', 'weeklyNotesRequest must be an object');
  }
  const notes = rawNotes.map((n, idx) => {
    if (typeof n === 'string') {
      if (!n.trim()) fail('MALFORMED_REQUEST', 'weekly note text must not be empty');
      return { id: String(idx + 1), text: n };
    }
    if (!n || typeof n !== 'object' || Array.isArray(n)) {
      fail('MALFORMED_REQUEST', 'each weekly note must be an object or string');
    }
    const o = n as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    // Keep known local fields, derive a stable id and text when absent.
    const allowed = ['id', 'week', 'weekStart', 'weekEnd', 'date', 'title', 'content', 'body', 'text', 'summary', 'author', 'tags', 'createdAt', 'updatedAt'];
    for (const k of allowed) {
      if (k in o && o[k] !== undefined) out[k] = o[k];
    }
    if (out.id === undefined) out.id = String(idx + 1);
    const textVal = out.text ?? out.body ?? out.content ?? out.summary ?? out.title;
    if (textVal === undefined && Object.keys(out).length <= 1) {
      // Preserve any other caller fields as the note body rather than dropping data.
      for (const k of Object.keys(o)) {
        if (!(k in out)) out[k] = o[k];
      }
    }
    return out;
  });
  const weeklyNotesResult: Record<string, unknown> = {
    loaded: true,
    count: notes.length,
    notes,
  };
  for (const k of ['weekStart', 'weekEnd', 'week', 'requestedWeek', 'startDate', 'endDate']) {
    if (k in reqObj && reqObj[k] !== undefined) weeklyNotesResult[k] = reqObj[k];
  }
  if (typeof reqObj.mock === 'boolean') weeklyNotesResult.mock = reqObj.mock;
  else if (typeof (input as Record<string, unknown>).mock === 'boolean') weeklyNotesResult.mock = (input as Record<string, unknown>).mock;
  return { weeklyNotesResult };
}
