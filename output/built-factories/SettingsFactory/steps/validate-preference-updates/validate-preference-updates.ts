function throwCode(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function findActionError(value: unknown): string | null {
  const declared = ['NOTIFICATIONS_UNAVAILABLE', 'NOTIFICATION_PERMISSION_NEEDED', 'INVALID_PREFERENCE_UPDATE', 'UNAUTHORIZED_ACCOUNT'];
  if (typeof value === 'string') {
    return declared.includes(value) ? value : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findActionError(item);
      if (found) return found;
    }
    return null;
  }
  if (isPlainObject(value)) {
    for (const key of ['code', 'error', 'errorCode', 'type']) {
      const v = value[key];
      if (typeof v === 'string' && declared.includes(v)) return v;
    }
    for (const v of Object.values(value)) {
      const found = findActionError(v);
      if (found) return found;
    }
  }
  return null;
}

function flagIsTrue(obj: Record<string, unknown>, keys: string[]): boolean {
  for (const k of keys) {
    if (obj[k] === true) return true;
  }
  return false;
}

export async function executeValidatePreferenceUpdates(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isPlainObject(input)) {
    throwCode('INVALID_PREFERENCE_UPDATE', 'Input must be an object containing preference updates.');
  }

  if (input.$actions !== undefined) {
    const actionCode = findActionError(input.$actions);
    if (actionCode) {
      throwCode(actionCode, `Preference validation blocked by action error: ${actionCode}`);
    }
  }

  const preferenceUpdates = input['preference-updates'];
  const themePreference = input['theme-preference'];
  const tasksSplitToggle = input['tasks-split-toggle'];

  if (preferenceUpdates === undefined || preferenceUpdates === null) {
    throwCode('INVALID_PREFERENCE_UPDATE', 'Missing required input: preference-updates');
  }
  if (themePreference === undefined || themePreference === null || themePreference === '') {
    throwCode('INVALID_PREFERENCE_UPDATE', 'Missing required input: theme-preference');
  }
  if (tasksSplitToggle === undefined || tasksSplitToggle === null) {
    throwCode('INVALID_PREFERENCE_UPDATE', 'Missing required input: tasks-split-toggle');
  }

  const updatesObject: Record<string, unknown> = isPlainObject(preferenceUpdates) ? preferenceUpdates : {};
  const hasUpdatesObject = isPlainObject(preferenceUpdates) || Array.isArray(preferenceUpdates);

  const unauthorized =
    flagIsTrue(input, ['unauthorizedAccount', 'unauthorized-account', 'accountUnauthorized', 'unauthorized']) ||
    input['authorized'] === false ||
    input['account-authorized'] === false ||
    flagIsTrue(updatesObject, ['unauthorizedAccount', 'unauthorized-account', 'accountUnauthorized', 'unauthorized']) ||
    updatesObject['authorized'] === false ||
    updatesObject['account-authorized'] === false ||
    updatesObject['accountStatus'] === 'unauthorized' ||
    updatesObject['account-status'] === 'unauthorized';
  if (unauthorized) {
    throwCode('UNAUTHORIZED_ACCOUNT', 'Account is not authorized to update preferences.');
  }

  const notificationsUnavailable =
    flagIsTrue(input, ['notificationsUnavailable', 'notifications-unavailable', 'notificationUnavailable']) ||
    input['notifications'] === 'unavailable' ||
    flagIsTrue(updatesObject, ['notificationsUnavailable', 'notifications-unavailable', 'notificationUnavailable']) ||
    updatesObject['notifications'] === 'unavailable' ||
    updatesObject['notificationsStatus'] === 'unavailable';
  if (notificationsUnavailable) {
    throwCode('NOTIFICATIONS_UNAVAILABLE', 'Notifications are unavailable.');
  }

  const permissionNeeded =
    flagIsTrue(input, ['notificationPermissionNeeded', 'notification-permission-needed', 'notificationsPermissionNeeded', 'notificationPermissionRequired']) ||
    input['notificationsPermission'] === 'needed' ||
    input['notification-permission'] === 'needed' ||
    flagIsTrue(updatesObject, ['notificationPermissionNeeded', 'notification-permission-needed', 'notificationsPermissionNeeded', 'notificationPermissionRequired', 'notificationPermissionNeededFlag']) ||
    updatesObject['notificationsPermission'] === 'needed' ||
    updatesObject['notificationPermission'] === 'needed' ||
    updatesObject['notification-permission'] === 'needed' ||
    updatesObject['notificationsPermission'] === 'denied';
  if (permissionNeeded) {
    throwCode('NOTIFICATION_PERMISSION_NEEDED', 'Notification permission is needed to update preferences.');
  }

  if (!hasUpdatesObject) {
    throwCode('INVALID_PREFERENCE_UPDATE', 'preference-updates must be an object or array of updates.');
  }

  if (typeof themePreference !== 'string') {
    throwCode('INVALID_PREFERENCE_UPDATE', 'theme-preference must be a string.');
  }
  const normalizedTheme = themePreference.trim().toLowerCase();
  const allowedThemes = ['dark', 'light', 'system'];
  if (!allowedThemes.includes(normalizedTheme)) {
    throwCode('INVALID_PREFERENCE_UPDATE', `Invalid theme-preference: ${String(themePreference)}`);
  }

  if (typeof tasksSplitToggle !== 'boolean') {
    throwCode('INVALID_PREFERENCE_UPDATE', 'tasks-split-toggle must be a boolean.');
  }

  let normalizedUpdates: Record<string, unknown>;
  if (Array.isArray(preferenceUpdates)) {
    normalizedUpdates = {};
    for (const entry of preferenceUpdates) {
      if (isPlainObject(entry)) {
        Object.assign(normalizedUpdates, entry);
      } else if (typeof entry === 'string' && entry.trim() !== '') {
        normalizedUpdates[entry] = true;
      } else {
        throwCode('INVALID_PREFERENCE_UPDATE', 'preference-updates entries must be objects or non-empty strings.');
      }
    }
  } else {
    normalizedUpdates = { ...updatesObject };
  }

  const nestedTheme = normalizedUpdates['theme-preference'] !== undefined ? normalizedUpdates['theme-preference'] : normalizedUpdates['theme'];
  if (nestedTheme !== undefined) {
    if (typeof nestedTheme !== 'string' || !allowedThemes.includes(nestedTheme.trim().toLowerCase())) {
      throwCode('INVALID_PREFERENCE_UPDATE', 'Preference update contains an invalid theme.');
    }
  }

  const nestedToggle = normalizedUpdates['tasks-split-toggle'] !== undefined ? normalizedUpdates['tasks-split-toggle'] : normalizedUpdates['tasksSplit'];
  if (nestedToggle !== undefined && typeof nestedToggle !== 'boolean') {
    throwCode('INVALID_PREFERENCE_UPDATE', 'Preference update contains an invalid tasks split toggle.');
  }

  const effectiveTheme = typeof nestedTheme === 'string' ? nestedTheme.trim().toLowerCase() : normalizedTheme;
  const effectiveToggle = typeof nestedToggle === 'boolean' ? nestedToggle : tasksSplitToggle;

  const validatedPreferences: Record<string, unknown> = {
    ...normalizedUpdates,
    'theme-preference': effectiveTheme,
    'tasks-split-toggle': effectiveToggle,
    'preference-updates': normalizedUpdates,
  };

  return { 'validated-preferences': validatedPreferences };
}
