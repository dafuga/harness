function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}
function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
function isDeviceRemoved(input: Record<string, unknown>, session: Record<string, unknown>): boolean {
  const device = asRecord(session.device);
  const values: unknown[] = [input.deviceRemoved, input.deviceStatus, input.deviceState, session.deviceRemoved, session.deviceStatus, session.deviceState, session.status, session.removed, session.reason, device ? device.removed : undefined, device ? device.status : undefined, device ? device.state : undefined];
  if (values.some((value) => value === true)) return true;
  return values.some((value) => typeof value === 'string' && ['removed', 'device-removed', 'device_removed', 'revoked', 'device-revoked'].includes(value.toLowerCase()));
}
export async function executeLogoutOrEndSession(input: Record<string, unknown>, deps: { "POST /api/auth/logout": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const safeInput: Record<string, unknown> = asRecord(input) ?? {};
  const rawSession: unknown = safeInput.session;
  const session: Record<string, unknown> | null = typeof rawSession === 'string' && rawSession ? { token: rawSession } : asRecord(rawSession);
  if (!session) fail('SESSION_EXPIRED');
  const account = typeof session.account === 'string' && session.account ? session.account : undefined;
  const email = typeof session.email === 'string' && session.email ? session.email : undefined;
  if (account && email && account !== email) fail('ACCOUNT_SCOPE_MISMATCH');
  const deviceRemoved = isDeviceRemoved(safeInput, session);
  if (!deviceRemoved) {
    const token = typeof session.token === 'string' && session.token ? session.token : undefined;
    if (!token) fail('SESSION_EXPIRED');
    const expiresAt = session.expiresAt;
    if (typeof expiresAt === 'string' || typeof expiresAt === 'number') {
      const expiry = new Date(expiresAt).getTime();
      if (!Number.isNaN(expiry) && expiry <= Date.now()) fail('SESSION_EXPIRED');
    }
  }
  return {
    'signed-out-session': {
      account: account ?? email ?? null,
      email: email ?? account ?? null,
      deviceId: typeof session.deviceId === 'string' ? session.deviceId : null,
      provider: typeof session.provider === 'string' && session.provider ? session.provider : null,
      scope: typeof session.scope === 'string' && session.scope ? session.scope : null,
      status: 'signed-out',
      signedOut: true,
      reason: deviceRemoved ? 'device-removed' : 'logout',
      endedAt: new Date().toISOString()
    }
  };
}
