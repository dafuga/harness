function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasFailure(value: unknown, failure: string, key = ''): boolean {
  if (Array.isArray(value)) return value.some(item => hasFailure(item, failure, key));
  if (isRecord(value)) {
    return Object.entries(value).some(([name, item]) => hasFailure(item, failure, name));
  }
  if (failure === 'PUBLISH_FAILED') return String(value).toUpperCase() === failure;
  if (typeof value === 'string' && /budget[-_]cap/i.test(value)) return true;
  return /budget/i.test(key) && /^(hit|exceeded|cap-hit|true)$/i.test(String(value));
}

function checkFailed(result: unknown): boolean {
  return result === false || (typeof result === 'string' && !/^(clean|passed|pass|ok|success)$/i.test(result));
}

function validateRun(run: Record<string, unknown>, boards: Record<string, unknown>[], html: string) {
  const records = [run, ...boards];
  if (hasFailure(records, 'BUDGET_CAP_HIT')) fail('BUDGET_CAP_HIT', 'Budget cap hit');
  if (records.some(row => checkFailed(row['self-check-status']) || checkFailed(row.selfCheckStatus))) {
    fail('SELF_CHECK_NOT_CLEAN', 'Self check is not clean');
  }
  if (run['persisted-before-external-side-effects'] === false || !/<html\b/i.test(html) ||
      boards.some(board => checkFailed(board['shell-pixel-check']) || checkFailed(board['reference-check']))) {
    fail('PREFLIGHT_FAILED', 'Preflight failed');
  }
  if (records.some(row => /^(failed|failure|error|publish[-_]failed)$/i.test(String(row.status))) ||
      String(run['publish-status']).toLowerCase() === 'failed' || hasFailure(records, 'PUBLISH_FAILED')) {
    fail('PUBLISH_FAILED', 'Publish failed');
  }
}

// Only run.json and HTML emitted by save-run-json belong to the commit. Older runs
// have no file list, and their titles do not prove that a PNG was ever written.
function savedPaths(run: Record<string, unknown>, canvas: string): string[] {
  const base = 'design/' + canvas;
  const required = ['run.json', base + '.html'];
  const paths = run['artifact-paths'];
  if (paths === undefined) return required;
  const allowed = new Set([...required, ...['desktop', 'tablet', 'phone'].map(d => base + '-' + d + '.html')]);
  if (!Array.isArray(paths) || !required.every(path => paths.includes(path)) ||
      paths.some(path => !allowed.has(path)) || new Set(paths).size !== paths.length) {
    fail('INVALID_REQUEST', 'Invalid saved canvas paths');
  }
  return paths;
}

function readDesign(input: Record<string, unknown>) {
  if (!isRecord(input)) fail('INVALID_REQUEST', 'Missing inputs');
  const run = input['run-json'];
  const html = input['revised-html'];
  const revised = input['revised-artboards'];
  if (!isRecord(run) || typeof html !== 'string' || !html.trim()) fail('INVALID_REQUEST', 'Missing run or HTML');
  const boards = Array.isArray(revised) && revised.length ? revised : run['effective-artboards'] ?? run['rendered-artboards'];
  if (!Array.isArray(boards) || !boards.length || !boards.every(isRecord)) fail('INVALID_REQUEST', 'Missing artboards');
  const titles = Array.isArray(run.titles) ? run.titles : [];
  const title = String(boards[0].title || titles[0] || boards[0].device || 'design');
  const name = String(run['canvas-name'] || title);
  const canvas = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'design';
  const summary = typeof run.summary === 'string' ? run.summary : '';
  return { run, html, boards, title, canvas, summary };
}

function boardDetails(board: Record<string, unknown>) {
  const size = board.width && board.height ? String(board.width) + 'x' + board.height : '';
  const checksum = board.checksum ? 'checksum ' + board.checksum : '';
  return [board.title || board.device, size, checksum].filter(Boolean).join(' ');
}

function failureCode(error: unknown): string {
  const code = isRecord(error) ? error.code : undefined;
  const known = ['PAID_CALL_REFUSED_IN_MOCK', 'BUDGET_CAP_HIT', 'PREFLIGHT_FAILED', 'SELF_CHECK_NOT_CLEAN', 'INVALID_REQUEST'];
  return typeof code === 'string' && known.includes(code) ? code : 'PUBLISH_FAILED';
}

export async function executePublishDesign(
  input: Record<string, unknown>,
  deps: {
    git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const { run, html, boards, title, canvas, summary } = readDesign(input);
  const request = isRecord(input['validated-request']) ? input['validated-request'] : {};
  const local = [input, request].some(row => row['no-publish'] === true || row.noPublish === true);
  let attaching = false;
  try {
    validateRun(run, boards, html);
    const paths = savedPaths(run, canvas);
    if (local) return { 'published-design': 'local:' + canvas, 'published-commit': 'no-publish' };
    const message = 'Publish design ' + canvas + ': ' + title;
    const result = await deps.git('commit', { paths, message });
    const commit = result.commit;
    if (result.ok === false || typeof commit !== 'string' || !commit.trim()) fail('PUBLISH_FAILED', 'Commit missing');
    const ref = 'design/' + canvas + '-' + commit;
    const pushed = await deps.git('push', { ref, remote: 'origin' });
    if (pushed?.ok !== true) fail('PUBLISH_FAILED', 'Push failed');
    const target = input['tracker-item'] || request['tracker-item'];
    const item = typeof target === 'string' && target.trim() ? target.trim() : 'publish-' + canvas + '-' + commit;
    const body = 'Attached design: ' + ref + '. Published design ' + ref + ' at commit ' + commit +
      ' to origin. Canvas: ' + canvas + '. Title: ' + title + '. Summary: ' + summary +
      '. Artboards: ' + boards.map(boardDetails).join('; ') + '. Paths: ' + paths.join(', ') +
      '. Flagged for human review: please review the published design ' + ref + '. Human review requested.';
    attaching = true;
    const attached = await deps.tracker('write', { item, body });
    if (attached?.ok !== true) fail('PUBLISH_FAILED', 'Tracker failed');
    return { 'published-design': ref, 'published-commit': commit };
  } catch (error) {
    const code = failureCode(error);
    if (code === 'PAID_CALL_REFUSED_IN_MOCK') throw error;
    if (!local && !attaching) {
      const budget = code === 'BUDGET_CAP_HIT';
      const item = 'publish-' + canvas + (budget ? '-budget-cap' : '-failed');
      const body = (budget ? 'Budget cap hit. Choose whether to continue, reduce scope or stop.' : 'Publish failure.') +
        ' Canvas: ' + canvas + '. Title: ' + title + '. Summary: ' + summary + '. Error: ' + code;
      await deps.tracker('write', { item, body }).catch(() => undefined);
    }
    fail(code, error instanceof Error ? error.message : 'Publish failed');
  }
}
