type ReceiptInfo = {
  scheduleId?: string;
  occurrenceId?: string;
  dueAt?: string;
  accountId?: string;
  scope?: string;
  receiptId?: string;
  leaseReceiptId?: string;
  lockOwner?: string;
  typeValue?: string;
  negative: boolean;
  flagFalse: boolean;
  at?: string;
};
type IntentInfo = {
  scheduleId: string;
  occurrenceId: string;
  dueAt: string;
  accountId: string;
  scope: string;
  receiptId: string;
  lockOwner: string;
};
function fail(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function strField(obj: Record<string, unknown>, names: string[]): string | undefined {
  for (const name of names) {
    const value = obj[name];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed !== '') return trimmed;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}
function unwrap(obj: Record<string, unknown>): Record<string, unknown> {
  const keys = ['receipt', 'data', 'result', 'confirmation'];
  for (const key of keys) {
    const nested = obj[key];
    if (isRecord(nested)) {
      const probe = strField(nested, ['scheduleId', 'occurrenceId', 'receiptId', 'scope', 'status']);
      if (probe !== undefined) return { ...obj, ...nested };
    }
  }
  return obj;
}
function asArray(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return [value];
  return undefined;
}
function tokensFor(category: string): string[] {
  if (category === 'send') return ['send', 'reminder', 'sent'];
  if (category === 'run') return ['run', 'start', 'started'];
  return ['lastran', 'record', 'mutation', 'recorded'];
}
function typeMatches(typeValue: string | undefined, category: string): boolean {
  if (!typeValue) return true;
  const lower = typeValue.toLowerCase();
  return tokensFor(category).some(function (token) { return lower.includes(token); });
}
function timeOf(value: string | undefined): number {
  if (!value) return NaN;
  return Date.parse(value);
}
function sameTime(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = timeOf(a);
  const tb = timeOf(b);
  return !Number.isNaN(ta) && !Number.isNaN(tb) && ta === tb;
}
function normalizeIntent(raw: unknown, category: string): IntentInfo {
  if (!isRecord(raw)) throw fail('INVALID_SCHEDULE', 'intent must be an object');
  const obj = unwrap(raw);
  const scheduleId = strField(obj, ['scheduleId', 'schedule_id', 'schedule']);
  const occurrenceId = strField(obj, ['occurrenceId', 'occurrence_id', 'occurrence']);
  const dueAt = strField(obj, ['dueAt', 'due_at', 'scheduledAt', 'scheduledFor']);
  const accountId = strField(obj, ['accountId', 'account_id', 'account']);
  const scope = strField(obj, ['scope']);
  if (!scheduleId || !occurrenceId || !dueAt || !accountId || !scope) {
    throw fail('INVALID_SCHEDULE', 'intent missing schedule, occurrence, dueAt, account or scope');
  }
  if (Number.isNaN(timeOf(dueAt))) throw fail('INVALID_SCHEDULE', 'intent dueAt is invalid');
  const receiptId = strField(obj, ['receiptId', 'leaseReceiptId', 'leaseId', 'lease_receipt_id']);
  const lockOwner = strField(obj, ['lockOwner', 'lock_owner', 'owner', 'lockedBy']);
  if (!receiptId || !lockOwner) throw fail('NO_VALID_LEASE', 'intent missing lease receipt or lock owner');
  const typeValue = strField(obj, ['type', 'kind', 'action']);
  if (!typeMatches(typeValue, category)) throw fail('INVALID_SCHEDULE', 'intent type does not match category');
  return { scheduleId: scheduleId, occurrenceId: occurrenceId, dueAt: dueAt, accountId: accountId, scope: scope, receiptId: receiptId, lockOwner: lockOwner };
}
function receiptInfo(raw: unknown): ReceiptInfo {
  if (!isRecord(raw)) return { negative: false, flagFalse: false };
  const obj = unwrap(raw);
  const statusValue = strField(obj, ['status', 'state', 'outcome', 'result']);
  const lower = statusValue ? statusValue.toLowerCase() : '';
  const badWords = ['fail', 'refus', 'reject', 'pending', 'invalid', 'error', 'denied', 'unconfirm', 'notconfirm', 'not_confirmed', 'not-confirmed'];
  const negative = badWords.some(function (word) { return lower.includes(word); });
  const flagFalse = obj.confirmed === false || obj.ok === false || obj.success === false;
  return {
    scheduleId: strField(obj, ['scheduleId', 'schedule_id', 'schedule']),
    occurrenceId: strField(obj, ['occurrenceId', 'occurrence_id', 'occurrence']),
    dueAt: strField(obj, ['dueAt', 'due_at', 'scheduledAt', 'scheduledFor']),
    accountId: strField(obj, ['accountId', 'account_id', 'account']),
    scope: strField(obj, ['scope']),
    receiptId: strField(obj, ['receiptId', 'confirmationId', 'receipt_id']),
    leaseReceiptId: strField(obj, ['leaseReceiptId', 'intentReceiptId', 'leaseId', 'forReceiptId']),
    lockOwner: strField(obj, ['lockOwner', 'lock_owner', 'owner', 'lockedBy']),
    typeValue: strField(obj, ['type', 'kind', 'action']),
    negative: negative,
    flagFalse: flagFalse,
    at: strField(obj, ['sentAt', 'startedAt', 'recordedAt', 'confirmedAt', 'receiptAt', 'completedAt', 'timestamp', 'at'])
  };
}
function findConfirmed(intent: IntentInfo, rawReceipts: unknown, category: string): ReceiptInfo {
  const receipts = asArray(rawReceipts);
  if (!receipts || receipts.length === 0) throw fail('MISSING_RECEIPT', 'missing receipt for ' + intent.occurrenceId);
  const candidates = receipts.map(receiptInfo);
  for (const cand of candidates) {
    if (cand.negative || cand.flagFalse) continue;
    if (!typeMatches(cand.typeValue, category)) continue;
    const linked = cand.occurrenceId === intent.occurrenceId || cand.leaseReceiptId === intent.receiptId || cand.receiptId === intent.receiptId;
    if (!linked) continue;
    if (cand.occurrenceId !== undefined && cand.occurrenceId !== intent.occurrenceId) continue;
    if (cand.scheduleId !== undefined && cand.scheduleId !== intent.scheduleId) continue;
    if (cand.accountId !== undefined && cand.accountId !== intent.accountId) continue;
    if (cand.scope !== undefined && cand.scope !== intent.scope) continue;
    if (cand.dueAt !== undefined && !sameTime(cand.dueAt, intent.dueAt)) continue;
    if (cand.leaseReceiptId !== undefined && cand.leaseReceiptId !== intent.receiptId) continue;
    if (cand.lockOwner !== undefined && cand.lockOwner !== intent.lockOwner) continue;
    return cand;
  }
  let scopeMismatch = false;
  let leaseMismatch = false;
  let changed = false;
  let stale = false;
  for (const cand of candidates) {
    const near = cand.scheduleId === intent.scheduleId || cand.occurrenceId === intent.occurrenceId || cand.leaseReceiptId === intent.receiptId || cand.receiptId === intent.receiptId;
    if (!near) continue;
    if (cand.scope !== undefined && cand.scope !== intent.scope) scopeMismatch = true;
    if (cand.accountId !== undefined && cand.accountId !== intent.accountId) scopeMismatch = true;
    if (cand.leaseReceiptId !== undefined && cand.leaseReceiptId !== intent.receiptId) leaseMismatch = true;
    if (cand.lockOwner !== undefined && cand.lockOwner !== intent.lockOwner) leaseMismatch = true;
    if (cand.occurrenceId === intent.occurrenceId && cand.dueAt !== undefined && !sameTime(cand.dueAt, intent.dueAt)) changed = true;
    if (cand.occurrenceId !== undefined && cand.occurrenceId !== intent.occurrenceId && cand.scheduleId === intent.scheduleId) {
      const candTime = timeOf(cand.dueAt);
      const intentTime = timeOf(intent.dueAt);
      if (!Number.isNaN(candTime) && candTime < intentTime) stale = true;
      else if (cand.occurrenceId < intent.occurrenceId) stale = true;
      else changed = true;
    }
    if (cand.scheduleId !== undefined && cand.scheduleId !== intent.scheduleId && cand.occurrenceId === intent.occurrenceId) changed = true;
  }
  if (scopeMismatch) throw fail('SCOPE_MISMATCH', 'receipt scope does not match intent scope');
  if (leaseMismatch) throw fail('NO_VALID_LEASE', 'receipt lease does not match intent lease');
  if (changed) throw fail('CHANGED_OCCURRENCE', 'receipt confirms a changed occurrence');
  if (stale) throw fail('STALE_OCCURRENCE', 'receipt confirms a stale occurrence');
  throw fail('MISSING_RECEIPT', 'missing receipt for ' + intent.occurrenceId);
}
function confirmCategory(intents: unknown[], rawReceipts: unknown, category: string): Array<{ intent: IntentInfo; receipt: ReceiptInfo }> {
  const seen = new Set<string>();
  const normalized = intents.map(function (raw) { return normalizeIntent(raw, category); });
  for (const intent of normalized) {
    const key = intent.scheduleId + '|' + intent.occurrenceId;
    if (seen.has(key)) throw fail('DUPLICATE_OCCURRENCE', 'duplicate occurrence ' + intent.occurrenceId);
    seen.add(key);
  }
  const results: Array<{ intent: IntentInfo; receipt: ReceiptInfo }> = [];
  for (const intent of normalized) {
    const receipt = findConfirmed(intent, rawReceipts, category);
    results.push({ intent: intent, receipt: receipt });
  }
  return results;
}
export async function executeConfirmReceiptedOutcomes(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) throw fail('INVALID_SCHEDULE', 'input must be an object');
  const sendRaw = input.sendIntents;
  const runRaw = input.runIntents;
  const mutationRaw = input.mutationIntents;
  const sendList = asArray(sendRaw);
  const runList = asArray(runRaw);
  const mutationList = asArray(mutationRaw);
  if (sendRaw !== undefined && sendList === undefined) throw fail('INVALID_SCHEDULE', 'sendIntents must be an array');
  if (runRaw !== undefined && runList === undefined) throw fail('INVALID_SCHEDULE', 'runIntents must be an array');
  if (mutationRaw !== undefined && mutationList === undefined) throw fail('INVALID_SCHEDULE', 'mutationIntents must be an array');
  const anyPresent = (sendList !== undefined && sendList.length > 0) || (runList !== undefined && runList.length > 0) || (mutationList !== undefined && mutationList.length > 0);
  if (!anyPresent) throw fail('INVALID_SCHEDULE', 'no schedule intents supplied');
  const output: Record<string, unknown> = {};
  if (sendList !== undefined && sendList.length > 0) {
    const pairs = confirmCategory(sendList, input.sendReceipts, 'send');
    output['reminder-sent'] = pairs.map(function (pair) {
      return {
        type: 'schedules.reminder.sent',
        kind: 'schedules.reminder.sent',
        action: 'schedules.reminder.sent',
        scheduleId: pair.intent.scheduleId,
        occurrenceId: pair.intent.occurrenceId,
        dueAt: pair.intent.dueAt,
        accountId: pair.intent.accountId,
        scope: pair.intent.scope,
        receiptId: pair.receipt.receiptId || pair.receipt.leaseReceiptId || pair.intent.receiptId,
        leaseReceiptId: pair.intent.receiptId,
        lockOwner: pair.intent.lockOwner,
        status: 'sent',
        sentAt: pair.receipt.at || pair.intent.dueAt
      };
    });
  }
  if (runList !== undefined && runList.length > 0) {
    const pairs = confirmCategory(runList, input.runReceipts, 'run');
    output['job-started'] = pairs.map(function (pair) {
      return {
        type: 'schedules.run.started',
        kind: 'schedules.run.started',
        action: 'schedules.run.started',
        scheduleId: pair.intent.scheduleId,
        occurrenceId: pair.intent.occurrenceId,
        dueAt: pair.intent.dueAt,
        accountId: pair.intent.accountId,
        scope: pair.intent.scope,
        receiptId: pair.receipt.receiptId || pair.receipt.leaseReceiptId || pair.intent.receiptId,
        leaseReceiptId: pair.intent.receiptId,
        lockOwner: pair.intent.lockOwner,
        status: 'started',
        startedAt: pair.receipt.at || pair.intent.dueAt
      };
    });
  }
  if (mutationList !== undefined && mutationList.length > 0) {
    confirmCategory(mutationList, input.mutationReceipts, 'mutation');
  }
  return output;
}
