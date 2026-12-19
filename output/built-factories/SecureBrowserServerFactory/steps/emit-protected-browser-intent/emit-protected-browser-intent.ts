type IntentError = Error & { code: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as IntentError;
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textValue(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (isRecord(value)) {
    const keys = ["id", "email", "actor", "account", "name", "value"];
    for (const key of keys) {
      const nested = textValue(value[key]);
      if (nested !== null) {
        return nested;
      }
    }
  }
  return null;
}

function scopeList(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? [trimmed] : [];
  }
  if (Array.isArray(value)) {
    const result: string[] = [];
    for (const item of value) {
      result.push(...scopeList(item));
    }
    return result;
  }
  if (isRecord(value)) {
    const nested =
      value["scopes"] ??
      value["authorized-scopes"] ??
      value["authorized-scope"] ??
      value["scope"];
    return nested === undefined ? [] : scopeList(nested);
  }
  return [];
}

function hasForbidden(value: string, isScope: boolean): boolean {
  if (value.includes("..")) {
    return true;
  }
  if (isScope && value.includes("://")) {
    return true;
  }
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 32 || code === 127 || code === 92) {
      return true;
    }
    if (!isScope && code === 47) {
      return true;
    }
    if (ch === ";" || ch === "|" || ch === "`" || ch === "<" || ch === ">") {
      return true;
    }
  }
  if (isScope && value.charCodeAt(0) === 47) {
    return true;
  }
  return false;
}

function scopeAllowed(requested: string, granted: string[]): boolean {
  if (granted.includes("*")) {
    return true;
  }
  if (requested.includes("*")) {
    return granted.includes(requested);
  }
  for (const grant of granted) {
    if (grant.includes("*")) {
      if (grant.endsWith(".*")) {
        const prefix = grant.slice(0, -2);
        if (requested === prefix || requested.startsWith(prefix + ".")) {
          return true;
        }
      } else if (grant.endsWith(":*")) {
        const prefix = grant.slice(0, -2);
        if (requested === prefix || requested.startsWith(prefix + ":")) {
          return true;
        }
      } else if (requested === grant) {
        return true;
      }
      continue;
    }
    if (requested === grant) {
      return true;
    }
    if (
      requested.startsWith(grant + ".") ||
      requested.startsWith(grant + ":") ||
      requested.startsWith(grant + "/")
    ) {
      return true;
    }
  }
  return false;
}

export async function executeEmitProtectedBrowserIntent(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: input must be an object");
  }
  const validated = input["validated-approval"];
  if (!isRecord(validated)) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: validated-approval is missing or malformed");
  }
  const status = textValue(validated["status"]);
  const verifiedRaw = validated["verified"];
  const verified =
    verifiedRaw === true ||
    (typeof verifiedRaw === "string" && verifiedRaw.trim().toLowerCase() === "true");
  if (status !== "validated" || !verified) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: approval is not validated");
  }
  const validatedActor = textValue(validated["actor"]);
  const validatedAccount = textValue(validated["account"]);
  const validatedCorrelation = textValue(
    validated["correlation-id"] ?? validated["correlationId"]
  );
  const grantedScopes = scopeList(
    validated["scope"] ??
      validated["authorized-scope"] ??
      validated["scopes"] ??
      validated["authorized-scopes"]
  );
  if (
    validatedActor === null ||
    validatedAccount === null ||
    validatedCorrelation === null ||
    grantedScopes.length === 0
  ) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: approval fields are missing");
  }
  const actor = textValue(input["actor"]);
  const account = textValue(input["account"]);
  const correlationId = textValue(input["correlation-id"] ?? input["correlationId"]);
  if (actor === null || account === null || correlationId === null) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: actor, account or correlation-id is missing");
  }
  const requestedScopes = scopeList(
    input["authorized-scope"] ?? input["scope"] ?? input["authorizedScope"]
  );
  if (requestedScopes.length === 0) {
    fail("OUT_OF_SCOPE", "OUT_OF_SCOPE: authorized-scope is missing");
  }
  if (
    actor !== validatedActor ||
    account !== validatedAccount ||
    correlationId !== validatedCorrelation
  ) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: fields do not match the validated approval");
  }
  if (
    hasForbidden(actor as string, false) ||
    hasForbidden(account as string, false) ||
    hasForbidden(correlationId as string, false)
  ) {
    fail("INVALID_APPROVAL", "INVALID_APPROVAL: carried fields contain forbidden characters");
  }
  for (const scope of requestedScopes) {
    if (hasForbidden(scope, true)) {
      fail("OUT_OF_SCOPE", "OUT_OF_SCOPE: authorized-scope contains forbidden characters");
    }
    if (!scopeAllowed(scope, grantedScopes)) {
      fail("OUT_OF_SCOPE", "OUT_OF_SCOPE: authorized-scope exceeds the validated approval");
    }
  }
  const scopeValue: string | string[] =
    requestedScopes.length === 1 ? (requestedScopes[0] as string) : [...requestedScopes];
  const intent = {
    actor: actor as string,
    account: account as string,
    scope: scopeValue,
    "authorized-scope": scopeValue,
    "correlation-id": correlationId as string,
  };
  return { "protected-browser-intent": intent } as Record<string, unknown>;
}
