function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function pick(rec: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== null) return rec[k];
  }
  return undefined;
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const rec = asRecord(value);
  if (rec) {
    const wrapped = pick(rec, ['devices', 'linkedDevices', 'items', 'data', 'records', 'values', 'requests', 'codes', 'pairingCodes']);
    if (Array.isArray(wrapped)) return wrapped;
    return [value];
  }
  return [value];
}

function trimmedString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  return '';
}

const KNOWN_GATE_STATES: ReadonlySet<string> = new Set([
  'pending', 'requested', 'awaiting', 'awaiting-approval', 'awaiting_confirmation', 'awaiting-confirmation',
  'approved', 'denied', 'rejected', 'granted', 'revoked', 'expired', 'consumed', 'used', 'unused',
  'open', 'closed', 'locked', 'unlocked', 'active', 'inactive', 'enabled', 'disabled',
  'allowed', 'blocked', 'authorized', 'authorised', 'unauthorized', 'unauthorised',
  'confirmed', 'unconfirmed', 'verified', 'unverified', 'completed', 'complete',
  'cancelled', 'canceled', 'failed', 'new', 'in-progress', 'in_progress', 'submitted',
  'granted-access', 'access-granted', 'access-denied', 'pass', 'passed', 'fail',
]);

const INVALID_CONFIRMATION_VALUES: ReadonlySet<string> = new Set([
  'invalid', 'failed', 'failure', 'rejected', 'expired', 'mismatched', 'bad',
]);

function normalizeGateState(raw: unknown): string {
  const v = trimmedString(raw).toLowerCase();
  if (!v) return '';
  if (!KNOWN_GATE_STATES.has(v)) {
    throw makeError('UNKNOWN_GATE_STATE', 'Unknown gate state: ' + v);
  }
  return v;
}

