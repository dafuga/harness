type Deps = { account: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; notifications: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; settings: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };

function fail(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validatePreferenceValues(values: Record<string, unknown>): void {
  const allowedThemes = new Set(['light', 'dark', 'system', 'auto']);
  for (const [key, value] of Object.entries(values)) {
    if (key === 'preference-updates') continue;
    if (key === 'theme-preference') {
      if (typeof value !== 'string' || !allowedThemes.has(value)) {
        throw fail('INVALID_PREFERENCE_UPDATE', 'theme-preference must be light, dark, system, or auto');
      }
    } else if (key === 'tasks-split-toggle') {
      if (typeof value !== 'boolean') {
        throw fail('INVALID_PREFERENCE_UPDATE', 'tasks-split-toggle must be a boolean');
      }
    } else {
      throw fail('INVALID_PREFERENCE_UPDATE', 'Unknown preference: ' + key);
    }
  }
}

export async function executeFormatSettingsDisplay(input: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  void deps;
  const accountProfile = input['account-profile'];
  if (!isRecord(accountProfile) || typeof accountProfile['id'] !== 'string' || accountProfile['id'].trim() === '' || typeof accountProfile['name'] !== 'string' || accountProfile['name'].trim() === '' || typeof accountProfile['email'] !== 'string' || accountProfile['email'].trim() === '') {
    throw fail('UNAUTHORIZED_ACCOUNT', 'A valid signed-in account profile is required');
  }
  const accountId = accountProfile['id'] as string;
  const accountName = accountProfile['name'] as string;
  const accountEmail = accountProfile['email'] as string;

  const notificationStatus = input['notification-status'];
  if (!isRecord(notificationStatus)) {
    throw fail('NOTIFICATIONS_UNAVAILABLE', 'Notification status is required');
  }
  if (notificationStatus['accountId'] !== accountId) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Notification status belongs to a different account');
  }
  const preferences = input['validated-preferences'];
  if (!isRecord(preferences)) {
    throw fail('INVALID_PREFERENCE_UPDATE', 'Validated preferences are required');
  }
  validatePreferenceValues(preferences);
  const preferenceUpdates = preferences['preference-updates'];
  if (preferenceUpdates !== undefined) {
    if (!isRecord(preferenceUpdates)) {
      throw fail('INVALID_PREFERENCE_UPDATE', 'preference-updates must be an object');
    }
    validatePreferenceValues(preferenceUpdates);
  }
  const linkedComputers = input['linked-computers'];
  if (!Array.isArray(linkedComputers)) {
    throw fail('UNAUTHORIZED_ACCOUNT', 'Linked computers are required for the signed-in account');
  }
  const computers: Array<{ id: string; name: string; online: boolean }> = [];
  for (const entry of linkedComputers) {
    if (!isRecord(entry) || typeof entry['id'] !== 'string' || entry['id'] === '' || typeof entry['name'] !== 'string' || entry['name'] === '' || typeof entry['online'] !== 'boolean') {
      throw fail('UNAUTHORIZED_ACCOUNT', 'Each linked computer must have id, name, and online status');
    }
    computers.push({ id: entry['id'] as string, name: entry['name'] as string, online: entry['online'] as boolean });
  }

  const notificationsAvailable = notificationStatus['available'] === true;
  const notificationsEnabled = notificationStatus['enabled'] === true;
  const notificationsSubscribed = notificationStatus['subscribed'] === true;
  const permission = typeof notificationStatus['permission'] === 'string' ? notificationStatus['permission'] as string : 'unknown';
  if (notificationsAvailable && notificationsEnabled && permission !== 'granted') {
    throw fail('NOTIFICATION_PERMISSION_NEEDED', 'Notifications are enabled but permission has not been granted');
  }

  const theme = typeof preferences['theme-preference'] === 'string' ? preferences['theme-preference'] as string : 'system';
  const tasksSplit = preferences['tasks-split-toggle'] === true;
  const onlineCount = computers.filter((computer) => computer.online).length;
  const deviceText = computers.length === 0 ? 'No linked computers' : 'Devices: ' + computers.map((computer) => computer.name + (computer.online ? ' online' : ' offline')).join(', ');

  let notificationLine: Record<string, unknown>;
  if (!notificationsAvailable) {
    notificationLine = { id: 'notifications', label: 'Notifications', text: 'Notifications unavailable', value: 'unavailable', status: 'unavailable' };
  } else if (notificationsEnabled && notificationsSubscribed) {
    notificationLine = { id: 'notifications', label: 'Notifications', text: 'Notifications on', value: 'on', status: 'ready' };
  } else if (permission === 'denied') {
    notificationLine = { id: 'notifications', label: 'Notifications', text: 'Notifications need permission', value: 'needs-permission', status: 'needs-permission' };
  } else if (permission === 'unknown') {
    notificationLine = { id: 'notifications', label: 'Notifications', text: 'Notification permission unknown', value: 'unknown', status: 'unknown' };
  } else {
    notificationLine = { id: 'notifications', label: 'Notifications', text: 'Notifications off', value: 'off', status: 'ready' };
  }

  const settingsStatusLines: Array<Record<string, unknown>> = [
    { id: 'account', label: 'Account', text: 'Signed in as ' + accountName + ' (' + accountEmail + ')', value: accountEmail, status: 'ready' },
    { id: 'devices', label: 'Linked computers', text: deviceText, value: onlineCount + ' of ' + computers.length + ' online', status: computers.length > 0 ? 'ready' : 'unavailable' },
    notificationLine,
    { id: 'theme', label: 'Theme', text: 'Theme: ' + theme, value: theme, status: 'ready' },
    { id: 'tasks-split', label: 'Tasks split view', text: tasksSplit ? 'Tasks split view on' : 'Tasks split view off', value: tasksSplit ? 'on' : 'off', status: 'ready' },
  ];

  const dialogActions: Array<Record<string, unknown>> = [
    { id: 'enable-notifications', label: 'Enable notifications', action: 'enableNotifications', enabled: notificationsAvailable && permission !== 'denied' && !notificationsEnabled, requiresConfirmation: false },
    { id: 'disable-notifications', label: 'Disable notifications', action: 'disableNotifications', enabled: notificationsAvailable && notificationsEnabled, requiresConfirmation: false },
    { id: 'sign-out', label: 'Sign out', action: 'signOut', enabled: true, requiresConfirmation: true },
    { id: 'dismiss', label: 'Dismiss', action: 'dismiss', enabled: true, requiresConfirmation: false },
  ];

  return {
    'settings-status-lines': settingsStatusLines,
    'dialog-actions': dialogActions,
  };
}
