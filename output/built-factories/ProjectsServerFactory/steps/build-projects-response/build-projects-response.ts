export async function executeBuildProjectsResponse(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const data = input["scoped-read-data"];
  if (data === undefined || data === null) fail("MISSING_RECEIPT");
  if (typeof data !== "object" || Array.isArray(data)) fail("RECEIPT_MISMATCH");

  const read = data as Record<string, unknown>;
  const project = read.project;
  const members = read.members;
  const githubRepositories = read.githubRepositories;
  const githubStatus = read.githubStatus;

  if (!project || typeof project !== "object" || Array.isArray(project) || !Array.isArray(members) || !Array.isArray(githubRepositories) || !githubStatus || typeof githubStatus !== "object" || Array.isArray(githubStatus)) {
    fail("RECEIPT_MISMATCH");
  }

  const projectRecord = project as Record<string, unknown>;
  if (typeof projectRecord.id !== "string" || projectRecord.id.length === 0) fail("RECEIPT_MISMATCH");
  const scopes = projectRecord.allowedScopes;
  if (!Array.isArray(scopes)) fail("RECEIPT_MISMATCH");
  if (!scopes.includes("projects")) fail("FORBIDDEN_SCOPE");
  if (members.length === 0) fail("NOT_MEMBER");

  const status = (githubStatus as Record<string, unknown>).status;
  if (status !== "ready") fail("HOST_READ_FAILED");

  return {
    projects: [project],
    members,
    repository: githubRepositories
  };
}