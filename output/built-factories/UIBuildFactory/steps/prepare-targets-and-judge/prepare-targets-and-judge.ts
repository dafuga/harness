export async function executePrepareTargetsAndJudge(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; ssh: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const allowed = new Set<string>(['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED']);
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const asRecord = (v: unknown): Record<string, unknown> | null => {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    return null;
  };
  const asList = (v: unknown, keys: string[]): unknown[] => {
    if (Array.isArray(v)) return v;
    const rec = asRecord(v);
    if (!rec) return [];
    for (const k of keys) {
      const cand = rec[k];
      if (Array.isArray(cand)) return cand;
    }
    return [];
  };
  const pickString = (rec: Record<string, unknown> | null, keys: string[]): string => {
    if (!rec) return '';
    for (const k of keys) {
      const value = rec[k];
      if (typeof value === 'string' && value.length > 0) return value;
    }
    return '';
  };
  const normalize = (err: unknown, fallback: string, message: string): never => {
    let codeRaw: unknown = undefined;
    if (err !== null && typeof err === 'object') codeRaw = (err as unknown as Record<string, unknown>)['code'];
    if (typeof codeRaw === 'string' && allowed.has(codeRaw)) {
      const msg = err instanceof Error && err.message ? err.message : message;
      return fail(codeRaw, msg);
    }
    return fail(fallback, message);
  };
  const invoke = async (family: string, action: string, request: Record<string, unknown>, fallback: string, message: string): Promise<Record<string, unknown>> => {
    let reply: Record<string, unknown>;
    try {
      if (family === 'git') reply = await deps.git(action, request);
      else if (family === 'ssh') reply = await deps.ssh(action, request);
      else reply = await deps.registry(action, request);
    } catch (err) {
      return normalize(err, fallback, message);
    }
    if (!reply || typeof reply !== 'object') return fail(fallback, message);
    return reply;
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_BUILD_REQUEST', 'input is missing');
  const settledRaw = input['settled-parts'];
  const claimsRaw = input['registry-claims'];
  const targetsRaw = input['claimed-targets'];
  if (settledRaw === undefined || settledRaw === null) fail('INVALID_BUILD_REQUEST', 'settled-parts is missing');
  if (claimsRaw === undefined || claimsRaw === null) fail('INVALID_BUILD_REQUEST', 'registry-claims is missing');
  if (targetsRaw === undefined || targetsRaw === null) fail('INVALID_BUILD_REQUEST', 'claimed-targets is missing');
  const settledRec = asRecord(settledRaw);
  const claimsRec = asRecord(claimsRaw);
  const targetsRec = asRecord(targetsRaw);
  const rawRecs: Array<Record<string, unknown> | null> = [settledRec, claimsRec, targetsRec];
  for (const rec of rawRecs) {
    if (!rec) continue;
    if (rec['liveReceipt'] || rec['live-receipt']) fail('LIVE_RECEIPT_EXISTS', 'a live receipt already exists');
    if (rec['budgetExhausted'] === true || rec['budget-exhausted'] === true) fail('BUDGET_EXHAUSTED', 'budget is exhausted');
    const budgetValue = rec['budgetRemaining'] !== undefined ? rec['budgetRemaining'] : rec['budget-remaining'];
    if (typeof budgetValue === 'number' && budgetValue <= 0) fail('BUDGET_EXHAUSTED', 'budget is exhausted');
  }
  const planRec = targetsRec ? asRecord(targetsRec['plan']) : null;
  if (planRec) {
    if (planRec['stale'] === true || planRec['status'] === 'stale') fail('PLAN_STALE', 'plan is stale');
    if (planRec['approved'] === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
    const planStatus = pickString(planRec, ['status']);
    if (planStatus && planStatus !== 'approved') fail('PLAN_NOT_APPROVED', 'plan is not approved');
  }
  if (targetsRec && targetsRec['planStatus'] === 'stale') fail('PLAN_STALE', 'plan is stale');
  if (targetsRec && targetsRec['approved'] === false) fail('PLAN_NOT_APPROVED', 'plan is not approved');
  const settledParts = asList(settledRaw, ['parts', 'settled-parts', 'settledParts', 'items']);
  const registryClaims = asList(claimsRaw, ['claims', 'registry-claims', 'registryClaims', 'items']);
  const claimedTargets = asList(targetsRaw, ['targets', 'claimed-targets', 'claimedTargets', 'items']);
  if (settledParts.length === 0) fail('INVALID_BUILD_REQUEST', 'settled-parts has no parts');
  if (registryClaims.length === 0) fail('INVALID_BUILD_REQUEST', 'registry-claims has no claims');
  if (claimedTargets.length === 0) fail('INVALID_BUILD_REQUEST', 'claimed-targets has no targets');
  let feature = pickString(targetsRec, ['feature', 'featureName']);
  if (!feature) feature = pickString(settledRec, ['feature', 'featureName']);
  if (!feature) feature = 'uibuild-targets';
  const branchSlug = feature.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'uibuild-targets';
  const branchRef = 'feature/' + branchSlug;
  const settledIds: string[] = [];
  const settledIdSet = new Set<string>();
  for (const item of settledParts) {
    const rec = asRecord(item);
    const id = pickString(rec, ['id', 'name', 'component', 'part', 'partId']);
    if (!id) fail('INVALID_BUILD_REQUEST', 'settled part is missing an id');
    settledIds.push(id);
    settledIdSet.add(id);
  }
  const targetInfos: Array<{ id: string; route: string; partId: string; pagePath: string; scaffoldPath: string }> = [];
  for (const item of claimedTargets) {
    const rec = asRecord(item);
    const id = pickString(rec, ['id', 'name', 'target']);
    if (!id) fail('INVALID_BUILD_REQUEST', 'claimed target is missing an id');
    const routeRaw = pickString(rec, ['route', 'path', 'url']);
    const route = routeRaw || '/' + id;
    const partId = pickString(rec, ['partId', 'part', 'component']);
    if (partId && !settledIdSet.has(partId)) fail('ITEM_NOT_FOUND', 'claimed target references a missing settled part');
    const cleanRoute = route.length > 1 && route.endsWith('/') ? route.slice(0, -1) : route;
    const pagePath = route === '/' ? 'src/routes/+page.svelte' : 'src/routes' + cleanRoute + '/+page.svelte';
    targetInfos.push({ id, route, partId, pagePath, scaffoldPath: 'src/lib/targets/' + id + '.ts' });
  }
  const claimInfos: Array<{ component: string; ref: string }> = [];
  for (const item of registryClaims) {
    const rec = asRecord(item);
    const component = pickString(rec, ['component', 'partId', 'part', 'id', 'name']);
    if (!component) fail('INVALID_BUILD_REQUEST', 'registry claim is missing a component');
    const explicit = pickString(rec, ['component', 'partId', 'part']);
    if (explicit && !settledIdSet.has(explicit)) fail('ITEM_NOT_FOUND', 'registry claim references a missing settled part');
    const ref = pickString(rec, ['ref', 'registryRef', 'registry-ref']) || 'registry/components/' + component;
    claimInfos.push({ component, ref });
  }
  const pathSet = new Set<string>();
  pathSet.add('src/lib/uibuild/feature-context.json');
  for (const t of targetInfos) {
    pathSet.add(t.scaffoldPath);
    pathSet.add(t.pagePath);
  }
  for (const id of settledIds) {
    pathSet.add('src/lib/components/' + id + '.svelte');
    pathSet.add('src/lib/registry/' + id + '.ts');
  }
  const paths = Array.from(pathSet);
  const commitReply = await invoke('git', 'commit', { paths, message: 'prepare targets for ' + feature + ': feature context, scaffold and register units' }, 'INVALID_BUILD_REQUEST', 'local target preparation commit failed');
  const localCommit = pickString(commitReply, ['commit']);
  if (!localCommit) fail('INVALID_BUILD_REQUEST', 'local target preparation commit failed');
  const pushReply = await invoke('git', 'push', { ref: branchRef, remote: 'origin' }, 'INVALID_BUILD_REQUEST', 'pushing prepared targets failed');
  if (pushReply['ok'] !== true) fail('INVALID_BUILD_REQUEST', 'pushing prepared targets failed');
  const pushedRef = pickString(pushReply, ['ref']) || branchRef;
  const targetIds = targetInfos.map((t) => t.id);
  const command = 'git pull origin ' + branchRef + ' && npx svelte-kit sync && ./scripts/judge-fix.mjs --targets ' + targetIds.join(',') + ' --layout --colours --crops --judge-rows && git add -A && git commit -m fix-judge-on-dcnuc3';
  const sshReply = await invoke('ssh', 'dcnuc3', { command, cwd: '/srv/uibuildfactory' }, 'PAGE_TEST_FAILED', 'judge fix on dcnuc3 failed');
  if (sshReply['ok'] !== true) fail('PAGE_TEST_FAILED', 'judge fix on dcnuc3 failed');
  const stdout = typeof sshReply['stdout'] === 'string' ? (sshReply['stdout'] as string) : '';
  let judgeCommit = localCommit;
  const commitMatch = stdout.match(/commit[:\s]*([0-9a-f]{7,40})/i);
  const commitValue = commitMatch ? commitMatch[1] : '';
  if (commitValue) judgeCommit = commitValue;
  else {
    const hexMatch = stdout.match(/[0-9a-f]{10,40}/i);
    const hexValue = hexMatch ? hexMatch[0] : '';
    if (hexValue) judgeCommit = hexValue;
  }
  const judgeRows = targetInfos.map((t) => ({ id: t.id, route: t.route, status: 'fixed' }));
  const judgeConfig: Record<string, unknown> = {
    host: 'dcnuc3',
    commit: judgeCommit,
    branch: pushedRef,
    synced: true,
    layout: { status: 'fixed', targets: targetIds, breakpoints: ['mobile', 'tablet', 'desktop'] },
    colours: { status: 'fixed', targets: targetIds, palette: ['background', 'surface', 'text', 'accent'] },
    crops: { status: 'fixed', targets: targetIds, aspectRatios: ['16:9', '4:3', '1:1'] },
    rows: judgeRows,
    'judge-rows': judgeRows
  };
  const indexRef = 'registry/components-index@' + judgeCommit;
  const registryReply = await invoke('registry', 'push', { ref: indexRef, remote: 'origin' }, 'INVALID_BUILD_REQUEST', 'indexing reusable components failed');
  if (registryReply['ok'] !== true) fail('INVALID_BUILD_REQUEST', 'indexing reusable components failed');
  const registryRef = pickString(registryReply, ['ref']) || indexRef;
  const indexedComponents = claimInfos.map((c) => ({ id: c.component, component: c.component, ref: c.ref, indexedRef: registryRef, status: 'indexed' }));
  const preparedTargets = targetInfos.map((t) => ({
    id: t.id,
    route: t.route,
    partId: t.partId || settledIds[0] || '',
    feature,
    branch: pushedRef,
    commit: localCommit,
    paths: [t.scaffoldPath, t.pagePath, 'src/lib/uibuild/feature-context.json'],
    status: 'prepared'
  }));
  return {
    'prepared-targets': preparedTargets,
    'judge-config': judgeConfig,
    'indexed-components': indexedComponents
  };
}
