type CodedError = Error & { code: string; status: number; headers: Record<string, string> };

function unauthorizedCaller(): CodedError {
  const error = new Error('UNAUTHORIZED_CALLER') as CodedError;
  error.code = 'UNAUTHORIZED_CALLER';
  error.status = 404;
  error.headers = { 'Cache-Control': 'no-store' };
  return error;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

const DENIED_IDENTITIES = new Set(['anonymous', 'guest', 'unauthenticated', 'unauthorized', 'unknown', 'none', 'null', 'undefined']);
const DENIED_ROLES = new Set(['anonymous', 'guest', 'unauthenticated', 'unauthorized', 'banned', 'blocked', 'denied', 'suspended', 'revoked']);

export async function executeAuthorizeCaller(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const who: unknown = input && typeof input === 'object' ? input.who : undefined;
  if (who === undefined || who === null) {
    throw unauthorizedCaller();
  }
  if (typeof who === 'string') {
    const identity = textOf(who);
    if (!identity || DENIED_IDENTITIES.has(identity.toLowerCase())) {
      throw unauthorizedCaller();
    }
    return { caller: identity };
  }
  const primary = recordOf(who);
  if (!primary) {
    throw unauthorizedCaller();
  }
  const candidates: Record<string, unknown>[] = [primary];
  const addCandidate = (value: unknown): void => {
    const record = recordOf(value);
    if (record && !candidates.includes(record)) {
      candidates.push(record);
    }
  };
  addCandidate(primary.user);
  addCandidate(primary.session);
  const session = recordOf(primary.session);
  if (session) {
    addCandidate(session.user);
  }
  addCandidate(primary.identity);
  addCandidate(primary.profile);
  addCandidate(primary.principal);
  addCandidate(primary.caller);
  addCandidate(primary.owner);
  const deniedFlags = ['authenticated', 'isAuthenticated', 'authorized', 'isAuthorized', 'allowed', 'isAllowed', 'verified', 'isVerified'];
  const anonymousFlags = ['anonymous', 'isAnonymous', 'guest', 'isGuest'];
  const grantedFlags = ['authenticated', 'isAuthenticated', 'authorized', 'isAuthorized', 'allowed', 'isAllowed', 'verified', 'isVerified', 'loggedIn', 'isLoggedIn', 'isOwner'];
  let granted = false;
  for (const candidate of candidates) {
    for (const flag of deniedFlags) {
      if (candidate[flag] === false) {
        throw unauthorizedCaller();
      }
    }
    for (const flag of anonymousFlags) {
      if (candidate[flag] === true) {
        throw unauthorizedCaller();
      }
    }
    for (const flag of grantedFlags) {
      if (candidate[flag] === true) {
        granted = true;
      }
    }
    if (candidate.owner === true) {
      granted = true;
    }
  }
  const roles: string[] = [];
  for (const candidate of candidates) {
    const singleRole = textOf(candidate.role);
    if (singleRole) {
      roles.push(singleRole.toLowerCase());
    }
    const rawRoles = candidate.roles;
    const roleValues: unknown[] = typeof rawRoles === 'string' ? [rawRoles] : Array.isArray(rawRoles) ? rawRoles : [];
    for (const roleValue of roleValues) {
      const roleRecord = recordOf(roleValue);
      const roleText = textOf(roleValue) ?? (roleRecord ? textOf(roleRecord.name) ?? textOf(roleRecord.title) ?? textOf(roleRecord.role) : null);
      if (roleText) {
        roles.push(roleText.toLowerCase());
      }
    }
  }
  if (roles.some((role) => DENIED_ROLES.has(role))) {
    throw unauthorizedCaller();
  }
  const identityKeys = ['ownerId', 'userId', 'id', 'sub', 'subject', 'callerId', 'caller', 'owner', 'email', 'username', 'name', 'identity', 'principal'];
  let identity: string | null = null;
  for (const candidate of candidates) {
    for (const key of identityKeys) {
      identity = textOf(candidate[key]);
      if (identity) {
        break;
      }
    }
    if (identity) {
      break;
    }
  }
  if (identity && DENIED_IDENTITIES.has(identity.toLowerCase())) {
    throw unauthorizedCaller();
  }
  if (identity) {
    return { caller: identity };
  }
  if (granted || roles.length > 0) {
    return { caller: who };
  }
  throw unauthorizedCaller();
}
