function makeError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function hasKey(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function firstPresent(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (hasKey(record, key)) {
      return record[key];
    }
  }
  return undefined;
}

function toBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if (lowered === "true" || lowered === "yes" || lowered === "1") {
      return true;
    }
    if (lowered === "false" || lowered === "no" || lowered === "0") {
      return false;
    }
  }
  if (typeof value === "number") {
    if (value === 1) {
      return true;
    }
    if (value === 0) {
      return false;
    }
  }
  return null;
}

function toStringList(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    const parts = value.split(/[,\s]+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) {
        out.push(trimmed);
      }
    }
  } else if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === "string") {
        const trimmed = item.trim();
        if (trimmed) {
          out.push(trimmed);
        }
      } else {
        const rec = asRecord(item);
        if (rec) {
          const name = firstPresent(rec, ["name", "scope", "role", "permission", "value"]);
          if (typeof name === "string" && name.trim()) {
            out.push(name.trim());
          }
        }
      }
    }
  }
}

function actorView(actor: Record<string, unknown>): Record<string, unknown> {
  const view: Record<string, unknown> = { ...actor };
  for (const nestedKey of ["user", "account", "profile", "principal"]) {
    const nested = asRecord(actor[nestedKey]);
    if (nested) {
      for (const key of Object.keys(nested)) {
        if (!hasKey(view, key)) {
          view[key] = nested[key];
        }
      }
    }
  }
  return view;
}

function scopeAccepts(scope: string): boolean {
  const lowered = scope.trim().toLowerCase();
  if (lowered === "*" || lowered === "*:*" || lowered === "feedback" || lowered === "check-feedback" || lowered === "feedback:*") {
    return true;
  }
  if (lowered === "create" || lowered === "write" || lowered === "submit" || lowered === "publish") {
    return true;
  }
  if (lowered.includes("feedback") && /(create|write|submit|publish|check)/.test(lowered)) {
    return true;
  }
  return false;
}

function resolveActor(actorRaw: unknown): { authenticated: boolean; actorId: string | null; scopes: string[] } {
  const anonymousValues = new Set(["", "anonymous", "anon", "guest", "unauthenticated", "none", "null", "unknown"]);
  const scopes: string[] = [];
  if (typeof actorRaw === "string") {
    const trimmed = actorRaw.trim();
    if (trimmed && !anonymousValues.has(trimmed.toLowerCase())) {
      return { authenticated: true, actorId: trimmed, scopes };
    }
    return { authenticated: false, actorId: null, scopes };
  }
  if (typeof actorRaw === "boolean") {
    return { authenticated: actorRaw, actorId: null, scopes };
  }
  const actor = asRecord(actorRaw);
  if (!actor) {
    return { authenticated: false, actorId: null, scopes };
  }
  const view = actorView(actor);
  const statusValue = firstPresent(view, ["status", "state"]);
  if (typeof statusValue === "string") {
    const loweredStatus = statusValue.trim().toLowerCase();
    if (["unauthenticated", "anonymous", "logged_out", "logged out", "signed_out", "signed out", "inactive"].includes(loweredStatus)) {
      return { authenticated: false, actorId: null, scopes };
    }
  }
  let explicitTrue = false;
  let explicitFalse = false;
  for (const flag of ["authenticated", "isAuthenticated", "is_authenticated", "signedIn", "isSignedIn", "loggedIn", "isLoggedIn"]) {
    const value = toBoolean(firstPresent(view, [flag]));
    if (value === true) {
      explicitTrue = true;
    }
    if (value === false) {
      explicitFalse = true;
    }
  }
  let actorId: string | null = null;
  let hasIdentity = false;
  const idValue = firstPresent(view, ["id", "accountId", "account_id", "userId", "user_id", "account", "subject", "sub", "username", "userName", "email"]);
  if (typeof idValue === "string") {
    const trimmed = idValue.trim();
    if (trimmed && !anonymousValues.has(trimmed.toLowerCase())) {
      actorId = trimmed;
      hasIdentity = true;
    } else if (trimmed) {
      explicitFalse = true;
    }
  } else if (typeof idValue === "number" && Number.isFinite(idValue)) {
    actorId = String(idValue);
    hasIdentity = true;
  }
  let scopePresent = false;
  for (const field of ["scopes", "scope", "permissions", "permission", "capabilities", "authority", "authorities"]) {
    if (hasKey(view, field)) {
      scopePresent = true;
      toStringList(view[field], scopes);
    }
  }
  let authenticated = false;
  if (!explicitFalse && (explicitTrue || hasIdentity || scopes.length > 0)) {
    authenticated = true;
  }
  if (authenticated && scopePresent && !scopes.some((scope) => scopeAccepts(scope))) {
    authenticated = false;
  }
  return { authenticated, actorId, scopes };
}

