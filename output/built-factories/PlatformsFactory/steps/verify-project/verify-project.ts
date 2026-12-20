type ErrorCode = 'PROJECT_MISMATCH' | 'PLATFORM_NOT_SET_UP' | 'VERSION_NOT_RECORDED' | 'PART_PLACEMENT_UNKNOWN';

function fail(code: ErrorCode, message: string): never {
  const error = new Error(message) as Error & { code: ErrorCode };
  error.code = code;
  throw error;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = nonEmptyString(record[key]);
    if (value !== null) {
      return value;
    }
  }
  return null;
}

export async function executeVerifyProject(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root = asRecord(input);
  if (root === null) {
    fail('PROJECT_MISMATCH', 'Project is missing.');
  }
  const rawProject = root['project'];
  const projectString = nonEmptyString(rawProject);
  if (projectString !== null) {
    fail('PLATFORM_NOT_SET_UP', 'Project platform is not set up for this project.');
  }
  const project = asRecord(rawProject);
  if (project === null) {
    fail('PROJECT_MISMATCH', 'Project is missing or malformed.');
  }
  const identity = firstString(project, ['id', 'projectId', 'project_id', 'identity', 'slug', 'name']);
  if (identity === null) {
    fail('PROJECT_MISMATCH', 'Project identity is missing and cannot be verified.');
  }
  const expectedIdentity = firstString(project, ['expectedProjectId', 'expectedId', 'expectedIdentity', 'expectedProjectIdentity']);
  if (expectedIdentity !== null && expectedIdentity !== identity) {
    fail('PROJECT_MISMATCH', 'Project identity does not match the expected project.');
  }
  const projectName = firstString(project, ['name', 'projectName']);
  const expectedName = firstString(project, ['expectedName', 'expectedProjectName']);
  if (projectName !== null && expectedName !== null && projectName !== expectedName) {
    fail('PROJECT_MISMATCH', 'Project name does not match the expected project.');
  }
  if (project['identityMismatch'] === true || project['projectMismatch'] === true) {
    fail('PROJECT_MISMATCH', 'Project identity does not match the expected project.');
  }
  if (project['platformSetUp'] === false || project['platformSetup'] === false || project['platformConfigured'] === false || project['isPlatformSetUp'] === false) {
    fail('PLATFORM_NOT_SET_UP', 'Platform is not set up for this project.');
  }
  const platformRaw = project['platform'] ?? project['platformId'] ?? project['platformName'];
  const platformRecord = asRecord(platformRaw);
  if (platformRecord !== null && (platformRecord['setUp'] === false || platformRecord['setup'] === false || platformRecord['configured'] === false)) {
    fail('PLATFORM_NOT_SET_UP', 'Platform is not set up for this project.');
  }
  const platform = typeof platformRaw === 'string' ? nonEmptyString(platformRaw) : platformRecord !== null ? firstString(platformRecord, ['id', 'name', 'platformId', 'type']) : null;
  if (platform === null) {
    fail('PLATFORM_NOT_SET_UP', 'Platform is not set up for this project.');
  }
  const normalizedPlatform = platform.toLowerCase();
  if (normalizedPlatform === 'not-set-up' || normalizedPlatform === 'not set up' || normalizedPlatform === 'unconfigured' || normalizedPlatform === 'not-configured' || normalizedPlatform === 'none' || normalizedPlatform === 'unknown') {
    fail('PLATFORM_NOT_SET_UP', 'Platform is not set up for this project.');
  }
  if (project['versionRecorded'] === false || project['commitRecorded'] === false) {
    fail('VERSION_NOT_RECORDED', 'Project version or commit has not been recorded.');
  }
  const commit = firstString(project, ['commit', 'commitSha', 'commitSHA', 'sha', 'gitCommit', 'revision']);
  const version = firstString(project, ['version', 'appVersion', 'releaseVersion']);
  if (commit === null && version === null) {
    fail('VERSION_NOT_RECORDED', 'Project version or commit has not been recorded.');
  }
  const expectedCommit = firstString(project, ['expectedCommit', 'expectedCommitSha', 'expectedSHA', 'expectedSha', 'expectedRevision']);
  const expectedVersion = firstString(project, ['expectedVersion']);
  if (expectedCommit !== null && commit !== null && expectedCommit !== commit) {
    fail('PROJECT_MISMATCH', 'Project commit does not match the expected commit.');
  }
  if (expectedCommit !== null && commit === null && version !== null && expectedCommit !== version) {
    fail('PROJECT_MISMATCH', 'Project commit does not match the expected commit.');
  }
  if (expectedVersion !== null && version !== null && expectedVersion !== version) {
    fail('PROJECT_MISMATCH', 'Project version does not match the expected version.');
  }
  if (project['commitMismatch'] === true) {
    fail('PROJECT_MISMATCH', 'Project commit does not match the expected commit.');
  }
  if (project['partPlacementKnown'] === false || project['placementKnown'] === false) {
    fail('PART_PLACEMENT_UNKNOWN', 'Part placement is unknown for this project.');
  }
  const placementRaw = project['partPlacement'] ?? project['placement'] ?? project['platformPlacement'];
  if (placementRaw !== undefined) {
    if (placementRaw === null || placementRaw === false) {
      fail('PART_PLACEMENT_UNKNOWN', 'Part placement is unknown for this project.');
    }
    const placementRecord = asRecord(placementRaw);
    const placement = typeof placementRaw === 'string' ? nonEmptyString(placementRaw) : placementRecord !== null ? firstString(placementRecord, ['id', 'name', 'type', 'placement']) : null;
    if (placement === null) {
      fail('PART_PLACEMENT_UNKNOWN', 'Part placement is unknown for this project.');
    }
    const normalizedPlacement = placement.toLowerCase();
    if (normalizedPlacement === 'unknown' || normalizedPlacement === 'not-placed' || normalizedPlacement === 'unplaced' || normalizedPlacement === 'none') {
      fail('PART_PLACEMENT_UNKNOWN', 'Part placement is unknown for this project.');
    }
  }
  const verifiedProject: Record<string, unknown> = { ...project, id: identity, platform: platform };
  if (commit !== null) {
    verifiedProject['commit'] = commit;
  }
  if (version !== null) {
    verifiedProject['version'] = version;
  }
  return { verifiedProject };
}
