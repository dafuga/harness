type CodedError = Error & { code: string };

function failWith(code: string, message: string): never {
  const err = new Error(message) as CodedError;
  err.code = code;
  throw err;
}
function isRecord(entry: unknown): entry is Record<string, unknown> {
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry);
}
function textOf(entry: unknown): string | undefined {
  if (typeof entry === 'string') {
    const trimmed = entry.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    return String(entry);
  }
  return undefined;
}
function boolOf(entry: unknown): boolean | undefined {
  if (typeof entry === 'boolean') return entry;
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    if (entry === 1) return true;
    if (entry === 0) return false;
  }
  if (typeof entry === 'string') {
    const lowered = entry.trim().toLowerCase();
    if (lowered === 'true' || lowered === 'yes' || lowered === '1') return true;
    if (lowered === 'false' || lowered === 'no' || lowered === '0') return false;
  }
  return undefined;
}
function numberOf(entry: unknown): number | undefined {
  if (typeof entry === 'number' && Number.isFinite(entry)) return entry;
  if (typeof entry === 'string') {
    const trimmed = entry.trim();
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}
function entryOf(sources: Record<string, unknown>[], keys: string[]): unknown {
  for (const source of sources) {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        const found = source[key];
        if (found !== undefined) return found;
      }
    }
  }
  return undefined;
}
function textFrom(sources: Record<string, unknown>[], keys: string[]): string | undefined {
  return textOf(entryOf(sources, keys));
}
function boolFrom(sources: Record<string, unknown>[], keys: string[]): boolean | undefined {
  return boolOf(entryOf(sources, keys));
}
function numberFrom(sources: Record<string, unknown>[], keys: string[]): number | undefined {
  return numberOf(entryOf(sources, keys));
}
function normalizeText(entry: string | undefined): string {
  if (entry === undefined) return '';
  return entry.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[ _]+/g, '-').replace(/-+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
}
function timeOf(entry: unknown): number | undefined {
  if (typeof entry === 'number' && Number.isFinite(entry) && entry > 0) {
    return entry > 100000000000 ? entry : entry * 1000;
  }
  if (typeof entry === 'string') {
    const trimmed = entry.trim();
    if (trimmed === '') return undefined;
    if (/^[0-9.]+$/.test(trimmed)) {
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric)) return numeric > 100000000000 ? numeric : numeric * 1000;
      return undefined;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}