function validatePageKey(value: unknown): string {
  let raw: unknown = value;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    raw = String(raw);
  }
  if (typeof raw !== "string") {
    throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128 || trimmed.includes("?") || trimmed.includes("#") || trimmed.includes("&") || trimmed.includes("=") || trimmed.includes(":") || trimmed.includes("@") || trimmed.includes("%") || trimmed.includes("..") || trimmed.includes("//")) {
    throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
  }
  let normalized = trimmed;
  while (normalized.startsWith("/")) {
    normalized = normalized.slice(1);
  }
  while (normalized.endsWith("/")) {
    normalized = normalized.slice(0, normalized.length - 1);
  }
  if (!normalized) {
    throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
  }
  const segments = normalized.split("/");
  for (const segment of segments) {
    if (!/^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/.test(segment)) {
      throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
    }
  }
  const lowered = normalized.toLowerCase();
  const privateWords = ["token", "password", "passwd", "secret", "apikey", "api-key", "api_key", "credential", "credentials", "bearer", "session", "private", "confidential", "ssn", "social-security", "social_security", "creditcard", "credit-card", "credit_card", "bank-account", "bank_account", "routing-number", "date-of-birth", "date_of_birth", "passport", "privatekey", "private-key", "private_key", "access-token", "access_token", "auth-token", "auth_token"];
  for (const word of privateWords) {
    if (lowered.includes(word)) {
      throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
    }
  }
  const privateSegments = new Set(["user", "users", "account", "accounts", "email", "phone", "internal", "debug", "ssn", "dob"]);
  const wordSegments = lowered.split(/[^a-z0-9]+/);
  for (const segment of wordSegments) {
    if (privateSegments.has(segment)) {
      throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
    }
  }
  return normalized;
}

function collectStrings(value: unknown, excluded: Set<string>, out: string[], depth: number): void {
  if (depth > 6) {
    return;
  }
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, excluded, out, depth + 1);
    }
    return;
  }
  const rec = asRecord(value);
  if (!rec) {
    return;
  }
  for (const key of Object.keys(rec)) {
    if (excluded.has(key.toLowerCase())) {
      continue;
    }
    collectStrings(rec[key], excluded, out, depth + 1);
  }
}

