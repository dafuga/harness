export async function executeReadAccountAndPreferences(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isRecord(input)) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Missing account-session');
  }
  const raw = input['account-session'] ?? input['accountSession'] ?? input['session'] ?? input['account_session'];
  if (raw === undefined || raw === null || raw === '' || (isRecord(raw) && Object.keys(raw).length === 0)) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Missing or empty account-session');
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) {
      throw fail('UNAUTHORIZED_ACCOUNT', 'Missing or empty account-session');
    }
    return {
      'account-profile': { id: raw },
      'linked-computers': [],
      'theme-preference': 'system',
      'tasks-split-toggle': false,
    };
  }
  if (!isRecord(raw)) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Invalid account-session');
  }
  const session = raw;
  if (
    session['authorized'] === false ||
    session['authenticated'] === false ||
    session['isAuthorized'] === false ||
    session['unauthorized'] === true ||
    session['status'] === 'unauthorized'
  ) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Account session is not authorized');
  }
  const preferences = isRecord(session['preferences']) ? session['preferences'] : {};
  const preferenceProfile = isRecord(preferences['account-profile']) ? preferences['account-profile'] : isRecord(preferences['profile']) ? preferences['profile'] : null;
  const pick = (...keys: string[]): unknown => {
    for (const key of keys) {
      if (session[key] !== undefined) return session[key];
      if (preferences[key] !== undefined) return preferences[key];
    }
    return undefined;
  };
  let profileRaw: unknown =
    pick('account-profile', 'accountProfile', 'profile', 'account', 'user') ?? preferenceProfile;
  let accountProfile: Record<string, unknown>;
  if (isRecord(profileRaw)) {
    accountProfile = { ...profileRaw };
  } else if (typeof profileRaw === 'string' && profileRaw) {
    accountProfile = { id: profileRaw };
  } else {
    accountProfile = {};
    const id = session['accountId'] ?? session['userId'] ?? session['id'];
    if (id !== undefined) accountProfile['id'] = id;
    if (session['name'] !== undefined) accountProfile['name'] = session['name'];
    if (session['displayName'] !== undefined) accountProfile['displayName'] = session['displayName'];
    if (session['email'] !== undefined) accountProfile['email'] = session['email'];
    if (Object.keys(accountProfile).length === 0) accountProfile = { id: 'authorized-account' };
  }
  let linkedRaw: unknown = pick('linked-computers', 'linkedComputers', 'computers', 'linkedComputersList');
  if (linkedRaw === undefined && isRecord(profileRaw)) {
    linkedRaw = profileRaw['linked-computers'] ?? profileRaw['linkedComputers'] ?? profileRaw['computers'];
  }
  const linkedComputers: unknown[] =
    linkedRaw === undefined || linkedRaw === null ? [] : Array.isArray(linkedRaw) ? linkedRaw : [linkedRaw];
  let themePreference: unknown = pick('theme-preference', 'themePreference', 'theme');
  if (themePreference === undefined) themePreference = 'system';
  if (typeof themePreference !== 'string' && !isRecord(themePreference)) {
    throw fail('INVALID_PREFERENCE_UPDATE', 'Invalid theme preference');
  }
  if (typeof themePreference === 'string' && !themePreference.trim()) {
    throw fail('INVALID_PREFERENCE_UPDATE', 'Invalid theme preference');
  }
  let splitToggle: unknown = pick('tasks-split-toggle', 'tasksSplitToggle', 'tasksSplitListToggle', 'splitListToggle');
  if (splitToggle === undefined) splitToggle = false;
  if (isRecord(splitToggle)) {
    const inner = splitToggle['enabled'] ?? splitToggle['value'] ?? splitToggle['tasks-split-toggle'];
    if (typeof inner === 'boolean') splitToggle = inner;
  }
  if (splitToggle === 'true') splitToggle = true;
  if (splitToggle === 'false') splitToggle = false;
  if (typeof splitToggle !== 'boolean') {
    throw fail('INVALID_PREFERENCE_UPDATE', 'Invalid tasks split-list toggle');
  }
  return {
    'account-profile': accountProfile,
    'linked-computers': linkedComputers,
    'theme-preference': themePreference,
    'tasks-split-toggle': splitToggle,
  };
}
