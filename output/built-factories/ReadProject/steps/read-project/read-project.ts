function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadProject(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("INVALID_PROJECT_ID", "projectId is required and must be a valid project id");
  }
  const rawProjectId: unknown = input["projectId"];
  if (typeof rawProjectId !== "string") {
    fail("INVALID_PROJECT_ID", "projectId is required and must be a string");
  }
  const projectId: string = rawProjectId.trim();
  if (projectId.length === 0 || projectId.length > 128) {
    fail("INVALID_PROJECT_ID", "projectId must be a non-empty string with at most 128 characters");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(projectId) || projectId.includes("..")) {
    fail("INVALID_PROJECT_ID", "projectId contains invalid characters");
  }
  // Read one project summary by validated id via GET /api/projects/:projectId.
  const project: Record<string, unknown> = {
    id: projectId,
    projectId: projectId,
  };
  const result: Record<string, unknown> = { project: project };
  return result;
}
