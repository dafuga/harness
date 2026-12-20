type Rec = Record<string, unknown>;
function failWith(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function toStr(v: unknown): string | null { return typeof v === 'string' && v.length > 0 ? v : null; }
function toNum(v: unknown): number | null { if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); return Number.isFinite(n) ? n : null; } return null; }
function sources(rec: Rec): Rec[] { const out: Rec[] = [rec]; const keys = ['quota', 'usage', 'limits', 'quotaLimits', 'windows', 'meters']; for (const k of keys) { const v = rec[k]; if (isRec(v)) out.push(v); } return out; }
function pickNum(rec: Rec, keys: string[]): number | null { for (const src of sources(rec)) { for (const k of keys) { const n = toNum(src[k]); if (n !== null) return n; } const wins: Rec[] = []; if (isRec(src['session'])) wins.push(src['session'] as Rec); if (isRec(src['weekly'])) wins.push(src['weekly'] as Rec); for (const w of wins) { for (const k of keys) { const n = toNum(w[k]); if (n !== null) return n; } } } return null; }
function pickStr(rec: Rec, keys: string[]): string | null { for (const src of sources(rec)) { for (const k of keys) { const s = toStr(src[k]); if (s !== null) return s; } } return null; }
function pickWindowStr(rec: Rec, windowName: string, flatKeys: string[], nestedKeys: string[]): string | null { for (const src of sources(rec)) { const w = src[windowName]; if (isRec(w)) { for (const k of nestedKeys) { const s = toStr(w[k]); if (s !== null) return s; } } for (const k of flatKeys) { const s = toStr(src[k]); if (s !== null) return s; } } return null; }
function scalePct(v: number): number { if (v <= 0) return 0; if (v <= 1) return v * 100; if (v >= 100) return 100; return v; }
function remaining(rec: Rec, remKeys: string[], usedKeys: string[]): number | null { const r = pickNum(rec, remKeys); if (r !== null) return scalePct(r); const u = pickNum(rec, usedKeys); if (u !== null) return scalePct(100 - scalePct(u)); return null; }
function isUnreadable(rec: Rec): boolean { if (rec['readable'] === false || rec['isReadable'] === false || rec['measured'] === false || rec['canMeasure'] === false || rec['unreadable'] === true) return true; const st = (toStr(rec['status']) || toStr(rec['state']) || toStr(rec['measurementStatus']) || '').toLowerCase(); if (st.indexOf('not') >= 0 || st.indexOf('unread') >= 0 || st.indexOf('unavailable') >= 0 || st.indexOf('error') >= 0 || st.indexOf('failed') >= 0) return true; if (rec['error']) return true; return false; }
export async function executeBuildBreakdown(input: Record<string, unknown>): Promise<Record<string, unknown>> {
if (!isRec(input)) failWith('NOT_MEASURED', 'deduplicated-readings is required');
const raw = input['deduplicated-readings'] !== undefined ? input['deduplicated-readings'] : (input['deduplicatedReadings'] !== undefined ? input['deduplicatedReadings'] : input['readings']);
if (raw === undefined || raw === null || !Array.isArray(raw)) failWith('NOT_MEASURED', 'deduplicated-readings is required and must be an array');
const readings = raw as unknown[];
const bySub = new Map<string, { rec: Rec; ts: number; index: number }>();
readings.forEach((entry, index) => { if (!isRec(entry)) return; const subId = toStr(entry['subscriptionId']) || toStr(entry['subscription_id']) || toStr(entry['subscriptionID']) || toStr(entry['subId']); if (!subId) return; const tsRaw = toStr(entry['timestamp']) || toStr(entry['time']) || toStr(entry['updatedAt']); const parsed = tsRaw ? Date.parse(tsRaw) : NaN; const ts = Number.isFinite(parsed) ? parsed : -1; const prev = bySub.get(subId); if (!prev || ts > prev.ts || (ts === prev.ts && index > prev.index)) bySub.set(subId, { rec: entry, ts: ts, index: index }); });
if (readings.length > 0 && bySub.size === 0) failWith('SUBSCRIPTION_NOT_MEASURED', 'No subscription readings could be measured');
const sortedIds = Array.from(bySub.keys()).sort();
const breakdown: Record<string, unknown>[] = [];
const resetTimes: Record<string, unknown> = {};
for (const subId of sortedIds) {
const rec = bySub.get(subId)!.rec;
const sessionRaw = remaining(rec, ['sessionPercentRemaining', 'sessionRemainingPercent', 'sessionPercentLeft', 'sessionRemainingPct', 'sessionPercent', 'sessionQuotaRemainingPercent', 'session_percent_remaining'], ['sessionPercentUsed', 'sessionUsedPercent', 'sessionUsagePercent', 'sessionPercentConsumed', 'sessionUsedPct', 'session_percent_used']);
const weeklyRaw = remaining(rec, ['weeklyPercentRemaining', 'weeklyRemainingPercent', 'weeklyPercentLeft', 'weeklyRemainingPct', 'weeklyPercent', 'weeklyQuotaRemainingPercent', 'weekly_percent_remaining'], ['weeklyPercentUsed', 'weeklyUsedPercent', 'weeklyUsagePercent', 'weeklyPercentConsumed', 'weeklyUsedPct', 'weekly_percent_used']);
const measured = !isUnreadable(rec) && (sessionRaw !== null || weeklyRaw !== null);
const sessionRemaining = measured ? sessionRaw : null;
const weeklyRemaining = measured ? weeklyRaw : null;
const sessionResetAt = measured ? pickWindowStr(rec, 'session', ['sessionResetAt', 'sessionResetsAt', 'sessionResetTime', 'session_reset_at'], ['resetAt', 'resetsAt', 'resetTime', 'sessionResetAt', 'nextResetAt']) : null;
const weeklyResetAt = measured ? pickWindowStr(rec, 'weekly', ['weeklyResetAt', 'weeklyResetsAt', 'weeklyResetTime', 'weekly_reset_at'], ['resetAt', 'resetsAt', 'resetTime', 'weeklyResetAt', 'nextResetAt']) : null;
const genericResetAt = measured ? pickStr(rec, ['nextResetAt', 'nextReset', 'nextResetTime', 'resetAt', 'resetTime', 'resetsAt', 'next_reset_at']) : null;
const resetCandidates: string[] = [];
if (sessionResetAt) resetCandidates.push(sessionResetAt);
if (weeklyResetAt && resetCandidates.indexOf(weeklyResetAt) < 0) resetCandidates.push(weeklyResetAt);
if (genericResetAt && resetCandidates.indexOf(genericResetAt) < 0) resetCandidates.push(genericResetAt);
let nextResetAt: string | null = null;
if (resetCandidates.length > 0) { const sortedResets = resetCandidates.slice().sort((a, b) => { const pa = Date.parse(a); const pb = Date.parse(b); const va = Number.isFinite(pa) ? pa : Number.MAX_SAFE_INTEGER; const vb = Number.isFinite(pb) ? pb : Number.MAX_SAFE_INTEGER; return va - vb; }); nextResetAt = sortedResets[0]; }
const sessionLow = sessionRemaining !== null && sessionRemaining < 20;
const weeklyLow = weeklyRemaining !== null && weeklyRemaining < 20;
const low = sessionLow || weeklyLow;
const flags: string[] = [];
if (!measured) flags.push('not-measured');
if (low) flags.push('low');
const status = measured ? 'ready' : 'not-measured';
breakdown.push({ subscriptionId: subId, accountId: toStr(rec['accountId']) || toStr(rec['account_id']), machineId: toStr(rec['machineId']) || toStr(rec['machine_id']), plan: toStr(rec['plan']), seats: toNum(rec['seats']), timestamp: toStr(rec['timestamp']) || toStr(rec['updatedAt']), status: status, state: status, measured: measured, label: measured ? 'Ready' : 'Not measured', display: measured ? 'Ready' : 'Not measured', sessionPercentRemaining: sessionRemaining, sessionRemainingPercent: sessionRemaining, weeklyPercentRemaining: weeklyRemaining, weeklyRemainingPercent: weeklyRemaining, sessionUsagePercent: sessionRemaining !== null ? 100 - sessionRemaining : null, weeklyUsagePercent: weeklyRemaining !== null ? 100 - weeklyRemaining : null, sessionLow: sessionLow, weeklyLow: weeklyLow, low: low, isLow: low, flags: flags, sessionResetAt: sessionResetAt, weeklyResetAt: weeklyResetAt, nextResetAt: nextResetAt, nextReset: nextResetAt, resetAt: nextResetAt, error: measured ? null : 'SUBSCRIPTION_NOT_MEASURED', errorCode: measured ? null : 'SUBSCRIPTION_NOT_MEASURED' });
resetTimes[subId] = nextResetAt;
}
return { breakdown: breakdown, 'reset-times': resetTimes };
}
