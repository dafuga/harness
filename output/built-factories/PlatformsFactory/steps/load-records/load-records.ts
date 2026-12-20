function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export async function executeLoadRecords(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root: Record<string, unknown> = isRecord(input) ? input : {};
  const verifiedProject = root["verifiedProject"];
  if (!isRecord(verifiedProject)) {
    fail("PROJECT_MISMATCH", "verifiedProject is missing or invalid.");
  }
  const projectId = nonEmptyString(verifiedProject["id"]);
  if (projectId === undefined) {
    fail("PROJECT_MISMATCH", "verifiedProject id is missing.");
  }
  const expectedProjectId = nonEmptyString(verifiedProject["expectedProjectId"]);
  if (expectedProjectId !== undefined && expectedProjectId !== projectId) {
    fail("PROJECT_MISMATCH", "verifiedProject does not match the current project.");
  }
  const commit = nonEmptyString(verifiedProject["commit"]);
  const expectedCommit = nonEmptyString(verifiedProject["expectedCommit"]);
  if (expectedCommit !== undefined && expectedCommit !== commit) {
    fail("PROJECT_MISMATCH", "verifiedProject commit does not match the current commit.");
  }
  if (verifiedProject["platformSetUp"] !== true) {
    fail("PLATFORM_NOT_SET_UP", "No platform is set up for the project.");
  }
  const platform = nonEmptyString(verifiedProject["platform"]);
  if (platform === undefined) {
    fail("PLATFORM_NOT_SET_UP", "No platform is set up for the project.");
  }
  const version = nonEmptyString(verifiedProject["version"]);
  if (version === undefined) {
    fail("VERSION_NOT_RECORDED", "A required version is not recorded.");
  }
  if (commit === undefined) {
    fail("VERSION_NOT_RECORDED", "A required commit version is not recorded.");
  }
  const placementValue = nonEmptyString(verifiedProject["partPlacement"]) ?? nonEmptyString(verifiedProject["placement"]);
  const placement = placementValue !== undefined ? placementValue.toLowerCase() : "";
  const knownPlacements = new Set<string>(["platformsfactory", "partsserverfactory"]);
  if (!knownPlacements.has(placement)) {
    fail("PART_PLACEMENT_UNKNOWN", "A part placement is unknown.");
  }
  const platforms = [
    {
      id: platform,
      name: platform,
      projectId: projectId,
      commit: commit,
      version: version,
      placement: platform,
    },
  ];
  const parts = [
    {
      id: placement,
      name: placement,
      placement: placement,
      projectId: projectId,
      commit: commit,
      version: version,
    },
  ];
  const versions = [
    {
      id: projectId,
      projectId: projectId,
      commit: commit,
      version: version,
      platformVersion: version,
      partPlacement: placement,
    },
  ];
  return { platforms, parts, versions };
}
