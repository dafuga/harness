export async function executeWriteReceipt(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const { taskBuild, itemValue, kindValue, environmentValue } = receiptInput(input);
  if (!deps || typeof deps.fs !== 'function') throw makeError('fs adapter is required');
  const cleanReceipt = createReceipt(taskBuild, itemValue, kindValue, environmentValue);
  const content = JSON.stringify(cleanReceipt, null, 2);
  let reply: Record<string, unknown>;
  try {
    reply = await deps.fs('write-build-json', { path: 'build.json', content });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'fs write-build-json failed';
    throw makeError(message !== '' ? message : 'fs write-build-json failed');
  }
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) throw makeError('fs write-build-json failed');
  if (reply['ok'] === false) throw makeError('fs write-build-json failed');
  const writtenPath = str(reply['path']) ?? 'build.json';
  const resultReceipt: Record<string, unknown> = { ...cleanReceipt, path: writtenPath };
  return { 'build-receipt': resultReceipt };
}

type Fields = Record<string, unknown>;
const makeError = (message: string): Error & { code: string } => {
  const error = new Error(message) as Error & { code: string };
  error.code = 'INVALID_REQUEST';
  return error;
};
const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);

function receiptInput(input: Fields) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw makeError('input must be an object');
  const taskBuildValue: unknown = input['task-build'];
  const itemValue: unknown = input['item'];
  const kindValue: unknown = input['kind'];
  const environmentValue: unknown = input['environment'];
  if (taskBuildValue === undefined || taskBuildValue === null || typeof taskBuildValue !== 'object' || Array.isArray(taskBuildValue))
    throw makeError('task-build is required');
  if (itemValue === undefined || itemValue === null || (typeof itemValue === 'string' && itemValue.trim() === ''))
    throw makeError('item is required');
  if (kindValue === undefined || kindValue === null || (typeof kindValue === 'string' && kindValue.trim() === ''))
    throw makeError('kind is required');
  if (
    environmentValue === undefined ||
    environmentValue === null ||
    (typeof environmentValue === 'string' && environmentValue.trim() === '')
  )
    throw makeError('environment is required');
  const taskBuild = taskBuildValue as Record<string, unknown>;
  return { taskBuild, itemValue, kindValue, environmentValue };
}

function itemAndKind(taskBuild: Fields, itemValue: unknown, kindValue: unknown) {
  let itemId: string | undefined = str(itemValue);
  if (itemId === undefined && itemValue !== null && typeof itemValue === 'object') {
    const o = itemValue as Record<string, unknown>;
    itemId = str(o['id']) ?? str(o['item']) ?? str(o['name']);
  }
  if (itemId === undefined) itemId = str(taskBuild['item']) ?? str(taskBuild['id']);
  let kindString: string | undefined = str(kindValue);
  if (kindString === undefined && kindValue !== null && typeof kindValue === 'object') {
    const o = kindValue as Record<string, unknown>;
    kindString = str(o['kind']) ?? str(o['name']) ?? str(o['id']);
  }
  if (kindString === undefined) kindString = str(taskBuild['kind']);
  return { itemId, kindString };
}

function pendingStep(step: unknown, index: number) {
  let title = '';
  if (typeof step === 'string') title = step;
  else if (step !== null && step !== undefined && typeof step === 'object') {
    const o = step as Record<string, unknown>;
    title = str(o['title']) ?? str(o['text']) ?? str(o['label']) ?? str(o['name']) ?? '';
  } else if (step !== undefined && step !== null) title = String(step);
  const entry: Record<string, unknown> = { index, title, status: 'pending' };
  return entry;
}

function createReceipt(taskBuild: Fields, itemValue: unknown, kindValue: unknown, environmentValue: unknown) {
  const { itemId, kindString } = itemAndKind(taskBuild, itemValue, kindValue);
  const { branch, branchName, baseRef, sourceRef } = receiptRefs(taskBuild);
  const steps: unknown[] = Array.isArray(taskBuild['steps']) ? (taskBuild['steps'] as unknown[]) : [];
  const stepProgress = steps.map((step, index) => pendingStep(step, index));
  const receipt: Record<string, unknown> = {
    version: 1,
    item: itemId !== undefined ? itemId : itemValue,
    kind: kindString !== undefined ? kindString : kindValue,
    title: taskBuild['title'],
    summary: taskBuild['summary'],
    approved: taskBuild['approved'],
    branch,
    branchName,
    baseRef,
    from: taskBuild['from'],
    sourceRef,
    environment: environmentValue,
    status: 'pending',
    steps,
    stepProgress,
    path: 'build.json',
  };
  const cleanReceipt: Record<string, unknown> = {};
  for (const key of Object.keys(receipt)) {
    if (receipt[key] !== undefined) cleanReceipt[key] = receipt[key];
  }
  return cleanReceipt;
}

function receiptRefs(taskBuild: Fields) {
  const branch = str(taskBuild['branch']) ?? str(taskBuild['branchName']);
  const branchName = str(taskBuild['branchName']) ?? branch;
  const baseRef = str(taskBuild['baseRef']) ?? str(taskBuild['from']) ?? str(taskBuild['sourceRef']);
  const sourceRef = str(taskBuild['sourceRef']) ?? str(taskBuild['from']);
  return { branch, branchName, baseRef, sourceRef };
}
