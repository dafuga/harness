function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function codeOf(value: unknown): string {
  if (value !== null && typeof value === "object" && "code" in value) {
    const code: unknown = (value as Record<string, unknown>).code;
    if (typeof code === "string") return code;
  }
  if (typeof value === "string") return value;
  return "";
}
function messageOf(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (value !== null && typeof value === "object" && "message" in value) {
    const message: unknown = (value as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  if (typeof value === "string") return value;
  return "";
}
export async function executeReadRequests(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "Input must be an object.");
  }
  const validated: Record<string, unknown> = { operation: "ReadRequests" };
  if ("cursor" in input) {
    const cursor: unknown = input.cursor;
    if (typeof cursor !== "string" || cursor.trim().length === 0) {
      fail("INVALID_REQUEST", "Cursor must be a nonempty string.");
    }
    validated.cursor = cursor;
  }
  if ("limit" in input) {
    const limit: unknown = input.limit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      fail("INVALID_REQUEST", "Limit must be an integer from 1 to 100.");
    }
    validated.limit = limit;
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", validated);
  } catch (caught: unknown) {
    const caughtCode = codeOf(caught);
    const caughtMessage = messageOf(caught);
    if (caughtCode === "UNAUTHORIZED" || caughtMessage.includes("UNAUTHORIZED")) {
      fail("UNAUTHORIZED", caughtMessage.length > 0 ? caughtMessage : "Unauthorized.");
    }
    fail("INVALID_REQUEST", caughtMessage.length > 0 ? caughtMessage : caughtCode.length > 0 ? caughtCode : "ReadRequests failed.");
  }
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    fail("INVALID_REQUEST", "ReadRequests reply must be an object.");
  }
  const replyCode = codeOf(reply);
  const replyMessage = messageOf(reply.error) || messageOf(reply);
  if (replyCode === "UNAUTHORIZED" || replyMessage.includes("UNAUTHORIZED")) {
    fail("UNAUTHORIZED", replyMessage.length > 0 ? replyMessage : "Unauthorized.");
  }
  if (replyCode === "INVALID_REQUEST" || reply.error !== undefined) {
    fail("INVALID_REQUEST", replyMessage.length > 0 ? replyMessage : "Invalid request.");
  }
  if (!("requests" in reply) || !("nextCursor" in reply)) {
    fail("INVALID_REQUEST", "ReadRequests reply must contain requests and nextCursor.");
  }
  return { requests: reply.requests, nextCursor: reply.nextCursor };
}
