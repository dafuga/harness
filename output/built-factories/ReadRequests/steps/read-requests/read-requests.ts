function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadRequests(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "Input must be an object");
  }
  const cursor: unknown = input.cursor;
  if (typeof cursor !== "string" || cursor.trim().length === 0) {
    fail("INVALID_REQUEST", "cursor must be a nonempty string");
  }
  const limit: unknown = input.limit;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    fail("INVALID_REQUEST", "limit must be an integer from 1 to 100");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadRequests", cursor, limit });
  } catch (caught: unknown) {
    if (caught instanceof Error) {
      const maybeCode: unknown = (caught as Error & { code?: unknown }).code;
      if (maybeCode === "UNAUTHORIZED" || maybeCode === "INVALID_REQUEST") {
        throw caught;
      }
      fail("INVALID_REQUEST", caught.message);
    }
    fail("INVALID_REQUEST", "ReadRequests failed");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "ReadRequests reply must be an object");
  }
  const rawError: unknown = reply.error;
  if (rawError !== undefined && rawError !== null) {
    let errorCode = "INVALID_REQUEST";
    if (typeof rawError === "string" && (rawError === "UNAUTHORIZED" || rawError === "INVALID_REQUEST")) {
      errorCode = rawError;
    } else if (typeof rawError === "object") {
      const nestedCode: unknown = (rawError as Record<string, unknown>).code;
      if (nestedCode === "UNAUTHORIZED" || nestedCode === "INVALID_REQUEST") {
        errorCode = nestedCode;
      }
    }
    fail(errorCode, "ReadRequests failed");
  }
  const replyCode: unknown = reply.code;
  if (replyCode === "UNAUTHORIZED" || replyCode === "INVALID_REQUEST") {
    fail(replyCode, "ReadRequests failed");
  }
  const requestsValue: unknown = reply.requests;
  const requests: unknown[] = Array.isArray(requestsValue) ? requestsValue : [];
  const nextCursorValue: unknown = reply.nextCursor;
  const nextCursor: string | null = typeof nextCursorValue === "string" && nextCursorValue.length > 0 ? nextCursorValue : null;
  return { requests, nextCursor };
}
