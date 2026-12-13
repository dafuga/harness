function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function executeReadRequests(
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "overview input is required");
  }
  const overview: unknown = input["overview"];
  let valid = false;
  if (typeof overview === "string") {
    valid = overview.trim().length > 0;
  } else if (isRecord(overview)) {
    valid = Object.keys(overview).length > 0;
  }
  if (!valid) {
    fail("MALFORMED_REQUEST", "overview must be a non-empty string or object");
  }
  const request: Record<string, unknown> = {
    method: "GET",
    path: "/api/tracker-overview",
    url: "/api/tracker-overview",
    headers: { accept: "application/json" },
    query: { view: "requests", redacted: true },
    fields: ["agent", "taskLabel", "status", "time", "safeOutcome"],
    redacted: true,
  };
  return { requests: [request] };
}
