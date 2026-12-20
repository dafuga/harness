type Obj = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function normKey(k: string): string {
  return k.toLowerCase().replace(/[^a-z0-9]/g, '');
}
function toNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}
function findNumber(node: unknown, wanted: string[], depth: number): number | undefined {
  if (depth > 6 || node === null || node === undefined) return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const r = findNumber(item, wanted, depth + 1);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  if (!isObj(node)) return undefined;
  for (const w of wanted) {
    for (const k of Object.keys(node)) {
      if (normKey(k) === w) {
        const n = toNumber(node[k]);
        if (n !== undefined) return n;
      }
    }
  }
  for (const k of Object.keys(node)) {
    const r = findNumber(node[k], wanted, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}
function findString(node: unknown, wanted: string[], depth: number): string | undefined {
  if (depth > 6 || node === null || node === undefined) return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const r = findString(item, wanted, depth + 1);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  if (!isObj(node)) return undefined;
  for (const w of wanted) {
    for (const k of Object.keys(node)) {
      if (normKey(k) === w) {
        const val = node[k];
        if (typeof val === 'string' && val.trim() !== '') return val;
        if (typeof val === 'number' && Number.isFinite(val)) return String(val);
      }
    }
  }
  for (const k of Object.keys(node)) {
    const r = findString(node[k], wanted, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}
function findTrue(node: unknown, wanted: string[], depth: number): boolean {
  if (depth > 6 || node === null || node === undefined) return false;
  if (Array.isArray(node)) {
    for (const item of node) {
      if (findTrue(item, wanted, depth + 1)) return true;
    }
    return false;
  }
  if (!isObj(node)) return false;
  for (const w of wanted) {
    for (const k of Object.keys(node)) {
      if (normKey(k) === w) {
        const val = node[k];
        if (val === true) return true;
        if (typeof val === 'string' && (val.toLowerCase() === 'true' || val.toLowerCase() === 'yes')) return true;
      }
    }
  }
  for (const k of Object.keys(node)) {
    if (findTrue(node[k], wanted, depth + 1)) return true;
  }
  return false;
}
const MINUTES_KEYS = ['minutesusedtoday', 'usedtodayminutes', 'todayusedminutes', 'minutesused', 'usedminutes', 'totalminutesusedtoday', 'minutestoday', 'todayminutes', 'usageminutes', 'dailyusedminutes', 'minutespenttoday', 'todayused', 'totalusedtoday', 'minutes'];
const LIMIT_KEYS = ['dailylimitminutes', 'dailyquotaminutes', 'speechdailylimitminutes', 'speechlimitminutes', 'maxminutesperday', 'maximumminutesperday', 'dailymaxminutes', 'maxdailyminutes', 'limitminutes', 'minuteslimit', 'quotaminutes', 'dailylimit', 'speechdailylimit', 'dailyquota', 'limit'];
const REACHED_KEYS = ['limitreached', 'dailylimitreached', 'islimitreached', 'hasreachedlimit', 'reachedlimit', 'limitexceeded', 'dailylimitexceeded', 'atlimit', 'limitreachedtoday'];
const RESET_KEYS = ['candictateagainat', 'canresumeat', 'dictationresumesat', 'nextavailableat', 'availableagainat', 'windowresetsat', 'resetsat', 'resetat', 'resumeat', 'unlocksat', 'unlockat', 'retryat', 'availableat'];
function daySlice(v: unknown): string {
  if (typeof v === 'string') return v.slice(0, 10);
  if (typeof v === 'number' && Number.isFinite(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return '';
}
function pickUsageNode(usage: unknown): unknown {
  if (!Array.isArray(usage)) return usage;
  if (usage.length === 0) return { minutesUsedToday: 0 };
  const objs = usage.filter(isObj);
  if (objs.length === 0) return usage;
  const today = new Date().toISOString().slice(0, 10);
  const dateKeys = ['date', 'day', 'usagedate', 'fordate', 'usagefordate'];
  for (const e of objs) {
    for (const k of Object.keys(e)) {
      if (dateKeys.includes(normKey(k)) && daySlice(e[k]) === today) return e;
    }
  }
  let latest: Obj | undefined;
  let latestDate = '';
  for (const e of objs) {
    for (const k of Object.keys(e)) {
      if (dateKeys.includes(normKey(k))) {
        const ds = daySlice(e[k]);
        if (ds && ds > latestDate) {
          latestDate = ds;
          latest = e;
        }
      }
    }
  }
  if (latest) return latest;
  for (const e of objs) {
    if (Object.keys(e).some((k: string) => normKey(k) === 'minutesusedtoday' || normKey(k) === 'usedtodayminutes')) return e;
  }
  let sum = 0;
  let found = false;
  for (const e of objs) {
    const n = findNumber(e, MINUTES_KEYS, 0);
    if (n !== undefined) {
      sum += n;
      found = true;
    }
  }
  if (found && objs.length > 1) return { ...objs[0], minutesUsedToday: sum };
  return usage[0];
}
export async function executeCheckDailyLimit(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root: Obj = isObj(input) ? input : {};
  const inner: Obj = isObj(root.input) ? root.input : {};
  const validatedRaw: unknown = root.validatedRequest ?? inner.validatedRequest ?? root.validated_request ?? inner.validated_request ?? root.request ?? inner.request;
  const usageRaw: unknown = root.speech_daily_usage ?? inner.speech_daily_usage ?? root.speechDailyUsage ?? inner.speechDailyUsage ?? root.dailyUsage ?? inner.dailyUsage ?? root.speechUsage ?? inner.speechUsage ?? root.usage ?? inner.usage;
  if (!isObj(validatedRaw)) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Missing validated request needed for the account and scope check.');
  }
  const validated = validatedRaw as Obj;
  if (usageRaw === undefined || usageRaw === null) {
    fail('MISSING_HOST_RECEIPT', 'Missing speech daily usage receipt needed to read minutes used today.');
  }
  const actorId: unknown = validated.actorId ?? validated.actor_id ?? validated.userId ?? validated.subjectId;
  const accountId: unknown = validated.accountId ?? validated.account_id ?? validated.account ?? validated.tenantId;
  const blank = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
  if (blank(actorId) && blank(accountId)) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Validated request has no actor or account for the scope check.');
  }
  const scopeRaw: unknown = validated.authorizedScope ?? validated.authorized_scope ?? validated.scope ?? validated.scopes ?? validated.authorizedScopes;
  if (!Array.isArray(scopeRaw) || scopeRaw.length === 0 || scopeRaw.some((s: unknown) => typeof s !== 'string' || s.trim() === '')) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Validated request has no authorized scope for this operation.');
  }
  const scopes = scopeRaw as string[];
  const scopeOk = scopes.some((s: string) => {
    const l = s.toLowerCase();
    return l.includes('read') || l.includes('speech') || l.includes('dictat') || l.includes('record');
  });
  if (!scopeOk) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Authorized scope does not cover reading speech usage for dictation.');
  }
  const usageNode: unknown = pickUsageNode(usageRaw);
  const usageAccount = findString(usageNode, ['accountid', 'account'], 0);
  if (!blank(accountId) && usageAccount !== undefined && String(accountId) !== usageAccount) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Speech daily usage does not belong to the authorized account.');
  }
  let minutes: number | undefined;
  if (typeof usageNode === 'number' || typeof usageNode === 'string') minutes = toNumber(usageNode);
  else minutes = findNumber(usageNode, MINUTES_KEYS, 0);
  if (minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    fail('MISSING_HOST_RECEIPT', 'Speech daily usage receipt has no minutes used today.');
  }
  const minutesUsedToday = minutes as number;
  const limit = findNumber(usageNode, LIMIT_KEYS, 0);
  const limitFlag = findTrue(usageNode, REACHED_KEYS, 0);
  const statusText = findString(usageNode, ['status', 'state', 'usagestatus'], 0);
  const sl = statusText !== undefined ? statusText.toLowerCase() : '';
  const statusReached = sl !== '' && !sl.includes('not') && ((sl.includes('limit') && (sl.includes('reach') || sl.includes('exceed'))) || sl.includes('exceeded') || sl.includes('at_limit') || sl.includes('atlimit'));
  let resetText: string | undefined;
  const resetNum = findNumber(usageNode, RESET_KEYS, 0);
  if (resetNum !== undefined && resetNum >= 1000000000) {
    const ms = resetNum < 100000000000 ? resetNum * 1000 : resetNum;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) resetText = d.toISOString();
  }
  if (!resetText) {
    const resetRawStr = findString(usageNode, RESET_KEYS, 0);
    if (resetRawStr !== undefined) {
      const parsed = Date.parse(resetRawStr);
      resetText = Number.isNaN(parsed) ? resetRawStr : new Date(parsed).toISOString();
    }
  }
  if (!resetText) {
    const now = new Date();
    resetText = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
  }
  const reached = limitFlag || statusReached || (limit !== undefined && minutesUsedToday >= limit);
  if (reached) {
    const limitPart = limit !== undefined ? ` (daily limit ${limit} minutes)` : '';
    fail('DAILY_LIMIT_REACHED', `Daily speech limit reached${limitPart}: ${minutesUsedToday} minutes used today. You can dictate again at ${resetText}.`);
  }
  const limitCheckedRequest: Obj = { ...validated };
  limitCheckedRequest.minutesUsedToday = minutesUsedToday;
  if (limit !== undefined) limitCheckedRequest.dailyLimitMinutes = limit;
  limitCheckedRequest.limitReached = false;
  limitCheckedRequest.canDictateAgainAt = resetText;
  limitCheckedRequest.checkedAt = new Date().toISOString();
  return { limitCheckedRequest, minutesUsedToday };
}