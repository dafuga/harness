const DECLARED_ERRORS: readonly string[] = ['PRODUCTION_APPROVAL_REQUIRED', 'NEW_VERSION_DOES_NOT_START', 'PROJECT_NOT_FOUND', 'REVISION_CONFLICT'];

type CanonicalEnvironment = {
  environment: string;
  address?: string;
  version?: string;
  health?: string;
  approvalRequired?: boolean;
  approved?: boolean;
};

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function findActionError(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return DECLARED_ERRORS.includes(value) ? value : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findActionError(item);
      if (found) {
        return found;
      }
    }
    return undefined;
  }
  if (isRecord(value)) {
    const keys = ['code', 'errorCode', 'error', 'name'];
    for (const key of keys) {
      const found = findActionError(value[key]);
      if (found) {
        return found;
      }
    }
    return findActionError(value['$actions']);
  }
  return undefined;
}

function flagValue(entry: Record<string, unknown>, key: string): boolean {
  return entry[key] === true;
}

export async function executeCheckEachEnvironment(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('PROJECT_NOT_FOUND', 'address-version-and-health input is required');
  }
  const actionError = findActionError(input['$actions']);
  if (actionError) {
    fail(actionError, 'Upstream action failed with ' + actionError);
  }
  const payloadCandidate = input['address-version-and-health'] ?? input['addressVersionAndHealth'] ?? (input['environments'] !== undefined || input['byEnvironment'] !== undefined ? input : undefined);
  if (!isRecord(payloadCandidate)) {
    fail('PROJECT_NOT_FOUND', 'address-version-and-health input is required');
  }
  const payload: Record<string, unknown> = payloadCandidate;
  const payloadActionError = findActionError(payload['$actions']);
  if (payloadActionError) {
    fail(payloadActionError, 'Upstream action failed with ' + payloadActionError);
  }
  const revision = nonEmptyString(payload['revision']) ?? (typeof payload['revision'] === 'number' ? String(payload['revision']) : undefined);
  const expectedRevision = nonEmptyString(payload['expectedRevision']) ?? (typeof payload['expectedRevision'] === 'number' ? String(payload['expectedRevision']) : undefined);
  if (revision !== undefined && expectedRevision !== undefined && revision !== expectedRevision) {
    fail('REVISION_CONFLICT', 'Revision ' + revision + ' does not match expected revision ' + expectedRevision);
  }
  const byName = new Map<string, CanonicalEnvironment>();
  const mergeEntry = (fallbackName: string | undefined, entry: Record<string, unknown>): void => {
    const environmentName = nonEmptyString(entry['environment']) ?? fallbackName;
    if (!environmentName) {
      fail('PROJECT_NOT_FOUND', 'Environment entry is missing its environment name');
    }
    const candidate: CanonicalEnvironment = {
      environment: environmentName,
      address: nonEmptyString(entry['address']),
      version: nonEmptyString(entry['version']),
      health: nonEmptyString(entry['health']),
      approvalRequired: flagValue(entry, 'approvalRequired') || flagValue(entry, 'productionApprovalRequired') || flagValue(entry, 'requiresProductionApproval') || undefined,
      approved: flagValue(entry, 'approved') || flagValue(entry, 'productionApproved') || undefined,
    };
    if (candidate.health === 'pending-approval' || candidate.health === 'awaiting-approval') {
      candidate.approvalRequired = true;
    }
    const existing = byName.get(environmentName);
    if (!existing) {
      byName.set(environmentName, candidate);
      return;
    }
    const fields = ['address', 'version', 'health'] as const;
    for (const field of fields) {
      const incoming = candidate[field];
      const current = existing[field];
      if (incoming !== undefined && current !== undefined && incoming !== current) {
        fail('REVISION_CONFLICT', 'Conflicting ' + field + ' values for environment ' + environmentName);
      }
      if (current === undefined && incoming !== undefined) {
        existing[field] = incoming;
      }
    }
    if (candidate.approvalRequired === true) {
      existing.approvalRequired = true;
    }
    if (candidate.approved === true) {
      existing.approved = true;
    }
  };
  const environmentsValue = payload['environments'];
  if (environmentsValue !== undefined) {
    if (!Array.isArray(environmentsValue)) {
      fail('PROJECT_NOT_FOUND', 'address-version-and-health.environments must be an array');
    }
    for (const entry of environmentsValue) {
      if (!isRecord(entry)) {
        fail('PROJECT_NOT_FOUND', 'Each environment entry must be an object');
      }
      mergeEntry(undefined, entry);
    }
  }
  const byEnvironmentValue = payload['byEnvironment'];
  if (byEnvironmentValue !== undefined) {
    if (!isRecord(byEnvironmentValue)) {
      fail('PROJECT_NOT_FOUND', 'address-version-and-health.byEnvironment must be an object');
    }
    for (const name of Object.keys(byEnvironmentValue)) {
      const entry = byEnvironmentValue[name];
      if (!isRecord(entry)) {
        fail('PROJECT_NOT_FOUND', 'Each byEnvironment entry must be an object');
      }
      mergeEntry(name, entry);
    }
  }
  if (byName.size === 0) {
    fail('PROJECT_NOT_FOUND', 'No environments were supplied for health checks');
  }
  const entries = Array.from(byName.values());
  for (const entry of entries) {
    if (!entry.address) {
      fail('PROJECT_NOT_FOUND', 'Environment ' + entry.environment + ' is missing its address');
    }
  }
  const production = byName.get('production');
  const payloadApprovalRequired = flagValue(payload, 'productionApprovalRequired') || flagValue(payload, 'approvalRequired') || flagValue(payload, 'requiresProductionApproval');
  const payloadApproved = flagValue(payload, 'productionApproved') || flagValue(payload, 'approved') || (isRecord(payload['productionApproval']) && flagValue(payload['productionApproval'], 'approved'));
  if (production && (payloadApprovalRequired || production.approvalRequired === true) && !(payloadApproved || production.approved === true)) {
    fail('PRODUCTION_APPROVAL_REQUIRED', 'Production environment health check requires approval');
  }
  for (const entry of entries) {
    if (!entry.version) {
      fail('NEW_VERSION_DOES_NOT_START', 'Environment ' + entry.environment + ' has no version to start');
    }
    if (!entry.health || entry.health !== 'healthy') {
      fail('NEW_VERSION_DOES_NOT_START', 'Environment ' + entry.environment + ' is not healthy: ' + (entry.health ?? 'unknown'));
    }
  }
  const checks = entries.map((entry) => ({ environment: entry.environment, address: entry.address as string, version: entry.version as string, health: entry.health as string, healthy: true, status: 'healthy' }));
  const byEnvironment: Record<string, unknown> = {};
  for (const check of checks) {
    byEnvironment[check.environment] = check;
  }
  const healthyCount = checks.filter((check) => check.healthy).length;
  return {
    'environment-health-checks': {
      checks,
      environments: checks,
      byEnvironment,
      checkedCount: checks.length,
      healthyCount,
      allHealthy: healthyCount === checks.length,
      status: 'healthy',
    },
  };
}
