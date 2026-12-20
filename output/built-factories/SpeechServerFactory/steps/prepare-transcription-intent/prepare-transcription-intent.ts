type CodedError = Error & { code: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as CodedError;
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function idFrom(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (isRecord(value)) {
    const keys = ["actorId", "id", "subject", "userId", "accountId", "recordingId", "correlationId"];
    for (const key of keys) {
      const candidate = idFrom(value[key]);
      if (candidate !== undefined) return candidate;
    }
  }
  return undefined;
}

function scopesFrom(value: unknown): string[] {
  if (typeof value === "string") {
    return value.split(/[\s,]+/).map((part) => part.trim()).filter((part) => part.length > 0);
  }
  if (Array.isArray(value)) {
    const scopes: string[] = [];
    for (const entry of value) {
      for (const scope of scopesFrom(entry)) {
        if (!scopes.includes(scope)) scopes.push(scope);
      }
    }
    return scopes;
  }
  if (isRecord(value)) {
    const nested = value.authorizedScope ?? value.scope ?? value.scopes;
    if (nested !== undefined) return scopesFrom(nested);
  }
  return [];
}

export async function executePrepareTranscriptionIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const checked = input.limitCheckedRequest;
  if (!isRecord(checked)) {
    fail("MISSING_HOST_RECEIPT", "MISSING_HOST_RECEIPT: limitCheckedRequest receipt is required");
  }
  const minutesUsedToday = checked.minutesUsedToday;
  const dailyLimitMinutes = checked.dailyLimitMinutes;
  const limitReachedFlag = checked.limitReached;
  const limitReached = limitReachedFlag === true || (typeof limitReachedFlag === "string" && limitReachedFlag.trim().toLowerCase() === "true") || (typeof minutesUsedToday === "number" && typeof dailyLimitMinutes === "number" && Number.isFinite(minutesUsedToday) && Number.isFinite(dailyLimitMinutes) && dailyLimitMinutes > 0 && minutesUsedToday >= dailyLimitMinutes);
  if (limitReached) {
    fail("DAILY_LIMIT_REACHED", "DAILY_LIMIT_REACHED: daily transcription limit has been reached");
  }
  const actorValue = input.actor ?? input.actorId;
  const inputActorId = idFrom(actorValue);
  const checkedActorId = idFrom(checked.actorId) ?? idFrom(checked.actor);
  if (inputActorId !== undefined && checkedActorId !== undefined && inputActorId !== checkedActorId) {
    fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: actor does not match the limit-checked actor");
  }
  const actorId = inputActorId ?? checkedActorId;
  if (actorId === undefined) {
    fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: actor is required");
  }
  const checkedScopes = scopesFrom(checked.authorizedScope ?? checked.scope ?? checked.scopes);
  const requestedScopes = scopesFrom(input.authorizedScope ?? input.scope ?? input.scopes);
  if (requestedScopes.length > 0 && checkedScopes.length > 0) {
    for (const scope of requestedScopes) {
      if (!checkedScopes.includes(scope)) {
        fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: requested scope was not authorized by the limit check");
      }
    }
  }
  const authorizedScope = requestedScopes.length > 0 ? requestedScopes : checkedScopes;
  if (authorizedScope.length === 0) {
    fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: authorizedScope is required");
  }
  const correlationId = idFrom(input.correlationId) ?? idFrom(checked.correlationId);
  if (correlationId === undefined) {
    fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: correlationId is required");
  }
  const checkedAccountId = idFrom(checked.accountId);
  const actorAccountId = isRecord(actorValue) ? idFrom(actorValue.accountId) : undefined;
  if (checkedAccountId !== undefined && actorAccountId !== undefined && checkedAccountId !== actorAccountId) {
    fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "ACCOUNT_OR_SCOPE_CHECK_FAILED: account does not match the limit-checked account");
  }
  const accountId = checkedAccountId ?? idFrom(input.accountId) ?? actorAccountId;
  const recordingId = idFrom(checked.recordingId) ?? idFrom(input.recordingId);
  const operationValue = idFrom(checked.operation) ?? idFrom(input.operation) ?? "transcribe";
  const actorField = inputActorId !== undefined && actorValue !== undefined ? actorValue : actorId;
  const body: Record<string, unknown> = { recordingId: recordingId ?? null, accountId: accountId ?? null, actor: actorField, actorId, authorizedScope: [...authorizedScope], correlationId, operation: operationValue };
  const transcriptionIntent: Record<string, unknown> = { type: "http-request", intentType: "prepare-transcription", method: "POST", path: "/api/speech", endpoint: "/api/speech", operation: operationValue, actor: actorField, actorId, accountId: accountId ?? null, recordingId: recordingId ?? null, authorizedScope: [...authorizedScope], correlationId, headers: { "x-correlation-id": correlationId }, body, payload: { ...body } };
  return { transcriptionIntent };
}
