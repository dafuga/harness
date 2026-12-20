export async function executeValidateAccess(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const declared: string[] = ['REVOKED_KEY', 'UNAUTHORIZED', 'REVISION_CONFLICT', 'COMPUTER_STOPPED', 'COMPUTER_DRAINING'];
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    error.name = code;
    throw error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const textFrom = (value: unknown): string | undefined => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (isRecord(value)) return textFrom(value['id'] ?? value['name'] ?? value['keyId'] ?? value['projectId'] ?? value['hostId'] ?? value['computerId']);
    return undefined;
  };
  const pickText = (sources: Array<Record<string, unknown>>, keys: string[]): string | undefined => {
    for (const source of sources) {
      for (const key of keys) {
        const found = textFrom(source[key]);
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };
  const pickRaw = (sources: Array<Record<string, unknown>>, keys: string[]): unknown => {
    for (const source of sources) {
      for (const key of keys) {
        const found = source[key];
        if (found !== undefined && found !== null && found !== '') return found;
      }
    }
    return undefined;
  };
  const asRecord = (value: unknown): Record<string, unknown> => {
    if (isRecord(value)) return value;
    if (typeof value === 'string') {
      try {
        const parsed: unknown = JSON.parse(value);
        if (isRecord(parsed)) return parsed;
      } catch {
        return { keyId: value, signedBy: value, status: value, mode: value };
      }
      return { keyId: value, signedBy: value, status: value, mode: value };
    }
    return {};
  };
  const listFrom = (sources: Array<Record<string, unknown>>, keys: string[]): unknown[] => {
    const out: unknown[] = [];
    for (const source of sources) {
      for (const key of keys) {
        const found = source[key];
        if (Array.isArray(found)) out.push(...found);
        else if (typeof found === 'string' || typeof found === 'number') out.push(found);
        else if (isRecord(found)) out.push(found);
      }
    }
    return out;
  };
  const norm = (value: string): string => value.trim().toLowerCase();
  const normCode = (value: string): string => value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!isRecord(input)) fail('UNAUTHORIZED', 'missing signed-computer-report');
  const reportRaw: unknown = input['signed-computer-report'] ?? input['signedComputerReport'] ?? input['signed_computer_report'];
  const modeRaw: unknown = input['computer-mode'] ?? input['computerMode'] ?? input['computer_mode'] ?? input['mode'];
  if (reportRaw === undefined || reportRaw === null || reportRaw === '') fail('UNAUTHORIZED', 'missing signed-computer-report');
  if (modeRaw === undefined || modeRaw === null || modeRaw === '') fail('UNAUTHORIZED', 'missing computer-mode');
  const report = asRecord(reportRaw);
  const mode = asRecord(modeRaw);
  const scopeCandidates: unknown[] = [mode['scope'], report['scope'], input['scope'], mode['context'], report['context'], input['context'], mode['target'], report['target'], input['target']];
  let scopeRecord: Record<string, unknown> = {};
  for (const candidate of scopeCandidates) {
    if (isRecord(candidate)) { scopeRecord = candidate; break; }
  }
  const actionsRaw: unknown = input['$actions'];
  if (Array.isArray(actionsRaw)) {
    for (const entry of actionsRaw) {
      if (!isRecord(entry)) continue;
      const rawCode = pickText([entry], ['code', 'errorCode', 'error_code']) ?? '';
      const upper = normCode(rawCode);
      const fatalFlag = entry['fatal'] === true || entry['error'] === true || entry['failed'] === true || entry['throw'] === true;
      for (const code of declared) {
        if (upper === code) fail(code, 'action failed with ' + code);
        if (fatalFlag && upper.includes(code)) fail(code, 'action failed with ' + code);
      }
      const typeText = textFrom(entry['type']);
      if (fatalFlag && typeText !== undefined && typeText.toLowerCase().includes('error')) fail('UNAUTHORIZED', 'action failed');
    }
  }
  const signingKey = pickText([report, mode, input], ['keyId', 'key_id', 'signerKeyId', 'signerKey', 'signingKeyId', 'signingKey', 'signedBy', 'signedByKey', 'signer', 'publicKey', 'key', 'signing_key']);
  const revokedFlagHit = [report['revoked'], report['keyRevoked'], report['isRevoked'], mode['revoked'], input['revoked']].includes(true);
  if (revokedFlagHit) fail('REVOKED_KEY', 'signing key is revoked');
  const revokedEntries = listFrom([input, mode, report], ['revoked_keys', 'revokedKeys', 'revokedKeyIds', 'blacklistedKeys', 'deniedKeys', 'revoked_key_ids']);
  const revokedSet = new Set<string>();
  for (const entry of revokedEntries) {
    const text = isRecord(entry) ? pickText([entry], ['keyId', 'id', 'key', 'signerKey', 'publicKey', 'signingKey']) : textFrom(entry);
    if (text !== undefined) revokedSet.add(norm(text));
  }
  for (const source of [input, mode, report]) {
    const mapValue = source['revoked_keys'] ?? source['revokedKeys'];
    if (isRecord(mapValue)) {
      for (const mapKey of Object.keys(mapValue)) {
        if (mapValue[mapKey] === true) revokedSet.add(norm(mapKey));
      }
    }
  }
  if (signingKey !== undefined && revokedSet.has(norm(signingKey))) fail('REVOKED_KEY', 'signing key is revoked');
  const projectId = pickText([mode, scopeRecord, report, input], ['projectId', 'project_id', 'scopedProjectId', 'scopedProject', 'project', 'projectName']);
  const hostId = pickText([mode, scopeRecord, report, input], ['hostId', 'host_id', 'scopedHostId', 'scopedHost', 'host', 'hostName', 'hostname', 'computerHostId']);
  const computerId = pickText([mode, scopeRecord, report, input], ['computerId', 'computer_id', 'scopedComputerId', 'scopedComputer', 'computer']);
  const authFlag = pickRaw([mode, report, input], ['authorized', 'isAuthorized', 'accessGranted', 'hasAccess']);
  if (authFlag === false) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  if (pickRaw([mode, report, input], ['accessDenied', 'denied']) === true) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  if (report['signed'] === false || mode['signed'] === false) fail('UNAUTHORIZED', 'report is not signed');
  const projectLower = projectId !== undefined ? norm(projectId) : undefined;
  const effectiveHosts: string[] = [];
  if (hostId !== undefined) effectiveHosts.push(norm(hostId));
  if (computerId !== undefined && !effectiveHosts.includes(norm(computerId))) effectiveHosts.push(norm(computerId));
  const entryMatches = (entry: unknown): boolean | undefined => {
    if (typeof entry === 'string' || typeof entry === 'number') {
      const text = textFrom(entry);
      if (text === undefined) return undefined;
      if (text.trim() === '*') return true;
      const parts = text.split(/[:|,\s;]+/).map((part) => norm(part)).filter((part) => part.length > 0);
      const hasProject = projectLower !== undefined && parts.includes(projectLower);
      const hasHost = effectiveHosts.some((host) => parts.includes(host));
      if (!hasProject && !hasHost && parts.length < 2) return undefined;
      if (parts.length === 1) return hasProject || hasHost;
      return (projectLower === undefined || hasProject) && (effectiveHosts.length === 0 || hasHost);
    }
    if (isRecord(entry)) {
      if (typeof entry['scope'] === 'string') return entryMatches(entry['scope']);
      if (typeof entry['access'] === 'string') return entryMatches(entry['access']);
      let entryProject = pickText([entry], ['projectId', 'project_id', 'project', 'scopedProject', 'scopedProjectId']);
      let entryHost = pickText([entry], ['hostId', 'host_id', 'host', 'scopedHost', 'scopedHostId']);
      const entryComputer = pickText([entry], ['computerId', 'computer_id', 'computer', 'scopedComputer']);
      const scopedValue = entry['scope'];
      if (isRecord(scopedValue)) {
        if (entryProject === undefined) entryProject = pickText([scopedValue], ['projectId', 'project_id', 'project', 'scopedProject']);
        if (entryHost === undefined) entryHost = pickText([scopedValue], ['hostId', 'host_id', 'host', 'scopedHost']);
      }
      const projectTexts = listFrom([entry], ['projectIds', 'allowedProjects', 'authorizedProjects']).map((item) => isRecord(item) ? pickText([item], ['projectId', 'id', 'project', 'name']) : textFrom(item)).filter((item): item is string => item !== undefined).map((item) => norm(item));
      const hostTexts = listFrom([entry], ['hostIds', 'allowedHosts', 'authorizedHosts', 'computerIds']).map((item) => isRecord(item) ? pickText([item], ['hostId', 'computerId', 'id', 'host', 'computer', 'name']) : textFrom(item)).filter((item): item is string => item !== undefined).map((item) => norm(item));
      const hasProjectInfo = entryProject !== undefined || projectTexts.length > 0;
      const hasHostInfo = entryHost !== undefined || entryComputer !== undefined || hostTexts.length > 0;
      if (!hasProjectInfo && !hasHostInfo) return undefined;
      const projectOk = !hasProjectInfo || entryProject === '*' || projectTexts.includes('*') || (projectLower !== undefined && entryProject !== undefined && norm(entryProject) === projectLower) || (projectLower !== undefined && projectTexts.includes(projectLower));
      const hostOk = !hasHostInfo || entryHost === '*' || entryComputer === '*' || hostTexts.includes('*') || (entryHost !== undefined && effectiveHosts.includes(norm(entryHost))) || (entryComputer !== undefined && effectiveHosts.includes(norm(entryComputer))) || effectiveHosts.some((host) => hostTexts.includes(host));
      return projectOk && hostOk;
    }
    return undefined;
  };
  const accessEntries = listFrom([input, mode, report, scopeRecord], ['authorizedAccess', 'authorized_access', 'allowedAccess', 'accessGrants', 'grants']);
  let sawScopeEntry = false;
  let accessMatched = false;
  for (const entry of accessEntries) {
    const result = entryMatches(entry);
    if (result !== undefined) {
      sawScopeEntry = true;
      if (result) accessMatched = true;
    }
  }
  if (sawScopeEntry && !accessMatched) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  const allowedProjectIds = listFrom([input, mode, report, scopeRecord], ['allowedProjects', 'authorizedProjects', 'allowedProjectIds', 'authorizedProjectIds']).map((item) => isRecord(item) ? pickText([item], ['projectId', 'id', 'project', 'name']) : textFrom(item)).filter((item): item is string => item !== undefined).map((item) => norm(item));
  if (allowedProjectIds.length > 0 && (projectLower === undefined || (!allowedProjectIds.includes(projectLower) && !allowedProjectIds.includes('*')))) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  const allowedHostIds = listFrom([input, mode, report, scopeRecord], ['allowedHosts', 'authorizedHosts', 'allowedHostIds', 'authorizedHostIds']).map((item) => isRecord(item) ? pickText([item], ['hostId', 'id', 'host', 'name']) : textFrom(item)).filter((item): item is string => item !== undefined).map((item) => norm(item));
  if (allowedHostIds.length > 0 && (effectiveHosts.length === 0 || (!effectiveHosts.some((host) => allowedHostIds.includes(host)) && !allowedHostIds.includes('*')))) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  const authorizedKeyIds = listFrom([input, mode, report], ['authorizedKeys', 'authorized_keys', 'allowedKeys', 'allowedKeyIds', 'authorizedKeyIds']).map((item) => isRecord(item) ? pickText([item], ['keyId', 'id', 'key', 'name']) : textFrom(item)).filter((item): item is string => item !== undefined).map((item) => norm(item));
  if (authorizedKeyIds.length > 0 && signingKey !== undefined && !authorizedKeyIds.includes(norm(signingKey)) && !authorizedKeyIds.includes('*')) fail('UNAUTHORIZED', 'no authorized access to scoped project and host');
  const statusTexts: string[] = [];
  for (const source of [report, mode, input, scopeRecord]) {
    for (const key of ['status', 'state', 'computerStatus', 'hostStatus', 'availability']) {
      const text = textFrom(source[key]);
      if (text !== undefined) statusTexts.push(text);
    }
  }
  const modeField = pickText([mode, report], ['mode']);
  if (modeField !== undefined) statusTexts.push(modeField);
  if (typeof modeRaw === 'string') statusTexts.push(modeRaw);
  const normalizedStatuses = statusTexts.map((text) => text.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const stoppedFlag = [report, mode, input].some((source) => source['stopped'] === true || source['isStopped'] === true || source['computerStopped'] === true || source['isOffline'] === true || source['offline'] === true);
  const drainingFlag = [report, mode, input].some((source) => source['draining'] === true || source['isDraining'] === true || source['computerDraining'] === true || source['inDrainMode'] === true || source['drainMode'] === true);
  const hasStopped = stoppedFlag || normalizedStatuses.some((text) => text === 'stopped' || text === 'shutdown' || text === 'offline' || text === 'powered_off' || text === 'halted' || text.includes('stopped'));
  const hasDraining = drainingFlag || normalizedStatuses.some((text) => text.includes('draining'));
  if (hasStopped) fail('COMPUTER_STOPPED', 'scoped computer is stopped');
  if (hasDraining) fail('COMPUTER_DRAINING', 'scoped computer is draining');
  const writeKeys = ['writeRevision', 'write_revision', 'write-revision', 'requestedRevision', 'requested_revision', 'expectedRevision', 'expected_revision', 'targetRevision', 'desiredRevision', 'newRevision', 'proposedRevision', 'revisionToWrite', 'baseRevision'];
  const currentKeys = ['currentRevision', 'current_revision', 'current-revision', 'latestRevision', 'headRevision', 'storedRevision', 'existingRevision', 'serverRevision', 'currentRev'];
  let writeRevision = pickText([mode, input, report], writeKeys);
  let currentRevision = pickText([report, mode, input], currentKeys);
  if (writeRevision === undefined) writeRevision = pickText([mode, input], ['revision', 'rev']);
  if (currentRevision === undefined) currentRevision = pickText([report, input], ['revision', 'rev']);
  if (writeRevision !== undefined && currentRevision !== undefined) {
    const writeNumber = Number(writeRevision);
    const currentNumber = Number(currentRevision);
    const same = Number.isFinite(writeNumber) && Number.isFinite(currentNumber) ? writeNumber === currentNumber : norm(writeRevision) === norm(currentRevision);
    if (!same) fail('REVISION_CONFLICT', 'write revision does not match current revision');
  }
  const validatedRequest: Record<string, unknown> = {
    'signed-computer-report': reportRaw,
    'computer-mode': modeRaw,
    projectId: projectId ?? null,
    hostId: hostId ?? null,
    computerId: computerId ?? null,
    keyId: signingKey ?? null,
    revision: writeRevision ?? currentRevision ?? null,
    writeRevision: writeRevision ?? null,
    currentRevision: currentRevision ?? null,
    status: normalizedStatuses[0] ?? 'running',
  };
  return {
    'validated-request': validatedRequest,
    'accepted-or-refused': 'accepted',
  };
}
