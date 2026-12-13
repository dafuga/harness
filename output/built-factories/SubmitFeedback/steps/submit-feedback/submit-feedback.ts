function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeSubmitFeedback(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return fail("MALFORMED_INPUT", "Input must be an object");
  }
  const requiredKeys = ["screenshot", "note", "path"] as const;
  for (const key of Object.keys(input)) {
    if (!(requiredKeys as readonly string[]).includes(key)) {
      return fail("MALFORMED_INPUT", `Unexpected input key: ${key}`);
    }
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) {
      return fail("MALFORMED_INPUT", `Missing required input: ${key}`);
    }
  }
  const screenshot: unknown = input["screenshot"];
  if (typeof screenshot !== "string" || screenshot.trim() === "") {
    return fail("INVALID_SCREENSHOT", "screenshot must be a non-empty string");
  }
  const note: unknown = input["note"];
  if (typeof note !== "string" || note.trim() === "") {
    return fail("INVALID_NOTE", "note must be a non-empty string");
  }
  const path: unknown = input["path"];
  if (typeof path !== "string" || path.trim() === "") {
    return fail("INVALID_PATH", "path must be a non-empty string");
  }
  const request: Record<string, unknown> = {
    method: "POST",
    path: "/api/feedback",
    body: { screenshot, note, path },
  };
  return { request };
}
