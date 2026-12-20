function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return value;
    }
  }
  return value;
}
function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/-/g, '').replace(/_/g, '').replace(/ /g, '');
}
function pick(source: unknown, names: string[]): unknown {
  if (!isRecord(source)) {
    return undefined;
  }
  const byNormalized: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    const normalized = normalizeKey(key);
    if (!(normalized in byNormalized)) {
      byNormalized[normalized] = source[key];
    }
  }
  for (const name of names) {
    const normalized = normalizeKey(name);
    if (normalized in byNormalized) {
      return byNormalized[normalized];
    }
  }
  return undefined;
}
function asId(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (isRecord(value)) {
    return asId(pick(value, ['id', 'hostId', 'subscriptionId', 'tenantId', 'accountId', 'name', 'key', 'value']));
  }
  return undefined;
}
function ownerIdOf(value: unknown): string | undefined {
  if (isRecord(value)) {
    return asId(pick(value, ['ownerId', 'owner', 'authorizedOwnerId', 'expectedOwnerId', 'accountOwnerId', 'accountOwner', 'accountId']));
  }
  return asId(value);
}
function revisionOf(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number') {
    return asId(value);
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const direct = asId(pick(value, ['priorRevision', 'acknowledgedRevision', 'acknowledgementRevision', 'acknowledgmentRevision', 'expectedPriorRevision', 'revision', 'prior']));
  if (direct !== undefined) {
    return direct;
  }
  return revisionOf(pick(value, ['acknowledgement', 'acknowledgment', 'ack']));
}
export async function executeValidateAuthorizedContext(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('INVALID_HOST', 'authorized-context must be provided');
  }
  const contextInput = pick(input, ['authorized-context', 'authorizedContext']);
  const priorInput = pick(input, ['prior-revision-or-acknowledgement', 'priorRevisionOrAcknowledgement']);
  if (contextInput === undefined || contextInput === null || (typeof contextInput === 'string' && contextInput.trim().length === 0)) {
    fail('INVALID_HOST', 'authorized-context must be provided');
  }
  if (priorInput === undefined || priorInput === null || (typeof priorInput === 'string' && priorInput.trim().length === 0)) {
    fail('PRIOR_REVISION_MISMATCH', 'prior-revision-or-acknowledgement must be provided');
  }
  const parsedContext = parseMaybeJson(contextInput);
  const parsedPrior = parseMaybeJson(priorInput);
  const context: Record<string, unknown> = isRecord(parsedContext) ? parsedContext : { value: parsedContext };
  const hostRaw = pick(context, ['host', 'hostIdentity', 'hostContext', 'server', 'instance']);
  const hostObject = isRecord(hostRaw) ? hostRaw : undefined;
  const hostId = asId(hostRaw) ?? asId(pick(context, ['hostId', 'serverId', 'instanceId', 'hostName', 'hostname']));
  const subscriptionRaw = pick(context, ['subscription', 'subscriptionIdentity', 'tenant', 'account', 'subscriber']);
  const subscriptionObject = isRecord(subscriptionRaw) ? subscriptionRaw : undefined;
  const subscriptionId = asId(subscriptionRaw) ?? asId(pick(context, ['subscriptionId', 'tenantId', 'accountId', 'subscriberId', 'subId']));
  if (hostId === undefined) {
    fail('INVALID_HOST', 'host identity must be provided separately from subscription identity');
  }
  const hostText: string = hostId;
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(hostText)) {
    fail('INVALID_HOST', 'host identity is not a valid host identifier');
  }
  const hostStatus = asId(pick(hostObject, ['status', 'state']))?.toLowerCase();
  const hostValidFlag = pick(hostObject, ['valid', 'isValid', 'hostValid']) ?? pick(context, ['hostValid', 'isHostValid']);
  if (hostValidFlag === false || (hostStatus !== undefined && ['invalid', 'revoked', 'disabled', 'unknown', 'inactive', 'suspended'].includes(hostStatus))) {
    fail('INVALID_HOST', 'host identity is not valid');
  }
  if (subscriptionId !== undefined && subscriptionId === hostText) {
    fail('INVALID_HOST', 'host identity and subscription identity must be separate');
  }
  if (subscriptionId === undefined) {
    fail('WRONG_OWNER', 'subscription identity must be provided to validate owner');
  }
  const expectedOwner = asId(pick(context, ['expectedOwnerId', 'expectedOwner', 'authorizedOwnerId', 'authorizedOwner']));
  const hostOwner = ownerIdOf(hostObject) ?? asId(pick(context, ['hostOwnerId', 'hostOwner']));
  const subscriptionOwner = ownerIdOf(subscriptionObject) ?? asId(pick(context, ['subscriptionOwnerId', 'subscriptionOwner', 'accountOwnerId', 'accountOwner']));
  const contextOwner = asId(pick(context, ['ownerId', 'owner']));
  const ownerValidFlag = pick(context, ['ownerValid', 'isOwnerValid']) ?? pick(hostObject, ['ownerValid']) ?? pick(subscriptionObject, ['ownerValid']);
  if (ownerValidFlag === false) {
    fail('WRONG_OWNER', 'owner does not match the authorized owner');
  }
  const presentOwners = [expectedOwner, hostOwner, subscriptionOwner, contextOwner].filter((owner): owner is string => owner !== undefined);
  if (presentOwners.length === 0) {
    fail('WRONG_OWNER', 'authorized owner must be provided');
  }
  const resolvedOwner = presentOwners[0] as string;
  for (const owner of presentOwners) {
    if (owner !== resolvedOwner) {
      fail('WRONG_OWNER', 'host owner and subscription owner must match the authorized owner');
    }
  }
  const priorFlag = isRecord(parsedPrior) ? pick(parsedPrior, ['acknowledged', 'acknowledges', 'accepted']) : parsedPrior;
  if (priorFlag === false) {
    fail('PRIOR_REVISION_MISMATCH', 'prior revision has not been acknowledged');
  }
  const expectedPriorCandidates = [
    asId(pick(context, ['expectedPriorRevision'])),
    asId(pick(context, ['priorRevision'])),
    asId(pick(context, ['baseRevision'])),
    asId(pick(context, ['parentRevision'])),
    asId(pick(context, ['previousRevision'])),
    asId(pick(context, ['acknowledgedRevision'])),
    asId(pick(context, ['acknowledgementRevision'])),
    asId(pick(context, ['acknowledgmentRevision'])),
  ];
  const expectedPriorRevision = expectedPriorCandidates.find((candidate) => candidate !== undefined);
  const suppliedRevision = revisionOf(parsedPrior);
  if (suppliedRevision === undefined && priorFlag !== true) {
    fail('PRIOR_REVISION_MISMATCH', 'prior revision or acknowledgement must identify a revision');
  }
  if (suppliedRevision !== undefined && expectedPriorRevision !== undefined && suppliedRevision !== expectedPriorRevision) {
    fail('PRIOR_REVISION_MISMATCH', 'supplied prior revision does not match the authorized context');
  }
  const currentRevision = asId(pick(context, ['currentRevision', 'revision']));
  const resolvedPriorRevision = suppliedRevision ?? expectedPriorRevision ?? currentRevision;
  return {
    'validated-context': {
      hostId: hostText,
      subscriptionId,
      ownerId: resolvedOwner,
      host: { id: hostText, ownerId: hostOwner ?? resolvedOwner },
      subscription: { id: subscriptionId, ownerId: subscriptionOwner ?? resolvedOwner },
      priorRevision: resolvedPriorRevision ?? null,
      acknowledgedRevision: resolvedPriorRevision ?? null,
    },
  };
}
