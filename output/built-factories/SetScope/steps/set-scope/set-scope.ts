function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeSetScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_SCOPE", "Input must be an object with scope");
  }
  const keys = Object.keys(input);
  if (keys.length !== 1 || keys[0] !== "scope") {
    fail("INVALID_SCOPE", "Input must contain exactly scope");
  }
  const scope: unknown = input.scope;
  if (typeof scope !== "string" || (scope !== "work" && scope !== "personal" && scope !== "both")) {
    fail("INVALID_SCOPE", "Scope must be one of work, personal, both in lowercase");
  }
  const request: { method: string; path: string; body: { action: string; scope: string } } = {
    method: "POST",
    path: "/api/hub-personal",
    body: { action: "set-scope", scope },
  };
  return { request };
}
