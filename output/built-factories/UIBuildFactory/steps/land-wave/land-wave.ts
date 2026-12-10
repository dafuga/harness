const ALLOWED: string[] = ['INVALID_BUILD_REQUEST', 'PLAN_NOT_APPROVED', 'LIVE_RECEIPT_EXISTS', 'PLAN_STALE', 'ITEM_NOT_FOUND', 'BUDGET_EXHAUSTED', 'PAGE_TEST_FAILED'];
const BRANCH = 'build/integration-4dec';
function makeError(code: string, message: string): Error & { code: string } { const err = new Error(message) as Error & { code: string }; err.code = code; return err; }
function fail(code: string, message: string): never { throw makeError(code, message); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }
function list(value: unknown): Record<string, unknown>[] { const out: Record<string, unknown>[] = []; if (Array.isArray(value)) { for (const entry of value) { if (isRecord(entry)) { out.push(entry); } } } else if (isRecord(value)) { out.push(value); } return out; }
function wrap(err: unknown): Error & { code: string } { if (err instanceof Error) { const code = (err as Error & { code?: unknown }).code; if (typeof code === 'string' && ALLOWED.indexOf(code) >= 0) { return err as Error & { code: string }; } return makeError('INVALID_BUILD_REQUEST', err.message ? err.message : 'outside action failed'); } return makeError('INVALID_BUILD_REQUEST', 'outside action failed'); }
async function call(fn: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown>> { try { const result = await fn(); return isRecord(result) ? result : {}; } catch (err) { throw wrap(err); } }
function failedText(value: unknown): boolean { const s = text(value).toLowerCase(); return s === 'failed' || s === 'fail' || s === 'failure' || s === 'tested-failed' || s === 'error'; }
export async function executeLandWave(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; registry: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) { fail('INVALID_BUILD_REQUEST', 'input is missing'); }
  const testedRaw = input['tested-part'];
  const verdictRaw = input['test-verdict'];
  const existingRaw = input['existing-layout-verdicts'];
  if (testedRaw === undefined || testedRaw === null) { fail('INVALID_BUILD_REQUEST', 'tested-part is missing'); }
  if (verdictRaw === undefined || verdictRaw === null) { fail('INVALID_BUILD_REQUEST', 'test-verdict is missing'); }
  if (existingRaw === undefined || existingRaw === null) { fail('INVALID_BUILD_REQUEST', 'existing-layout-verdicts is missing'); }
  const testedList = list(testedRaw);
  const verdictList = list(verdictRaw);
  const existingList = list(existingRaw);
  if (testedList.length === 0) { fail('INVALID_BUILD_REQUEST', 'tested-part is empty'); }
  if (verdictList.length === 0) { fail('INVALID_BUILD_REQUEST', 'test-verdict is empty'); }
  let verdictPage = '';
  for (const verdict of verdictList) {
    if (!verdictPage) { verdictPage = text(verdict['page']); }
    if (verdict['passed'] === false || failedText(verdict['verdict']) || failedText(verdict['status'])) { fail('PAGE_TEST_FAILED', 'page test failed'); }
    const eye = verdict['eyeReview'];
    if (isRecord(eye)) { if (eye['passed'] === false) { fail('PAGE_TEST_FAILED', 'eye review failed'); } const spend = eye['spendUsd']; const cap = eye['capUsd']; if (typeof spend === 'number' && typeof cap === 'number' && spend > cap) { fail('BUDGET_EXHAUSTED', 'eye review budget exhausted'); } }
    const tester = verdict['tester'];
    if (isRecord(tester) && tester['passed'] === false) { fail('PAGE_TEST_FAILED', 'part tester failed'); }
  }
  const testedParts: Record<string, unknown>[] = [];
  let page = verdictPage;
  let wave = 0;
  for (const entry of testedList) {
    if (entry['passed'] === false || failedText(entry['status'])) { fail('PAGE_TEST_FAILED', 'tested part failed'); }
    const part = text(entry['part']) || text(entry['item']) || text(entry['id']);
    if (!part) { fail('INVALID_BUILD_REQUEST', 'tested part name is missing'); }
    const item = text(entry['item']) || part;
    const entryPage = text(entry['page']) || verdictPage;
    if (!page && entryPage) { page = entryPage; }
    const waveNumber = entry['wave'];
    if (typeof waveNumber === 'number') { wave = waveNumber; }
    const files: string[] = [];
    const rawFiles = entry['files'];
    if (Array.isArray(rawFiles)) { for (const file of rawFiles) { if (typeof file === 'string' && file && files.indexOf(file) < 0) { files.push(file); } } }
    const target = text(entry['target']) || (files.length ? files[0] : '');
    if (files.length === 0 && target) { files.push(target); }
    const receipt = text(entry['receipt']) || target;
    if (files.length === 0 && receipt) { files.push(receipt); }
    if (files.length === 0) { fail('INVALID_BUILD_REQUEST', 'tested part has no files'); }
    const taskId = text(entry['taskId']) || text(entry['id']);
    testedParts.push({ part: part, item: item, title: text(entry['title']), page: entryPage, target: target, receipt: receipt, taskId: taskId, id: taskId, wave: wave, status: 'landed', sourceStatus: text(entry['status']), passed: true, verdict: 'pass', files: files, path: target, source: 'tested-part' });
  }
  const existingParts: Record<string, unknown>[] = [];
  for (const entry of existingList) {
    if (entry['passed'] === false || failedText(entry['status']) || text(entry['verdict']).toLowerCase().indexOf('fail') >= 0) { fail('PAGE_TEST_FAILED', 'existing layout check failed'); }
    const part = text(entry['part']) || text(entry['item']) || text(entry['id']);
    if (!part) { fail('INVALID_BUILD_REQUEST', 'existing part name is missing'); }
    const item = text(entry['item']) || part;
    const entryPage = text(entry['page']) || verdictPage;
    if (!page && entryPage) { page = entryPage; }
    const files: string[] = [];
    const rawFiles = entry['files'];
    if (Array.isArray(rawFiles)) { for (const file of rawFiles) { if (typeof file === 'string' && file && files.indexOf(file) < 0) { files.push(file); } } }
    const target = text(entry['target']);
    const pathValue = text(entry['path']) || target;
    if (files.length === 0 && target) { files.push(target); }
    if (files.length === 0 && pathValue) { files.push(pathValue); }
    existingParts.push({ part: part, item: item, page: entryPage, target: target || pathValue, path: pathValue, status: 'landed', passed: true, verdict: text(entry['verdict']) || 'existing-layout-ok', files: files, source: 'existing-layout' });
  }
  const allParts: Record<string, unknown>[] = [];
  for (const partInfo of testedParts) { allParts.push(partInfo); }
  for (const partInfo of existingParts) { let duplicate = false; for (const testedInfo of testedParts) { if (text(testedInfo['part']) === text(partInfo['part'])) { duplicate = true; } } if (!duplicate) { allParts.push(partInfo); } }
  const paths: string[] = [];
  const partNames: string[] = [];
  for (const partInfo of allParts) { partNames.push(text(partInfo['part'])); const partFiles = partInfo['files']; if (Array.isArray(partFiles)) { for (const file of partFiles) { if (typeof file === 'string' && file && paths.indexOf(file) < 0) { paths.push(file); } } } }
  if (paths.length === 0) { fail('INVALID_BUILD_REQUEST', 'no files to land'); }
  if (!page) { page = text(allParts[0]['page']) || (partNames.length ? partNames[0] : ''); }
  const message = 'Land wave on ' + BRANCH + ' for ' + page + ': ' + partNames.join(', ');
  const commitResult = await call(() => deps.git('commit', { paths: paths, message: message }));
  const commit = text(commitResult['commit']) || text(commitResult['ref']) || text(commitResult['id']);
  if (!commit) { fail('INVALID_BUILD_REQUEST', 'git commit gave no commit'); }
  const gitPush = await call(() => deps.git('push', { ref: BRANCH }));
  if (gitPush['ok'] === false) { fail('INVALID_BUILD_REQUEST', 'git push failed'); }
  const gitRef = text(gitPush['ref']) || BRANCH;
  const registryPush = await call(() => deps.registry('push', { ref: BRANCH }));
  if (registryPush['ok'] === false) { fail('INVALID_BUILD_REQUEST', 'registry push failed'); }
  const registryRef = text(registryPush['ref']) || BRANCH;
  const trackerItem = (testedParts.length ? (text(testedParts[0]['item']) || text(testedParts[0]['part'])) : '') || page;
  const body = 'Wave landed on ' + BRANCH + ' at ' + commit + ' for ' + page + ': ' + partNames.join(', ') + ' passed and flipped to EXISTING in the registry. Files: ' + paths.join(', ');
  const trackerResult = await call(() => deps.tracker('note', { item: trackerItem, body: body }));
  if (trackerResult['ok'] === false) { fail('INVALID_BUILD_REQUEST', 'tracker note failed'); }
  const trackerReturned = text(trackerResult['item']) || trackerItem;
  const registryItems: Record<string, unknown>[] = [];
  for (const partInfo of allParts) { registryItems.push({ item: text(partInfo['item']) || text(partInfo['part']), part: text(partInfo['part']), page: text(partInfo['page']) || page, target: text(partInfo['target']), path: text(partInfo['path']) || text(partInfo['target']), status: 'EXISTING', registryStatus: 'EXISTING', passed: true, files: partInfo['files'] }); }
  const landedWave: Record<string, unknown> = { page: page, branch: BRANCH, ref: BRANCH, pushedRef: gitRef, commit: commit, status: 'landed', passed: true, verdict: 'pass', wave: wave, parts: allParts, testedParts: testedParts, existingParts: existingParts, items: allParts, partNames: partNames, files: paths, paths: paths, trackerItem: trackerReturned, trackerOk: trackerResult['ok'] !== false };
  const updatedRegistry: Record<string, unknown> = { page: page, branch: BRANCH, ref: registryRef, pushedRef: registryRef, commit: commit, status: 'EXISTING', registryStatus: 'EXISTING', passed: true, ok: registryPush['ok'] !== false, items: registryItems, parts: registryItems, entries: registryItems, partNames: partNames, files: paths, paths: paths };
  return { 'landed-wave': landedWave, 'updated-registry': updatedRegistry };
}