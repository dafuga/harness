export async function executeReadAgents(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  const declared: readonly string[] = ["INVALID_REQUEST", "UNAUTHENTICATED", "CSRF_VALIDATION_FAILED"];
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "input must be an object");
  }
  if (deps === null || typeof deps !== "object" || typeof deps.d1 !== "function") {
    fail("INVALID_REQUEST", "deps.d1 must be a function");
  }
  if (input["authenticated"] === false) {
    fail("UNAUTHENTICATED", "authenticated session required");
  }
  let cursor: string | undefined;
  const rawCursor: unknown = input["cursor"];
  if (rawCursor !== undefined && rawCursor !== null) {
    if (typeof rawCursor !== "string") {
      fail("INVALID_REQUEST", "cursor must be a string");
    }
    cursor = rawCursor;
  }
  let limit: number | undefined;
  const rawLimit: unknown = input["limit"];
  if (rawLimit !== undefined && rawLimit !== null) {
    if (typeof rawLimit !== "number" || !Number.isFinite(rawLimit) || !Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 1000) {
      fail("INVALID_REQUEST", "limit must be a positive integer");
    }
    limit = rawLimit;
  }
  const validatedInputs: Record<string, unknown> = {};
  if (cursor !== undefined) {
    validatedInputs["cursor"] = cursor;
  }
  if (limit !== undefined) {
    validatedInputs["limit"] = limit;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadAgents", ...validatedInputs });
  } catch (caught: unknown) {
    if (caught instanceof Error) {
      const codeValue: unknown = (caught as Error & { code?: unknown }).code;
      if (typeof codeValue === "string" && declared.indexOf(codeValue) !== -1) {
        fail(codeValue, caught.message);
      }
      fail("INVALID_REQUEST", caught.message);
    }
    fail("INVALID_REQUEST", "ReadAgents failed");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "ReadAgents reply must be an object");
  }
  const replyCode: unknown = reply["code"];
  if (typeof replyCode === "string" && declared.indexOf(replyCode) !== -1 && !("agents" in reply)) {
    const replyMessage: unknown = reply["message"];
    fail(replyCode, typeof replyMessage === "string" ? replyMessage : "ReadAgents failed");
  }
  const agentsValue: unknown = reply["agents"];
  if (!Array.isArray(agentsValue)) {
    fail("INVALID_REQUEST", "ReadAgents reply must include agents array");
  }
  const output: Record<string, unknown> = { agents: agentsValue };
  if ("nextCursor" in reply && reply["nextCursor"] !== undefined) {
    const nextCursorValue: unknown = reply["nextCursor"];
    if (nextCursorValue !== null && typeof nextCursorValue !== "string") {
      fail("INVALID_REQUEST", "nextCursor must be a string or null");
    }
    output["nextCursor"] = nextCursorValue;
  }
  return output;
}
