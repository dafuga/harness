function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadChiefMessages(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_INPUT", "input must be an object");
  }
  const after: unknown = input.after;
  if (typeof after !== "string" || after.length === 0) {
    fail("INVALID_INPUT", "after must be a nonempty string");
  }
  if (deps === null || typeof deps !== "object" || typeof deps.d1 !== "function") {
    fail("D1_READ_FAILED", "d1 adapter is unavailable");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadChiefMessages", after });
  } catch (err) {
    const maybeCode: unknown = err !== null && typeof err === "object" && "code" in err ? (err as { code: unknown }).code : undefined;
    if (maybeCode === "UNAUTHENTICATED") {
      fail("UNAUTHENTICATED", "request is unauthenticated");
    }
    fail("D1_READ_FAILED", "d1 read failed");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("D1_READ_FAILED", "d1 reply must be an object");
  }
  if (!("messages" in reply) || !("syncedAt" in reply)) {
    fail("D1_READ_FAILED", "d1 reply must contain messages and syncedAt");
  }
  return reply;
}
