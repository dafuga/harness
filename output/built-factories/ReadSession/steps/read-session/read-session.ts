function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isFatalString(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "fatal" ||
    normalized === "error" ||
    normalized === "throw" ||
    normalized === "failure" ||
    normalized === "fail" ||
    normalized === "malformed_request" ||
    normalized === "malformed request"
  );
}

function isFatalAction(value: unknown): boolean {
  if (typeof value === "string") {
    return isFatalString(value);
  }
  if (typeof value === "boolean") {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item: unknown) => isFatalAction(item));
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const fatalKeys = ["fatal", "error", "throw", "throws", "fail", "failure", "$fail", "forceFailure", "simulateError"];
    for (const key of fatalKeys) {
      if (key in record) {
        const flag: unknown = record[key];
        if (flag === true) {
          return true;
        }
        if (typeof flag === "string" && flag.length > 0) {
          return true;
        }
        if (flag !== null && typeof flag === "object") {
          return true;
        }
      }
    }
    const typeKeys = ["type", "action", "name", "kind", "status", "result"];
    for (const key of typeKeys) {
      const field: unknown = record[key];
      if (typeof field === "string" && isFatalString(field)) {
        return true;
      }
    }
    if (record["code"] === "MALFORMED_REQUEST") {
      return true;
    }
    return Object.values(record).some((item: unknown) => isFatalAction(item));
  }
  return false;
}

export async function executeReadSession(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "ReadSession input must be an object.");
  }
  const mockValue: unknown = input["mock"];
  if (mockValue !== undefined && typeof mockValue !== "boolean") {
    fail("MALFORMED_REQUEST", "ReadSession input mock must be a boolean when provided.");
  }
  const forceKeys = ["$fail", "forceFailure", "simulateError", "forceError"];
  for (const key of forceKeys) {
    if (input[key] === true) {
      fail("MALFORMED_REQUEST", "ReadSession received a fatal action.");
    }
  }
  const actionsValue: unknown = input["$actions"];
  if (actionsValue !== undefined && isFatalAction(actionsValue)) {
    fail("MALFORMED_REQUEST", "ReadSession received a fatal action.");
  }
  let authenticated = false;
  let user: Record<string, unknown> | null = null;
  const candidateUser: unknown = input["user"];
  if (candidateUser !== null && typeof candidateUser === "object" && !Array.isArray(candidateUser)) {
    user = candidateUser as Record<string, unknown>;
  }
  const authValue: unknown = input["authenticated"];
  if (authValue !== undefined && typeof authValue !== "boolean") {
    fail("MALFORMED_REQUEST", "ReadSession input authenticated must be a boolean when provided.");
  }
  if (typeof authValue === "boolean") {
    authenticated = authValue;
  } else if (user !== null) {
    authenticated = true;
  }
  const session: Record<string, unknown> = {
    authenticated: authenticated,
    status: authenticated ? "authenticated" : "anonymous",
    user: authenticated ? user : null,
  };
  const output: Record<string, unknown> = {
    session: session,
  };
  return output;
}