export async function executeFormatLinkedDevices(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const linkedRaw = input['linked-devices'] !== undefined ? input['linked-devices'] : input['linkedDevices'];
  const pairingRaw = input['pairing-codes'] !== undefined ? input['pairing-codes'] : input['pairingCodes'];
  const requestsRaw = input['device-access-requests'] !== undefined ? input['device-access-requests'] : input['deviceAccessRequests'];

  if (linkedRaw === undefined || linkedRaw === null) {
    throw makeError('INVALID_DEVICE_CODE', 'Missing required input: linked-devices');
  }
  if (pairingRaw === undefined || pairingRaw === null) {
    throw makeError('INVALID_PAIRING_CONFIRMATION', 'Missing required input: pairing-codes');
  }
  if (requestsRaw === undefined || requestsRaw === null) {
    throw makeError('UNKNOWN_GATE_STATE', 'Missing required input: device-access-requests');
  }

  const linkedList = asArray(linkedRaw);
  const pairingList = asArray(pairingRaw);
  const requestList = asArray(requestsRaw);

  // Validate and index pairing codes by device id.
  interface PairingInfo { code: string; confirmed: boolean | null; status: string; raw: Record<string, unknown> | null }
  const pairingByDevice = new Map<string, PairingInfo[]>();
  const orphanPairings: PairingInfo[] = [];
  for (const entry of pairingList) {
    let info: PairingInfo;
    const rec = asRecord(entry);
    if (rec) {
      const codeVal = trimmedString(pick(rec, ['code', 'pairingCode', 'pairing_code', 'confirmationCode', 'confirmation', 'pairingConfirmationCode']));
      if (!codeVal) {
        throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing code entry is missing its code');
      }
      const confirmationRaw = pick(rec, ['confirmation', 'pairingConfirmation', 'confirmationStatus', 'status', 'state']);
      const confirmationStr = trimmedString(confirmationRaw).toLowerCase();
      if (confirmationStr && INVALID_CONFIRMATION_VALUES.has(confirmationStr)) {
        throw makeError('INVALID_PAIRING_CONFIRMATION', 'Invalid pairing confirmation: ' + confirmationStr);
      }
      const confirmedRaw = pick(rec, ['confirmed', 'isConfirmed', 'verified']);
      let confirmed: boolean | null = null;
      if (typeof confirmedRaw === 'boolean') confirmed = confirmedRaw;
      else if (typeof confirmedRaw === 'string') {
        const c = confirmedRaw.trim().toLowerCase();
        if (c === 'true' || c === 'confirmed' || c === 'verified' || c === 'yes') confirmed = true;
        else if (c === 'false' || c === 'unconfirmed' || c === 'unverified' || c === 'no') confirmed = false;
        else if (INVALID_CONFIRMATION_VALUES.has(c)) throw makeError('INVALID_PAIRING_CONFIRMATION', 'Invalid pairing confirmation: ' + c);
      }
      // A boolean false is a legitimate not-yet-confirmed state, not an invalid entry,
      // unless an explicit invalid marker was present (handled above).
      info = { code: codeVal, confirmed, status: confirmationStr, raw: rec };
      const devId = trimmedString(pick(rec, ['deviceId', 'device_id', 'deviceCode', 'device_code', 'device']));
      if (devId) {
        const bucket = pairingByDevice.get(devId) || [];
        bucket.push(info);
        pairingByDevice.set(devId, bucket);
        continue;
      }
    } else if (typeof entry === 'string') {
      if (!entry.trim()) throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing code entry is empty');
      info = { code: entry.trim(), confirmed: null, status: '', raw: null };
    } else {
      throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing code entry has an unsupported shape');
    }
    orphanPairings.push(info);
  }

  // Validate access requests and index by device id.
  interface RequestInfo { id: string; deviceId: string; gateState: string; reason: string; requestedAt: string; raw: Record<string, unknown> | null }
  const requestsByDevice = new Map<string, RequestInfo[]>();
  for (const entry of requestList) {
    const rec = asRecord(entry);
    if (!rec) {
      // A bare string request is treated as a gate state itself.
      const gs = normalizeGateState(entry);
      if (!gs) throw makeError('UNKNOWN_GATE_STATE', 'Device access request is missing its gate state');
      continue;
    }
    const gateRaw = pick(rec, ['gateState', 'gate_state', 'gateStatus', 'gate_status', 'state', 'status', 'decision']);
    const gateState = normalizeGateState(gateRaw);
    if (!gateState && gateRaw !== undefined && gateRaw !== null && trimmedString(gateRaw)) {
      throw makeError('UNKNOWN_GATE_STATE', 'Unknown gate state: ' + trimmedString(gateRaw));
    }
    const info: RequestInfo = {
      id: trimmedString(pick(rec, ['id', 'requestId', 'request_id'])) || trimmedString(pick(rec, ['deviceId', 'device_id'])),
      deviceId: trimmedString(pick(rec, ['deviceId', 'device_id', 'deviceCode', 'device_code', 'device'])),
      gateState: gateState || 'pending',
      reason: trimmedString(pick(rec, ['reason', 'purpose', 'note'])),
      requestedAt: trimmedString(pick(rec, ['requestedAt', 'requested_at', 'createdAt', 'timestamp'])),
      raw: rec,
    };
    if (info.deviceId) {
      const bucket = requestsByDevice.get(info.deviceId) || [];
      bucket.push(info);
      requestsByDevice.set(info.deviceId, bucket);
    }
  }

  // Format devices.
  const formatted: Record<string, unknown>[] = [];
  for (const entry of linkedList) {
    let deviceId = '';
    let deviceCode = '';
    let name = '';
    let status = '';
    let platform = '';
    const rec = asRecord(entry);
    if (rec) {
      deviceId = trimmedString(pick(rec, ['deviceId', 'device_id', 'id']));
      deviceCode = trimmedString(pick(rec, ['deviceCode', 'device_code', 'code']));
      name = trimmedString(pick(rec, ['name', 'label', 'displayName', 'title']));
      status = trimmedString(pick(rec, ['status', 'state', 'gateState'])).toLowerCase();
      platform = trimmedString(pick(rec, ['platform', 'os', 'type']));
      if (!deviceId) deviceId = deviceCode;
      if (!deviceCode) deviceCode = deviceId;
    } else if (typeof entry === 'string') {
      deviceId = entry.trim();
      deviceCode = deviceId;
    }
    if (!deviceId || !deviceCode || /\s/.test(deviceCode)) {
      throw makeError('INVALID_DEVICE_CODE', 'Linked device is missing a valid device code');
    }
    // Device codes used as identifiers must be sane tokens.
    if (!/^[A-Za-z0-9][A-Za-z0-9._:\-]*$/.test(deviceCode)) {
      throw makeError('INVALID_DEVICE_CODE', 'Linked device code has an invalid format: ' + deviceCode);
    }
    if (!name) name = deviceId;

    const pairings = pairingByDevice.get(deviceId) || pairingByDevice.get(deviceCode) || [];
    const reqs = requestsByDevice.get(deviceId) || requestsByDevice.get(deviceCode) || [];
    const confirmed = pairings.some((p) => p.confirmed === true);
    const latestGateState = reqs.length ? reqs[reqs.length - 1].gateState : '';

    formatted.push({
      id: deviceId,
      deviceId,
      deviceCode,
      code: deviceCode,
      name,
      label: name,
      platform: platform || undefined,
      status: status || (pairings.length ? 'paired' : 'linked'),
      paired: pairings.length > 0,
      pairingCode: pairings.length ? pairings[pairings.length - 1].code : undefined,
      pairingConfirmed: pairings.length ? confirmed : false,
      pairingCodes: pairings.map((p) => p.code),
      accessRequests: reqs.map((r) => ({
        id: r.id || undefined,
        gateState: r.gateState,
        reason: r.reason || undefined,
        requestedAt: r.requestedAt || undefined,
      })),
      accessRequestCount: reqs.length,
      latestGateState: latestGateState || undefined,
    });
  }

  return { 'formatted-devices': formatted };
}
