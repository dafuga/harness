function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadDevices(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const keys = Object.keys(input);
  if (keys.length !== 0) {
    return fail("MALFORMED_REQUEST", "Unexpected input keys: " + keys.join(", "));
  }
  return { request: { method: "GET", path: "/api/account/devices", body: null } };
}
