function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

const ALLOWED_SCOPES: ReadonlySet<string> = new Set(["work", "personal", "both"]);
const ALLOWED_ERRORS: ReadonlySet<string> = new Set([
  "MALFORMED_REQUEST",
  "UNAUTHENTICATED",
  "UNAUTHORIZED",
  "RATE_LIMITED",
  "PERSONAL_UNAVAILABLE",
  "UNAVAILABLE",
]);

export async function executeSetScope(
  input: Record<string, unknown>,
  deps: {
    personal: (
      action: string,
      request: Record<string, unknown>,
    ) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const keys = Object.keys(input);
  for (const key of keys) {
    if (key !== "scope" && key !== "mock") {
      fail("MALFORMED_REQUEST", `Unexpected input key: ${key}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(input, "scope")) {
    fail("MALFORMED_REQUEST", "Missing required input: scope");
  }
  const scope: unknown = input.scope;
  if (typeof scope !== "string" || !ALLOWED_SCOPES.has(scope)) {
    fail("MALFORMED_REQUEST", "scope must be one of 'work', 'personal', or 'both'");
  }
  if (
    deps === null ||
    typeof deps !== "object" ||
    typeof deps.personal !== "function"
  ) {
    fail("UNAVAILABLE", "personal adapter is unavailable");
  }
  let result: Record<string, unknown>;
  try {
    result = await deps.personal("write", { operation: "setScope", scope });
  } catch (err: unknown) {
    if (err !== null && typeof err === "object" && "code" in err) {
      const code: unknown = (err as { code: unknown }).code;
      if (typeof code === "string" && ALLOWED_ERRORS.has(code)) {
        const message: unknown = (err as { message?: unknown }).message;
        fail(code, typeof message === "string" && message.length > 0 ? message : code);
      }
    }
    fail("UNAVAILABLE", "personal adapter failed");
  }
  if (result === null || typeof result !== "object" || Array.isArray(result)) {
    fail("UNAVAILABLE", "personal adapter returned an invalid result");
  }
  const output: Record<string, unknown> = { scope };
  return output;
}
