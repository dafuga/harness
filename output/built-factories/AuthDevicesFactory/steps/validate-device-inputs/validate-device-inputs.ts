function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function extractDeviceCode(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const candidates = [obj['code'], obj['deviceCode'], obj['device-code'], obj['value']];
    for (const candidate of candidates) {
      if (typeof candidate === 'string') return candidate;
    }
  }
  return null;
}

function isValidDeviceCode(raw: string): { valid: boolean; normalizedLength: number } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw) return { valid: false, normalizedLength: 0 };
  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(trimmed)) return { valid: false, normalizedLength: 0 };
  const normalized = trimmed.replace(/-/g, '');
  const valid = /^[A-Za-z0-9]{6,12}$/.test(normalized);
  return { valid, normalizedLength: normalized.length };
}

function isPairingConfirmed(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return ['confirm', 'confirmed', 'yes', 'y', 'true', 'accept', 'accepted', 'approve', 'approved'].includes(normalized);
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (obj['confirmed'] === true || obj['confirm'] === true || obj['accepted'] === true || obj['approved'] === true) return true;
    const status = obj['status'] ?? obj['confirmation'] ?? obj['state'];
    if (typeof status === 'string') {
      const normalized = status.trim().toLowerCase();
      return ['confirm', 'confirmed', 'accepted', 'approved', 'yes', 'true'].includes(normalized);
    }
  }
  return false;
}

function extractGateState(input: Record<string, unknown>): unknown {
  const direct = input['gate-state'] ?? input['gateState'] ?? input['gate_state'];
  if (direct !== undefined) return direct;
  const pairing = input['pairing-confirmation'];
  if (pairing !== null && typeof pairing === 'object' && !Array.isArray(pairing)) {
    const obj = pairing as Record<string, unknown>;
    return obj['gate-state'] ?? obj['gateState'] ?? obj['gate_state'] ?? obj['gate'];
  }
  const device = input['device-code-entry'];
  if (device !== null && typeof device === 'object' && !Array.isArray(device)) {
    const obj = device as Record<string, unknown>;
    return obj['gate-state'] ?? obj['gateState'] ?? obj['gate_state'] ?? obj['gate'];
  }
  return undefined;
}

export async function executeValidateDeviceInputs(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw makeError('INVALID_DEVICE_CODE', 'Device code entry is required.');
  }
  const deviceRaw = extractDeviceCode(input['device-code-entry']);
  if (deviceRaw === null) {
    throw makeError('INVALID_DEVICE_CODE', 'Device code entry is required.');
  }
  const deviceCheck = isValidDeviceCode(deviceRaw);
  if (!deviceCheck.valid) {
    throw makeError('INVALID_DEVICE_CODE', 'Device code entry is invalid.');
  }
  if (!('pairing-confirmation' in input) || input['pairing-confirmation'] === undefined || input['pairing-confirmation'] === null) {
    throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing confirmation is required.');
  }
  if (!isPairingConfirmed(input['pairing-confirmation'])) {
    throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing confirmation is invalid.');
  }
  const gateState = extractGateState(input);
  if (gateState !== undefined && gateState !== null) {
    const knownGateStates = ['ready', 'open', 'allowed', 'valid', 'validated', 'confirmed', 'pending', 'awaiting-confirmation', 'awaiting_confirmation', 'device-code-entered', 'code-entered'];
    if (typeof gateState !== 'string' || !knownGateStates.includes(gateState.trim().toLowerCase())) {
      throw makeError('UNKNOWN_GATE_STATE', 'Gate state is not recognized.');
    }
  }
  return {
    'validation-result': {
      valid: true,
      status: 'validated',
      deviceCodeLength: deviceCheck.normalizedLength,
      pairingConfirmed: true,
    },
  };
}
