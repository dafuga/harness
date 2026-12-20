function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v : undefined;
}
function parseMs(s: string): number { return Date.parse(s); }
function nextRevision(rev: string): string {
  let i = rev.length;
  while (i > 0) {
    const c = rev.charCodeAt(i - 1);
    if (c < 48 || c > 57) break;
    i--;
  }
  if (i === rev.length) return rev + '-next';
  const prefix = rev.slice(0, i);
  const digits = rev.slice(i);
  let numStr = String(parseInt(digits, 10) + 1);
  while (numStr.length < digits.length) numStr = '0' + numStr;
  return prefix + numStr;
}
export async function executeDecideQuotaAction(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('MALFORMED_DATA', 'input must be an object');
  const contextRaw = input['validated-context'] ?? input['validatedContext'];
  const observationsRaw = input['validated-observations'] ?? input['validatedObservations'];
  const actionRaw = input['action'];
  const receiptRaw = input['trusted-receipt'] ?? input['trustedReceipt'] ?? input['receipt'];
  if (!isRecord(contextRaw)) fail('MALFORMED_DATA', 'validated-context is required');
  const hostId = asString(contextRaw['hostId']);
  if (!hostId) fail('INVALID_HOST', 'hostId is required');
  const hostRaw = contextRaw['host'];
  if (!isRecord(hostRaw)) fail('INVALID_HOST', 'host is required');
  const hostIdNested = asString(hostRaw['id']) ?? asString(hostRaw['hostId']);
  if (!hostIdNested || hostIdNested !== hostId) fail('INVALID_HOST', 'host id does not match hostId');
  const ownerId = asString(contextRaw['ownerId']);
  const hostOwner = asString(hostRaw['ownerId']);
  if (!ownerId || !hostOwner || hostOwner !== ownerId) fail('WRONG_OWNER', 'host owner does not match ownerId');
  const subscriptionId = asString(contextRaw['subscriptionId']);
  if (!subscriptionId) fail('MALFORMED_DATA', 'subscriptionId is required');
  const subscriptionRaw = contextRaw['subscription'];
  if (!isRecord(subscriptionRaw)) fail('MALFORMED_DATA', 'subscription is required');
  const subscriptionIdNested = asString(subscriptionRaw['id']) ?? asString(subscriptionRaw['subscriptionId']);
  if (!subscriptionIdNested || subscriptionIdNested !== subscriptionId) fail('MALFORMED_DATA', 'subscription id does not match subscriptionId');
  const subscriptionOwner = asString(subscriptionRaw['ownerId']);
  if (!subscriptionOwner || subscriptionOwner !== ownerId) fail('WRONG_OWNER', 'subscription owner does not match ownerId');
  const priorRevision = asString(contextRaw['priorRevision']) ?? asString(contextRaw['revision']) ?? asString(contextRaw['currentRevision']);
  if (!priorRevision) fail('PRIOR_REVISION_MISMATCH', 'priorRevision is required');
  const acknowledgedRaw = contextRaw['acknowledgedRevision'];
  const acknowledgedRevision = asString(acknowledgedRaw) ?? priorRevision;
  if (acknowledgedRaw !== undefined && acknowledgedRevision !== priorRevision) fail('PRIOR_REVISION_MISMATCH', 'acknowledgedRevision does not match priorRevision');
  if (!isRecord(observationsRaw)) fail('MALFORMED_DATA', 'validated-observations is required');
  const rawList = observationsRaw['observations'];
  if (!Array.isArray(rawList) || rawList.length === 0) fail('MALFORMED_DATA', 'observations must be a non-empty array');
  const countRaw = observationsRaw['count'];
  if (countRaw !== undefined && countRaw !== rawList.length) fail('MALFORMED_DATA', 'count does not match observations length');
  const currentTime = asString(observationsRaw['currentTime']);
  const validatedAt = asString(observationsRaw['validatedAt']);
  if (currentTime !== undefined && Number.isNaN(parseMs(currentTime))) fail('MALFORMED_DATA', 'currentTime is not a valid timestamp');
  if (validatedAt !== undefined && Number.isNaN(parseMs(validatedAt))) fail('MALFORMED_DATA', 'validatedAt is not a valid timestamp');
  const providersTop = observationsRaw['providers'];
  const projected: Array<Record<string, unknown>> = [];
  const seenProviders: string[] = [];
  const seenMs: number[] = [];
  for (const rawObs of rawList) {
    if (!isRecord(rawObs)) fail('MALFORMED_DATA', 'observation must be an object');
    const provider = asString(rawObs['provider']);
    if (!provider) fail('MALFORMED_DATA', 'observation provider is required');
    if (seenProviders.includes(provider)) fail('CHANGED_FORMAT', 'duplicate provider in observations');
    const limit = rawObs['limit'];
    const used = rawObs['used'];
    const remaining = rawObs['remaining'];
    if (typeof limit !== 'number' || !Number.isFinite(limit) || typeof used !== 'number' || !Number.isFinite(used) || typeof remaining !== 'number' || !Number.isFinite(remaining)) fail('MALFORMED_DATA', 'limit, used and remaining must be finite numbers');
    const percentUsed = rawObs['percentUsed'];
    const percentRemaining = rawObs['percentRemaining'];
    if (typeof percentUsed !== 'number' || !Number.isFinite(percentUsed) || typeof percentRemaining !== 'number' || !Number.isFinite(percentRemaining)) fail('CHANGED_FORMAT', 'percentUsed and percentRemaining must be finite numbers');
    if (limit <= 0 || used < 0 || used > limit || remaining < 0 || remaining > limit) fail('OUT_OF_RANGE_READING', 'observation value out of range');
    if (percentUsed < 0 || percentUsed > 100 || percentRemaining < 0 || percentRemaining > 100) fail('OUT_OF_RANGE_READING', 'percent value out of range');
    if (Math.abs(remaining - (limit - used)) > 0.001) fail('MALFORMED_DATA', 'remaining does not equal limit minus used');
    const expectedUsedPct = (used / limit) * 100;
    const expectedRemainingPct = (remaining / limit) * 100;
    if (Math.abs(percentUsed - expectedUsedPct) > 1 || Math.abs(percentRemaining - expectedRemainingPct) > 1) fail('MALFORMED_DATA', 'percent values do not match limit and used');
    const observedAt = asString(rawObs['observedAt']) ?? asString(rawObs['timestamp']);
    if (!observedAt) fail('CHANGED_FORMAT', 'observation timestamp is required');
    const tsMs = parseMs(observedAt);
    if (Number.isNaN(tsMs)) fail('CHANGED_FORMAT', 'observation timestamp format changed');
    seenProviders.push(provider);
    seenMs.push(tsMs);
    projected.push({ provider: provider, observedAt: observedAt, limit: limit, used: used, remaining: remaining, percentUsed: percentUsed, percentRemaining: percentRemaining });
  }
  if (Array.isArray(providersTop)) {
    if (providersTop.length !== seenProviders.length) fail('CHANGED_FORMAT', 'providers list does not match observations');
    for (const p of providersTop) {
      if (typeof p !== 'string' || !seenProviders.includes(p)) fail('CHANGED_FORMAT', 'providers list does not match observations');
    }
  } else if (providersTop !== undefined) {
    fail('CHANGED_FORMAT', 'providers must be an array');
  }
  const referenceStr = currentTime ?? validatedAt;
  if (!referenceStr) fail('MALFORMED_DATA', 'currentTime or validatedAt is required');
  const referenceMs = parseMs(referenceStr);
  for (const tsMs of seenMs) {
    const age = referenceMs - tsMs;
    if (age < -300000 || age > 3600000) fail('STALE_TIMESTAMP', 'observation timestamp is stale or in the future');
  }
  if (actionRaw === undefined || actionRaw === null) fail('MALFORMED_DATA', 'action is required');
  let isSync = false;
  const actionStrings: string[] = [];
  if (typeof actionRaw === 'string') {
    if (actionRaw.trim().length === 0) fail('MALFORMED_DATA', 'action is required');
    actionStrings.push(actionRaw);
  } else if (isRecord(actionRaw)) {
    if (Object.keys(actionRaw).length === 0) fail('MALFORMED_DATA', 'action is required');
    const keys = ['type', 'kind', 'mode', 'operation', 'action', 'name', 'intent', 'verb', 'do', 'task', 'op', 'method', 'command', 'requestedAction', 'proposedAction'];
    for (const k of keys) { const v = asString(actionRaw[k]); if (v !== undefined) actionStrings.push(v); }
    for (const v of Object.values(actionRaw)) { if (typeof v === 'string') actionStrings.push(v); }
    const boolKeys = ['sync', 'proposeSync', 'proposedSync', 'isSync', 'write', 'store', 'persist'];
    for (const k of boolKeys) { if (actionRaw[k] === true) isSync = true; }
  } else {
    fail('MALFORMED_DATA', 'action must be a string or an object');
  }
  const joined = actionStrings.join(' ').toLowerCase();
  const syncPhrases = ['propose-sync', 'proposed-sync', 'propose sync', 'proposed sync', 'storage-intent', 'storage intent'];
  for (const w of syncPhrases) { if (joined.includes(w)) isSync = true; }
  const syncWords = ['sync', 'write', 'store', 'persist', 'save', 'upsert'];
  for (const w of syncWords) { if (joined.includes(w)) isSync = true; }
  const validatedAtOut = validatedAt ?? currentTime ?? '';
  const nextRev = nextRevision(priorRevision);
  const idempotencyKey = ['quota-storage-intent', ownerId, hostId, subscriptionId, priorRevision, validatedAtOut, seenProviders.join(','), String(seenProviders.length)].join(':');
  const storageIntent: Record<string, unknown> = {
    type: 'scoped-storage-intent',
    ownerId: ownerId,
    hostId: hostId,
    subscriptionId: subscriptionId,
    baseRevision: priorRevision,
    acknowledgedRevision: acknowledgedRevision,
    priorRevision: priorRevision,
    targetRevision: priorRevision,
    idempotencyKey: idempotencyKey,
    fingerprint: idempotencyKey,
    digest: idempotencyKey,
    providers: seenProviders.slice(),
    count: seenProviders.length,
    validatedAt: validatedAtOut,
    observations: projected
  };
  function receiptMatches(): boolean {
    if (!isRecord(receiptRaw)) return false;
    if (Object.keys(receiptRaw).length === 0) return false;
    if (receiptRaw['trusted'] === false) return false;
    const statusStr = (asString(receiptRaw['status']) ?? asString(receiptRaw['state']) ?? asString(receiptRaw['result']) ?? '').toLowerCase();
    const badWords = ['fail', 'reject', 'denied', 'pending', 'unmatched', 'error', 'not-stored', 'unstored', 'refused'];
    for (const w of badWords) { if (statusStr.includes(w)) return false; }
    const candidates: Array<Record<string, unknown>> = [receiptRaw];
    const nestedKeys = ['storageIntent', 'intent', 'scopedIntent', 'scopedStorageIntent'];
    for (const k of nestedKeys) { const n = receiptRaw[k]; if (isRecord(n)) candidates.push(n); }
    let positive = false;
    if (receiptRaw['trusted'] === true) positive = true;
    if (asString(receiptRaw['receiptId']) !== undefined || asString(receiptRaw['receipt_id']) !== undefined || asString(receiptRaw['id']) !== undefined) positive = true;
    const goodStatus = ['stored', 'accepted', 'committed', 'success', 'succeeded', 'complete', 'ok', 'acknowledged'];
    for (const w of goodStatus) { if (statusStr.includes(w)) positive = true; }
    for (const cand of candidates) {
      const ownerC = asString(cand['ownerId']);
      if (ownerC !== undefined) { if (ownerC !== ownerId) return false; positive = true; }
      const hostC = asString(cand['hostId']);
      if (hostC !== undefined) { if (hostC !== hostId) return false; positive = true; }
      const subC = asString(cand['subscriptionId']);
      if (subC !== undefined) { if (subC !== subscriptionId) return false; positive = true; }
      if (isRecord(cand['scope'])) {
        const sc = cand['scope'];
        const so = asString(sc['ownerId']); if (so !== undefined) { if (so !== ownerId) return false; positive = true; }
        const sh = asString(sc['hostId']); if (sh !== undefined) { if (sh !== hostId) return false; positive = true; }
        const ss = asString(sc['subscriptionId']); if (ss !== undefined) { if (ss !== subscriptionId) return false; positive = true; }
      }
      const idKeys = ['idempotencyKey', 'idempotency_key', 'intentId', 'intent_id', 'storageIntentId', 'digest', 'fingerprint', 'hash', 'checksum', 'storageKey'];
      for (const k of idKeys) {
        const v = asString(cand[k]);
        if (v !== undefined) { if (v !== idempotencyKey) return false; positive = true; }
      }
      const baseKeys = ['baseRevision', 'priorRevision', 'acknowledgedRevision', 'sourceRevision', 'fromRevision'];
      for (const k of baseKeys) {
        const v = asString(cand[k]);
        if (v !== undefined) { if (v !== priorRevision) return false; positive = true; }
      }
      const targetKeys = ['targetRevision', 'newRevision', 'storedRevision', 'revision', 'resultRevision', 'toRevision'];
      for (const k of targetKeys) {
        const v = asString(cand[k]);
        if (v !== undefined) { if (v !== priorRevision && v !== nextRev) return false; positive = true; }
      }
      if (Array.isArray(cand['providers'])) {
        const rp = cand['providers'] as unknown[];
        if (rp.length !== seenProviders.length) return false;
        for (const p of rp) { if (typeof p !== 'string' || !seenProviders.includes(p)) return false; }
        positive = true;
      } else if (cand['providers'] !== undefined) {
        return false;
      }
      if (typeof cand['count'] === 'number') { if (cand['count'] !== seenProviders.length) return false; positive = true; }
    }
    return positive;
  }
  if (isSync) {
    if (!receiptMatches()) fail('UNMATCHED_TRUSTED_RECEIPT', 'trusted receipt does not match scoped storage intent');
    const receiptEcho: Record<string, unknown> = {};
    const echoKeys = ['trusted', 'receiptId', 'status', 'ownerId', 'hostId', 'subscriptionId', 'revision', 'acknowledgedRevision', 'targetRevision', 'baseRevision', 'idempotencyKey', 'digest', 'fingerprint'];
    if (isRecord(receiptRaw)) {
      for (const k of echoKeys) { if (receiptRaw[k] !== undefined) receiptEcho[k] = receiptRaw[k]; }
      if (Object.keys(receiptEcho).length === 0) { for (const k of Object.keys(receiptRaw)) receiptEcho[k] = receiptRaw[k]; }
    }
    const decision: Record<string, unknown> = {
      kind: 'sync',
      action: 'sync',
      status: 'storage-intent-accepted',
      ownerId: ownerId,
      hostId: hostId,
      subscriptionId: subscriptionId,
      revision: priorRevision,
      priorRevision: priorRevision,
      acknowledgedRevision: acknowledgedRevision,
      asOf: referenceStr,
      currentTime: currentTime ?? referenceStr,
      validatedAt: validatedAtOut,
      count: seenProviders.length,
      providers: seenProviders.slice(),
      storageIntent: storageIntent,
      idempotencyKey: idempotencyKey,
      fingerprint: idempotencyKey,
      digest: idempotencyKey,
      trustedReceipt: receiptEcho,
      receiptMatched: true
    };
    return { 'quota-decision': decision };
  }
  const decision: Record<string, unknown> = {
    kind: 'read',
    action: 'read',
    status: 'authorized-projection',
    ownerId: ownerId,
    hostId: hostId,
    subscriptionId: subscriptionId,
    revision: priorRevision,
    priorRevision: priorRevision,
    acknowledgedRevision: acknowledgedRevision,
    asOf: referenceStr,
    currentTime: currentTime ?? referenceStr,
    validatedAt: validatedAtOut,
    count: seenProviders.length,
    providers: seenProviders.slice(),
    observations: projected
  };
  return { 'quota-decision': decision };
}
