type ErrorCode = 'DAILY_LIMIT_REACHED' | 'ACCOUNT_OR_SCOPE_CHECK_FAILED' | 'MISSING_HOST_RECEIPT';
function fail(code: ErrorCode, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function firstString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
    if (isRecord(value)) {
      const nested = firstString(value, keys);
      if (nested !== undefined) {
        return nested;
      }
    }
  }
  return undefined;
}
function firstNumber(source: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return undefined;
}
function flagIsTrue(source: Record<string, unknown>, keys: string[]): boolean {
  for (const key of keys) {
    if (source[key] === true) {
      return true;
    }
  }
  return false;
}
function flagIsFalse(source: Record<string, unknown>, keys: string[]): boolean {
  for (const key of keys) {
    if (source[key] === false) {
      return true;
    }
  }
  return false;
}
function normalizeScope(value: unknown): string[] {
  if (typeof value === 'string') {
    return value.split(/[ ,]+/).map((part) => part.trim()).filter((part) => part.length > 0);
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      out.push(...normalizeScope(item));
    }
    return out;
  }
  if (isRecord(value)) {
    const nested = value['scopes'] ?? value['scope'] ?? value['authorizedScope'] ?? value['authorisedScope'];
    if (nested !== undefined) {
      return normalizeScope(nested);
    }
    const out: string[] = [];
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (item === true) {
        out.push(key);
      } else if (typeof item === 'string' || Array.isArray(item)) {
        for (const scope of normalizeScope(item)) {
          out.push(key + ':' + scope);
        }
      } else if (isRecord(item)) {
        for (const scope of normalizeScope(item)) {
          out.push(key + ':' + scope);
        }
      }
    }
    return out;
  }
  return [];
}
export async function executeConsumeMinutesUsedReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const transcribedText = input['transcribedText'];
  if (typeof transcribedText !== 'string') {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intentRaw = input['minutesUsedWriteIntent'];
  if (!isRecord(intentRaw)) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intent: Record<string, unknown> = intentRaw;
  const correlationRaw = input['correlationId'];
  const inputCorrelationId = typeof correlationRaw === 'string' && correlationRaw.length > 0 ? correlationRaw : undefined;
  const intentCorrelationId = firstString(intent, ['correlationId', 'correlation_id']);
  if (inputCorrelationId !== undefined && intentCorrelationId !== undefined && inputCorrelationId !== intentCorrelationId) {
    fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
  }
  const correlationId = inputCorrelationId ?? intentCorrelationId;
  if (correlationId === undefined) {
    fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
  }
  const intentType = firstString(intent, ['intentType']);
  if (intentType !== undefined && intentType !== 'record-speech-minutes-used') {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intentKind = firstString(intent, ['type']);
  if (intentKind !== undefined && intentKind !== 'database-write') {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intentTable = firstString(intent, ['table', 'target']);
  if (intentTable !== undefined && intentTable !== 'speech_daily_usage') {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intentAccountId = firstString(intent, ['accountId', 'account_id']);
  const intentActorId = firstString(intent, ['actorId', 'actor_id']);
  const actorRaw = input['actor'];
  if (actorRaw === undefined || actorRaw === null) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  let actorAccountId: string | undefined;
  let actorActorId: string | undefined;
  let actorScopes: string[] = [];
  if (typeof actorRaw === 'string') {
    if (actorRaw.length === 0) {
      fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
    }
    actorActorId = actorRaw;
  } else if (isRecord(actorRaw)) {
    actorAccountId = firstString(actorRaw, ['accountId', 'account_id']);
    actorActorId = firstString(actorRaw, ['actorId', 'actor_id', 'id', 'userId', 'user_id']);
    const scoped = normalizeScope(actorRaw['authorizedScope'] ?? actorRaw['authorisedScope'] ?? actorRaw['scopes'] ?? actorRaw['scope']);
    actorScopes = scoped.length > 0 ? scoped : normalizeScope(actorRaw);
    if (actorAccountId === undefined && actorActorId === undefined) {
      fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
    }
  } else {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  if (intentAccountId !== undefined && actorAccountId !== undefined && actorAccountId !== intentAccountId) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  if (intentActorId !== undefined && actorActorId !== undefined && actorActorId !== intentActorId && actorActorId !== intentAccountId) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const providedScopes = normalizeScope(input['authorizedScope'] ?? input['authorisedScope'] ?? input['scope'] ?? input['scopes']);
  const effectiveScopes: string[] = [...providedScopes, ...actorScopes];
  if (effectiveScopes.length === 0) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const intentScopes = normalizeScope(intent['authorizedScope'] ?? intent['authorisedScope'] ?? intent['scope'] ?? intent['scopes']);
  const acceptedScopes = new Set<string>(['recordings:read', 'recordings:write', 'speech:write', 'speech:record-minutes-used', 'speech_daily_usage:write', 'speech_daily_usage:upsert', 'minutes-used:write', 'usage:write', 'record-speech-minutes-used', 'database-write', '*']);
  for (const scope of intentScopes) {
    acceptedScopes.add(scope);
  }
  const scopeAccepted = effectiveScopes.some((scope) => acceptedScopes.has(scope));
  if (!scopeAccepted) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  if (flagIsTrue(intent, ['dailyLimitReached', 'daily_limit_reached']) || flagIsTrue(input, ['dailyLimitReached', 'daily_limit_reached'])) {
    fail('DAILY_LIMIT_REACHED', 'Daily limit reached.');
  }
  const minutesUsed = firstNumber(intent, ['minutesUsed', 'durationMinutes', 'minutes']);
  if (minutesUsed !== undefined && minutesUsed < 0) {
    fail('ACCOUNT_OR_SCOPE_CHECK_FAILED', 'Account or scope check failed.');
  }
  const dailyLimit = firstNumber(intent, ['dailyLimit', 'dailyMinutesLimit', 'maxDailyMinutes', 'maxMinutesPerDay']) ?? firstNumber(input, ['dailyLimit', 'dailyMinutesLimit', 'maxDailyMinutes', 'maxMinutesPerDay']);
  if (dailyLimit !== undefined && minutesUsed !== undefined && minutesUsed > dailyLimit) {
    fail('DAILY_LIMIT_REACHED', 'Daily limit reached.');
  }
  const receiptRaw = input['minutesUsedHostReceipt'];
  if (receiptRaw === undefined || receiptRaw === null) {
    fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
  }
  if (typeof receiptRaw === 'string') {
    if (receiptRaw.length === 0 || receiptRaw !== correlationId) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
  } else if (!isRecord(receiptRaw)) {
    fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
  } else {
    const receipt: Record<string, unknown> = receiptRaw;
    const receiptCorrelationId = firstString(receipt, ['correlationId', 'correlation_id', 'receiptCorrelationId']);
    if (receiptCorrelationId === undefined || receiptCorrelationId !== correlationId) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    if (flagIsTrue(receipt, ['dailyLimitReached', 'daily_limit_reached'])) {
      fail('DAILY_LIMIT_REACHED', 'Daily limit reached.');
    }
    if (flagIsFalse(receipt, ['trusted', 'hostVerified', 'hostTrusted', 'isTrusted', 'verified'])) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const receiptStatus = firstString(receipt, ['status', 'state', 'result']);
    if (receiptStatus !== undefined) {
      const normalizedStatus = receiptStatus.toLowerCase();
      if (normalizedStatus === 'daily-limit-reached' || normalizedStatus === 'daily_limit_reached' || normalizedStatus === 'limit-reached' || normalizedStatus === 'limit_reached') {
        fail('DAILY_LIMIT_REACHED', 'Daily limit reached.');
      }
      const successStatuses = new Set<string>(['succeeded', 'success', 'successful', 'ok', 'completed', 'complete', 'done', 'upserted', 'recorded', 'applied', 'confirmed', 'written']);
      if (!successStatuses.has(normalizedStatus)) {
        fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
      }
    }
    const receiptIntentType = firstString(receipt, ['intentType']);
    if (receiptIntentType !== undefined && intentType !== undefined && receiptIntentType !== intentType) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const receiptAccountId = firstString(receipt, ['accountId', 'account_id']);
    if (receiptAccountId !== undefined && intentAccountId !== undefined && receiptAccountId !== intentAccountId) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const receiptActorId = firstString(receipt, ['actorId', 'actor_id']);
    if (receiptActorId !== undefined && intentActorId !== undefined && receiptActorId !== intentActorId) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const intentRecordingId = firstString(intent, ['recordingId', 'recording_id']);
    const receiptRecordingId = firstString(receipt, ['recordingId', 'recording_id']);
    if (receiptRecordingId !== undefined && intentRecordingId !== undefined && receiptRecordingId !== intentRecordingId) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const receiptTable = firstString(receipt, ['table', 'target']);
    if (receiptTable !== undefined && intentTable !== undefined && receiptTable !== intentTable) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
    const intentOperation = firstString(intent, ['operation']);
    const receiptOperation = firstString(receipt, ['operation']);
    if (receiptOperation !== undefined && intentOperation !== undefined && receiptOperation !== intentOperation) {
      fail('MISSING_HOST_RECEIPT', 'Matching host receipt is missing.');
    }
  }
  return { text: transcribedText };
}
