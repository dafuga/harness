export async function executeSelectDueOccurrences(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const GRACE_MS = 3600000;
  const MINUTE_MS = 60000;
  const EXPECTED_SCOPE = 'schedules.serverfactory';
  const err = (code: string, message: string): Error => { const e: any = new Error(message); e.code = code; return e; };
  const isObj = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);
  const asObj = (v: unknown): Record<string, any> => (isObj(v) ? (v as Record<string, any>) : {});
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim().length > 0 ? v : undefined);
  const parseMs = (v: unknown): number | undefined => {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v < 100000000000 ? v * 1000 : v;
    if (typeof v === 'string' && v.trim().length > 0) { const t = Date.parse(v); return Number.isFinite(t) ? t : undefined; }
    return undefined;
  };
  const firstMs = (...vals: unknown[]): number | undefined => { for (const v of vals) { const t = parseMs(v); if (t !== undefined) return t; } return undefined; };
  const firstStr = (...vals: unknown[]): string | undefined => { for (const v of vals) { const s = str(v); if (s !== undefined) return s; } return undefined; };
  const occTimeMs = (id: string | undefined): number | undefined => {
    if (!id) return undefined;
    const digits = id.replace(/[^0-9]/g, '');
    if (digits.length < 12) return undefined;
    const year = Number(digits.slice(0, 4));
    const month = Number(digits.slice(4, 6));
    const day = Number(digits.slice(6, 8));
    const hour = Number(digits.slice(8, 10));
    const minute = Number(digits.slice(10, 12));
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return undefined;
    return Date.UTC(year, month - 1, day, hour, minute);
  };
  if (!isObj(input)) throw err('NO_VALID_LEASE', 'Missing input');
  const root = asObj(input);
  const context = root.validatedContext;
  if (!isObj(context)) throw err('NO_VALID_LEASE', 'Missing validatedContext');
  const ctx = asObj(context);
  const schedulesRaw = root.validatedSchedules;
  if (!isObj(schedulesRaw)) throw err('INVALID_SCHEDULE', 'Missing validatedSchedules');
  const schedules = asObj(schedulesRaw);
  const clockRaw = root.clock;
  if (clockRaw === undefined || clockRaw === null) throw err('NO_VALID_LEASE', 'Missing clock');
  const clock: Record<string, any> = isObj(clockRaw) ? asObj(clockRaw) : {};
  const nowMs = parseMs(clockRaw) ?? firstMs(clock.nowMs, clock.now_ms, clock.currentTimeMs, clock.timestampMs, clock.now, clock.iso, clock.currentTime, clock.timestamp, clock.time, clock.date, clock.currentMinute, ctx.nowMs, ctx.now, schedules.nowMs, schedules.now);
  if (nowMs === undefined) throw err('NO_VALID_LEASE', 'Unable to determine current time');
  const minuteStart = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
  const ctxLease = asObj(ctx.lease);
  const schLease = asObj(schedules.lease);
  const ctxReceipt = firstStr(ctx.receiptId, ctx.leaseReceiptId, ctxLease.receiptId, ctxLease.id);
  const schReceipt = firstStr(schedules.receiptId, schedules.leaseReceiptId, schLease.receiptId, schLease.id);
  if (!ctxReceipt && !schReceipt) throw err('MISSING_RECEIPT', 'Missing lease receipt');
  if (ctxReceipt && schReceipt && ctxReceipt !== schReceipt) throw err('NO_VALID_LEASE', 'Lease receipt mismatch');
  const ctxScope = str(ctx.scope);
  const schScope = str(schedules.scope);
  if ((ctxScope && ctxScope !== EXPECTED_SCOPE) || (schScope && schScope !== EXPECTED_SCOPE) || (ctxScope && schScope && ctxScope !== schScope)) throw err('SCOPE_MISMATCH', 'Scope mismatch');
  const ctxAccount = firstStr(ctx.accountId, ctx.account);
  const schAccount = firstStr(schedules.accountId, schedules.account);
  if (ctxAccount && schAccount && ctxAccount !== schAccount) throw err('SCOPE_MISMATCH', 'Account scope mismatch');
  if (ctx.trusted === false || schedules.trusted === false) throw err('NO_VALID_LEASE', 'Context is not trusted');
  const expiresAt = firstMs(ctx.expiresAt, ctx.leaseExpiresAt, ctxLease.expiresAt, schedules.expiresAt, schedules.leaseExpiresAt, schLease.expiresAt);
  if (expiresAt !== undefined && expiresAt <= nowMs) throw err('NO_VALID_LEASE', 'Lease expired');
  const issuedAt = firstMs(ctx.issuedAt, schedules.issuedAt);
  if (issuedAt !== undefined && issuedAt > nowMs) throw err('NO_VALID_LEASE', 'Lease issued in the future');
  const ctxLock = str(ctx.lockOwner);
  const schLock = str(schedules.lockOwner);
  if (ctxLock && schLock && ctxLock !== schLock) throw err('NO_VALID_LEASE', 'Lock owner mismatch');
  const ctxScheduleId = str(ctx.scheduleId);
  const schScheduleId = str(schedules.scheduleId);
  const topScheduleId = schScheduleId ?? ctxScheduleId ?? str(schedules.id);
  if (!topScheduleId) throw err('INVALID_SCHEDULE', 'Missing scheduleId');
  if (schedules.schedules !== undefined && !Array.isArray(schedules.schedules)) throw err('INVALID_SCHEDULE', 'schedules must be an array');
  if (schedules.reminders !== undefined && !Array.isArray(schedules.reminders)) throw err('INVALID_SCHEDULE', 'reminders must be an array');
  if (schedules.occurrences !== undefined && !Array.isArray(schedules.occurrences)) throw err('INVALID_SCHEDULE', 'occurrences must be an array');
  const scheduleList: unknown[] = Array.isArray(schedules.schedules) ? schedules.schedules : [];
  const reminderList: unknown[] = Array.isArray(schedules.reminders) ? schedules.reminders : [];
  const occurrenceList: unknown[] = Array.isArray(schedules.occurrences) ? schedules.occurrences : [];
  if (scheduleList.length === 0 && reminderList.length === 0 && occurrenceList.length === 0 && !str(schedules.occurrenceId)) throw err('INVALID_SCHEDULE', 'No schedule entries');
  for (const entry of scheduleList) { if (typeof entry === 'string') continue; if (!isObj(entry)) throw err('INVALID_SCHEDULE', 'Invalid schedule entry'); const e = asObj(entry); if (!firstStr(e.scheduleId, e.id)) throw err('INVALID_SCHEDULE', 'Schedule entry missing id'); if (e.occurrences !== undefined && !Array.isArray(e.occurrences)) throw err('INVALID_SCHEDULE', 'schedule occurrences must be an array'); }
  for (const entry of occurrenceList) { if (typeof entry !== 'string' && !isObj(entry)) throw err('INVALID_SCHEDULE', 'Invalid occurrence entry'); }
  const ctxOccurrenceId = str(ctx.occurrenceId);
  const schOccurrenceId = str(schedules.occurrenceId);
  if (ctxOccurrenceId && schOccurrenceId && ctxOccurrenceId !== schOccurrenceId) throw err('CHANGED_OCCURRENCE', 'Occurrence changed between context and schedules');
  if (ctxScheduleId && schScheduleId && ctxScheduleId !== schScheduleId) throw err('CHANGED_OCCURRENCE', 'Schedule changed between context and schedules');
  const hashFields = ['occurrenceHash', 'hash', 'checksum', 'occurrenceChecksum', 'occurrenceVersion'];
  for (const f of hashFields) { const a = ctx[f]; const b = schedules[f]; if (a !== undefined && b !== undefined && String(a) !== String(b)) throw err('CHANGED_OCCURRENCE', 'Occurrence fingerprint changed'); }
  if (ctx.changed === true || schedules.changed === true || ctx.occurrenceChanged === true || schedules.occurrenceChanged === true) throw err('CHANGED_OCCURRENCE', 'Occurrence marked changed');
  const checkDuplicates = (list: unknown[], mode: string): void => { const seen = new Set<string>(); for (const entry of list) { const e = asObj(entry); const key = mode === 'occ' ? firstStr(e.occurrenceId, e.id, typeof entry === 'string' ? entry : undefined) : firstStr(e.id, e.occurrenceId); if (!key) continue; if (seen.has(key)) throw err('DUPLICATE_OCCURRENCE', 'Duplicate occurrence'); seen.add(key); } };
  checkDuplicates(occurrenceList, 'occ');
  checkDuplicates(reminderList, 'reminder');
  for (const entry of scheduleList) { const e = asObj(entry); if (Array.isArray(e.occurrences)) checkDuplicates(e.occurrences, 'occ'); }
  const cronFieldMatches = (field: unknown, actual: number): boolean => { if (field === undefined || field === null || field === '*') return true; if (Array.isArray(field)) return field.some((v) => cronFieldMatches(v, actual)); if (typeof field === 'number') return field === actual; if (typeof field === 'string' && field.trim().length > 0 && Number.isFinite(Number(field))) return Number(field) === actual; return false; };
  const cronDueMs = (raw: Record<string, any>): number | undefined => { const d = new Date(nowMs); if (typeof raw.cron === 'string') { const parts = raw.cron.trim().split(' ').filter((p: string) => p.length > 0); if (parts.length >= 2) return cronFieldMatches(parts[0], d.getUTCMinutes()) && cronFieldMatches(parts[1], d.getUTCHours()) ? minuteStart : undefined; return undefined; } if (raw.minute === undefined && raw.hour === undefined) return undefined; return cronFieldMatches(raw.minute, d.getUTCMinutes()) && cronFieldMatches(raw.hour, d.getUTCHours()) ? minuteStart : undefined; };
  const designatedId = ctxOccurrenceId ?? schOccurrenceId;
  const byKey = new Map<string, any>();
  const addCandidate = (entry: unknown, parentScheduleId: string | undefined, source: string): void => { let raw: Record<string, any>; if (typeof entry === 'string') raw = { id: entry, occurrenceId: entry, scheduleId: entry }; else if (isObj(entry)) raw = asObj(entry); else return; let dueMs = firstMs(raw.dueAt, raw.scheduledAt, raw.dueTime, raw.due, raw.time, raw.timestamp, raw.at, raw.minuteTime, raw.nextDueAt); if (dueMs === undefined) dueMs = cronDueMs(raw); let occurrenceId = str(raw.occurrenceId); if (!occurrenceId && source === 'occurrences') occurrenceId = str(raw.id); if (!occurrenceId && source === 'reminders' && dueMs !== undefined) occurrenceId = designatedId ?? str(raw.id); if (!occurrenceId && source === 'schedule' && dueMs !== undefined) occurrenceId = designatedId ?? str(raw.id); if (!occurrenceId && dueMs !== undefined) occurrenceId = str(raw.id); if (!occurrenceId && dueMs === undefined) return; if (dueMs === undefined) dueMs = occTimeMs(occurrenceId); const scheduleId = firstStr(raw.scheduleId, parentScheduleId, topScheduleId); const key = occurrenceId ?? (String(scheduleId) + '|' + String(dueMs)); const existing = byKey.get(key); const mergedRaw = existing ? { ...existing.raw, ...raw } : { ...raw }; byKey.set(key, { raw: mergedRaw, occurrenceId, scheduleId, dueMs: dueMs ?? (existing ? existing.dueMs : undefined) }); };
  for (const r of reminderList) addCandidate(r, topScheduleId, 'reminders');
  for (const s of scheduleList) { const e = asObj(s); const parentId = firstStr(e.scheduleId, e.id, topScheduleId); if (Array.isArray(e.occurrences)) for (const o of e.occurrences) addCandidate(o, parentId, 'occurrences'); addCandidate(s, topScheduleId, 'schedule'); }
  for (const o of occurrenceList) addCandidate(o, topScheduleId, 'occurrences');
  let candidates: any[] = Array.from(byKey.values());
  if (designatedId && !candidates.some((c) => c.occurrenceId === designatedId)) { const synthDue = firstMs(schedules.dueAt, schedules.scheduledAt, ctx.dueAt, ctx.scheduledAt, occTimeMs(designatedId)) ?? minuteStart; candidates.push({ raw: { id: designatedId, occurrenceId: designatedId, scheduleId: topScheduleId, dueAt: new Date(synthDue).toISOString(), status: 'pending' }, occurrenceId: designatedId, scheduleId: topScheduleId, dueMs: synthDue }); }
  if (candidates.length === 0) throw err('INVALID_SCHEDULE', 'No occurrences could be derived from schedules');
  const designated = designatedId ? candidates.find((c) => c.occurrenceId === designatedId) : undefined;
  const statusOf = (v: unknown): string => (str(v) ?? '').toLowerCase();
  if (designated && (designated.raw.changed === true || designated.raw.occurrenceChanged === true)) throw err('CHANGED_OCCURRENCE', 'Occurrence marked changed');
  if (ctx.stale === true || schedules.stale === true || ctx.isStale === true || schedules.isStale === true || (designated && (statusOf(designated.raw.status) === 'stale' || statusOf(designated.raw.status) === 'superseded' || designated.raw.stale === true)) || statusOf(ctx.status) === 'stale' || statusOf(schedules.status) === 'stale') throw err('STALE_OCCURRENCE', 'Stale occurrence');
  const designatedDueMs = designated ? (designated.dueMs ?? firstMs(ctx.dueAt, schedules.dueAt, occTimeMs(designatedId))) : undefined;
  if (designated && designatedDueMs !== undefined && designatedDueMs < minuteStart - GRACE_MS) throw err('STALE_OCCURRENCE', 'Occurrence is stale');
  if (designated && designatedDueMs !== undefined && designatedDueMs < minuteStart && candidates.some((c) => c !== designated && c.dueMs !== undefined && c.dueMs > designatedDueMs && c.dueMs <= nowMs && (!c.scheduleId || !designated.scheduleId || c.scheduleId === designated.scheduleId))) throw err('STALE_OCCURRENCE', 'Occurrence superseded by a newer occurrence');
  const sent = new Set<string>();
  const sentFields = ['sentOccurrenceIds', 'alreadySentOccurrenceIds', 'processedOccurrenceIds', 'handledOccurrenceIds', 'alreadySelectedOccurrenceIds', 'sentOccurrences'];
  for (const src of [ctx, schedules]) { for (const f of sentFields) { const v = src[f]; if (Array.isArray(v)) { for (const e of v) { const s = typeof e === 'string' ? e : firstStr(asObj(e).occurrenceId, asObj(e).id); if (s) sent.add(s); } } } }
  const dueOccurrences: Record<string, unknown>[] = [];
  for (const c of candidates) { if (c.scheduleId && topScheduleId && c.scheduleId !== topScheduleId && c.scheduleId !== ctxScheduleId) continue; if (c.occurrenceId && sent.has(c.occurrenceId)) continue; const st = statusOf(c.raw.status); if (st === 'sent' || st === 'processed' || st === 'completed' || st === 'done' || st === 'cancelled' || st === 'canceled' || st === 'stale' || st === 'superseded') continue; if (c.raw.sentAt !== undefined || c.raw.sent === true || c.raw.alreadySent === true) continue; let isDue = false; if (c.dueMs !== undefined) isDue = c.dueMs <= nowMs && c.dueMs >= minuteStart - GRACE_MS; else if (c.occurrenceId && designatedId && c.occurrenceId === designatedId) isDue = true; else if (c.raw.due === true || c.raw.isDue === true) isDue = true; if (!isDue) continue; const item: Record<string, any> = { ...c.raw }; item.occurrenceId = c.occurrenceId ?? designatedId; item.scheduleId = c.scheduleId ?? topScheduleId; item.dueAt = str(c.raw.dueAt) ?? new Date(c.dueMs ?? minuteStart).toISOString(); if (!str(item.status)) item.status = 'due'; dueOccurrences.push(item); }
  return { dueOccurrences };
}
