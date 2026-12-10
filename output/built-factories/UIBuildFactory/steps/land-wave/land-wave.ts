const BRANCH = 'build/integration-4dec';
const ALLOWED = new Set(['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED']);
type Part = { id: string; path?: string; paths: string[] };
type Outcome = { kind: 'passed' | 'failed' | 'unknown'; code?: string };
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}
function firstText(rec: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const t = text(rec[k]);
    if (t) return t;
  }
  return undefined;
}
function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (!seen.has(it)) {
      seen.add(it);
      out.push(it);
    }
  }
  return out;
}
function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === 'string') return v.trim().length === 0;
  if (Array.isArray(v)) return v.length === 0;
  if (isRecord(v)) return Object.keys(v).length === 0;
  return false;
}
function baseId(p: string): string {
  const segments = p.split('/').filter(function (x) { return x.length > 0; });
  const last = segments.length > 0 ? segments[segments.length - 1] : p;
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(0, dot) : last;
}
function assessString(s: string, defaultCode: string): Outcome {
  const low = s.trim().toLowerCase();
  if (low.includes('budget') && (low.includes('exhaust') || low.includes('exceeded') || low.includes('no budget'))) return { kind: 'failed', code: 'BUDGET_EXHAUSTED' };
  if (low.includes('live') && low.includes('receipt')) return { kind: 'failed', code: 'LIVE_RECEIPT_EXISTS' };
  if (low.includes('receipt') && low.includes('exists')) return { kind: 'failed', code: 'LIVE_RECEIPT_EXISTS' };
  if (low.includes('stale')) return { kind: 'failed', code: 'PLAN_STALE' };
  if (low.includes('not-found') || low.includes('not found') || low.includes('item_not_found') || low.includes('item-not-found')) return { kind: 'failed', code: 'ITEM_NOT_FOUND' };
  if (low.includes('not approved') || low.includes('not-approved') || low.includes('unapproved') || low.includes('reject') || low.includes('denied') || low.includes('declined')) return { kind: 'failed', code: 'PLAN_NOT_APPROVED' };
  if (low.includes('pending') || low.includes('in-progress') || low.includes('in progress') || low === 'queued' || low === 'running' || low === 'draft') return { kind: 'failed', code: 'PLAN_NOT_APPROVED' };
  if (low.includes('fail') || low.includes('page-test-failed') || low.includes('page_test_failed')) return { kind: 'failed', code: defaultCode };
  if (low === 'error' || low === 'invalid') return { kind: 'failed', code: defaultCode };
  if (low === 'passed' || low === 'pass' || low === 'approved' || low === 'approve' || low === 'success' || low === 'succeeded' || low === 'ok' || low === 'true' || low === 'accepted' || low === 'existing' || low === 'landed') return { kind: 'passed' };
  if (low.includes('passed') || low.includes('approved') || low.includes('success')) return { kind: 'passed' };
  return { kind: 'unknown' };
}
function assessValue(v: unknown, defaultCode: string, depth: number): Outcome {
  if (depth > 4) return { kind: 'unknown' };
  if (typeof v === 'boolean') return v ? { kind: 'passed' } : { kind: 'failed', code: defaultCode };
  if (typeof v === 'string') return assessString(v, defaultCode);
  if (Array.isArray(v)) {
    let sawPassed = false;
    for (const entry of v) {
      const r = assessValue(entry, defaultCode, depth + 1);
      if (r.kind === 'failed') return r;
      if (r.kind === 'passed') sawPassed = true;
    }
    return sawPassed ? { kind: 'passed' } : { kind: 'unknown' };
  }
  if (isRecord(v)) {
    if (v['budgetExhausted'] === true || v['budget_exhausted'] === true) return { kind: 'failed', code: 'BUDGET_EXHAUSTED' };
    if (v['liveReceiptExists'] === true || v['live_receipt_exists'] === true) return { kind: 'failed', code: 'LIVE_RECEIPT_EXISTS' };
    let sawPassedBool = false;
    const boolKeys = ['passed', 'pass', 'approved', 'ok', 'success'];
    for (const k of boolKeys) {
      const bv = v[k];
      if (typeof bv === 'boolean') {
        if (bv === false) return { kind: 'failed', code: defaultCode };
        sawPassedBool = true;
      }
    }
    const stringKeys = ['status', 'verdict', 'result', 'outcome', 'state', 'decision', 'layoutStatus', 'layoutVerdict', 'testStatus', 'pageTest'];
    for (const k of stringKeys) {
      const t = text(v[k]);
      if (t) {
        const r = assessString(t, defaultCode);
        if (r.kind !== 'unknown') return r;
      }
    }
    if (sawPassedBool) return { kind: 'passed' };
    let sawPassed = false;
    for (const val of Object.values(v)) {
      const r = assessValue(val, defaultCode, depth + 1);
      if (r.kind === 'failed') return r;
      if (r.kind === 'passed') sawPassed = true;
    }
    return sawPassed ? { kind: 'passed' } : { kind: 'unknown' };
  }
  return { kind: 'unknown' };
}
function normalizePart(raw: unknown): Part | null {
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return null;
    const looksPath = t.includes('/') || t.includes('.');
    return { id: looksPath ? baseId(t) : t, path: looksPath ? t : undefined, paths: looksPath ? [t] : [] };
  }
  if (!isRecord(raw)) return null;
  let paths: string[] = [];
  const rawPaths = raw['paths'] ?? raw['files'] ?? raw['filePaths'] ?? raw['file_paths'];
  if (Array.isArray(rawPaths)) {
    for (const x of rawPaths) {
      const t = text(x);
      if (t) paths.push(t);
    }
  } else {
    const pt = text(rawPaths);
    if (pt) paths = [pt];
  }
  const singlePath = firstText(raw, ['path', 'file', 'filepath', 'filePath', 'file_path', 'location', 'src']);
  if (singlePath && !paths.includes(singlePath)) paths = [singlePath, ...paths];
  let id = firstText(raw, ['id', 'partId', 'part-id', 'part_id', 'name', 'component', 'componentId', 'item', 'itemId', 'key']);
  if (!id && paths.length > 0) id = baseId(paths[0]);
  if (!id) return null;
  return { id: id, path: singlePath ?? paths[0], paths: paths };
}
function entryRef(e: unknown): string | undefined {
  if (!isRecord(e)) return undefined;
  return firstText(e, ['id', 'partId', 'part-id', 'itemId', 'item', 'name', 'component', 'componentId']);
}
function applyTestVerdict(raw: unknown, parts: Part[]): Part[] {
  if (Array.isArray(raw)) {
    const byId = new Map<string, unknown>();
    for (const e of raw) {
      const refId = entryRef(e);
      if (refId) byId.set(refId, e);
    }
    const matched = parts.some(function (p) { return byId.has(p.id); });
    if (matched) {
      const kept: Part[] = [];
      let firstFailCode = 'PAGE_TEST_FAILED';
      let sawFail = false;
      for (const p of parts) {
        const e = byId.get(p.id);
        if (e === undefined) { kept.push(p); continue; }
        const r = assessValue(e, 'PAGE_TEST_FAILED', 0);
        if (r.kind === 'failed') { if (!sawFail) { sawFail = true; firstFailCode = r.code ?? 'PAGE_TEST_FAILED'; } continue; }
        kept.push(p);
      }
      if (kept.length === 0) fail(firstFailCode, 'No tested part passed its test verdict');
      return kept;
    }
    const r = assessValue(raw, 'PAGE_TEST_FAILED', 0);
    if (r.kind === 'failed') fail(r.code ?? 'PAGE_TEST_FAILED', 'Test verdict did not pass');
    return parts;
  }
  if (isRecord(raw)) {
    const overallKeys = ['status', 'verdict', 'result', 'outcome', 'state', 'decision', 'passed', 'pass', 'approved', 'ok', 'success'];
    const hasOverall = overallKeys.some(function (k) { return k in raw; });
    if (!hasOverall) {
      const matched = parts.some(function (p) { return p.id in raw; });
      if (matched) {
        const kept2: Part[] = [];
        let firstFailCode2 = 'PAGE_TEST_FAILED';
        let sawFail2 = false;
        for (const p of parts) {
          if (!(p.id in raw)) { kept2.push(p); continue; }
          const r = assessValue(raw[p.id], 'PAGE_TEST_FAILED', 0);
          if (r.kind === 'failed') { if (!sawFail2) { sawFail2 = true; firstFailCode2 = r.code ?? 'PAGE_TEST_FAILED'; } continue; }
          kept2.push(p);
        }
        if (kept2.length === 0) fail(firstFailCode2, 'No tested part passed its test verdict');
        return kept2;
      }
    }
    const r2 = assessValue(raw, 'PAGE_TEST_FAILED', 0);
    if (r2.kind === 'failed') fail(r2.code ?? 'PAGE_TEST_FAILED', 'Test verdict did not pass');
    return parts;
  }
  const r3 = assessValue(raw, 'PAGE_TEST_FAILED', 0);
  if (r3.kind === 'failed') fail(r3.code ?? 'PAGE_TEST_FAILED', 'Test verdict did not pass');
  return parts;
}
function assertLayout(raw: unknown): void {
  if (Array.isArray(raw)) {
    for (const e of raw) {
      const r = assessValue(e, 'PLAN_NOT_APPROVED', 0);
      if (r.kind === 'failed') fail(r.code ?? 'PLAN_NOT_APPROVED', 'Existing layout verdict did not approve the wave');
    }
    return;
  }
  const r = assessValue(raw, 'PLAN_NOT_APPROVED', 0);
  if (r.kind === 'failed') fail(r.code ?? 'PLAN_NOT_APPROVED', 'Existing layout verdict did not approve the wave');
}
function throwDepError(e: unknown): never {
  if (e instanceof Error) {
    const code = (e as Error & { code?: unknown }).code;
    if (typeof code === 'string' && ALLOWED.has(code)) fail(code, e.message || code);
    fail('INVALID_BUILD_REQUEST', e.message || 'Outside action failed');
  }
  fail('INVALID_BUILD_REQUEST', 'Outside action failed');
}
export async function executeLandWave(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_BUILD_REQUEST', 'Input must be an object with tested-part, test-verdict and existing-layout-verdicts');
  const testedRaw = input['tested-part'] ?? input['testedPart'] ?? input['tested_part'] ?? input['tested-parts'];
  const verdictRaw = input['test-verdict'] ?? input['testVerdict'] ?? input['test_verdict'];
  const layoutRaw = input['existing-layout-verdicts'] ?? input['existingLayoutVerdicts'] ?? input['existing-layout-verdict'] ?? input['existing_layout_verdicts'];
  if (isEmpty(testedRaw)) fail('INVALID_BUILD_REQUEST', 'tested-part is missing');
  if (isEmpty(verdictRaw)) fail('INVALID_BUILD_REQUEST', 'test-verdict is missing');
  if (isEmpty(layoutRaw)) fail('INVALID_BUILD_REQUEST', 'existing-layout-verdicts is missing');
  if (!deps || typeof deps.git !== 'function' || typeof deps.registry !== 'function' || typeof deps.tracker !== 'function') fail('INVALID_BUILD_REQUEST', 'git, registry and tracker deps are missing');
  const rawParts = Array.isArray(testedRaw) ? testedRaw : [testedRaw];
  const parts: Part[] = [];
  for (const rp of rawParts) {
    const np = normalizePart(rp);
    if (np) parts.push(np);
  }
  if (parts.length === 0) fail('INVALID_BUILD_REQUEST', 'tested-part has no identifiable part');
  const passedParts = applyTestVerdict(verdictRaw, parts);
  if (passedParts.length === 0) fail('PAGE_TEST_FAILED', 'No tested part passed');
  assertLayout(layoutRaw);
  const ids = passedParts.map(function (p) { return p.id; });
  let paths: string[] = [];
  for (const p of passedParts) {
    if (p.paths.length > 0) paths.push(...p.paths);
    else if (p.path) paths.push(p.path);
    else paths.push(p.id);
  }
  paths = dedupe(paths);
  if (paths.length === 0) fail('ITEM_NOT_FOUND', 'No paths found for tested parts');
  const message = 'Land wave on ' + BRANCH + ': ' + ids.join(', ');
  let commitReply: Record<string, unknown> = {};
  try {
    commitReply = await deps.git('commit', { paths: paths, message: message });
  } catch (e) {
    throwDepError(e);
  }
  const commitRaw = commitReply['commit'];
  const commit = typeof commitRaw === 'string' && commitRaw.trim().length > 0 ? commitRaw.trim() : (typeof commitRaw === 'number' ? String(commitRaw) : undefined);
  if (!commit) fail('INVALID_BUILD_REQUEST', 'git commit did not return a commit');
  let gitPushReply: Record<string, unknown> = {};
  try {
    gitPushReply = await deps.git('push', { ref: BRANCH });
  } catch (e) {
    throwDepError(e);
  }
  if (gitPushReply['ok'] === false) fail('INVALID_BUILD_REQUEST', 'git push failed');
  const gitRef = text(gitPushReply['ref']) ?? BRANCH;
  let registryReply: Record<string, unknown> = {};
  try {
    registryReply = await deps.registry('push', { ref: BRANCH });
  } catch (e) {
    throwDepError(e);
  }
  if (registryReply['ok'] === false) fail('INVALID_BUILD_REQUEST', 'registry push failed');
  const registryRef = text(registryReply['ref']) ?? BRANCH;
  const trackerItem = ids[0] ?? BRANCH;
  const trackerBody = 'Wave landed on ' + BRANCH + ' in commit ' + commit + ': ' + ids.join(', ') + ' flipped to EXISTING in the component registry (' + registryRef + '). Paths: ' + paths.join(', ') + '.';
  let trackerReply: Record<string, unknown> = {};
  try {
    trackerReply = await deps.tracker('note', { item: trackerItem, body: trackerBody });
  } catch (e) {
    throwDepError(e);
  }
  if (trackerReply['ok'] === false) fail('INVALID_BUILD_REQUEST', 'tracker note failed');
  const trackerItemReply = text(trackerReply['item']) ?? trackerItem;
  const landedParts = passedParts.map(function (p) { return { id: p.id, path: p.path ?? p.paths[0] ?? p.id, status: 'LANDED', registryStatus: 'EXISTING' }; });
  const registryParts = passedParts.map(function (p) { return { id: p.id, path: p.path ?? p.paths[0] ?? p.id, status: 'EXISTING' }; });
  const landedWave = {
    branch: BRANCH,
    ref: gitRef,
    commit: commit,
    status: 'LANDED',
    pushed: gitPushReply['ok'] !== false,
    trackerItem: trackerItemReply,
    parts: landedParts,
    items: ids,
    paths: paths
  };
  const updatedRegistry = {
    branch: BRANCH,
    ref: registryRef,
    status: 'EXISTING',
    ok: registryReply['ok'] !== false,
    commit: commit,
    parts: registryParts,
    items: ids
  };
  return { 'landed-wave': landedWave, 'updated-registry': updatedRegistry };
}