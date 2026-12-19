type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function txt(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}
function pick(obj: Rec, keys: string[]): string {
  for (const k of keys) { const s = txt(obj[k]); if (s) return s; }
  return '';
}
function list(v: unknown): string[] {
  if (typeof v === 'string') { const s = v.trim(); return s ? [s] : []; }
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) { const s = txt(x); if (s) out.push(s); }
  return out;
}
function boolOf(obj: Rec, key: string): boolean | undefined {
  const v = obj[key];
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (t === 'true') return true;
    if (t === 'false') return false;
  }
  if (v === 1) return true;
  if (v === 0) return false;
  return undefined;
}
function anyTrue(obj: Rec, keys: string[]): boolean {
  return keys.some((k) => boolOf(obj, k) === true);
}
function hasReceipt(obj: Rec): boolean {
  for (const k of ['hostReceipt', 'host_receipt', 'receipt', 'hostReceiptId', 'receiptId', 'receiptReference']) {
    const v = obj[k];
    if (v === true) return true;
    if (txt(v)) return true;
    if (isRec(v) && Object.keys(v).length > 0) return true;
    if (Array.isArray(v) && v.length > 0) return true;
  }
  return false;
}
function parseNow(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number' && Number.isFinite(v)) { const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; }
  if (typeof v === 'string' && v.trim()) { const d = new Date(v.trim()); return Number.isNaN(d.getTime()) ? null : d; }
  if (isRec(v)) {
    for (const k of ['iso', 'timestamp', 'time', 'date', 'value', 'now']) {
      const d = parseNow(v[k]);
      if (d) return d;
    }
  }
  return null;
}
function lastSundayDay(year: number, monthIdx: number, lastDay: number): number {
  const dow = new Date(Date.UTC(year, monthIdx, lastDay)).getUTCDay();
  return lastDay - dow;
}
function isNightInLisbon(d: Date): boolean {
  const y = d.getUTCFullYear();
  const start = Date.UTC(y, 2, lastSundayDay(y, 2, 31), 1, 0, 0);
  const end = Date.UTC(y, 9, lastSundayDay(y, 9, 31), 1, 0, 0);
  const t = d.getTime();
  const offset = t >= start && t < end ? 2 : 1;
  const h = (d.getUTCHours() + offset) % 24;
  return h >= 22 || h < 8;
}
export async function executeChiefOfStaffCheck(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input) || !isRec(input.scopedQuestion)) fail('EMPTY_QUESTION', 'scopedQuestion object is missing.');
  const scoped = input.scopedQuestion as Rec;
  const question = pick(scoped, ['question', 'text', 'prompt', 'body']);
  if (!question) fail('EMPTY_QUESTION', 'Question text is empty.');
  const corrRaw = scoped.correlationId ?? scoped.correlation_id;
  const correlationId = typeof corrRaw === 'string' ? corrRaw.trim() : typeof corrRaw === 'number' && Number.isFinite(corrRaw) ? String(corrRaw) : '';
  if (!correlationId) fail('MISSING_CORRELATION_ID', 'correlationId is missing.');
  const requestedScope = list(scoped.requestedScope).length ? list(scoped.requestedScope) : list(scoped.scope);
  const authorizedScope = list(scoped.authorizedScope);
  if (requestedScope.length) {
    const allowed = new Set(authorizedScope);
    const denied = requestedScope.filter((s) => !allowed.has(s));
    if (denied.length) fail('OUT_OF_SCOPE', 'Scope not authorized: ' + denied.join(', '));
  }
  const chiefRaw = input.chiefReview;
  const chief: Rec = isRec(chiefRaw) ? chiefRaw : typeof chiefRaw === 'string' ? { verdict: chiefRaw } : {};
  const checked = scoped.checkedBeforeReadWrite === true || chief.checkedBeforeReadWrite === true || hasReceipt(scoped) || hasReceipt(chief);
  if (!checked) fail('MISSING_HOST_RECEIPT', 'Host receipt showing scope check before read/write is missing.');
  if (!isRec(chiefRaw) && typeof chiefRaw !== 'string') fail('CHIEF_OF_STAFF_AWAY', 'chiefReview is missing.');
  const now = parseNow(input.now);
  if (!now) fail('CHIEF_OF_STAFF_AWAY', 'now is missing or invalid.');
  const status = pick(chief, ['status', 'presence', 'availability']).toLowerCase().replace(/[\s-]+/g, '_');
  const awayStatus = ['away', 'unavailable', 'off_duty', 'out_of_office', 'offline', 'held', 'night'].includes(status);
  const explicitAway = anyTrue(chief, ['away', 'isAway', 'chiefOfStaffAway', 'chiefAway', 'isChiefOfStaffAway', 'unavailable', 'isUnavailable']) || boolOf(chief, 'available') === false || boolOf(chief, 'isAvailable') === false || awayStatus;
  const explicitNight = anyTrue(chief, ['isNight', 'night', 'atNight', 'isAtNight', 'withinHeldHours', 'heldHours', 'nightWindow']);
  if (explicitAway || explicitNight || isNightInLisbon(now)) fail('CHIEF_OF_STAFF_AWAY', explicitAway ? 'Chief of Staff is away.' : 'Chief of Staff is in held night hours.');
  const verdict = pick(chief, ['verdict', 'disposition', 'triage', 'route', 'outcome', 'decision']).toLowerCase().replace(/[\s-]+/g, '_');
  const danielVerdict = ['decision_for_daniel', 'needs_daniel', 'daniel', 'escalate', 'escalated', 'decision', 'escalate_to_daniel'].includes(verdict);
  const chiefVerdict = ['answerable_by_chief_of_staff', 'answerable', 'chief_of_staff', 'chief', 'handled_by_chief_of_staff', 'answer', 'answered_by_chief_of_staff'].includes(verdict);
  const danielFlag = anyTrue(chief, ['needsDaniel', 'needsDecision', 'decisionForDaniel', 'needsDanielsDecision', 'escalate', 'escalateToDaniel', 'forDaniel']);
  const answerableFlag = boolOf(chief, 'answerableByChiefOfStaff') ?? boolOf(chief, 'answerable') ?? boolOf(chief, 'canAnswer') ?? boolOf(chief, 'chiefCanAnswer');
  let needsDaniel: boolean;
  if (danielVerdict) needsDaniel = true;
  else if (chiefVerdict) needsDaniel = false;
  else if (danielFlag) needsDaniel = true;
  else if (answerableFlag === true) needsDaniel = false;
  else if (answerableFlag === false) needsDaniel = true;
  else if (boolOf(chief, 'needsDaniel') === false) needsDaniel = false;
  else needsDaniel = true;
  const rationale = pick(chief, ['rationale', 'reason', 'note', 'explanation']);
  const disposition = needsDaniel ? 'decision_for_daniel' : 'answerable_by_chief_of_staff';
  const triageDecision = {
    disposition,
    triage: disposition,
    route: needsDaniel ? 'daniel' : 'chief_of_staff',
    needsDaniel,
    decisionForDaniel: needsDaniel,
    answerableByChiefOfStaff: !needsDaniel,
    held: false,
    correlationId,
    question,
    source: pick(scoped, ['source']) || 'chief_inbox',
    actor: pick(scoped, ['actor', 'requestedBy', 'requester']) || 'chief-of-staff',
    requestedScope,
    authorizedScope,
    rationale: rationale || (needsDaniel ? 'Chief of Staff review did not mark this question answerable without Daniel.' : 'Chief of Staff review marked this question answerable by Chief of Staff.'),
    checkedBeforeReadWrite: true,
    reviewedAt: now.toISOString()
  };
  return { triageDecision };
}
