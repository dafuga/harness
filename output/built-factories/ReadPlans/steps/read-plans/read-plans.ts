function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadPlans(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_REQUEST", "input must be an object");
  }
  const snapshot: unknown = input.snapshot;
  if (snapshot === undefined || snapshot === null) {
    fail("INVALID_REQUEST", "snapshot is required");
  }
  if (typeof snapshot !== "object" || Array.isArray(snapshot)) {
    fail("INVALID_REQUEST", "snapshot must be an object");
  }
  const plans: { method: string; path: string; body: null } = {
    method: "GET",
    path: "/api/hub-home",
    body: null,
  };
  return { plans };
}
