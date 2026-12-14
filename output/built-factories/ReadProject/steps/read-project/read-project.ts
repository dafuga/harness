const ALLOWED_ERRORS: ReadonlySet<string> = new Set<string>([
  "MALFORMED_REQUEST",
  "UNAUTHENTICATED",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "RATE_LIMITED",
  "UNAVAILABLE",
]);

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function executeReadProject(
  input: Record<string, unknown>,
  deps: { projects: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  for (const key of Object.keys(input)) {
    if (key !== "projectId" && key !== "mock") {
      fail("MALFORMED_REQUEST", `Unexpected input field: ${key}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(input, "projectId")) {
    fail("MALFORMED_REQUEST", "Missing required input: projectId");
  }
  const projectId: unknown = input["projectId"];
  if (typeof projectId !== "string" || !/^[a-f0-9-]{36}$/.test(projectId)) {
    fail("MALFORMED_REQUEST", "projectId must be a nonempty UUID matching /^[a-f0-9-]{36}$/.");
  }
  if (!isRecord(deps) || typeof deps.projects !== "function") {
    fail("UNAVAILABLE", "projects dependency is unavailable.");
  }
  let result: Record<string, unknown>;
  try {
    result = await deps.projects("read", { operation: "read", projectId });
  } catch (error: unknown) {
    if (error instanceof Error) {
      const code: unknown = (error as Error & { code?: unknown }).code;
      if (typeof code === "string" && ALLOWED_ERRORS.has(code)) {
        throw error;
      }
      fail("UNAVAILABLE", error.message || "projects:read failed.");
    }
    fail("UNAVAILABLE", "projects:read failed.");
  }
  if (!isRecord(result)) {
    fail("UNAVAILABLE", "projects:read returned an invalid result.");
  }
  if (!Object.prototype.hasOwnProperty.call(result, "project") || result["project"] === undefined) {
    fail("UNAVAILABLE", "projects:read did not return a project.");
  }
  const project: unknown = result["project"];
  return { project };
}
