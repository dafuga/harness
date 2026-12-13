function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function requireString(input: Record<string, unknown>, field: string): string {
  const value: unknown = input[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("MALFORMED_REQUEST", "Missing or invalid required input: " + field);
  }
  return (value as string).trim();
}

export async function executeReadPartDetail(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Missing or invalid required input: input");
  }
  const projectId: string = requireString(input, "projectId");
  const kind: string = requireString(input, "kind");
  const partId: string = requireString(input, "partId");
  const commit: string = requireString(input, "commit");
  const path: string = "/api/projects/" + encodeURIComponent(projectId) + "/parts/" + encodeURIComponent(kind) + "/" + encodeURIComponent(partId);
  const part: Record<string, unknown> = {
    method: "GET",
    path: path,
    url: path,
    query: { commit: commit },
    projectId: projectId,
    kind: kind,
    partId: partId,
    commit: commit,
  };
  return { part: part };
}
