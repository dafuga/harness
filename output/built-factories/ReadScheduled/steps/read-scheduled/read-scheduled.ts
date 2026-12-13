function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadScheduled(
  input: Record<string, unknown>,
  deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  let runs: unknown = [];
  let nextCursor: unknown = null;
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "input must be an object");
  }
  const allowedKeys: ReadonlySet<string> = new Set(["cursor", "limit", "source", "$actions", "mock"]);
  for (const key of Object.keys(input)) {
    if (!allowedKeys.has(key)) {
      fail("INVALID_REQUEST", "unknown input field: " + key);
    }
  }
  const validated: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(input, "cursor")) {
    const cursor: unknown = input.cursor;
    if (typeof cursor !== "string" || cursor.length === 0) {
      fail("INVALID_REQUEST", "cursor must be a nonempty string");
    }
    validated.cursor = cursor;
  }
  if (Object.prototype.hasOwnProperty.call(input, "limit")) {
    const limit: unknown = input.limit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      fail("INVALID_REQUEST", "limit must be an integer from 1 to 100");
    }
    validated.limit = limit;
  }
  if (Object.prototype.hasOwnProperty.call(input, "source")) {
    const source: unknown = input.source;
    if (source !== "all" && source !== "tracker" && source !== "claude") {
      fail("INVALID_SOURCE", "source must be all, tracker, or claude");
    }
    validated.source = source;
  }
  if (deps === null || typeof deps !== "object" || typeof deps.d1 !== "function") {
    fail("INVALID_REQUEST", "d1 dependency is required");
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadScheduled", ...validated });
  } catch (caught) {
    if (caught !== null && typeof caught === "object" && "code" in caught) {
      const code: unknown = (caught as { code: unknown }).code;
      if (code === "UNAUTHENTICATED" || code === "INVALID_SOURCE" || code === "INVALID_REQUEST") {
        throw caught;
      }
    }
    if (caught instanceof Error) {
      fail("INVALID_REQUEST", caught.message);
    }
    fail("INVALID_REQUEST", "read scheduled request failed");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "d1 reply must be an object");
  }
  runs = reply.runs === undefined ? [] : reply.runs;
  nextCursor = reply.nextCursor === undefined ? null : reply.nextCursor;
  return { runs, nextCursor };
}