function assertNoPrivateContent(feedbackRaw: unknown, feedbackRec: Record<string, unknown> | null, inputRec: Record<string, unknown>): void {
  const flagKeys = ["containsPrivateContent", "contains_private_content", "hasPrivateContent", "has_private_content", "includesPrivateContent", "isPrivate", "is_private", "hasPrivateData", "privateContent", "private_content", "private"];
  const containers: Record<string, unknown>[] = [];
  if (feedbackRec) {
    containers.push(feedbackRec);
    const flags = asRecord(feedbackRec.flags);
    if (flags) {
      containers.push(flags);
    }
  }
  containers.push(inputRec);
  for (const container of containers) {
    for (const key of flagKeys) {
      if (hasKey(container, key) && toBoolean(container[key]) === true) {
        throw makeError("PRIVATE_CONTENT", "Feedback contains private content and cannot be stored.");
      }
    }
  }
  const sensitiveFields = new Set(["password", "passwd", "passcode", "pwd", "secret", "apikey", "api_key", "api-key", "clientsecret", "client_secret", "accesstoken", "access_token", "authtoken", "auth_token", "token", "ssn", "socialsecuritynumber", "social_security_number", "creditcard", "credit_card", "creditcardnumber", "credit_card_number", "bankaccount", "bank_account", "bankaccountnumber", "bank_account_number", "routingnumber", "routing_number", "passportnumber", "passport_number", "dateofbirth", "date_of_birth", "dob", "privatekey", "private_key", "private-key", "credential", "credentials", "bearer", "sessionid", "session_id"]);
  if (feedbackRec) {
    for (const key of Object.keys(feedbackRec)) {
      if (sensitiveFields.has(key.toLowerCase())) {
        const value = feedbackRec[key];
        if (value !== undefined && value !== null && value !== "" && value !== false) {
          throw makeError("PRIVATE_CONTENT", "Feedback contains private content and cannot be stored.");
        }
      }
    }
  }
  const excluded = new Set(["pagekey", "page_key", "page", "pageid", "page_id", "key", "route", "url", "path", "receipt", "receiptconfirmed", "receipt_confirmed", "isreceiptconfirmed", "confirmation", "receiptconfirmation", "receipt_confirmation", "id", "actorid", "actor_id", "accountid", "account_id", "userid", "user_id", "status", "state", "confirmed", "scopes", "scope", "permissions", "permission"]);
  const texts: string[] = [];
  collectStrings(feedbackRaw, excluded, texts, 0);
  const patterns: RegExp[] = [
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
    /\b\d{3}-\d{2}-\d{4}\b/,
    /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/,
    /\+\d{1,3}[\s.-]?\(?\d{2,}\)?[\s.-]?\d{3,}[\s.-]?\d{3,}\b/,
    /\b(?:\d{4}[\s-]){3}\d{4}\b/,
    /\b[3-6]\d{15}\b/,
    /(?:password|passwd|passcode|pwd)\s*(?:is|:|=)/i,
    /\bmy\s+password\b/i,
    /(?:api[_-]?key|access[_-]?token|auth[_-]?token|secret|client[_-]?secret|private[_-]?key|credential|bearer)\s*[:=]/i,
    /\btoken\s*[:=]\s*\S+/i,
    /\bBearer\s+[A-Za-z0-9._-]{8,}/i,
    /-----BEGIN[^-]*PRIVATE KEY-----/,
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
    /[?&](?:token|secret|password|session|api[_-]?key|user|email|account)=/i,
    /\bssn\b/i,
  ];
  const phrases = ["social security", "bank account number", "routing number", "credit card number", "date of birth", "passport number", "driver license", "driver's license", "medical record", "private key", "secret key", "api key", "access token", "auth token", "confidential information", "private information"];
  for (const text of texts) {
    for (const pattern of patterns) {
      if (pattern.test(text)) {
        throw makeError("PRIVATE_CONTENT", "Feedback contains private content and cannot be stored.");
      }
    }
    const lowered = text.toLowerCase();
    for (const phrase of phrases) {
      if (lowered.includes(phrase)) {
        throw makeError("PRIVATE_CONTENT", "Feedback contains private content and cannot be stored.");
      }
    }
  }
}

function receiptValueState(value: unknown): boolean | null {
  const bool = toBoolean(value);
  if (bool !== null) {
    return bool;
  }
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if (["confirmed", "confirm", "verified", "complete", "completed", "true", "yes", "received", "accepted"].includes(lowered)) {
      return true;
    }
    if (["unconfirmed", "not_confirmed", "not confirmed", "pending", "false", "no", "rejected", "failed", "missing", "none"].includes(lowered)) {
      return false;
    }
    return null;
  }
  const rec = asRecord(value);
  if (rec) {
    const direct = firstPresent(rec, ["confirmed", "isConfirmed", "receiptConfirmed", "receipt_confirmed", "isReceiptConfirmed"]);
    const directBool = toBoolean(direct);
    if (directBool !== null) {
      return directBool;
    }
    const status = firstPresent(rec, ["status", "state", "result"]);
    if (typeof status === "string") {
      return receiptValueState(status);
    }
    return null;
  }
  return null;
}

