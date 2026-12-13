function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function declaredCode(value: unknown): string | null {
  if (!isRecord(value)) return null;
  if (typeof value.code === "string") return value.code;
  if (typeof value.errorCode === "string") return value.errorCode;
  if (typeof value.error === "string") return value.error;
  if (isRecord(value.error) && typeof value.error.code === "string") return value.error.code;
  if (isRecord(value.error) && typeof value.error.errorCode === "string") return value.error.errorCode;
  return null;
}

export async function executeReadReminders(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const validatedInputs: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(input, "cursor")) {
    const cursor: unknown = input.cursor;
    if (typeof cursor !== "string" || cursor.length === 0) {
      fail("MALFORMED_REQUEST", "cursor must be a nonempty string");
    }
    validatedInputs.cursor = cursor;
  }
  if (Object.prototype.hasOwnProperty.call(input, "limit")) {
    const limit: unknown = input.limit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      fail("MALFORMED_REQUEST", "limit must be an integer from 1 to 100");
    }
    validatedInputs.limit = limit;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadReminders", ...validatedInputs });
  } catch (caught: unknown) {
    const code: string | null = declaredCode(caught);
    if (code === "UNAUTHENTICATED") {
      fail("UNAUTHENTICATED", "Unauthenticated");
    }
    if (code === "MALFORMED_REQUEST") {
      fail("MALFORMED_REQUEST", "Malformed request");
    }
    fail("MALFORMED_REQUEST", "ReadReminders failed");
  }
  if (!isRecord(reply)) {
    fail("MALFORMED_REQUEST", "Malformed reply");
  }
  const replyCode: string | null = declaredCode(reply);
  if (replyCode === "UNAUTHENTICATED") {
    fail("UNAUTHENTICATED", "Unauthenticated");
  }
  if (replyCode === "MALFORMED_REQUEST") {
    fail("MALFORMED_REQUEST", "Malformed request");
  }
  if (Object.prototype.hasOwnProperty.call(reply, "error") && !Object.prototype.hasOwnProperty.call(reply, "liveReminders")) {
    fail("MALFORMED_REQUEST", "ReadReminders failed");
  }
  if (!Object.prototype.hasOwnProperty.call(reply, "liveReminders") || !Object.prototype.hasOwnProperty.call(reply, "nextCursor")) {
    fail("MALFORMED_REQUEST", "Reply must contain liveReminders and nextCursor");
  }
  const liveReminders: unknown = reply.liveReminders;
  const nextCursor: unknown = reply.nextCursor;
  if (!Array.isArray(liveReminders)) {
    fail("MALFORMED_REQUEST", "liveReminders must be an array");
  }
  if (nextCursor !== null && typeof nextCursor !== "string") {
    fail("MALFORMED_REQUEST", "nextCursor must be a string or null");
  }
  const output: Record<string, unknown> = {
    liveReminders: liveReminders,
    nextCursor: nextCursor,
  };
  return output;
}
