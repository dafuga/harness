function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function errorCodeAndMessage(value: unknown): { code: string; message: string } {
  if (typeof value === "string" && value.length > 0) {
    return { code: "INVALID_REQUEST", message: value };
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const code = typeof record.code === "string" && record.code.length > 0 ? record.code : "INVALID_REQUEST";
    const message = typeof record.message === "string" && record.message.length > 0 ? record.message : "ReadQuota failed.";
    return { code, message };
  }
  return { code: "INVALID_REQUEST", message: "ReadQuota failed." };
}

export async function executeReadQuota(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "Input must be an object.");
  }
  const allowed: ReadonlySet<string> = new Set(["mock", "$actions"]);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      fail("FORBIDDEN_INPUT", "Unexpected input field: " + key + ".");
    }
  }
  if ("mock" in input && typeof input.mock !== "boolean") {
    fail("INVALID_REQUEST", "mock must be a boolean when provided.");
  }
  if (!deps || typeof deps.d1 !== "function") {
    fail("INVALID_REQUEST", "deps.d1 is required.");
  }
  const declared: ReadonlySet<string> = new Set(["INVALID_REQUEST", "UNAUTHENTICATED", "FORBIDDEN_INPUT"]);
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadQuota" });
  } catch (caught: unknown) {
    const info = errorCodeAndMessage(caught);
    if (declared.has(info.code)) {
      fail(info.code, info.message);
    }
    fail("INVALID_REQUEST", info.message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "ReadQuota reply must be an object.");
  }
  if ("error" in reply && reply.error !== undefined && reply.error !== null) {
    const info = errorCodeAndMessage(reply.error);
    if (declared.has(info.code)) {
      fail(info.code, info.message);
    }
    fail("INVALID_REQUEST", info.message);
  }
  const result: Record<string, unknown> = {};
  if ("quota" in reply) {
    result.quota = reply.quota;
  }
  if ("quotaUsage" in reply) {
    result.quotaUsage = reply.quotaUsage;
  }
  if (!("quota" in result) && !("quotaUsage" in result)) {
    fail("INVALID_REQUEST", "ReadQuota reply is missing quota and quotaUsage.");
  }
  return result;
}