function expiryText(raw: unknown, ms: number | undefined): string | null {
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim();
  if (ms !== undefined) return new Date(ms).toISOString();
  return null;
}
const sensitiveKeys = new Set([
  'password', 'plainpassword', 'privatekey', 'apikey', 'secret', 'clientsecret', 'sharedsecret'
]);
function scanSensitive(entry: unknown, depth: number): void {
  if (depth > 6 || entry === null || entry === undefined) return;
  if (Array.isArray(entry)) {
    for (const item of entry) scanSensitive(item, depth + 1);
    return;
  }
  if (isRecord(entry)) {
    for (const key of Object.keys(entry)) {
      const compact = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (sensitiveKeys.has(compact)) {
        const found = entry[key];
        if (found !== undefined && found !== null && found !== '') {
          failWith('SENSITIVE_DATA', 'Sensitive sign-in data must not be supplied to this decision.');
        }
      }
      scanSensitive(entry[key], depth + 1);
    }
  }
}
const signedOutWords = new Set([
  'signed-out', 'signedout', 'logged-out', 'loggedout', 'anonymous', 'unauthenticated', 'none', 'sign-in', 'initial', 'start'
]);
const waitingWords = new Set([
  'waiting-for-code', 'waitingforcode', 'waiting', 'pending-code', 'awaiting-code', 'code-pending', 'pending-verification', 'verification-pending', 'awaiting-verification', 'partially-signed-in', 'partial', 'new-device'
]);
const signedInWords = new Set([
  'signed-in', 'signedin', 'authenticated', 'active', 'logged-in', 'loggedin', 'verified', 'success', 'succeeded', 'complete', 'completed'
]);
const expiredWords = new Set(['expired', 'session-expired', 'code-expired', 'expired-session', 'expired-code']);
const knownStatusWords = new Set<string>();
for (const word of signedOutWords) knownStatusWords.add(word);
for (const word of waitingWords) knownStatusWords.add(word);
for (const word of signedInWords) knownStatusWords.add(word);
for (const word of expiredWords) knownStatusWords.add(word);
knownStatusWords.add('too-many-wrong-codes');
export async function executeDecideSignInState(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) failWith('SENSITIVE_DATA', 'Sign-in input object is missing.');
  if (!Object.prototype.hasOwnProperty.call(input, 'sign-in-state') || input['sign-in-state'] === undefined) {
    failWith('SESSION_EXPIRED', 'Sign-in state is missing.');
  }
  if (!Object.prototype.hasOwnProperty.call(input, 'device-code') || input['device-code'] === undefined) {
    failWith('CODE_EXPIRED', 'Device code entry is missing.');
  }
  if (!Object.prototype.hasOwnProperty.call(input, 'linked-devices') || input['linked-devices'] === undefined) {
    failWith('SENSITIVE_DATA', 'Linked devices entry is missing.');
  }
  scanSensitive(input, 0);
  const rawState = input['sign-in-state'];
  const stateRecord: Record<string, unknown> = isRecord(rawState) ? rawState : {};
  const rawSession = stateRecord['session'];
  const sessionRecord: Record<string, unknown> = isRecord(rawSession) ? rawSession : {};
  const stateSources = [stateRecord, sessionRecord];
  let statusText: string | undefined;
  if (typeof rawState === 'string' || typeof rawState === 'number') statusText = textOf(rawState);
  if (statusText === undefined) {
    statusText = textFrom(stateSources, ['status', 'state', 'phase', 'signInState', 'signInStatus', 'sessionState', 'step', 'mode']);
  }
  const status = normalizeText(statusText);
  let accountId = textFrom(stateSources, ['accountId', 'account_id', 'accountScope', 'userId', 'user_id', 'subject', 'sub']);
  if (accountId === undefined) {
    const accountEntry = stateRecord['account'];
    if (isRecord(accountEntry)) accountId = textFrom([accountEntry], ['id', 'accountId', 'account_id']);
    else if (accountEntry !== undefined) accountId = textOf(accountEntry);
  }
  if (accountId === undefined) {
    const userEntry = stateRecord['user'];
    if (isRecord(userEntry)) accountId = textFrom([userEntry], ['id', 'userId', 'user_id']);
    else if (userEntry !== undefined) accountId = textOf(userEntry);
  }
  const provider = textFrom(stateSources, ['provider', 'providerId', 'providerName', 'identityProvider', 'idp']);
  const providerVerifiedState = boolFrom(stateSources, ['providerVerified', 'providerChecked', 'verifiedProvider', 'providerOk']);
  const userApprovedState = boolFrom(stateSources, ['userApproved', 'approved', 'approvalGranted', 'userApprovalGranted', 'consentGiven']);
  const authenticatedFlag = boolFrom(stateSources, ['authenticated', 'isAuthenticated', 'signedIn', 'isSignedIn', 'loggedIn', 'isLoggedIn']);
  const codeVerifiedState = boolFrom(stateSources, ['codeVerified', 'codeAccepted', 'verificationSucceeded', 'verifiedCode']);
  const sessionExpiredFlag = boolFrom(stateSources, ['sessionExpired', 'sessionIsExpired']);
  const stateExpiredFlag = boolFrom(stateSources, ['expired', 'isExpired']);
  const sessionExpiryRaw = entryOf(stateSources, ['sessionExpiresAt', 'sessionExpiry', 'expiresAt', 'expiry', 'expires', 'validUntil', 'expiration']);
  const sessionExpiryMs = timeOf(sessionExpiryRaw);
  const rawCode = input['device-code'];
  let codeRecord: Record<string, unknown> = {};
  let codeText: string | undefined;
  let codeStatusText: string | undefined;
  if (Array.isArray(rawCode)) {
    const firstEntry = rawCode.length > 0 ? rawCode[0] : undefined;
    if (isRecord(firstEntry)) codeRecord = firstEntry;
    else codeText = textOf(firstEntry);
  } else if (isRecord(rawCode)) {
    codeRecord = rawCode;
  } else {
    codeText = textOf(rawCode);
  }
  const codeSources = [codeRecord];
  codeStatusText = textFrom(codeSources, ['status', 'state', 'phase', 'result']);
  if (codeText === undefined && Object.keys(codeRecord).length > 0) {
    codeText = textFrom(codeSources, ['code', 'deviceCode', 'otp', 'pin', 'verificationCode', 'enteredCode', 'codeText']);
  }
  if (codeText !== undefined && Object.keys(codeRecord).length === 0 && knownStatusWords.has(normalizeText(codeText))) {
    codeStatusText = codeStatusText ?? codeText;
    codeText = undefined;
  }
  const codeExpiryRaw = entryOf(codeSources, ['codeExpiresAt', 'codeExpiry', 'expiresAt', 'expiry', 'expires', 'validUntil', 'expiration']) ?? entryOf(stateSources, ['codeExpiresAt', 'codeExpiry']);
  const codeExpiryMs = timeOf(codeExpiryRaw);
  const codeVerifiedCode = boolFrom(codeSources, ['codeVerified', 'verified', 'verificationSucceeded', 'accepted', 'isVerified']);
  const codeExpiredFlag = boolFrom(codeSources, ['codeExpired', 'expired', 'isExpired']);
  const userApprovedCode = boolFrom(codeSources, ['userApproved', 'approved', 'approvalGranted', 'consentGiven']);
  const providerVerifiedCode = boolFrom(codeSources, ['providerVerified', 'providerChecked', 'verifiedProvider']);
  const codeProvider = textFrom(codeSources, ['provider', 'providerId', 'providerName']);
  const wrongState = numberFrom(stateSources, ['wrongAttempts', 'wrongCodeAttempts', 'failedAttempts', 'invalidAttempts', 'incorrectAttempts', 'attemptsUsed']);
  const wrongCode = numberFrom(codeSources, ['wrongAttempts', 'wrongCodeAttempts', 'failedAttempts', 'invalidAttempts', 'incorrectAttempts', 'attemptsUsed']);
  const wrongAttempts = wrongState ?? wrongCode;
  const maxState = numberFrom(stateSources, ['maxWrongAttempts', 'maxAttempts', 'attemptLimit', 'maxCodeAttempts', 'wrongAttemptsLimit']);
  const maxCode = numberFrom(codeSources, ['maxWrongAttempts', 'maxAttempts', 'attemptLimit', 'maxCodeAttempts', 'wrongAttemptsLimit']);
  const maxAttempts = maxState ?? maxCode;
  let attemptsRemainingRaw = numberFrom(stateSources, ['attemptsRemaining', 'remainingAttempts', 'retriesRemaining']);
  if (attemptsRemainingRaw === undefined) {
    attemptsRemainingRaw = numberFrom(codeSources, ['attemptsRemaining', 'remainingAttempts', 'retriesRemaining']);
  }
  const rawDevices = input['linked-devices'];
  let deviceEntries: unknown[] = [];
  let deviceCountOverride: number | undefined;
  if (Array.isArray(rawDevices)) {
    deviceEntries = rawDevices;
  } else if (typeof rawDevices === 'number' && Number.isFinite(rawDevices)) {
    deviceCountOverride = Math.max(0, Math.floor(rawDevices));
  } else if (isRecord(rawDevices)) {
    const nested = entryOf([rawDevices], ['devices', 'linkedDevices', 'linked_devices', 'items', 'trustedDevices']);
    const nestedCount = numberOf(nested);
    if (Array.isArray(nested)) {
      deviceEntries = nested;
    } else if (nestedCount !== undefined) {
      deviceCountOverride = Math.max(0, Math.floor(nestedCount));
    } else if (textFrom([rawDevices], ['id', 'deviceId', 'device_id']) !== undefined || textFrom([rawDevices], ['name', 'label', 'displayName']) !== undefined) {
      deviceEntries = [rawDevices];
    } else {
      const recordItems = Object.values(rawDevices).filter((item) => isRecord(item));
      if (recordItems.length > 0) deviceEntries = recordItems;
    }
  } else if (textOf(rawDevices) !== undefined) {
    deviceEntries = [rawDevices];
  }
  const linkedDevices = deviceEntries.map((entry) => {
    if (isRecord(entry)) {
      const id = textFrom([entry], ['id', 'deviceId', 'device_id']) ?? textFrom([entry], ['name', 'label', 'displayName']) ?? 'linked-device';
      const name = textFrom([entry], ['name', 'label', 'displayName', 'deviceName']) ?? id;
      const trusted = boolFrom([entry], ['trusted', 'isTrusted', 'verified']) ?? false;
      return { id: id, name: name, trusted: trusted };
    }
    const fallbackText = textOf(entry) ?? 'linked-device';
    return { id: fallbackText, name: fallbackText, trusted: false };
  });
  const deviceIds = linkedDevices.map((device) => device.id);
  const linkedDeviceCount = deviceCountOverride ?? linkedDevices.length;
  const codeVerified = codeVerifiedState ?? codeVerifiedCode;
  const userApprovedKnown = userApprovedState ?? userApprovedCode;
  const providerText = provider ?? codeProvider;
  const providerVerifiedKnown = providerVerifiedState ?? providerVerifiedCode;
  const codeStatus = normalizeText(codeStatusText);
  const nowMs = Date.now();
  const codeProvided = codeText !== undefined && codeText.trim() !== '';
  const codeRecordPresent = Object.keys(codeRecord).length > 0 || Array.isArray(rawCode);
  const signedOutStatus = signedOutWords.has(status);
  const waitingStatus = waitingWords.has(status);
  const signedInStatus = signedInWords.has(status);
  if (status === 'too-many-wrong-codes' || codeStatus === 'too-many-wrong-codes') {
    failWith('TOO_MANY_WRONG_CODES', 'Too many wrong device codes were submitted.');
  }
  if (expiredWords.has(status) || expiredWords.has(codeStatus)) {
    if (expiredWords.has(codeStatus) && !expiredWords.has(status)) {
      failWith('CODE_EXPIRED', 'The device code has expired.');
    }
    failWith('SESSION_EXPIRED', 'The sign-in session has expired.');
  }
  const sessionFlagExpired = sessionExpiredFlag === true || stateExpiredFlag === true;
  if (sessionFlagExpired && !signedOutStatus) {
    failWith('SESSION_EXPIRED', 'The sign-in session has expired.');
  }
  if (sessionExpiryMs !== undefined && sessionExpiryMs <= nowMs && (authenticatedFlag === true || signedInStatus || waitingStatus || (status === '' && Object.keys(sessionRecord).length > 0))) {
    failWith('SESSION_EXPIRED', 'The sign-in session has expired.');
  }
  if (codeExpiredFlag === true && (codeProvided || codeRecordPresent || codeStatus !== '')) {
    failWith('CODE_EXPIRED', 'The device code has expired.');
  }
  if (codeExpiryMs !== undefined && codeExpiryMs <= nowMs && (codeProvided || codeRecordPresent)) {
    failWith('CODE_EXPIRED', 'The device code has expired.');
  }
  const attemptLimit = maxAttempts ?? 5;
  if (attemptsRemainingRaw !== undefined && attemptsRemainingRaw <= 0 && (codeProvided || waitingStatus || wrongAttempts !== undefined || codeRecordPresent)) {
    failWith('TOO_MANY_WRONG_CODES', 'Too many wrong device codes were submitted.');
  }
  if (wrongAttempts !== undefined && wrongAttempts >= attemptLimit) {
    failWith('TOO_MANY_WRONG_CODES', 'Too many wrong device codes were submitted.');
  }
  let determined: 'signed-out' | 'waiting-for-code' | 'signed-in';
  if (signedInStatus) determined = 'signed-in';
  else if (waitingStatus) determined = 'waiting-for-code';
  else if (signedOutStatus) determined = 'signed-out';
  else if (signedInWords.has(codeStatus)) determined = 'signed-in';
  else if (waitingWords.has(codeStatus)) determined = 'waiting-for-code';
  else if (signedOutWords.has(codeStatus)) determined = 'signed-out';
  else if (authenticatedFlag === true) determined = 'signed-in';
  else if (codeProvided || codeRecordPresent || linkedDeviceCount > 0) determined = 'waiting-for-code';
  else determined = 'signed-out';
  const awaitingApproval = userApprovedKnown === false;
  const canComplete = codeProvided && codeVerified === true && !awaitingApproval && providerVerifiedKnown !== false;
  if (canComplete) {
    determined = 'signed-in';
  } else if (authenticatedFlag === true && !awaitingApproval) {
    determined = 'signed-in';
  } else if (awaitingApproval && codeProvided && authenticatedFlag !== true && !signedInStatus) {
    determined = 'waiting-for-code';
  } else if (determined === 'signed-in' && codeProvided && codeVerified === false && authenticatedFlag !== true && !signedInStatus) {
    determined = 'waiting-for-code';
  }
  let attemptsRemaining: number | null = null;
  if (attemptsRemainingRaw !== undefined) {
    attemptsRemaining = Math.max(0, Math.floor(attemptsRemainingRaw));
  } else if (wrongAttempts !== undefined) {
    attemptsRemaining = Math.max(0, Math.floor(attemptLimit - wrongAttempts));
  }
  const userApproved = userApprovedKnown ?? (determined === 'signed-in');
  const providerVerified = providerVerifiedKnown ?? null;
  const sessionExpiredForView = sessionExpiryMs !== undefined ? sessionExpiryMs <= nowMs : sessionFlagExpired || expiredWords.has(status);
  const codeExpiredForView = codeExpiryMs !== undefined ? codeExpiryMs <= nowMs : codeExpiredFlag === true || expiredWords.has(codeStatus);
  const sessionExpiresAt = expiryText(sessionExpiryRaw, sessionExpiryMs);
  const codeExpiresAt = expiryText(codeExpiryRaw, codeExpiryMs);
  let title = 'Sign in';
  let message = 'Sign in to continue.';
  if (determined === 'signed-in') {
    title = 'Signed in';
    message = 'You are signed in and can continue.';
  } else if (determined === 'waiting-for-code') {
    title = codeProvided ? 'Verify your code' : 'Waiting for code';
    if (awaitingApproval) {
      message = 'Waiting for approval from a linked device.';
    } else if (codeProvided) {
      message = 'Code received from the new device. Verification can continue.';
    } else {
      message = 'Enter the code from the new device to continue.';
    }
  }
  let action = 'request-sign-in';
  let method = 'POST';
  if (determined === 'signed-in') {
    action = 'none';
    method = 'NONE';
  } else if (determined === 'waiting-for-code') {
    if (awaitingApproval) {
      action = 'poll-for-approval';
      method = 'GET';
    } else if (codeProvided) {
      action = 'submit-code';
      method = 'POST';
    } else {
      action = 'wait-for-code';
      method = 'GET';
    }
  }
  const pageView: Record<string, unknown> = {
    state: determined,
    status: determined,
    phase: determined,
    title: title,
    message: message,
    signedIn: determined === 'signed-in',
    isSignedIn: determined === 'signed-in',
    terminal: determined === 'signed-in',
    canContinue: determined === 'signed-in',
    canSubmitCode: determined === 'waiting-for-code' && codeProvided && !awaitingApproval,
    showCodeEntry: determined === 'waiting-for-code',
    showLinkedDevices: linkedDeviceCount > 0,
    linkedDevices: linkedDevices,
    linkedDeviceCount: linkedDeviceCount,
    deviceIds: deviceIds,
    accountId: accountId ?? null,
    accountScope: accountId ?? null,
    userId: accountId ?? null,
    codeProvided: codeProvided,
    codeExpired: codeExpiredForView,
    codeExpiresAt: codeExpiresAt,
    attemptsRemaining: attemptsRemaining,
    userApproved: userApproved,
    awaitingApproval: awaitingApproval,
    needsApproval: awaitingApproval,
    provider: providerText ?? null,
    providerVerified: providerVerified,
    sessionExpired: sessionExpiredForView,
    sessionExpiresAt: sessionExpiresAt
  };
  const signInRequest: Record<string, unknown> = {
    action: action,
    intent: action,
    kind: action,
    type: action,
    method: method,
    state: determined,
    status: determined,
    accountId: accountId ?? null,
    accountScope: accountId ?? null,
    codeProvided: codeProvided,
    linkedDeviceIds: deviceIds,
    deviceIds: deviceIds,
    linkedDeviceCount: linkedDeviceCount,
    userApproved: userApproved,
    awaitingApproval: awaitingApproval,
    needsApproval: awaitingApproval || determined !== 'signed-in',
    provider: providerText ?? null,
    providerVerified: providerVerified,
    payload: {
      accountId: accountId ?? null,
      accountScope: accountId ?? null,
      state: determined,
      codeProvided: codeProvided,
      linkedDeviceIds: deviceIds,
      provider: providerText ?? null
    }
  };
  return {
    'sign-in-page-view': pageView,
    'sign-in-request': signInRequest
  };
}
