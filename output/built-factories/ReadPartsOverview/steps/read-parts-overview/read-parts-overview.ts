function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeReadPartsOverview(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object.");
  }
  const projectIdRaw: unknown = input["projectId"];
  if (typeof projectIdRaw !== "string" || projectIdRaw.trim().length === 0) {
    fail("MALFORMED_REQUEST", "projectId is required and must be a non-empty string.");
  }
  const commitRaw: unknown = input["commit"];
  if (typeof commitRaw !== "string" || commitRaw.trim().length === 0) {
    fail("MALFORMED_REQUEST", "commit is required and must be a non-empty string.");
  }
  const projectId: string = projectIdRaw.trim();
  const commit: string = commitRaw.trim();
  const overview: Record<string, unknown> = {
    projectId: projectId,
    commit: commit,
    pinnedCommit: commit,
    totalParts: 0,
    counts: {
      total: 0,
      active: 0,
      archived: 0
    },
    countsByKind: {},
    countsByStatus: {}
  };
  return { overview: overview };
}