function receiptConfirmedState(feedbackRec: Record<string, unknown> | null, inputRec: Record<string, unknown>): boolean | null {
  const candidates: unknown[] = [];
  const directKeys = ["receiptConfirmed", "receipt_confirmed", "isReceiptConfirmed", "confirmedReceipt"];
  const containerKeys = ["receipt", "receiptConfirmation", "receipt_confirmation", "confirmation"];
  if (feedbackRec) {
    for (const key of directKeys) {
      if (hasKey(feedbackRec, key)) {
        candidates.push(feedbackRec[key]);
      }
    }
    if (hasKey(feedbackRec, "confirmed")) {
      candidates.push(feedbackRec.confirmed);
    }
    for (const key of containerKeys) {
      if (hasKey(feedbackRec, key)) {
        candidates.push(feedbackRec[key]);
      }
    }
  }
  for (const key of directKeys) {
    if (hasKey(inputRec, key)) {
      candidates.push(inputRec[key]);
    }
  }
  for (const key of containerKeys) {
    if (hasKey(inputRec, key)) {
      candidates.push(inputRec[key]);
    }
  }
  if (candidates.length === 0) {
    return null;
  }
  for (const candidate of candidates) {
    if (receiptValueState(candidate) === true) {
      return true;
    }
  }
  return false;
}

function extractPageKey(feedbackRec: Record<string, unknown> | null, inputRec: Record<string, unknown>): unknown {
  const keys = ["pageKey", "page_key", "pagekey", "page", "pageId", "page_id", "key", "route", "url", "path"];
  if (feedbackRec) {
    const value = firstPresent(feedbackRec, keys);
    if (typeof value === "string" || typeof value === "number") {
      return value;
    }
  }
  return firstPresent(inputRec, keys);
}

function extractContent(feedbackRaw: unknown, feedbackRec: Record<string, unknown> | null): string {
  if (typeof feedbackRaw === "string") {
    return feedbackRaw.trim();
  }
  if (!feedbackRec) {
    return "";
  }
  const value = firstPresent(feedbackRec, ["content", "text", "body", "message", "comment", "description", "details", "note", "notes", "feedbackText", "feedback_text", "value"]);
  if (typeof value === "string") {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      if (typeof item === "string") {
        parts.push(item);
      }
    }
    return parts.join(" ").trim();
  }
  return "";
}

export async function executeCheckFeedback(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inputRec: Record<string, unknown> = asRecord(input) ?? {};
  const actorRaw = hasKey(inputRec, "actor") ? inputRec.actor : undefined;
  const actorInfo = resolveActor(actorRaw);
  if (!actorInfo.authenticated) {
    throw makeError("UNAUTHENTICATED", "A signed-in actor with feedback permission is needed.");
  }
  const feedbackRaw = hasKey(inputRec, "feedback") ? inputRec.feedback : undefined;
  if (feedbackRaw === undefined || feedbackRaw === null) {
    throw makeError("INVALID_PAGE_KEY", "A valid page key is needed.");
  }
  const feedbackRec = asRecord(feedbackRaw);
  const pageKey = validatePageKey(extractPageKey(feedbackRec, inputRec));
  assertNoPrivateContent(feedbackRaw, feedbackRec, inputRec);
  const receipt = receiptConfirmedState(feedbackRec, inputRec);
  if (receipt === false) {
    throw makeError("RECEIPT_NOT_CONFIRMED", "Receipt confirmation is needed before storage.");
  }
  const checked: Record<string, unknown> = {
    pageKey,
    content: extractContent(feedbackRaw, feedbackRec),
    actorId: actorInfo.actorId,
    scopes: actorInfo.scopes,
    status: "checked",
  };
  if (receipt === true) {
    checked.receiptConfirmed = true;
  }
  if (feedbackRec) {
    for (const extraKey of ["category", "rating", "sentiment", "language"]) {
      if (hasKey(feedbackRec, extraKey)) {
        const extraValue = feedbackRec[extraKey];
        if (typeof extraValue === "string" || typeof extraValue === "number" || typeof extraValue === "boolean") {
          checked[extraKey] = extraValue;
        }
      }
    }
  }
  return { "checked-feedback": checked };
}
