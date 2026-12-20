type CodedError = Error & { code: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as CodedError;
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text.length > 0 ? text : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function segmentsOf(token: string): string[] {
  return token.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length > 0);
}

function collectScopes(value: unknown): string[] {
  if (typeof value === "string") {
    return value.split(/[\s,;|]+/).map((part) => part.trim()).filter((part) => part.length > 0);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return [String(value)];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      out.push(...collectScopes(item));
    }
    return out;
  }
  if (isRecord(value)) {
    const out: string[] = [];
    const listKeys = ["scopes", "scope", "permissions", "allowedScopes", "authorizedScopes", "allowed", "access", "grants", "actions", "operations"];
    for (const key of listKeys) {
      if (key in value) out.push(...collectScopes(value[key]));
    }
    const singleKeys = ["name", "service", "resource", "action", "operation"];
    for (const key of singleKeys) {
      const text = asText(value[key]);
      if (text) out.push(text);
    }
    if (out.length === 0) {
      for (const key of Object.keys(value)) {
        if (value[key] === true) out.push(key);
      }
    }
    return out;
  }
  return [];
}

function actorIdentity(actor: unknown): string | null {
  const direct = asText(actor);
  if (direct) return direct;
  if (isRecord(actor)) {
    const keys = ["account", "actor", "accountName", "id", "userId", "name", "principal"];
    for (const key of keys) {
      const text = asText(actor[key]);
      if (text) return text;
    }
  }
  return null;
}

function checkStatus(holder: unknown): void {
  if (!isRecord(holder)) return;
  if (holder.approved === false) fail("NOT_APPROVED", "actor is not approved");
  if (holder.confirmed === false || holder.verified === false) {
    fail("UNCONFIRMED", "actor identity is unconfirmed");
  }
  const denied = ["denied", "rejected", "not_approved", "unapproved", "blocked", "suspended", "revoked"];
  const pending = ["pending", "unconfirmed", "unverified", "unknown", "awaiting_approval"];
  for (const key of ["approvalStatus", "status", "state"]) {
    const raw = asText(holder[key]);
    if (!raw) continue;
    const normalized = raw.toLowerCase().replace(/[\s-]+/g, "_");
    if (denied.includes(normalized)) fail("NOT_APPROVED", "actor is not approved");
    if (pending.includes(normalized)) fail("UNCONFIRMED", "actor or scope is unconfirmed");
  }
}

function isAuthorized(requested: string, authorized: string[]): boolean {
  const requestedLower = requested.toLowerCase().trim();
  const requestedParts = segmentsOf(requestedLower);
  if (requestedParts.length === 0) return false;
  for (const entry of authorized) {
    const authLower = entry.toLowerCase().trim();
    if (authLower === "*") return true;
    if (authLower === requestedLower) return true;
    if (authLower.endsWith("*")) {
      const prefix = authLower.slice(0, -1);
      if (prefix.length > 0 && requestedLower.startsWith(prefix)) return true;
    }
    const authParts = segmentsOf(authLower);
    if (authParts.length === 0) continue;
    if (requestedParts.every((part) => authParts.includes(part))) return true;
    if (authParts.every((part) => requestedParts.includes(part))) return true;
  }
  return false;
}

export async function executeCheckActorScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("UNCONFIRMED", "input is missing");
  const correlationId = asText(input.correlationId);
  if (!correlationId) fail("UNCONFIRMED", "correlationId is missing");
  checkStatus(input);
  const actorRaw = input.actor;
  const actorId = actorIdentity(actorRaw);
  if (!actorId) fail("UNCONFIRMED", "actor is missing or unconfirmed");
  checkStatus(actorRaw);
  if (isRecord(actorRaw)) {
    const account = asText(actorRaw.account);
    const topAccount = asText(input.account);
    if (account && topAccount && account.toLowerCase() !== topAccount.toLowerCase()) {
      fail("SCOPE_DENIED", "account does not match actor");
    }
  }
  const authorizedRaw = input.authorizedScope;
  if (authorizedRaw === undefined || authorizedRaw === null) {
    fail("UNCONFIRMED", "authorizedScope is missing");
  }
  if (authorizedRaw === false) fail("SCOPE_DENIED", "authorizedScope is denied");
  checkStatus(authorizedRaw);
  const authorizedTokens = collectScopes(authorizedRaw);
  if (authorizedTokens.length === 0) fail("UNCONFIRMED", "authorizedScope is unconfirmed");
  const deniedTokens = ["none", "denied", "no_access", "no-access"];
  if (authorizedTokens.every((token) => deniedTokens.includes(token.toLowerCase()))) {
    fail("SCOPE_DENIED", "authorizedScope is denied");
  }
  if (isRecord(authorizedRaw)) {
    for (const key of ["account", "actor"]) {
      const bound = asText(authorizedRaw[key]);
      if (bound && bound.toLowerCase() !== actorId.toLowerCase()) {
        fail("SCOPE_DENIED", "authorizedScope is bound to a different actor");
      }
    }
  }
  let requestedTokens: string[] = [];
  const requestedRaw = input.requestedScope ?? input.requestedScopes ?? input.scope ?? input.action ?? input.operation;
  if (requestedRaw !== undefined && requestedRaw !== null) {
    requestedTokens = collectScopes(requestedRaw);
    if (requestedTokens.length === 0) fail("UNCONFIRMED", "requested scope is unconfirmed");
    for (const token of requestedTokens) {
      if (!isAuthorized(token, authorizedTokens)) {
        fail("SCOPE_DENIED", "requested scope is not authorized: " + token);
      }
    }
  }
  const hasReceipt = "hostReceipt" in input || "receipt" in input || "host_receipt" in input;
  if (hasReceipt) {
    const receipt = input.hostReceipt ?? input.receipt ?? input.host_receipt;
    if (receipt === undefined || receipt === null) {
      fail("MISSING_OR_MISMATCHED_HOST_RECEIPT", "host receipt is missing");
    }
    if (isRecord(receipt)) {
      if (Object.keys(receipt).length === 0) {
        fail("MISSING_OR_MISMATCHED_HOST_RECEIPT", "host receipt is empty");
      }
      checkStatus(receipt);
      const receiptCorrelation = asText(receipt.correlationId ?? receipt.correlation_id ?? receipt.correlation);
      if (receiptCorrelation && receiptCorrelation !== correlationId) {
        fail("MISSING_OR_MISMATCHED_HOST_RECEIPT", "host receipt correlationId mismatched");
      }
      const receiptAccount = asText(receipt.account) ?? asText(receipt.actor);
      if (receiptAccount && receiptAccount.toLowerCase() !== actorId.toLowerCase()) {
        fail("MISSING_OR_MISMATCHED_HOST_RECEIPT", "host receipt actor mismatched");
      }
    } else if (!asText(receipt)) {
      fail("MISSING_OR_MISMATCHED_HOST_RECEIPT", "host receipt is malformed");
    }
  }
  const scopedRequest: Record<string, unknown> = {
    actor: actorRaw,
    authorizedScope: authorizedRaw,
    correlationId: correlationId,
    service: "messagesserverfactory",
    scopesChecked: requestedTokens.length > 0 ? requestedTokens : authorizedTokens,
    approved: true,
  };
  return { scopedRequest };
}
