function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}
function hasKey(rec: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(rec, key);
}
function stringField(rec: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}
function numberField(rec: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}
function partName(part: unknown): string {
  if (typeof part === 'string') return part.trim();
  const rec = asRecord(part);
  if (rec) {
    const named = stringField(rec, ['name', 'id', 'part', 'title', 'key', 'label']);
    if (named) return named;
  }
  return '';
}
function namesFromList(list: unknown[]): string[] {
  const out: string[] = [];
  for (const item of list) {
    const name = partName(item);
    if (name) out.push(name);
  }
  return out;
}
function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(name.trim());
    }
  }
  return out;
}
function normalizeParts(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return raw.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  const rec = asRecord(raw);
  if (rec) {
    const keys = ['parts', 'toBuild', 'remainingParts', 'items', 'settledParts', 'plan', 'allParts'];
    for (const key of keys) {
      const value = rec[key];
      if (Array.isArray(value)) return value;
      if (typeof value === 'string' && value.trim().length > 0) return value.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
    }
  }
  return [];
}
function collectLanded(receipt: Record<string, unknown>, partsRaw: unknown): string[] {
  const found: string[] = [];
  const sources: Record<string, unknown>[] = [receipt];
  const nestedKeys = ['resume', 'progress', 'settlement', 'state', 'resumeInfo'];
  for (const key of nestedKeys) {
    const nested = asRecord(receipt[key]);
    if (nested) sources.push(nested);
  }
  const partsRec = asRecord(partsRaw);
  if (partsRec) sources.push(partsRec);
  const landedKeys = ['landedParts', 'completedParts', 'doneParts', 'finishedParts', 'builtParts', 'alreadyLandedParts', 'landedPartNames', 'completedPartNames', 'landed', 'completed', 'done', 'alreadyLanded', 'alreadyBuilt'];
  for (const src of sources) {
    for (const key of landedKeys) {
      const value = src[key];
      if (Array.isArray(value)) found.push(...namesFromList(value));
      else if (typeof value === 'string' && value.trim().length > 0) found.push(...value.split(',').map((s) => s.trim()).filter((s) => s.length > 0));
    }
  }
  if (Array.isArray(partsRaw)) {
    const doneStates = new Set(['landed', 'completed', 'complete', 'done', 'finished', 'built']);
    for (const part of partsRaw) {
      const rec = asRecord(part);
      if (!rec) continue;
      const state = stringField(rec, ['status', 'state', 'progress']).toLowerCase();
      if (doneStates.has(state)) {
        const name = partName(part);
        if (name) found.push(name);
      }
    }
  }
  return uniqueNames(found);
}
export async function executeVerifyPlanAndSettleParts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const rootRaw = asRecord(input);
  if (!rootRaw) fail('RECEIPT_NOT_FOUND', 'Initial receipt is missing.');
  const root = rootRaw as Record<string, unknown>;
  const receiptRaw = hasKey(root, 'initial-receipt') ? root['initial-receipt'] : (root.initialReceipt !== undefined ? root.initialReceipt : root.receipt);
  const receipt = asRecord(receiptRaw);
  if (!receipt || Object.keys(receipt).length === 0) fail('RECEIPT_NOT_FOUND', 'Initial receipt is missing or empty.');
  const receiptRecord = receipt as Record<string, unknown>;
  const trackerRaw = hasKey(root, 'tracker-item') ? root['tracker-item'] : (root.trackerItem !== undefined ? root.trackerItem : root.tracker_item);
  let trackerItem = '';
  if (typeof trackerRaw === 'string') {
    trackerItem = trackerRaw.trim();
  } else {
    const trackerRec = asRecord(trackerRaw);
    if (trackerRec) {
      const idPart = stringField(trackerRec, ['id', 'item', 'key']);
      const textPart = stringField(trackerRec, ['trackerItem', 'text', 'title', 'description', 'value', 'name']);
      trackerItem = (idPart && textPart && textPart.indexOf(idPart) !== 0 ? idPart + ': ' + textPart : (textPart || idPart)).trim();
    }
  }
  if (!trackerItem) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item is missing or empty.');
  if (!hasKey(root, 'parts') || root.parts === undefined || root.parts === null) fail('INVALID_BUILD_REQUEST', 'Parts to build are missing.');
  const partsRaw = root.parts;
  const plannedParts = normalizeParts(partsRaw);
  const plannedNamesAll = namesFromList(plannedParts);
  if (plannedParts.length === 0 || plannedNamesAll.length === 0) fail('INVALID_BUILD_REQUEST', 'Parts to build are missing or empty.');
  const receiptItem = stringField(receiptRecord, ['item', 'id', 'ticket', 'trackerId']);
  if (!receiptItem) fail('INVALID_BUILD_REQUEST', 'Initial receipt does not identify a tracker item.');
  if (trackerItem.indexOf(receiptItem) === -1) fail('TRACKER_ITEM_NOT_FOUND', 'Tracker item does not match the initial receipt item.');
  const statusValues = [stringField(receiptRecord, ['status']), stringField(receiptRecord, ['receiptStatus']), stringField(receiptRecord, ['state'])].map((s) => s.toLowerCase());
  if (receiptRecord.cancelled === true || root.cancelled === true || statusValues.indexOf('cancelled') !== -1 || statusValues.indexOf('canceled') !== -1) fail('BUILD_CANCELLED', 'Build is cancelled.');
  if (receiptRecord.budgetCapExceeded === true || receiptRecord.budgetExceeded === true || root.budgetCapExceeded === true) fail('BUDGET_CAP_EXCEEDED', 'Budget cap has been exceeded.');
  const budgetRec = asRecord(receiptRecord.budget);
  const cap = numberField(receiptRecord, ['budgetCap', 'maxBudget', 'budgetLimit', 'budget_cap']) ?? (budgetRec ? numberField(budgetRec, ['cap', 'budgetCap', 'maxBudget', 'limit']) : null);
  const spent = numberField(receiptRecord, ['estimatedCost', 'currentCost', 'spent', 'budgetUsed', 'totalCost', 'cost']) ?? (budgetRec ? numberField(budgetRec, ['spent', 'used', 'estimatedCost', 'currentCost', 'cost']) : null);
  if (cap !== null && spent !== null && spent > cap) fail('BUDGET_CAP_EXCEEDED', 'Estimated cost exceeds the budget cap.');
  const receiptPartsRaw = receiptRecord.parts;
  if (Array.isArray(receiptPartsRaw) && receiptPartsRaw.length > 0) {
    const receiptNames = new Set(namesFromList(receiptPartsRaw).map((n) => n.toLowerCase()));
    const overlap = plannedNamesAll.some((n) => receiptNames.has(n.toLowerCase()));
    if (!overlap) fail('INVALID_BUILD_REQUEST', 'Parts to build do not match the plan in the initial receipt.');
  }
  const seen = new Set<string>();
  const dedupedParts: unknown[] = [];
  for (const part of plannedParts) {
    const name = partName(part);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    dedupedParts.push(part);
  }
  if (dedupedParts.length === 0) fail('INVALID_BUILD_REQUEST', 'Parts to build are missing or empty.');
  const mode = stringField(receiptRecord, ['mode']).toLowerCase();
  const receiptStatus = stringField(receiptRecord, ['receiptStatus']).toLowerCase();
  const landedNamesRaw = collectLanded(receiptRecord, partsRaw);
  const isResume = mode === 'resume' || mode === 'resumed' || receiptStatus === 'continue' || receiptStatus === 'resume' || receiptStatus === 'resumed' || receiptRecord.resumable === true || landedNamesRaw.length > 0;
  const landedSet = new Set((isResume ? landedNamesRaw : []).map((n) => n.toLowerCase()));
  const remainingParts: unknown[] = [];
  const skippedParts: unknown[] = [];
  for (const part of dedupedParts) {
    const name = partName(part).toLowerCase();
    if (landedSet.has(name)) skippedParts.push(part);
    else remainingParts.push(part);
  }
  const branch = stringField(receiptRecord, ['branch', 'requestedBranch']);
  const requestedBranch = stringField(receiptRecord, ['requestedBranch', 'branch']);
  const concurrencyValue = numberField(receiptRecord, ['concurrency']);
  const settledPlan: Record<string, unknown> = {
    item: receiptItem,
    name: stringField(receiptRecord, ['name']) || 'ui-build-factory',
    branch: branch,
    requestedBranch: requestedBranch,
    file: stringField(receiptRecord, ['file']) || 'build.json',
    from: stringField(receiptRecord, ['from', 'baseBranch', 'base']) || 'main',
    target: stringField(receiptRecord, ['target']) || 'production-web',
    mode: mode || (isResume ? 'resume' : 'initial'),
    status: 'settled',
    receiptStatus: receiptStatus || (isResume ? 'continue' : 'initial'),
    resumable: receiptRecord.resumable === true || isResume,
    concurrency: concurrencyValue !== null ? concurrencyValue : 4,
    trackerItem: trackerItem,
    parts: remainingParts,
    settledParts: remainingParts,
    toBuild: remainingParts,
    remainingParts: remainingParts,
    remainingPartNames: namesFromList(remainingParts),
    skippedParts: skippedParts,
    landedParts: skippedParts,
    skippedPartNames: namesFromList(skippedParts),
    landedPartNames: namesFromList(skippedParts),
    completedParts: skippedParts,
    plannedParts: dedupedParts,
    plannedPartNames: namesFromList(dedupedParts),
    totalParts: dedupedParts.length,
    remainingCount: remainingParts.length,
    skippedCount: skippedParts.length
  };
  return { 'settled-plan': settledPlan };
}
