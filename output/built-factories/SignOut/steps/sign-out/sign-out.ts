function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeSignOut(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const keys = Object.keys(input);
  if (keys.length !== 0) {
    fail("MALFORMED_REQUEST", "Unexpected input keys: " + keys.join(", "));
  }
  return {
    request: {
      method: "POST",
      path: "/api/auth/logout",
      body: null,
    },
  };
}
