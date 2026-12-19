export async function executeCheckSessionStatus(input: Record<string, unknown>, deps: { "GET /api/auth/status": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const rawSession = input ? input.session : undefined;
  if (!rawSession || typeof rawSession !== 'object' || Array.isArray(rawSession)) {
    fail('SESSION_EXPIRED', 'session is required to check session status');
  }
  const session = rawSession as Record<string, unknown>;
  const token = typeof session.token === 'string' ? session.token.trim() : '';
  if (!token) {
    fail('SESSION_EXPIRED', 'session token is missing');
  }
  const expiresAt = typeof session.expiresAt === 'string' ? session.expiresAt.trim() : '';
  const expiryMs = Date.parse(expiresAt);
  if (!expiresAt || Number.isNaN(expiryMs) || expiryMs <= Date.now()) {
    fail('SESSION_EXPIRED', 'session has expired');
  }
  const provider = typeof session.provider === 'string' && session.provider.trim() ? session.provider.trim().toLowerCase() : 'google';
  if (provider !== 'google') {
    fail('GOOGLE_REFUSED', 'google sign-in was refused for this session');
  }
  const deviceId = typeof session.deviceId === 'string' ? session.deviceId.trim() : '';
  if (!deviceId) {
    fail('DEVICE_REMOVED', 'session device is missing or removed');
  }
  const account = typeof session.account === 'string' ? session.account.trim() : '';
  const email = typeof session.email === 'string' ? session.email.trim() : '';
  if (!account || !email || account !== email) {
    fail('ACCOUNT_SCOPE_MISMATCH', 'session account does not match its email');
  }
  const scope = typeof session.scope === 'string' ? session.scope.trim() : '';
  const scopes = scope ? scope.split(/\s+/).filter(Boolean) : [];
  const requiredScopes = ['openid', 'email', 'profile'];
  if (requiredScopes.some((required) => !scopes.includes(required))) {
    fail('ACCOUNT_SCOPE_MISMATCH', 'session scope does not include openid, email and profile');
  }
  return {
    'session-status': {
      status: 'authenticated',
      valid: true,
      authenticated: true,
      account,
      email,
      scope,
      deviceId,
      provider,
      expiresAt,
    },
  };
}
