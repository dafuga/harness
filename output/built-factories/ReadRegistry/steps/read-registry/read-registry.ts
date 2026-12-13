function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function requireNonEmptyString(input: Record<string, unknown>, field: string): string {
  const value: unknown = input[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    return fail("INVALID_REQUEST", field + " must be a non-empty string");
  }
  return value.trim();
}

export async function executeReadRegistry(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return fail("INVALID_REQUEST", "input must be an object");
  }
  const projectId: string = requireNonEmptyString(input, "projectId");
  const commit: string = requireNonEmptyString(input, "commit");
  const registry: { method: string; path: string; body: null } = {
    method: "GET",
    path: "/api/projects/" + encodeURIComponent(projectId) + "/registry?commit=" + encodeURIComponent(commit),
    body: null,
  };
  return { registry };
}
