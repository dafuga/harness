export async function executeReadOrAppendSealedData(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = 'MISSING_CHANGE_IN_CHAIN';
    throw error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = (value: unknown): string | undefined => typeof value === 'string' && value.length > 0 ? value : undefined;
  const orderOf = (value: unknown): number | undefined => {
    if (!isRecord(value)) return undefined;
    const raw = value.order ?? value.seq ?? value.sequence ?? value.position ?? value.sinceOrder;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return raw;
    if (typeof raw === 'string' && raw.trim() !== '' && Number.isInteger(Number(raw)) && Number(raw) >= 0) return Number(raw);
    return undefined;
  };
  if (!isRecord(input)) fail('validatedRequest is missing');
  const validatedRaw = isRecord(input.validatedRequest) ? input.validatedRequest : (text(input.method) !== undefined || text(input.accountId) !== undefined ? input : undefined);
  if (validatedRaw === undefined || (input.validatedRequest !== undefined && !isRecord(input.validatedRequest))) fail('validatedRequest is missing');
  const validated = validatedRaw;
  const method = text(validated.method)?.toUpperCase();
  if (method !== 'GET' && method !== 'POST' && method !== 'PUT') fail('validatedRequest.method must be GET, POST or PUT');
  const accountId = text(validated.accountId);
  const actor = text(validated.actor);
  const syncPath = text(validated.syncPath) ?? '/sync/v1/changes';
  const correlationId = text(validated.correlationId);
  const sinceRaw = validated.sinceOrder;
  const sinceOrder = sinceRaw === undefined ? 0 : orderOf({ order: sinceRaw }) ?? fail('validatedRequest.sinceOrder must be a non-negative integer');
  const arrayAt = (...keys: string[]): unknown[] => {
    for (const key of keys) {
      const fromValidated = validated[key];
      if (Array.isArray(fromValidated)) return fromValidated;
      const fromInput = input[key];
      if (Array.isArray(fromInput)) return fromInput;
    }
    return [];
  };
  const providedObjects = arrayAt('sealedObjects', 'sealed_objects', 'objects');
  const providedOps = arrayAt('sealedOps', 'sealed_ops', 'ops');
  const base = { ...(accountId !== undefined ? { accountId } : {}), ...(actor !== undefined ? { actor } : {}), syncPath, ...(correlationId !== undefined ? { correlationId } : {}) };
  if (method === 'GET') {
    const sealedObjects = providedObjects.slice();
    const sealedOps = providedOps.filter((op) => { const opOrder = orderOf(op); return opOrder === undefined || opOrder > sinceOrder; });
    let nextSinceOrder = sinceOrder;
    for (const op of sealedOps) { const opOrder = orderOf(op); if (opOrder !== undefined && opOrder > nextSinceOrder) nextSinceOrder = opOrder; }
    return {
      sealedResult: { ...base, status: 'ok', operation: 'read', method, sinceOrder, sealedObjects, sealedOps, sealed_objects: sealedObjects, sealed_ops: sealedOps, nextSinceOrder },
      typedIntent: { ...base, type: 'read', kind: 'ReadSealedData', intent: 'readSealedData', operation: 'read', method, sinceOrder }
    };
  }
  const changeRaw = validated.sealedChange;
  if (!isRecord(changeRaw)) fail('sealedChange is missing from the chain');
  const sealedChange = changeRaw;
  const changeId = text(sealedChange.changeId) ?? text(sealedChange.id);
  const hash = text(sealedChange.hash) ?? text(sealedChange.sealedHash) ?? text(sealedChange.changeHash);
  if (changeId === undefined || hash === undefined) fail('sealedChange.changeId and sealedChange.hash are missing');
  const predecessorRaw = sealedChange.predecessor ?? sealedChange.previousHash ?? sealedChange.prevHash ?? sealedChange.parentHash ?? sealedChange.predecessorHash;
  const expectedRaw = validated.expectedPredecessor ?? validated.expectedPreviousHash ?? validated.expectedPrevHash ?? validated.expectedParentHash ?? validated.chainHeadHash ?? validated.headHash ?? validated.lastHash;
  const predecessor: string | null | undefined = predecessorRaw === null ? null : text(predecessorRaw);
  const expected: string | null | undefined = expectedRaw === null ? null : expectedRaw === undefined ? undefined : text(expectedRaw);
  if (expectedRaw !== undefined && expectedRaw !== null && text(expectedRaw) === undefined) fail('expectedPredecessor must be a string');
  if (predecessorRaw === undefined && expectedRaw === undefined) fail('sealedChange predecessor is missing from the chain');
  if (predecessorRaw !== undefined && predecessorRaw !== null && text(predecessorRaw) === undefined) fail('sealedChange predecessor must be a string');
  if (expected !== undefined && predecessor !== expected) fail('sealedChange predecessor does not match the chain head');
  if (providedOps.length > 0 && predecessor !== null) {
    const sorted = providedOps.map((op, index) => ({ op, index, order: orderOf(op) ?? index })).sort((a, b) => a.order - b.order || a.index - b.index);
    const head = sorted[sorted.length - 1]?.op;
    if (isRecord(head)) { const headHash = text(head.hash) ?? text(head.sealedHash) ?? text(head.changeHash); if (headHash !== undefined && headHash !== predecessor) fail('sealedChange predecessor is not the current chain head'); }
  }
  const normalizedChange: Record<string, unknown> = { ...sealedChange, changeId, hash, predecessor };
  const explicitOrderRaw = validated.nextOrder ?? validated.assignedOrder ?? validated.expectedOrder ?? validated.appendOrder ?? validated.order;
  const explicitOrder = explicitOrderRaw === undefined ? undefined : orderOf({ order: explicitOrderRaw });
  if (explicitOrderRaw !== undefined && explicitOrder === undefined) fail('append order must be a non-negative integer');
  let maxProvided = sinceOrder;
  for (const op of providedOps) { const opOrder = orderOf(op); if (opOrder !== undefined && opOrder > maxProvided) maxProvided = opOrder; }
  const nextOrder = explicitOrder ?? maxProvided + 1;
  const sealedOp: Record<string, unknown> = { ...(accountId !== undefined ? { accountId } : {}), order: nextOrder, seq: nextOrder, changeId, hash, predecessor, ...(correlationId !== undefined ? { correlationId } : {}) };
  const sealedObjects = [...providedObjects, normalizedChange];
  const sealedOps = [...providedOps, sealedOp];
  return {
    sealedResult: { ...base, status: 'appended', operation: 'append', method, sinceOrder, order: nextOrder, nextOrder, sealedObject: normalizedChange, sealedOp, sealedObjects, sealedOps, sealed_objects: sealedObjects, sealed_ops: sealedOps },
    typedIntent: { ...base, type: 'append', kind: 'AppendSealedData', intent: 'appendSealedData', operation: 'append', method, sealedChange: normalizedChange, order: nextOrder, nextOrder, predecessor, ...(expected !== undefined ? { expectedPredecessor: expected } : {}) }
  };
}