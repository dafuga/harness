export async function executePreflightInventoryAndGit(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowed: Record<string, boolean> = { 'INVALID_REQUEST': true, 'PAID_CALL_REFUSED_IN_MOCK': true, 'PREFLIGHT_FAILED': true, 'BUDGET_CAP_HIT': true, 'SELF_CHECK_NOT_CLEAN': true, 'PUBLISH_FAILED': true };
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function isRecord(item: unknown): item is Record<string, unknown> {
    return typeof item === 'object' && item !== null && !Array.isArray(item);
  }
  function firstRecord(source: Record<string, unknown>, keys: string[]): Record<string, unknown> | null {
    for (const key of keys) {
      const item = source[key];
      if (isRecord(item)) return item;
    }
    return null;
  }
  function pickStr(source: Record<string, unknown> | null, keys: string[]): string | null {
    if (!source) return null;
    for (const key of keys) {
      const item = source[key];
      if (typeof item === 'string' && item.trim().length > 0) return item.trim();
    }
    return null;
  }
  function hasNoPublish(sources: unknown[]): boolean {
    for (const source of sources) {
      if (Array.isArray(source)) {
        for (const item of source) {
          if (item === '--no-publish' || item === 'no-publish') return true;
        }
        continue;
      }
      if (typeof source === 'string') {
        if (source.includes('--no-publish') || source === 'no-publish') return true;
        continue;
      }
      if (!isRecord(source)) continue;
      if (source['no-publish'] === true || source['noPublish'] === true || source['--no-publish'] === true || source['skip-publish'] === true || source['skipPublish'] === true) return true;
      if (source['publish'] === false || source['should-publish'] === false || source['publishEnabled'] === false) return true;
      const listKeys = ['args', 'argv', 'cli', 'flags', 'arguments', 'options', 'command', 'mode', 'lane'];
      for (const key of listKeys) {
        const item = source[key];
        if (Array.isArray(item)) {
          for (const entry of item) {
            if (entry === '--no-publish' || entry === 'no-publish') return true;
          }
        } else if (typeof item === 'string' && (item.includes('--no-publish') || item === 'no-publish')) return true;
      }
    }
    return false;
  }
  if (!isRecord(input)) fail('INVALID_REQUEST', 'input must be an object');
  const top: Record<string, unknown> = input;
  let validated: Record<string, unknown> | null = firstRecord(top, ['validated-request', 'validatedRequest', 'validated_request']);
  if (!validated && (typeof top['page-name'] === 'string' || typeof top['pageName'] === 'string')) validated = top;
  const existing: Record<string, unknown> | null = firstRecord(top, ['existing-design-decision', 'existingDesignDecision', 'existing_design_decision', 'existing-decision', 'design-decision']);
  if (!validated) fail('INVALID_REQUEST', 'validated-request is missing');
  if (!existing) fail('INVALID_REQUEST', 'existing-design-decision is missing');
  const pageName = pickStr(validated, ['page-name', 'pageName', 'page_name', 'page']);
  const canvasName = pickStr(validated, ['canvas-name', 'canvasName', 'canvas_name', 'canvas']);
  if (!pageName) fail('INVALID_REQUEST', 'page-name is missing');
  if (!canvasName) fail('INVALID_REQUEST', 'canvas-name is missing');
  const namePattern = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
  if (!namePattern.test(pageName) || !namePattern.test(canvasName)) fail('INVALID_REQUEST', 'page-name and canvas-name must be simple names');
  let budgetUsd: number | null = null;
  let budgetRaw: unknown = validated['budget-usd'];
  if (budgetRaw === undefined) budgetRaw = validated['budgetUsd'];
  if (budgetRaw === undefined) budgetRaw = validated['budget'];
  if (budgetRaw !== undefined) {
    if (typeof budgetRaw !== 'number' || !Number.isFinite(budgetRaw)) fail('INVALID_REQUEST', 'budget-usd must be a number');
    if ((budgetRaw as number) <= 0) fail('BUDGET_CAP_HIT', 'budget-usd must be greater than zero');
    budgetUsd = budgetRaw as number;
  }
  const mockFlag = validated['mock'] === true || top['mock'] === true || existing['mock'] === true;
  const noPublish = hasNoPublish([top, validated, existing]);
  let stagedState: unknown = null;
  let stagedCount: number | null = null;
  let publishReady = false;
  let originReady: boolean | null = null;
  let headPushed: boolean | null = null;
  if (!noPublish) {
    if (!deps || typeof deps.git !== 'function') fail('PUBLISH_FAILED', 'git adapter is missing');
    let reply: Record<string, unknown> = {};
    try {
      reply = await deps.git('read', {});
    } catch (e) {
      const rawCode = e !== null && typeof e === 'object' ? (e as { code?: unknown }).code : undefined;
      if (typeof rawCode === 'string' && allowed[rawCode] === true) throw e;
      fail('PUBLISH_FAILED', 'git read failed');
    }
    if (!isRecord(reply)) fail('PUBLISH_FAILED', 'git read reply must be an object');
    stagedState = reply['staged'] !== undefined ? reply['staged'] : null;
    if (reply['origin'] === false || reply['remote'] === false || reply['has-origin'] === false) fail('PUBLISH_FAILED', 'origin remote is missing');
    if (reply['pushed'] === false || reply['head-pushed'] === false || reply['headPushed'] === false) fail('PUBLISH_FAILED', 'HEAD is not pushed');
    if (stagedState === false) fail('PUBLISH_FAILED', 'git publish state is not ready');
    if (Array.isArray(stagedState)) {
      stagedCount = stagedState.length;
      if (stagedState.length > 0) fail('PUBLISH_FAILED', 'staged changes remain before publish');
    } else if (typeof stagedState === 'number') {
      stagedCount = stagedState;
      if (stagedState > 0) fail('PUBLISH_FAILED', 'staged changes remain before publish');
    } else if (isRecord(stagedState)) {
      if (stagedState['pushed'] === false || stagedState['origin'] === false || stagedState['head-pushed'] === false || stagedState['headPushed'] === false || stagedState['ready'] === false) fail('PUBLISH_FAILED', 'git publish state is not ready');
      if (Array.isArray(stagedState['files'])) stagedCount = (stagedState['files'] as unknown[]).length;
      else if (typeof stagedState['count'] === 'number') stagedCount = stagedState['count'] as number;
      else if (Array.isArray(stagedState['staged'])) stagedCount = (stagedState['staged'] as unknown[]).length;
    }
    publishReady = true;
    originReady = true;
    headPushed = true;
    if (isRecord(stagedState)) {
      if (typeof stagedState['origin'] === 'boolean') originReady = stagedState['origin'] as boolean;
      if (typeof stagedState['pushed'] === 'boolean') headPushed = stagedState['pushed'] as boolean;
      if (typeof stagedState['head-pushed'] === 'boolean') headPushed = stagedState['head-pushed'] as boolean;
      if (typeof stagedState['headPushed'] === 'boolean') headPushed = stagedState['headPushed'] as boolean;
    }
    if (typeof reply['origin'] === 'boolean') originReady = reply['origin'] as boolean;
    if (typeof reply['pushed'] === 'boolean') headPushed = reply['pushed'] as boolean;
    if (!publishReady || originReady !== true || headPushed !== true) fail('PUBLISH_FAILED', 'git publish readiness check failed');
  }
  const exPage = pickStr(existing, ['page-name', 'pageName', 'page_name', 'page']);
  const exCanvas = pickStr(existing, ['canvas-name', 'canvasName', 'canvas_name', 'canvas']);
  if (exPage && exPage !== pageName) fail('PREFLIGHT_FAILED', 'page-name pairing mismatch');
  if (exCanvas && exCanvas !== canvasName) fail('PREFLIGHT_FAILED', 'canvas-name pairing mismatch');
  let checkedCount = 1;
  const listSources: Record<string, unknown>[] = [];
  for (const cand of [validated, existing, top]) {
    if (listSources.indexOf(cand) === -1) listSources.push(cand);
  }
  const listKeys = ['inventory', 'page-inventory', 'pages', 'artboards', 'artboard-names', 'page-names', 'items', 'manifest', 'existing-pages'];
  for (const source of listSources) {
    for (const key of listKeys) {
      const list = source[key];
      if (!Array.isArray(list)) continue;
      const localSeen: Record<string, boolean> = {};
      for (const entry of list) {
        checkedCount += 1;
        let entryKey: string | null = null;
        if (typeof entry === 'string') {
          entryKey = entry.trim();
          if (!entryKey) fail('PREFLIGHT_FAILED', 'inventory entry is empty');
        } else if (isRecord(entry)) {
          const entryPage = pickStr(entry, ['page-name', 'pageName', 'page_name', 'page']);
          const entryCanvas = pickStr(entry, ['canvas-name', 'canvasName', 'canvas_name', 'canvas']);
          const entryName = pickStr(entry, ['name', 'id', 'artboard-name', 'tracker-item']);
          if ((entryPage && !entryCanvas) || (!entryPage && entryCanvas)) fail('PREFLIGHT_FAILED', 'inventory entry pairing is incomplete');
          entryKey = entryPage && entryCanvas ? entryPage + '::' + entryCanvas : entryName;
          if (!entryKey) fail('PREFLIGHT_FAILED', 'inventory entry is missing a name');
        } else {
          fail('PREFLIGHT_FAILED', 'inventory entry is invalid');
        }
        if (entryKey && localSeen[entryKey] === true) fail('PREFLIGHT_FAILED', 'duplicate inventory name found');
        if (entryKey) localSeen[entryKey] = true;
      }
    }
  }
  const existingDecision = pickStr(existing, ['decision', 'outcome', 'action']);
  const keepExisting = existing['keepExisting'] === true || existing['keep-existing'] === true || existing['keepManifest'] === true || existing['keep-manifest'] === true;
  const trackerItem = pickStr(existing, ['tracker-item', 'trackerItem']) || pageName + '-' + canvasName;
  const gitInfo: Record<string, unknown> = noPublish ? { 'publish-skipped': true, 'publish-ready': false, 'origin-ready': null, 'head-pushed': null, 'staged': null, 'staged-count': null, 'remote': null } : { 'publish-skipped': false, 'publish-ready': publishReady, 'origin-ready': originReady, 'head-pushed': headPushed, 'staged': stagedState, 'staged-count': stagedCount, 'remote': 'origin' };
  const result: Record<string, unknown> = { 'page-name': pageName, 'canvas-name': canvasName, 'tracker-item': trackerItem, 'inventory-checked': true, 'duplicate-check': 'passed', 'pairing-check': 'passed', 'checked-count': checkedCount, 'inventory-count': checkedCount, 'budget-usd': budgetUsd, 'mock': mockFlag, 'no-publish': noPublish, 'publish-ready': publishReady, 'git': gitInfo, 'existing-decision': existingDecision, 'keep-existing': keepExisting, 'preflight-passed': true, 'status': 'passed', 'ready': true, 'reason': noPublish ? 'no-publish' : 'publish-ready' };
  return { 'preflight-result': result };
}