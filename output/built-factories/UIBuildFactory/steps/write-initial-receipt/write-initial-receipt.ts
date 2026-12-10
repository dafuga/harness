function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}
function failWithCode(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
export async function executeWriteInitialReceipt(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) failWithCode('INVALID_BUILD_REQUEST', 'input is missing');
  const trackerItem = input['tracker-item'];
  const taskBuild = input['task-build'];
  if (!isRecord(trackerItem)) failWithCode('INVALID_BUILD_REQUEST', 'tracker-item is missing');
  if (!isRecord(taskBuild)) failWithCode('INVALID_BUILD_REQUEST', 'task-build is missing');
  const trackerIdFromItem = textValue(trackerItem['id']);
  const trackerIdFromTask = textValue(taskBuild['trackerItemId']);
  if (trackerIdFromItem && trackerIdFromTask && trackerIdFromItem !== trackerIdFromTask) failWithCode('INVALID_BUILD_REQUEST', 'tracker item id mismatch');
  const trackerItemId = trackerIdFromItem || trackerIdFromTask;
  if (!trackerItemId) failWithCode('ITEM_NOT_FOUND', 'tracker item id is missing');
  const itemFromTracker = textValue(trackerItem['item']);
  const itemFromTask = textValue(taskBuild['item']);
  if (itemFromTracker && itemFromTask && itemFromTracker !== itemFromTask) failWithCode('INVALID_BUILD_REQUEST', 'item mismatch');
  const item = itemFromTracker || itemFromTask;
  if (!item) failWithCode('INVALID_BUILD_REQUEST', 'item is missing');
  const tasks = taskBuild['tasks'];
  if (!Array.isArray(tasks) || tasks.length === 0) failWithCode('INVALID_BUILD_REQUEST', 'task-build tasks are missing');
  let matchedTask: Record<string, unknown> | undefined;
  for (const candidate of tasks) {
    if (!isRecord(candidate)) continue;
    if (textValue(candidate['id']) === item || textValue(candidate['item']) === item || textValue(candidate['part']) === item) { matchedTask = candidate; break; }
  }
  if (!matchedTask) failWithCode('ITEM_NOT_FOUND', 'task for item is missing');
  const receipt = textValue(matchedTask['receipt']) || textValue(trackerItem['receipt']) || ('build/' + item + ':build.json');
  const fromRef = textValue(taskBuild['from']);
  const colonIndex = receipt.indexOf(':');
  const receiptPrefix = colonIndex > 0 ? receipt.slice(0, colonIndex) : '';
  const pushRef = receiptPrefix.startsWith('build/') ? receiptPrefix : (fromRef || ('build/' + item));
  const claimedTargets = [receipt];
  const commitResult = await deps.git('commit', { paths: [receipt], message: ('Write initial receipt ' + receipt + ' for ' + item) });
  if (!isRecord(commitResult)) failWithCode('INVALID_BUILD_REQUEST', 'git commit result is missing');
  const commit = textValue(commitResult['commit']);
  if (!commit) failWithCode('INVALID_BUILD_REQUEST', 'git commit id is missing');
  const pushResult = await deps.git('push', { ref: pushRef });
  if (!isRecord(pushResult) || pushResult['ok'] === false) failWithCode('INVALID_BUILD_REQUEST', 'git push failed');
  const claimResult = await deps.tracker('claim', { item: trackerItemId, paths: claimedTargets });
  if (!isRecord(claimResult) || claimResult['ok'] === false) failWithCode('INVALID_BUILD_REQUEST', 'tracker claim failed');
  const noteBody = ('Inventory note: initial receipt ' + receipt + ' written for ' + item + ' (tracker item ' + trackerItemId + '); commit ' + commit + '; pushed ' + pushRef + '; claimed target ' + receipt + '.');
  const noteResult = await deps.tracker('note', { item: trackerItemId, body: noteBody });
  if (!isRecord(noteResult) || noteResult['ok'] === false) failWithCode('INVALID_BUILD_REQUEST', 'tracker note failed');
  return { 'initial-receipt': receipt, 'claimed-targets': claimedTargets };
}
