const ERROR_CODES: string[] = ['PLAN_NOT_APPROVED', 'RECEIPT_EXISTS', 'BUDGET_CAP_REACHED', 'REGISTRY_SETTLE_FAILED', 'HOST_UNAVAILABLE', 'PAGE_TEST_FAILED', 'PUSH_REJECTED'];
const PAGE_KEYS: string[] = ['pageBudget', 'pagesBudget', 'pageCost', 'pagesCost', 'estimatedPageCost', 'pageEstimatedCost'];
const FEATURE_KEYS: string[] = ['featureBudget', 'featuresBudget', 'featureCost', 'featuresCost', 'estimatedFeatureCost', 'featureEstimatedCost'];
const GENERIC_KEYS: string[] = ['estimatedCost', 'estimatedSpend', 'costEstimate', 'estimatedBudget', 'budget', 'totalCost', 'cost', 'spend', 'price'];
type PartInfo = { reusable: boolean; judgeReuse: boolean | null };
function makeError(code: string, message: string): Error & { code: string } { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
function fail(code: string, message: string): never { throw makeError(code, message); }
function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function parseMaybe(v: unknown): unknown { if (typeof v !== 'string') return v; const t = v.trim(); if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) { try { return JSON.parse(t) as unknown; } catch (error) { return v; } } return v; }
function asRecord(v: unknown): Record<string, unknown> { const p = parseMaybe(v); return isRecord(p) ? p : {}; }
function pick(obj: Record<string, unknown>, keys: string[]): unknown { for (const k of keys) { if (obj[k] !== undefined) return obj[k]; } return undefined; }
function textOf(v: unknown): string { if (typeof v === 'string') return v; if (typeof v === 'number' || typeof v === 'boolean') return String(v); return ''; }
function firstText(obj: Record<string, unknown>, keys: string[]): string { return textOf(pick(obj, keys)).trim(); }
function numberOf(v: unknown): number | null { if (typeof v === 'number') return Number.isFinite(v) ? v : null; if (typeof v === 'string') { const c = v.replace(/[^0-9.-]/g, ''); if (c === '' || c === '-' || c === '.') return null; const n = Number(c); return Number.isFinite(n) ? n : null; } return null; }
function firstNumber(obj: Record<string, unknown>, keys: string[]): number | null { for (const k of keys) { const n = numberOf(obj[k]); if (n !== null) return n; } return null; }
function numbersOf(obj: Record<string, unknown>, keys: string[]): number[] { const out: number[] = []; for (const k of keys) { const n = numberOf(obj[k]); if (n !== null) out.push(n); } return out; }
function firstArray(obj: Record<string, unknown>, keys: string[]): unknown[] | null { for (const k of keys) { const v = obj[k]; if (Array.isArray(v)) return v; } return null; }
function normalized(list: unknown[], prefix: string): Record<string, unknown>[] { const out: Record<string, unknown>[] = []; list.forEach((e, i) => { if (typeof e === 'string' && e.trim()) out.push({ id: e.trim(), name: e.trim() }); else if (isRecord(e)) out.push(e); else if (e !== null && e !== undefined) out.push({ id: prefix + '-' + String(i + 1), name: prefix + '-' + String(i + 1) }); }); return out; }
function statusNegative(v: unknown): boolean { if (typeof v !== 'string') return false; const s = v.trim().toLowerCase().replace(/_/g, '-'); if (s.includes('not-approved') || s.includes('not approved') || s.includes('unapproved') || s.includes('not-ready') || s.includes('not ready')) return true; return ['pending', 'draft', 'rejected', 'awaiting-approval', 'waiting-approval', 'blocked', 'denied', 'in-review', 'refused'].indexOf(s) >= 0; }
function approvalNegative(obj: Record<string, unknown>): boolean { for (const k of ['approved', 'isApproved', 'approvalApproved', 'planApproved']) { if (obj[k] === false) return true; } const a = obj['approval']; if (isRecord(a)) { if (a['approved'] === false) return true; if (statusNegative(a['status']) || statusNegative(a['approvalStatus']) || statusNegative(a['decision'])) return true; } for (const k of ['approvalStatus', 'status', 'state']) { if (statusNegative(obj[k])) return true; } return false; }
function mapped(error: unknown, fallback: string): Error & { code: string } { let code = ''; let msg = fallback; if (typeof error === 'object' && error !== null) { const c = error as unknown as Record<string, unknown>; if (typeof c['code'] === 'string') code = c['code'] as string; if (typeof c['message'] === 'string' && c['message']) msg = c['message'] as string; } else if (typeof error === 'string' && error) { msg = error; } if (ERROR_CODES.indexOf(code) >= 0) return makeError(code, msg); return makeError(fallback, msg); }
function entryId(e: unknown, fallback: string): string { if (typeof e === 'string') return e.trim() || fallback; if (isRecord(e)) return firstText(e, ['id', 'partId', 'moduleId', 'name', 'key', 'title']) || fallback; return fallback; }
function waveKinds(wave: Record<string, unknown>): string[] { const out: string[] = []; const add = (k: string): void => { if (out.indexOf(k) < 0) out.push(k); }; const t = firstText(wave, ['type', 'kind', 'waveType', 'waveKind', 'category']).toLowerCase(); if (t.includes('page')) add('page'); if (t.includes('feature')) add('feature'); if (wave['pages'] !== undefined) add('page'); if (wave['features'] !== undefined) add('feature'); if (numbersOf(wave, PAGE_KEYS).length > 0) add('page'); if (numbersOf(wave, FEATURE_KEYS).length > 0) add('feature'); if (t === '') { const label = firstText(wave, ['id', 'name', 'title']).toLowerCase(); if (label.includes('page')) add('page'); if (label.includes('feature')) add('feature'); } return out; }
function nestedNumbers(wave: Record<string, unknown>, keys: string[]): number[] { const out: number[] = []; for (const c of ['costs', 'costBreakdown', 'budgetBreakdown', 'budget', 'budgets']) { const v = wave[c]; if (isRecord(v)) out.push(...numbersOf(v, keys)); } return out; }
function checkWaveBudget(wave: Record<string, unknown>, label: string): void {
  const kinds = waveKinds(wave);
  const pageVals = [...numbersOf(wave, PAGE_KEYS), ...nestedNumbers(wave, ['page', 'pages', 'pageCost', 'pagesCost', 'pageBudget', 'pagesBudget'])];
  if (pageVals.some((v) => v > 5)) fail('BUDGET_CAP_REACHED', 'Page wave ' + label + ' exceeds the $5 budget cap');
  const featureVals = [...numbersOf(wave, FEATURE_KEYS), ...nestedNumbers(wave, ['feature', 'features', 'featureCost', 'featuresCost', 'featureBudget', 'featuresBudget'])];
  if (featureVals.some((v) => v > 12)) fail('BUDGET_CAP_REACHED', 'Feature wave ' + label + ' exceeds the $12 budget cap');
  let cap = 12;
  if (kinds.indexOf('page') >= 0 && kinds.indexOf('feature') >= 0) cap = 17;
  else if (kinds.indexOf('page') >= 0) cap = 5;
  const generic = numbersOf(wave, GENERIC_KEYS);
  if (generic.length > 0) {
    if (generic.some((v) => v > cap)) fail('BUDGET_CAP_REACHED', 'Wave ' + label + ' exceeds its budget cap');
    return;
  }
  const sumCosts = (list: unknown[]): number | null => { let sum = 0; let seen = false; for (const e of list) { if (isRecord(e)) { const n = firstNumber(e, GENERIC_KEYS); if (n !== null) { seen = true; sum += n; } } } return seen ? sum : null; };
  const pages = wave['pages'];
  if (Array.isArray(pages)) { const s = sumCosts(pages); if (s !== null && s > 5) fail('BUDGET_CAP_REACHED', 'Page wave ' + label + ' exceeds the $5 budget cap'); }
  const features = wave['features'];
  if (Array.isArray(features)) { const s = sumCosts(features); if (s !== null && s > 12) fail('BUDGET_CAP_REACHED', 'Feature wave ' + label + ' exceeds the $12 budget cap'); }
  const modules = firstArray(wave, ['modules', 'moduleTasks', 'tasks', 'items']);
  if (modules) { const s = sumCosts(modules); if (s !== null && s > cap) fail('BUDGET_CAP_REACHED', 'Wave ' + label + ' exceeds its budget cap'); }
  const pageCount = numberOf(wave['pages']);
  const perPage = firstNumber(wave, ['perPageCost', 'pageUnitCost', 'costPerPage']);
  if (pageCount !== null && perPage !== null && pageCount * perPage > 5) fail('BUDGET_CAP_REACHED', 'Page wave ' + label + ' exceeds the $5 budget cap');
  const featureCount = numberOf(wave['features']);
  const perFeature = firstNumber(wave, ['perFeatureCost', 'featureUnitCost', 'costPerFeature']);
  if (featureCount !== null && perFeature !== null && featureCount * perFeature > 12) fail('BUDGET_CAP_REACHED', 'Feature wave ' + label + ' exceeds the $12 budget cap');
}
function wavesFromPlan(raw: unknown, plan: Record<string, unknown>): Record<string, unknown>[] {
  const parsed = parseMaybe(raw);
  if (Array.isArray(parsed)) return normalized(parsed, 'wave');
  const direct = firstArray(plan, ['waves', 'waveList', 'planWaves', 'items']);
  if (direct && direct.length > 0) return normalized(direct, 'wave');
  for (const k of ['plan', 'wavePlan', 'planData']) {
    const nested = plan[k];
    if (isRecord(nested)) { const arr = firstArray(nested, ['waves', 'waveList', 'planWaves', 'items']); if (arr && arr.length > 0) return normalized(arr, 'wave'); }
  }
  if (Object.keys(plan).length > 0) return [plan];
  if (typeof parsed === 'string' && parsed.trim()) return [{ id: parsed.trim(), name: parsed.trim(), type: 'feature' }];
  if (typeof parsed === 'number') return [{ id: String(parsed), name: String(parsed), type: 'feature' }];
  return [];
}
function modulesForWave(wave: Record<string, unknown>, index: number): Record<string, unknown>[] {
  const direct = firstArray(wave, ['modules', 'moduleTasks', 'tasks', 'items', 'components']);
  if (direct && direct.length > 0) return normalized(direct, 'module');
  const out: Record<string, unknown>[] = [];
  for (const key of ['pages', 'features']) {
    const arr = wave[key];
    if (Array.isArray(arr)) {
      for (const e of normalized(arr, key)) {
        const copy: Record<string, unknown> = {};
        for (const k of Object.keys(e)) copy[k] = e[k];
        if (copy['type'] === undefined) copy['type'] = key === 'pages' ? 'page' : 'feature';
        out.push(copy);
      }
    }
  }
  if (out.length > 0) return out;
  const wid = firstText(wave, ['id', 'waveId', 'name']) || ('wave-' + String(index + 1));
  return [{ id: wid, name: firstText(wave, ['name', 'title']) || wid, type: firstText(wave, ['type', 'kind']) || 'feature' }];
}
function receiptDuplicate(raw: unknown, receipt: Record<string, unknown>): boolean {
  if (typeof raw === 'string' && raw.trim().toUpperCase() === 'RECEIPT_EXISTS') return true;
  for (const k of ['exists', 'receiptExists', 'alreadyExists', 'duplicate', 'isDuplicate', 'alreadyQueued', 'alreadyCreated', 'repeat']) { if (receipt[k] === true) return true; }
  if (firstText(receipt, ['code', 'error']).toUpperCase() === 'RECEIPT_EXISTS') return true;
  const s = firstText(receipt, ['status', 'state', 'receiptStatus']).toLowerCase().replace(/_/g, '-');
  return s === 'exists' || s === 'existing' || s === 'duplicate' || s === 'already-queued' || s === 'already-created' || s.includes('already-queued');
}
function refsForModule(mod: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const k of ['parts', 'partIds', 'part_ids', 'reusableParts', 'reusable_parts', 'dependencies', 'dependsOn', 'components', 'partRefs']) {
    const v = mod[k];
    if (Array.isArray(v)) { for (const e of v) { const id = entryId(e, ''); if (id && out.indexOf(id) < 0) out.push(id); } }
    else if (typeof v === 'string' && v.trim() && out.indexOf(v.trim()) < 0) out.push(v.trim());
  }
  return out;
}
export async function executeQueueWaveContracts(input: Record<string, unknown>, deps: { 'ssh-dcnuc3': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'tracker-check-add': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const wavePlanRaw = parseMaybe(input['wave-plan'] ?? input['wavePlan'] ?? input['wave_plan']);
  const judgeRaw = parseMaybe(input['judge-ready'] ?? input['judgeReady'] ?? input['judge_ready']);
  const reusableRaw = parseMaybe(input['reusable-parts'] ?? input['reusableParts'] ?? input['reusable_parts']);
  const receiptRaw = parseMaybe(input['build-receipt'] ?? input['buildReceipt'] ?? input['build_receipt']);
  const missing = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
  if (missing(wavePlanRaw) || missing(judgeRaw) || missing(reusableRaw) || missing(receiptRaw)) fail('PLAN_NOT_APPROVED', 'wave-plan, judge-ready, reusable-parts, and build-receipt are needed');
  if ((isRecord(wavePlanRaw) && Object.keys(wavePlanRaw).length === 0) || (Array.isArray(wavePlanRaw) && wavePlanRaw.length === 0)) fail('PLAN_NOT_APPROVED', 'wave-plan is empty');
  const wavePlan = asRecord(wavePlanRaw);
  if (typeof wavePlanRaw === 'string' && (statusNegative(wavePlanRaw) || wavePlanRaw.toLowerCase().includes('not approved') || wavePlanRaw.toLowerCase().includes('unapproved'))) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved');
  if (approvalNegative(wavePlan)) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved');
  const nestedPlan = wavePlan['plan'];
  if (isRecord(nestedPlan) && approvalNegative(nestedPlan)) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved');
  const judgeRecord = asRecord(judgeRaw);
  let judgeReady = true;
  if (judgeRaw === false) judgeReady = false;
  if (typeof judgeRaw === 'string' && (statusNegative(judgeRaw) || judgeRaw.toLowerCase().includes('not ready') || judgeRaw.toLowerCase().includes('not-ready'))) judgeReady = false;
  if (Object.keys(judgeRecord).length > 0) {
    for (const k of ['ready', 'isReady', 'judgeReady', 'readyToJudge', 'judgedReady']) { if (judgeRecord[k] === false) judgeReady = false; }
    if (approvalNegative(judgeRecord)) judgeReady = false;
    const verdict = firstText(judgeRecord, ['verdict', 'decision', 'outcome']).toLowerCase();
    if (verdict === 'reject' || verdict === 'rejected' || verdict.includes('not-ready') || verdict.includes('not ready')) judgeReady = false;
  }
  if (!judgeReady) fail('PLAN_NOT_APPROVED', 'judge-ready is not ready');
  const waves = wavesFromPlan(wavePlanRaw, wavePlan);
  if (waves.length === 0) fail('PLAN_NOT_APPROVED', 'wave-plan has no waves');
  for (const wave of waves) { if (wave['approved'] === false || wave['isApproved'] === false) fail('PLAN_NOT_APPROVED', 'wave-plan is not approved'); }
  for (let i = 0; i < waves.length; i++) { const wave = waves[i] as Record<string, unknown>; const label = firstText(wave, ['id', 'waveId', 'name']) || ('wave-' + String(i + 1)); checkWaveBudget(wave, label); }
  const partInfo = new Map<string, PartInfo>();
  const reusableList = Array.isArray(reusableRaw) ? reusableRaw : (firstArray(asRecord(reusableRaw), ['parts', 'reusableParts', 'items', 'components', 'reusable', 'list']) || []);
  for (const entry of reusableList) {
    const id = entryId(entry, '');
    if (!id) continue;
    const rec = isRecord(entry) ? entry : {};
    let reusable = true;
    if (typeof rec['reusable'] === 'boolean') reusable = rec['reusable'] as boolean;
    else if (typeof rec['isReusable'] === 'boolean') reusable = rec['isReusable'] as boolean;
    else { const st = firstText(rec, ['status', 'availability', 'state']).toLowerCase(); if (st === 'build' || st === 'new' || st === 'not-reusable' || st === 'unavailable') reusable = false; }
    partInfo.set(id, { reusable, judgeReuse: null });
  }
  const judgeList = Array.isArray(judgeRaw) ? judgeRaw : (firstArray(judgeRecord, ['results', 'judges', 'decisions', 'verdicts', 'judgments', 'judgements', 'parts', 'entries', 'assessments']) || []);
  for (const entry of judgeList) {
    const rec = isRecord(entry) ? entry : {};
    const id = firstText(rec, ['partId', 'part_id', 'id', 'part', 'componentId', 'component', 'name']) || entryId(entry, '');
    if (!id) continue;
    const verdict = firstText(rec, ['verdict', 'decision', 'outcome', 'judgement', 'judgment', 'result', 'status']).toLowerCase();
    let judgeReuse: boolean | null = null;
    if (verdict.includes('not-ready') || verdict.includes('not ready') || verdict.includes('reject') || verdict.includes('build') || verdict.includes('create') || verdict === 'new') judgeReuse = false;
    else if (verdict.includes('reuse') || verdict.includes('keep') || verdict.includes('ready') || verdict.includes('approved')) judgeReuse = true;
    const existing = partInfo.get(id);
    if (existing) existing.judgeReuse = judgeReuse;
    else partInfo.set(id, { reusable: judgeReuse !== false, judgeReuse });
  }
  const hostStdout: string[] = [];
  for (let i = 0; i < waves.length; i++) {
    const wave = waves[i] as Record<string, unknown>;
    const waveId = firstText(wave, ['id', 'waveId', 'name']) || ('wave-' + String(i + 1));
    const safeId = waveId.replace(/[^a-zA-Z0-9_.-]/g, '-') || 'wave';
    let reply: Record<string, unknown>;
    try { reply = await deps['ssh-dcnuc3']('exec', { command: 'echo ready ' + safeId, cwd: '/srv/buildfactory' }); } catch (error) { throw mapped(error, 'HOST_UNAVAILABLE'); }
    if (!isRecord(reply)) reply = {};
    if (reply['ok'] === false) {
      const codeText = firstText(reply, ['code', 'error']).toUpperCase();
      if (ERROR_CODES.indexOf(codeText) >= 0) fail(codeText, 'Host check failed for wave ' + waveId);
      const out = textOf(reply['stdout']).toLowerCase();
      if (out.includes('page_test_failed') || out.includes('page test failed')) fail('PAGE_TEST_FAILED', 'Page check failed for wave ' + waveId);
      if (out.includes('push_rejected') || out.includes('push rejected')) fail('PUSH_REJECTED', 'Push was rejected for wave ' + waveId);
      fail('HOST_UNAVAILABLE', 'Host check failed for wave ' + waveId);
    }
    hostStdout.push(textOf(reply['stdout']).trim());
  }
  if (receiptDuplicate(receiptRaw, asRecord(receiptRaw))) fail('RECEIPT_EXISTS', 'Build receipt already exists for this wave');
  const receiptRecord = asRecord(receiptRaw);
  const receiptId = firstText(receiptRecord, ['id', 'receiptId', 'receipt_id']) || textOf(receiptRaw).trim();
  const contracts: Record<string, unknown>[] = [];
  for (let i = 0; i < waves.length; i++) {
    const wave = waves[i] as Record<string, unknown>;
    const waveId = firstText(wave, ['id', 'waveId', 'name']) || ('wave-' + String(i + 1));
    const waveName = firstText(wave, ['name', 'title']) || waveId;
    const kinds = waveKinds(wave);
    let primary = 'feature';
    let cap = 12;
    if (kinds.length === 1) { primary = kinds[0] as string; cap = primary === 'page' ? 5 : 12; }
    else if (kinds.length > 1) { primary = 'mixed'; cap = 17; }
    else { const t = firstText(wave, ['type', 'kind', 'waveType']).toLowerCase(); if (t.includes('page')) { primary = 'page'; cap = 5; } }
    const modules = modulesForWave(wave, i);
    for (const mod of modules) {
      const moduleId = entryId(mod, 'module-' + String(i + 1));
      const moduleName = firstText(mod, ['name', 'title']) || moduleId;
      const refs = refsForModule(mod);
      const reusableRefs: string[] = [];
      const buildRefs: string[] = [];
      if (refs.length > 0) {
        for (const ref of refs) { const info = partInfo.get(ref); if (info && info.reusable && info.judgeReuse !== false) reusableRefs.push(ref); else buildRefs.push(ref); }
      } else {
        partInfo.forEach((info, partId) => { if (info.reusable && info.judgeReuse !== false) reusableRefs.push(partId); else buildRefs.push(partId); });
      }
      let est = firstNumber(mod, GENERIC_KEYS);
      if (est === null) est = firstNumber(wave, GENERIC_KEYS);
      if (est === null) est = 0;
      const title = 'Queue wave ' + waveId + ' module ' + moduleName;
      const body = 'Wave ' + waveId + ' (' + waveName + ') type ' + primary + ' cap $' + String(cap) + ' estimated $' + String(est) + '. Reusable parts: ' + (reusableRefs.length > 0 ? reusableRefs.join(', ') : 'none') + '. Parts to build: ' + (buildRefs.length > 0 ? buildRefs.join(', ') : 'none') + '. Judge ready: ' + String(judgeReady) + '. Receipt: ' + (receiptId || 'none') + '.';
      let trackerReply: Record<string, unknown>;
      try { trackerReply = await deps['tracker-check-add']('add', { title, body }); } catch (error) { throw mapped(error, 'REGISTRY_SETTLE_FAILED'); }
      if (!isRecord(trackerReply)) trackerReply = {};
      if (trackerReply['ok'] === false) {
        const codeText = firstText(trackerReply, ['code', 'error']).toUpperCase();
        if (ERROR_CODES.indexOf(codeText) >= 0) fail(codeText, 'Tracker failed for module ' + moduleId);
        fail('REGISTRY_SETTLE_FAILED', 'Tracker failed to register contract for module ' + moduleId);
      }
      const trackerId = firstText(trackerReply, ['id', 'trackerId', 'taskId']) || 'tracker-unknown';
      contracts.push({ id: trackerId + ':' + waveId + ':' + moduleId, waveId, waveName, moduleId, moduleName, title, type: primary, budgetCap: cap, estimatedCost: est, status: 'queued', trackerId, hostStdout: hostStdout[i] || '', reusableParts: reusableRefs, buildParts: buildRefs, judgeReady, receiptId });
    }
  }
  return { 'wave-contracts': contracts };
}
