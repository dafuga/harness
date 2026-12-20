function makeError(code: string): Error & { code: string } {
  const err = new Error(code) as Error & { code: string };
  err.code = code;
  return err;
}
function fail(code: string): never {
  throw makeError(code);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function textValue(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}
function pickText(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const text = textValue(record[key]);
    if (text) {
      return text;
    }
  }
  return "";
}
function extractProjectId(value: unknown): string {
  if (isRecord(value)) {
    const direct = pickText(value, ["projectId", "id", "project_id", "name", "key", "slug"]);
    if (direct) {
      return direct;
    }
    return extractProjectId(value.project);
  }
  return textValue(value);
}
function extractCommitId(value: unknown): string {
  if (isRecord(value)) {
    const direct = pickText(value, ["sha", "commitSha", "commitId", "hash", "revision", "commit", "id", "version"]);
    if (direct) {
      return direct;
    }
    return "";
  }
  return textValue(value);
}
function normalized(value: string): string {
  return value.trim().toLowerCase();
}
export async function executeVerifyProjectAndCommit(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  const projectRaw: unknown = input.project;
  const commitRaw: unknown = input.commit;
  if (projectRaw === undefined || projectRaw === null || commitRaw === undefined || commitRaw === null) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (typeof projectRaw === "string" && !projectRaw.trim()) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (typeof commitRaw === "string" && !commitRaw.trim()) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (Array.isArray(projectRaw) && projectRaw.length === 0) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (Array.isArray(commitRaw) && commitRaw.length === 0) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (isRecord(projectRaw) && Object.keys(projectRaw).length === 0) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (isRecord(commitRaw) && Object.keys(commitRaw).length === 0) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  const projectRecord = isRecord(projectRaw) ? projectRaw : null;
  if (projectRecord && (projectRecord.platformReleased === false || projectRecord.released === false || projectRecord.neverReleased === true || projectRecord.platformNeverReleased === true)) {
    fail("PLATFORM_NEVER_RELEASED");
  }
  if (input.platformReleased === false || input.neverReleased === true || input.platformNeverReleased === true) {
    fail("PLATFORM_NEVER_RELEASED");
  }
  if (input.appStoreAvailable === false || input.storeAvailable === false || input.appStoreUnavailable === true) {
    fail("APP_STORE_UNAVAILABLE");
  }
  if (projectRecord && (projectRecord.appStoreAvailable === false || projectRecord.storeAvailable === false || projectRecord.appStoreUnavailable === true)) {
    fail("APP_STORE_UNAVAILABLE");
  }
  if (isRecord(commitRaw) && "version" in commitRaw && !textValue(commitRaw.version)) {
    fail("VERSION_NOT_RECORDED");
  }
  const projectId = extractProjectId(projectRaw);
  const commitId = extractCommitId(commitRaw);
  if (!projectId || !commitId) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  const expectedCommitTop = textValue(input.expectedCommit);
  if (expectedCommitTop && normalized(expectedCommitTop) !== normalized(commitId)) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  const expectedProjectTop = textValue(input.expectedProject);
  if (expectedProjectTop && normalized(expectedProjectTop) !== normalized(projectId)) {
    fail("PROJECT_COMMIT_MISMATCH");
  }
  if (projectRecord) {
    const expectedCommit = pickText(projectRecord, ["expectedCommit", "commitSha", "headCommit", "latestCommit", "currentCommit", "sha"]) || extractCommitId(projectRecord.commit);
    if (expectedCommit && normalized(expectedCommit) !== normalized(commitId)) {
      fail("PROJECT_COMMIT_MISMATCH");
    }
  }
  if (isRecord(commitRaw)) {
    const expectedProject = pickText(commitRaw, ["projectId", "project_id", "projectName"]) || extractProjectId(commitRaw.project);
    if (expectedProject && normalized(expectedProject) !== normalized(projectId)) {
      fail("PROJECT_COMMIT_MISMATCH");
    }
  }
  return {
    "verified-project-commit": {
      project: projectId,
      commit: commitId,
      verified: true
    }
  };
}
