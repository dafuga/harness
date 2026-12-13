function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadOpenAsks(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "input must be an object");
  }
  if (!deps || typeof deps.d1 !== "function") {
    fail("UNAUTHENTICATED", "authenticated session is unavailable");
  }
  const validatedInputs: Record<string, unknown> = {};
  const cursor: unknown = input.cursor;
  if (cursor !== undefined && cursor !== null) {
    if (typeof cursor !== "string") {
      fail("INVALID_REQUEST", "cursor must be a string");
    }
    validatedInputs.cursor = cursor;
  }
  const limit: unknown = input.limit;
  if (limit !== undefined) {
    if (typeof limit !== "number" || !Number.isFinite(limit) || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
      fail("INVALID_REQUEST", "limit must be an integer between 1 and 1000");
    }
    validatedInputs.limit = limit;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadOpenAsks", ...validatedInputs });
  } catch (caught: unknown) {
    let code = "INVALID_REQUEST";
    let message = "ReadOpenAsks failed";
    if (caught && typeof caught === "object") {
      const record = caught as Record<string, unknown>;
      if (record.code === "UNAUTHENTICATED" || record.code === "INVALID_REQUEST" || record.code === "UNAUTHORIZED") {
        code = record.code === "UNAUTHORIZED" ? "UNAUTHENTICATED" : record.code;
      }
      if (typeof record.message === "string" && record.message.length > 0) {
        message = record.message;
      }
    } else if (caught instanceof Error && caught.message.length > 0) {
      message = caught.message;
    }
    fail(code, message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "d1 reply must be an object");
  }
  if (reply.code === "UNAUTHENTICATED" || reply.code === "UNAUTHORIZED" || reply.unauthenticated === true) {
    fail("UNAUTHENTICATED", "authenticated session is unavailable");
  }
  if (reply.code === "INVALID_REQUEST") {
    fail("INVALID_REQUEST", typeof reply.message === "string" ? reply.message : "ReadOpenAsks failed");
  }
  const asksValue: unknown = reply.asks;
  let asks: unknown[] = [];
  if (Array.isArray(asksValue)) {
    asks = asksValue;
  } else if (asksValue !== undefined) {
    fail("INVALID_REQUEST", "asks must be an array");
  }
  const output: Record<string, unknown> = { asks };
  const nextCursor: unknown = reply.nextCursor;
  if (typeof nextCursor === "string") {
    output.nextCursor = nextCursor;
  } else if (nextCursor !== undefined && nextCursor !== null) {
    fail("INVALID_REQUEST", "nextCursor must be a string");
  }
  return output;
}
