const BUDGET_CAP = 100;
const NAME_RE = /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;

function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
}

function parseBudget(v: unknown): number {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim() !== '') n = Number(v);
  else n = NaN;
  if (!Number.isFinite(n) || n < 0 || n > BUDGET_CAP) {
    throw fail('E_BUDGET_CAP', 'budget must be a number between 0 and ' + BUDGET_CAP);
  }
  return n;
}

function isTrue(v: unknown): boolean {
  return v === true || v === 'true' || v === 1 || v === '1';
}

function briefLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!NAME_RE.test(name)) {
    throw fail('E_NAME_INVALID', 'factory name must be lowercase letters, digits and dashes (3-40 chars)');
  }

  if (isBlank(input.trackerItem)) {
    throw fail('E_NO_TRACKER_ITEM', 'a tracker item is required');
  }
  const trackerItem = String(input.trackerItem).trim();

  const budget = parseBudget(input.budget);
  const mock = isTrue(input.mock);
  if (mock && budget > 0) {
    throw fail('E_PAID_CALL_IN_MOCK', 'mock mode refuses paid calls (budget must be 0)');
  }

  if (isBlank(input.goal) && isBlank(input.spec) && isBlank(input.from)) {
    throw fail('E_BRIEF_SIZE', 'a brief is required via goal, spec or from');
  }

  // Verify the tracker item exists.
  const itemReply = await deps.tracker('read-item', { item: trackerItem });
  const itemObj = (itemReply && typeof itemReply.item === 'object' && itemReply.item !== null
    ? (itemReply.item as Record<string, unknown>)
    : (itemReply as Record<string, unknown>)) || {};
  if (!itemObj || Object.keys(itemObj).length === 0) {
    throw fail('E_NO_TRACKER_ITEM', 'tracker item not found: ' + trackerItem);
  }

  let text = '';
  let source = '';
  if (!isBlank(input.goal)) {
    text = String(input.goal);
    source = 'goal';
  } else if (!isBlank(input.spec)) {
    const r = await deps.fs('read-brief', { path: String(input.spec).trim() });
    text = typeof r?.content === 'string' ? r.content : typeof r?.text === 'string' ? r.text : '';
    source = 'spec';
  } else {
    const from = String(input.from).trim();
    if (from === trackerItem) {
      text = typeof itemObj.body === 'string' ? itemObj.body : typeof itemObj.description === 'string' ? itemObj.description : '';
    } else {
      const r = await deps.tracker('read-item', { item: from });
      const o = (r && typeof r.item === 'object' && r.item !== null ? (r.item as Record<string, unknown>) : r) || {};
      text = typeof o.body === 'string' ? o.body : typeof o.description === 'string' ? o.description : '';
    }
    source = 'from';
  }

  const lines = briefLines(text);
  if (lines.length < 5 || lines.length > 15) {
    throw fail('E_BRIEF_SIZE', 'brief must be 5-15 lines, got ' + lines.length);
  }

  return {
    'checked-brief': {
      name,
      brief: lines.join('\n'),
      lines: lines.length,
      source,
      trackerItem,
      budget,
      mock,
    },
  };
}
