function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function errorCodeOf(value: unknown): string | undefined {
  if (typeof value === "object" && value !== null && "code" in value) {
    const code: unknown = (value as { code: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

function errorMessageOf(value: unknown, fallback: string): string {
  if (value instanceof Error && value.message.length > 0) return value.message;
  if (typeof value === "object" && value !== null && "message" in value) {
    const message: unknown = (value as { message: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  if (typeof value === "string" && value.length > 0) return value;
  return fallback;
}

export async function executeReadReminders(input: Record<string, unknown>, deps: { d1: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  const cursorRaw: unknown = input["cursor"];
  if (cursorRaw === undefined) fail("MALFORMED_REQUEST", "Missing required input: cursor.");
  let cursor: string | null;
  if (cursorRaw === null) cursor = null;
  else if (typeof cursorRaw === "string") cursor = cursorRaw;
  else if (typeof cursorRaw === "number" && Number.isFinite(cursorRaw)) cursor = String(cursorRaw);
  else fail("MALFORMED_REQUEST", "Input cursor must be a string or null.");
  const limitRaw: unknown = input["limit"];
  if (limitRaw === undefined) fail("MALFORMED_REQUEST", "Missing required input: limit.");
  let limit: number;
  if (typeof limitRaw === "number") limit = limitRaw;
  else if (typeof limitRaw === "string" && limitRaw.trim() !== "" && Number.isInteger(Number(limitRaw))) limit = Number(limitRaw);
  else fail("MALFORMED_REQUEST", "Input limit must be a positive integer.");
  if (!Number.isInteger(limit) || limit <= 0) fail("MALFORMED_REQUEST", "Input limit must be a positive integer.");
  let reply: Record<string, unknown>;
  try {
    reply = await deps.d1("read", { operation: "ReadReminders", cursor, limit });
  } catch (thrown: unknown) {
    const code: string | undefined = errorCodeOf(thrown);
    if (code === "UNAUTHENTICATED" || code === "MALFORMED_REQUEST") fail(code, errorMessageOf(thrown, code));
    const message: string = errorMessageOf(thrown, "ReadReminders failed.");
    if (message.toLowerCase().includes("unauthenticated")) fail("UNAUTHENTICATED", message);
    fail("MALFORMED_REQUEST", message);
  }
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) fail("MALFORMED_REQUEST", "Malformed reply from ReadReminders.");
  const replyCode: string | undefined = errorCodeOf(reply);
  if (replyCode === "UNAUTHENTICATED") fail("UNAUTHENTICATED", errorMessageOf(reply, "Unauthenticated."));
  if (replyCode === "MALFORMED_REQUEST") fail("MALFORMED_REQUEST", errorMessageOf(reply, "Malformed reply from ReadReminders."));
  if (replyCode !== undefined && !("liveReminders" in reply)) fail("MALFORMED_REQUEST", errorMessageOf(reply, "Malformed reply from ReadReminders."));
  const liveRemindersValue: unknown = reply["liveReminders"];
  let liveReminders: unknown[];
  if (liveRemindersValue === undefined) liveReminders = [];
  else if (Array.isArray(liveRemindersValue)) liveReminders = liveRemindersValue;
  else fail("MALFORMED_REQUEST", "Reply field liveReminders must be an array.");
  const nextCursorValue: unknown = reply["nextCursor"];
  let nextCursor: string | null;
  if (nextCursorValue === undefined || nextCursorValue === null) nextCursor = null;
  else if (typeof nextCursorValue === "string") nextCursor = nextCursorValue;
  else if (typeof nextCursorValue === "number" && Number.isFinite(nextCursorValue)) nextCursor = String(nextCursorValue);
  else fail("MALFORMED_REQUEST", "Reply field nextCursor must be a string or null.");
  const output: Record<string, unknown> = {};
  output["liveReminders"] = liveReminders;
  output["nextCursor"] = nextCursor;
  return output;
}
