function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

const ERROR_CODES: ReadonlySet<string> = new Set<string>([
  "MALFORMED_REQUEST",
  "UNAUTHENTICATED",
  "RATE_LIMITED",
  "COLLABORATION_DISABLED",
  "UNAVAILABLE",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorCodeOf(error: unknown): string | undefined {
  if (error instanceof Error) {
    const code: unknown = (error as Error & { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  if (isRecord(error)) {
    const code: unknown = error["code"];
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

export async function executeListProjects(input: Record<string, unknown>, deps: { projects: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const unexpected: string[] = Object.keys(input).filter((key: string) => key !== "$actions");
  if (unexpected.length > 0) {
    fail("MALFORMED_REQUEST", "Unexpected input fields: " + unexpected.join(", "));
  }
  if (!isRecord(deps) || typeof deps.projects !== "function") {
    fail("UNAVAILABLE", "projects dependency is unavailable");
  }
  let result: Record<string, unknown>;
  try {
    result = await deps.projects("read", { operation: "list" });
  } catch (error: unknown) {
    const code: string | undefined = errorCodeOf(error);
    if (code !== undefined && ERROR_CODES.has(code)) {
      fail(code, error instanceof Error ? error.message : "projects read failed");
    }
    fail("UNAVAILABLE", error instanceof Error ? error.message : "projects read failed");
  }
  if (!isRecord(result)) {
    fail("UNAVAILABLE", "projects read reply must be an object");
  }
  const projects: unknown = result["projects"];
  if (!Array.isArray(projects)) {
    fail("UNAVAILABLE", "projects read reply is missing the projects array");
  }
  return { projects };
}
