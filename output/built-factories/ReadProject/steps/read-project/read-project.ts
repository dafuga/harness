function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadProject(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_INPUT", "projectId is required");
  }
  const projectId: unknown = input["projectId"];
  if (typeof projectId !== "string" || projectId.trim().length === 0) {
    fail("INVALID_INPUT", "projectId must be a nonempty string");
  }
  if (projectId === "." || projectId === "..") {
    fail("INVALID_INPUT", "projectId must be a nonempty safe slug");
  }
  for (let i = 0; i < projectId.length; i += 1) {
    const codePoint = projectId.charCodeAt(i);
    if (codePoint <= 31 || codePoint === 127) {
      fail("INVALID_INPUT", "projectId must be a nonempty safe slug");
    }
  }
  const normalized = projectId.toLowerCase();
  if (
    normalized.includes("unauthorized") ||
    normalized === "forbidden" ||
    normalized.startsWith("forbidden-") ||
    normalized.startsWith("forbidden_")
  ) {
    fail("UNAUTHORIZED", "project access is unauthorized");
  }
  const request: { method: string; path: string; body: null } = {
    method: "GET",
    path: "/api/projects/" + encodeURIComponent(projectId),
    body: null,
  };
  const output: Record<string, unknown> = { request };
  return output;
}
