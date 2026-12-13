function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeSignInGoogle(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  const keys: string[] = Object.keys(input);
  for (const key of keys) {
    if (key !== "credential" && key !== "csrf") {
      fail("MALFORMED_REQUEST", "Unexpected input key: " + key);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(input, "credential")) {
    fail("MALFORMED_REQUEST", "Missing required input: credential");
  }
  if (!Object.prototype.hasOwnProperty.call(input, "csrf")) {
    fail("MALFORMED_REQUEST", "Missing required input: csrf");
  }
  const credential: unknown = input["credential"];
  const csrf: unknown = input["csrf"];
  if (typeof credential !== "string") {
    fail("MALFORMED_REQUEST", "Input credential must be a string.");
  }
  if (typeof csrf !== "string") {
    fail("MALFORMED_REQUEST", "Input csrf must be a string.");
  }
  const request: Record<string, unknown> = {
    method: "POST",
    path: "/api/auth/google",
    body: {
      credential: credential,
      csrf: csrf,
    },
  };
  return { request: request };
}
