function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function declaredCode(value: unknown): string | undefined {
  return value === "MALFORMED_REQUEST" || value === "UNAUTHORIZED" ? value : undefined;
}
export async function executeReadPlans(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("MALFORMED_REQUEST", "Input must be an object.");
  const validatedInputs: Record<string, unknown> = {};
  if ("cursor" in input && input.cursor !== undefined) {
    const cursor: unknown = input.cursor;
    if (cursor !== null && typeof cursor !== "string") fail("MALFORMED_REQUEST", "Input cursor must be a string or null.");
    validatedInputs.cursor = cursor;
  }
  if ("limit" in input && input.limit !== undefined) {
    const limit: unknown = input.limit;
    const validNumber = typeof limit === "number" && Number.isInteger(limit) && limit > 0;
    const validString = typeof limit === "string" && /^[0-9]+$/.test(limit) && Number.parseInt(limit, 10) > 0;
    if (!validNumber && !validString) fail("MALFORMED_REQUEST", "Input limit must be a positive integer.");
    validatedInputs.limit = limit;
  }
  let rawReply: Record<string, unknown>;
  try {
    rawReply = await deps.d1("read", { operation: "ReadPlans", ...validatedInputs });
  } catch (caught: unknown) {
    let code: string | undefined;
    let message = "ReadPlans dependency call failed.";
    if (isRecord(caught)) code = declaredCode(caught.code) ?? declaredCode(caught.error);
    if (caught instanceof Error && caught.message) message = caught.message;
    if (code === undefined && message.includes("UNAUTHORIZED")) code = "UNAUTHORIZED";
    fail(code ?? "MALFORMED_REQUEST", message);
  }
  if (!isRecord(rawReply)) fail("MALFORMED_REQUEST", "ReadPlans reply must be an object.");
  const reply: Record<string, unknown> = isRecord(rawReply.reply) && "plans" in rawReply.reply ? rawReply.reply : rawReply;
  if (!("plans" in reply)) {
    const code = declaredCode(reply.error) ?? declaredCode(reply.code);
    if (code !== undefined) fail(code, typeof reply.message === "string" && reply.message.length > 0 ? reply.message : code);
    if (typeof reply.error === "string" && reply.error.length > 0) fail(reply.error.includes("UNAUTHORIZED") ? "UNAUTHORIZED" : "MALFORMED_REQUEST", reply.error);
  }
  const plans: unknown = reply.plans;
  if (!Array.isArray(plans)) fail("MALFORMED_REQUEST", "ReadPlans reply plans is required and must be an array.");
  for (const plan of plans as unknown[]) {
    if (!isRecord(plan)) fail("MALFORMED_REQUEST", "Each ReadPlans reply plan must be an object.");
  }
  let nextCursor: string | null = null;
  if ("nextCursor" in reply && reply.nextCursor !== undefined) {
    const value: unknown = reply.nextCursor;
    if (value !== null && typeof value !== "string") fail("MALFORMED_REQUEST", "ReadPlans reply nextCursor must be a string or null.");
    nextCursor = value;
  }
  const output: Record<string, unknown> = { plans, nextCursor };
  return output;
}
