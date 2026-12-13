function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function executeReadScheduled(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "input must be an object");
  }
  if (deps === null || typeof deps !== "object" || typeof deps.d1 !== "function") {
    fail("MALFORMED_REQUEST", "deps.d1 is required");
  }
  const validated: Record<string, unknown> = {};
  const cursorRaw: unknown = input["cursor"];
  if (cursorRaw !== undefined && cursorRaw !== null) {
    if (typeof cursorRaw !== "string") {
      fail("MALFORMED_REQUEST", "cursor must be a string");
    }
    validated["cursor"] = cursorRaw;
  }
  const limitRaw: unknown = input["limit"];
  if (limitRaw === undefined || limitRaw === null) {
    fail("MALFORMED_REQUEST", "limit is required");
  }
  if (typeof limitRaw !== "number" || !Number.isInteger(limitRaw) || limitRaw <= 0) {
    fail("MALFORMED_REQUEST", "limit must be a positive integer");
  }
  validated["limit"] = limitRaw;
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadScheduled", ...validated });
  } catch (caught: unknown) {
    if (caught !== null && typeof caught === "object") {
      const maybeCode: unknown = (caught as Record<string, unknown>)["code"];
      const maybeMessage: unknown = (caught as Record<string, unknown>)["message"];
      if (maybeCode === "UNAUTHENTICATED" || maybeCode === "MALFORMED_REQUEST") {
        fail(maybeCode, typeof maybeMessage === "string" && maybeMessage.length > 0 ? maybeMessage : maybeCode);
      }
      if (typeof maybeMessage === "string" && maybeMessage.length > 0) {
        fail("MALFORMED_REQUEST", maybeMessage);
      }
    }
    fail("MALFORMED_REQUEST", "ReadScheduled failed");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("MALFORMED_REQUEST", "reply must be an object");
  }
  const out: Record<string, unknown> = {};
  if ("runs" in reply && reply["runs"] !== undefined) {
    if (!Array.isArray(reply["runs"])) {
      fail("MALFORMED_REQUEST", "runs must be an array");
    }
    out["runs"] = reply["runs"];
  }
  if ("nextCursor" in reply && reply["nextCursor"] !== undefined) {
    const nc: unknown = reply["nextCursor"];
    if (nc !== null && typeof nc !== "string") {
      fail("MALFORMED_REQUEST", "nextCursor must be a string or null");
    }
    out["nextCursor"] = nc;
  }
  return out;
}
