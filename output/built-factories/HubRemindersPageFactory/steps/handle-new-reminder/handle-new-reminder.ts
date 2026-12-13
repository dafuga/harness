export async function executeHandleNewReminder(input: Record<string, unknown>, deps: { api: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ["invalid-request", "unauthorized", "forbidden", "personal-unavailable"];
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const mapCode = (raw: unknown): string => {
    if (typeof raw !== "string") return "personal-unavailable";
    const normalized = raw.trim().toLowerCase().replace(/_/g, "-");
    if (declared.indexOf(normalized) >= 0) return normalized;
    if (normalized.indexOf("unauthor") >= 0 || normalized.indexOf("unauthenticated") >= 0 || normalized.indexOf("401") >= 0) return "unauthorized";
    if (normalized.indexOf("forbidden") >= 0 || normalized.indexOf("denied") >= 0 || normalized.indexOf("permission") >= 0 || normalized.indexOf("403") >= 0) return "forbidden";
    if (normalized.indexOf("invalid") >= 0 || normalized.indexOf("400") >= 0) return "invalid-request";
    return "personal-unavailable";
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("invalid-request", "Input must be an object containing newReminderInput.");
  const newReminderInput: unknown = (input as Record<string, unknown>).newReminderInput;
  if (!newReminderInput || typeof newReminderInput !== "object" || Array.isArray(newReminderInput)) fail("invalid-request", "newReminderInput must be a JSON object for the New reminder action.");
  let boundedInput: string;
  try {
    boundedInput = JSON.stringify(newReminderInput);
  } catch {
    return fail("invalid-request", "newReminderInput must be bounded JSON.");
  }
  if (typeof boundedInput !== "string" || boundedInput.length === 0 || boundedInput.length > 16384) fail("invalid-request", "newReminderInput must be bounded JSON.");
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: "Handle the New reminder action by POSTing NewReminderInput to /api/hub-personal with credentials included and bounded JSON. Return newReminderResult for the created reminder, or refuse with a declared error code.",
      facts: { newReminderInput }
    });
  } catch (err) {
    const rawCode: unknown = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
    const message = err instanceof Error && err.message ? err.message : "The model call for HandleNewReminder failed.";
    return fail(mapCode(rawCode), message);
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) fail("invalid-request", "The model reply for HandleNewReminder must be an object.");
  if (typeof reply.error === "string" && reply.error.length > 0) fail(mapCode(reply.error), "HandleNewReminder was refused: " + reply.error);
  if (reply.refused === true) fail("forbidden", "HandleNewReminder was refused.");
  if (!("newReminderResult" in reply)) fail("invalid-request", "The model reply for HandleNewReminder must contain newReminderResult.");
  const newReminderResult: unknown = reply.newReminderResult;
  if (newReminderResult === null || newReminderResult === undefined) fail("invalid-request", "newReminderResult must not be empty.");
  if (typeof newReminderResult === "object" && !Array.isArray(newReminderResult)) {
    const resultObject = newReminderResult as Record<string, unknown>;
    if (typeof resultObject.error === "string" && resultObject.error.length > 0) fail(mapCode(resultObject.error), "HandleNewReminder was refused: " + resultObject.error);
    if (resultObject.refused === true || resultObject.ok === false) fail("personal-unavailable", "HandleNewReminder did not create a reminder.");
  }
  try {
    const boundedResult = JSON.stringify(newReminderResult);
    if (typeof boundedResult !== "string" || boundedResult.length > 16384) fail("invalid-request", "newReminderResult must be bounded JSON.");
  } catch (err) {
    if (err && typeof err === "object" && typeof (err as { code?: unknown }).code === "string") throw err;
    return fail("invalid-request", "newReminderResult must be bounded JSON.");
  }
  return { newReminderResult };
}
