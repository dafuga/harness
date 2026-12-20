export async function executeConfirmRateLimitReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
  const asRecord = (value: unknown): Record<string, unknown> | null => {
    if (isRecord(value)) return value;
    if (typeof value === "string" && value.trim().startsWith("{")) {
      try {
        const parsed: unknown = JSON.parse(value);
        return isRecord(parsed) ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  };
  const idText = (value: unknown): string => {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value).trim();
    return "";
  };
  const scopeList = (value: unknown): string[] => {
    if (typeof value === "string") return value.trim() ? [value.trim()] : [];
    if (Array.isArray(value)) {
      const out: string[] = [];
      for (const item of value) {
        if (typeof item === "string" && item.trim()) out.push(item.trim());
        else if (isRecord(item)) out.push(...scopeList(item.scope ?? item.name ?? item.value));
      }
      return out;
    }
    if (isRecord(value)) return scopeList(value.scopes ?? value.scope ?? value.authorizedScopes ?? value.authorizedScope ?? value.permissions ?? value.permission ?? value.name ?? value.value);
    return [];
  };
  const hasScope = (scopes: string[], wanted: string): boolean => scopes.some((scope) => scope === wanted || scope === "*" || (scope.endsWith(":*") && wanted.startsWith(scope.slice(0, -1))));
  if (!isRecord(input)) throw fail("UNAUTHORIZED", "actor authorization could not be verified");
  const source: Record<string, unknown> = input.actor === undefined && isRecord(input.input) ? input.input : input;
  const actorRaw: unknown = source.actor;
  const neededScopes: string[] = scopeList(source.authorizedScope);
  const correlationId: string = idText(source.correlationId);
  const intent: Record<string, unknown> | null = asRecord(source.rateLimitIntent);
  const receipt: Record<string, unknown> | null = asRecord(source.rateLimitHostReceipt);
  if (actorRaw === undefined || actorRaw === null || (typeof actorRaw === "string" && !actorRaw.trim()) || (isRecord(actorRaw) && Object.keys(actorRaw).length === 0)) throw fail("UNAUTHORIZED", "actor authorization could not be verified");
  if (neededScopes.length === 0) throw fail("UNAUTHORIZED", "actor authorization could not be verified");
  if (!correlationId) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  if (!intent) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const actorRecord: Record<string, unknown> | null = asRecord(actorRaw);
  const actorId: string = actorRecord ? idText(actorRecord.actorId) || idText(actorRecord.id) || idText(actorRecord.userId) || idText(actorRecord.sub) || idText(actorRecord.subject) : idText(actorRaw);
  const intentActorId: string = idText(intent.actorId) || idText(intent.actor);
  if (actorId && intentActorId && actorId !== intentActorId) throw fail("UNAUTHORIZED", "actor is outside the authorized scope");
  if (actorRecord) {
    const scopeKeys: string[] = ["scopes", "scope", "authorizedScopes", "authorizedScope", "permissions", "permission"];
    const known: boolean = scopeKeys.some((key) => actorRecord[key] !== undefined);
    if (known) {
      const actorScopes: string[] = scopeList(actorRecord.scopes ?? actorRecord.scope ?? actorRecord.authorizedScopes ?? actorRecord.authorizedScope ?? actorRecord.permissions ?? actorRecord.permission);
      for (const wanted of neededScopes) {
        if (!hasScope(actorScopes, wanted)) throw fail("UNAUTHORIZED", "actor is outside the authorized scope");
      }
    }
  }
  const intentCorrelation: string = idText(intent.correlationId);
  if (intentCorrelation && intentCorrelation !== correlationId) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  if (!receipt) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const failureStates: string[] = ["failed", "failure", "error", "denied", "rejected", "untrusted", "mismatch", "mismatched", "pending", "incomplete"];
  for (const stateKey of ["status", "result", "outcome", "state"]) {
    const stateText: string = idText(receipt[stateKey]).toLowerCase();
    if (stateText && failureStates.includes(stateText)) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  }
  if (receipt.success === false || receipt.confirmed === false) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const explicitUntrusted: boolean = receipt.trusted === false || receipt.isTrusted === false || receipt.verified === false || receipt.trustVerified === false || receipt.hostTrusted === false || receipt.trustedHost === false || idText(receipt.trust).toLowerCase() === "untrusted" || idText(receipt.trusted).toLowerCase() === "untrusted" || idText(receipt.trusted).toLowerCase() === "false";
  if (explicitUntrusted) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const trustedFlag: boolean = receipt.trusted === true || receipt.isTrusted === true || receipt.verified === true || receipt.trustVerified === true || receipt.hostTrusted === true || receipt.trustedHost === true || idText(receipt.trustedHost) !== "" || idText(receipt.trusted).toLowerCase() === "true";
  if (!trustedFlag) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const receiptCorrelation: string = idText(receipt.correlationId);
  if (!receiptCorrelation || receiptCorrelation !== correlationId) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  const matchFields: string[] = ["type", "intentType", "kind", "table", "store", "operation", "action", "resourceId", "actorId", "requestOperation", "currentCount", "nextCount", "count", "limit", "windowSeconds", "retryAfterSeconds"];
  const valuesMatch = (left: unknown, right: unknown): boolean => left === right || (typeof left !== "object" && typeof right !== "object" && left !== null && right !== null && String(left) === String(right));
  const checkCandidate = (candidate: Record<string, unknown>): boolean => {
    let found = false;
    for (const field of matchFields) {
      if (candidate[field] !== undefined && intent[field] !== undefined) {
        found = true;
        if (!valuesMatch(candidate[field], intent[field])) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
      }
    }
    if (candidate.scope !== undefined && intent.scope !== undefined) {
      found = true;
      if (!valuesMatch(candidate.scope, intent.scope)) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
    }
    if (candidate.scopes !== undefined && intent.scopes !== undefined) {
      const candidateScopes: string[] = scopeList(candidate.scopes);
      const intentScopes: string[] = scopeList(intent.scopes);
      if (candidateScopes.length > 0 || intentScopes.length > 0) {
        found = true;
        if (candidateScopes.length !== intentScopes.length || candidateScopes.some((scope) => !intentScopes.includes(scope))) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
      }
    }
    if (candidate.correlationId !== undefined && idText(candidate.correlationId) !== correlationId) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
    return found;
  };
  let linked = false;
  const nestedIntent: Record<string, unknown> | null = asRecord(receipt.rateLimitIntent) ?? asRecord(receipt.intent);
  if (nestedIntent) linked = checkCandidate(nestedIntent) || linked;
  linked = checkCandidate(receipt) || linked;
  if (!linked) throw fail("HOST_RECEIPT_MISSING", "matching trusted host receipt could not be verified");
  return { rateLimitConfirmed: true };
}