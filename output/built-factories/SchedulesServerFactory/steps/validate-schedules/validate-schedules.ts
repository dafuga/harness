export async function executeValidateSchedules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const fail = (code: string, message: string): Error => { const e = new Error(code + ': ' + message) as Error & { code: string }; e.code = code; return e; };
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string | undefined => typeof v === 'string' && v.trim().length > 0 ? v : undefined;
const t = (v: unknown): number | undefined => { if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim().length > 0) { const n = Date.parse(v); return Number.isNaN(n) ? undefined : n; } return undefined; };
const tzOf = (v: unknown): unknown => { if (typeof v === 'string') return v; if (isRec(v)) return s(v.name) ?? s(v.id) ?? s(v.value) ?? s(v.timezone) ?? v; return v; };
const checkFlags = (r: Record<string, unknown>): void => {
if (r.staleOccurrence === true || r.occurrenceStale === true || r.stale === true) throw fail('STALE_OCCURRENCE', 'occurrence is stale');
const st = (s(r.occurrenceStatus) ?? s(r.status) ?? '').toLowerCase();
if (st === 'stale' || st === 'expired') throw fail('STALE_OCCURRENCE', 'occurrence is stale');
if (r.occurrenceChanged === true || r.changedOccurrence === true) throw fail('CHANGED_OCCURRENCE', 'occurrence changed');
if (st === 'changed' || st === 'modified' || st === 'superseded') throw fail('CHANGED_OCCURRENCE', 'occurrence changed');
if (r.duplicateOccurrence === true || st === 'duplicate') throw fail('DUPLICATE_OCCURRENCE', 'occurrence duplicated');
const exp = s(r.expectedOccurrenceId); const cur = s(r.occurrenceId);
if (exp !== undefined && cur !== undefined && exp !== cur) throw fail('CHANGED_OCCURRENCE', 'expected occurrence does not match');
};
if (!isRec(input)) throw fail('NO_VALID_LEASE', 'input is required');
const ctxRaw = input.validatedContext ?? input.context ?? input.validationContext ?? input.leaseContext;
if (!isRec(ctxRaw)) throw fail('NO_VALID_LEASE', 'validatedContext is required');
const ctx = ctxRaw;
checkFlags(ctx);
const scope = s(ctx.scope) ?? s(ctx.accountScope);
if (scope !== undefined && scope.toLowerCase() !== 'schedules.serverfactory') throw fail('SCOPE_MISMATCH', 'scope does not match schedules.serverfactory');
if ('scope' in ctx && scope === undefined) throw fail('SCOPE_MISMATCH', 'scope is invalid');
const receiptRaw = ctx.receiptId ?? ctx.leaseReceiptId ?? ctx.receipt_id ?? ctx.leaseId ?? ctx.lease_id ?? ctx.receipt;
let receiptId: string | undefined;
if (typeof receiptRaw === 'string' && receiptRaw.trim().length > 0) receiptId = receiptRaw;
else if (isRec(receiptRaw)) receiptId = s(receiptRaw.id) ?? s(receiptRaw.receiptId) ?? s(receiptRaw.leaseReceiptId);
if (receiptId === undefined) throw fail('MISSING_RECEIPT', 'receiptId is required');
if (ctx.trusted === false || ctx.valid === false || ctx.isValid === false) throw fail('NO_VALID_LEASE', 'lease is not trusted');
const ctxStatus = (s(ctx.status) ?? '').toLowerCase();
if (ctxStatus === 'invalid' || ctxStatus === 'revoked' || ctxStatus === 'untrusted') throw fail('NO_VALID_LEASE', 'lease is not valid');
const nowRef = (typeof ctx.nowMs === 'number' && Number.isFinite(ctx.nowMs) ? ctx.nowMs : undefined) ?? t(ctx.now) ?? t(ctx.validatedAt) ?? t(ctx.currentTime) ?? Date.now();
const occExp = t(ctx.occurrenceExpiresAt) ?? t(ctx.occurrenceExpiry);
if (occExp !== undefined && occExp <= nowRef) throw fail('STALE_OCCURRENCE', 'occurrence expired');
const leaseExp = t(ctx.expiresAt) ?? t(ctx.leaseExpiresAt) ?? t(ctx.validUntil);
if (leaseExp !== undefined && leaseExp <= nowRef) throw fail('NO_VALID_LEASE', 'lease expired');
let remindersRaw: unknown = input.reminders;
if (remindersRaw === undefined) remindersRaw = input.reminderList;
let jobsRaw: unknown = input.jobs;
if (jobsRaw === undefined) jobsRaw = input.recurringJobs ?? input.jobList;
if (!Array.isArray(remindersRaw) || !Array.isArray(jobsRaw)) throw fail('INVALID_SCHEDULE', 'reminders and jobs must be arrays');
const ctxOcc = s(ctx.occurrenceId);
const ctxSched = s(ctx.scheduleId);
const ctxTz = ctx.timezone ?? ctx.timeZone ?? ctx.tz;
const normalize = (list: unknown[], kind: 'reminder' | 'job'): Record<string, unknown>[] => {
const seenIds = new Set<string>();
const seenOcc = new Set<string>();
return list.map((item, index) => {
let rec: Record<string, unknown>;
if (typeof item === 'string' || typeof item === 'number') rec = { id: item };
else if (isRec(item)) rec = item;
else throw fail('INVALID_SCHEDULE', kind + ' at index ' + index + ' must be an object');
checkFlags(rec);
const recOcc = s(rec.occurrenceId) ?? s(rec.occurrence_id);
const itemOccExp = t(rec.occurrenceExpiresAt) ?? t(rec.occurrenceExpiry);
if (itemOccExp !== undefined && itemOccExp <= nowRef) throw fail('STALE_OCCURRENCE', 'schedule occurrence expired');
const itemExp = t(rec.expiresAt);
if (itemExp !== undefined && recOcc !== undefined && itemExp <= nowRef) throw fail('STALE_OCCURRENCE', 'schedule occurrence expired');
const recSched = s(rec.scheduleId);
if (recOcc !== undefined && ctxOcc !== undefined && recSched !== undefined && ctxSched !== undefined && recSched === ctxSched && recOcc !== ctxOcc) throw fail('CHANGED_OCCURRENCE', 'occurrence changed for schedule');
const changedFrom = s(rec.changedFromOccurrenceId) ?? s(rec.originalOccurrenceId);
if (changedFrom !== undefined && recOcc !== undefined && changedFrom !== recOcc) throw fail('CHANGED_OCCURRENCE', 'occurrence changed');
const idRaw = rec.id ?? rec.scheduleId ?? rec.reminderId ?? rec.jobId ?? rec.uid ?? rec.key;
if (idRaw === undefined || idRaw === null || (typeof idRaw === 'string' && idRaw.trim().length === 0)) throw fail('INVALID_SCHEDULE', kind + ' id is required');
const idStr = String(idRaw);
if (seenIds.has(idStr)) throw fail('DUPLICATE_OCCURRENCE', 'duplicate ' + kind + ' id ' + idStr);
seenIds.add(idStr);
if (recOcc !== undefined && recOcc !== ctxOcc) { if (seenOcc.has(recOcc)) throw fail('DUPLICATE_OCCURRENCE', 'duplicate occurrenceId ' + recOcc); seenOcc.add(recOcc); }
const tzRaw = rec.timezone ?? rec.timeZone ?? rec.tz ?? ctxTz;
const recurrenceRaw = rec.recurrence ?? rec.recurring ?? rec.repeat ?? rec.scheduleRecurrence ?? null;
const out: Record<string, unknown> = { ...rec };
out.id = idRaw;
out.scheduleId = s(rec.scheduleId) ?? idStr;
out.kind = kind === 'reminder' ? 'reminder' : 'recurring_job';
out.type = s(rec.type) ?? out.kind;
out.source = kind === 'reminder' ? 'reminders' : 'jobs';
out.timezone = tzOf(tzRaw) ?? null;
out.recurrence = recurrenceRaw;
if (recOcc !== undefined && out.occurrenceId === undefined) out.occurrenceId = rec.occurrenceId ?? rec.occurrence_id;
return out;
});
};
const reminders = normalize(remindersRaw, 'reminder');
const jobs = normalize(jobsRaw, 'job');
const schedules = [...reminders, ...jobs];
const reminderIds = reminders.map((r) => r.id);
const jobIds = jobs.map((r) => r.id);
const validatedSchedules: Record<string, unknown> = {
account: ctx.account ?? ctx.accountId ?? null,
accountId: ctx.accountId ?? ctx.account ?? null,
scope: scope ?? 'schedules.serverfactory',
receiptId: receiptId,
leaseReceiptId: receiptId,
lockOwner: s(ctx.lockOwner) ?? null,
scheduleId: ctxSched ?? null,
occurrenceId: ctxOcc ?? null,
validatedAt: s(ctx.validatedAt) ?? s(ctx.now) ?? null,
issuedAt: s(ctx.issuedAt) ?? null,
expiresAt: s(ctx.expiresAt) ?? null,
timezone: tzOf(ctxTz) ?? null,
reminders: reminders,
jobs: jobs,
recurringJobs: jobs,
schedules: schedules,
items: schedules,
reminderIds: reminderIds,
jobIds: jobIds,
recurringJobIds: jobIds,
scheduleIds: schedules.map((r) => r.scheduleId ?? r.id),
reminderCount: reminders.length,
jobCount: jobs.length,
recurringJobCount: jobs.length,
count: schedules.length,
totalCount: schedules.length
};
return { validatedSchedules: validatedSchedules };
}