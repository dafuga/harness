function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeListProjects(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  const keys: string[] = Object.keys(input);
  if (keys.length !== 0) {
    fail("MALFORMED_REQUEST", "Unexpected input keys are not allowed.");
  }
  return { request: { method: "GET", path: "/api/projects", body: null } };
}
