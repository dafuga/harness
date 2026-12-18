function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
export async function executePrepareRequests(input: Record<string, unknown>, deps: { auth: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const gateStateRaw = input['gate-state'];
  const formattedDevicesRaw = input['formatted-devices'];
  const validationResultRaw = input['validation-result'];
  if (gateStateRaw === undefined || gateStateRaw === null || str(gateStateRaw) === '') {
    throw makeError('UNKNOWN_GATE_STATE', 'Missing gate-state');
  }
  const gateState = str(gateStateRaw);
  if (gateState !== 'signed-in' && gateState !== 'ready') {
    throw makeError('UNKNOWN_GATE_STATE', 'Unknown gate state: ' + gateState);
  }
  if (!Array.isArray(formattedDevicesRaw) || formattedDevicesRaw.length === 0) {
    throw makeError('INVALID_DEVICE_CODE', 'formatted-devices must be a non-empty array');
  }
  const validation = asRecord(validationResultRaw);
  if (!validation) {
    throw makeError('INVALID_DEVICE_CODE', 'Missing or invalid validation-result');
  }
  if (validation['valid'] === false) {
    throw makeError('INVALID_DEVICE_CODE', 'Validation result is not valid');
  }
  const declaredLength = validation['deviceCodeLength'];
  if (typeof declaredLength === 'number' && declaredLength <= 0) {
    throw makeError('INVALID_DEVICE_CODE', 'Invalid deviceCodeLength');
  }
  if (validation['pairingConfirmed'] === false) {
    throw makeError('INVALID_PAIRING_CONFIRMATION', 'Pairing is not confirmed');
  }
  const signInRequests: Record<string, unknown>[] = [];
  const pairDeviceRequests: Record<string, unknown>[] = [];
  const revokeDeviceRequests: Record<string, unknown>[] = [];
  const devices: Record<string, unknown>[] = [];
  for (const entry of formattedDevicesRaw as unknown[]) {
    const device = asRecord(entry);
    if (!device) {
      throw makeError('INVALID_DEVICE_CODE', 'Each formatted device must be an object');
    }
    const deviceId = str(device['deviceId']) || str(device['id']);
    const deviceCode = str(device['deviceCode']) || str(device['code']);
    if (deviceCode === '') {
      throw makeError('INVALID_DEVICE_CODE', 'Device is missing a valid device code');
    }
    const resolvedDeviceId = deviceId || deviceCode;
    const name = str(device['name']) || str(device['label']);
    const platform = str(device['platform']);
    const status = str(device['status']) || (device['paired'] === true ? 'paired' : 'unpaired');
    const paired = device['paired'] === true || status === 'paired';
    const pairingConfirmed = device['pairingConfirmed'];
    if (paired && pairingConfirmed === false) {
      throw makeError('INVALID_PAIRING_CONFIRMATION', 'Paired device lacks pairing confirmation');
    }
    const summary: Record<string, unknown> = {
      id: resolvedDeviceId,
      deviceId: resolvedDeviceId,
      deviceCode: deviceCode,
      code: deviceCode,
      status: status,
      paired: paired,
      pairingConfirmed: pairingConfirmed === true,
    };
    if (name) summary['name'] = name;
    if (name) summary['label'] = name;
    if (platform) summary['platform'] = platform;
    devices.push(summary);
    signInRequests.push({
      type: 'sign-in',
      action: 'sign-in',
      deviceId: resolvedDeviceId,
      deviceCode: deviceCode,
      gateState: 'signed-in',
      ...(name ? { name: name } : {}),
      ...(platform ? { platform: platform } : {}),
    });
    if (!paired || pairingConfirmed !== true) {
      const pairingCode = str(device['pairingCode']);
      const pairingCodes = Array.isArray(device['pairingCodes']) ? device['pairingCodes'] : undefined;
      pairDeviceRequests.push({
        type: 'pair-device',
        action: 'pair-device',
        deviceId: resolvedDeviceId,
        deviceCode: deviceCode,
        ...(pairingCode ? { pairingCode: pairingCode } : {}),
        ...(pairingCodes ? { pairingCodes: pairingCodes } : {}),
        ...(name ? { name: name } : {}),
      });
    }
    if (paired) {
      revokeDeviceRequests.push({
        type: 'revoke-device',
        action: 'revoke-device',
        deviceId: resolvedDeviceId,
        deviceCode: deviceCode,
        ...(name ? { name: name } : {}),
      });
    }
  }
  const requests = [...signInRequests, ...pairDeviceRequests, ...revokeDeviceRequests];
  const preparedRequest: Record<string, unknown> = {
    state: 'ready',
    status: 'ready',
    terminalState: 'ready',
    gateState: gateState,
    transitions: ['signed-in', 'ready'],
    requests: requests,
    signInRequests: signInRequests,
    signInRequest: signInRequests[0] ?? null,
    pairDeviceRequests: pairDeviceRequests,
    revokeDeviceRequests: revokeDeviceRequests,
    devices: devices,
    count: devices.length,
    totalDevices: devices.length,
  };
  return { 'prepared-request': preparedRequest };
}
