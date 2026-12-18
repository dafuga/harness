function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asLowerString(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export async function executeReadNotificationStatus(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const profileValue = input?.['account-profile'];
  if (profileValue === undefined || profileValue === null || typeof profileValue !== 'object' || Array.isArray(profileValue)) {
    fail('UNAUTHORIZED_ACCOUNT', 'account-profile is required to read notification status');
  }
  const profile = asRecord(profileValue);
  const accountId = typeof profile.id === 'string' ? profile.id.trim() : '';
  if (!accountId) {
    fail('UNAUTHORIZED_ACCOUNT', 'account-profile.id is required to read notification status');
  }
  const raw =
    profile['notificationStatus'] ??
    profile['notification-status'] ??
    profile['notifications'] ??
    profile['pushNotifications'] ??
    profile['push-status'] ??
    profile['pushStatus'];
  let status = '';
  let permission = '';
  let enabled: boolean | undefined;
  let available: boolean | undefined;
  if (typeof raw === 'string') {
    status = asLowerString(raw);
  } else if (raw !== undefined && raw !== null) {
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      fail('INVALID_PREFERENCE_UPDATE', 'notification status must be a string or an object');
    }
    const info = asRecord(raw);
    status = asLowerString(info.status ?? info.state ?? info.subscriptionStatus);
    permission = asLowerString(info.permission ?? info.permissionStatus);
    if (typeof info.enabled === 'boolean') enabled = info.enabled;
    if (typeof info.subscribed === 'boolean') enabled = info.subscribed;
    if (typeof info.available === 'boolean') available = info.available;
    if (typeof info.unavailable === 'boolean') available = !info.unavailable;
  }
  if (!status) status = asLowerString(profile.status);
  if (!permission) permission = asLowerString(profile.permission);
  if (typeof profile.pushEnabled === 'boolean' && enabled === undefined) enabled = profile.pushEnabled;
  if (typeof profile.notificationsEnabled === 'boolean' && enabled === undefined) enabled = profile.notificationsEnabled;
  if (permission === 'denied' || permission === 'not-granted' || permission === 'permission-needed' || permission === 'needs-permission') {
    fail('NOTIFICATION_PERMISSION_NEEDED', 'Notification permission is needed before subscription status can be read');
  }
  if (status === 'permission-needed' || status === 'permission_needed' || status === 'needs-permission' || status === 'denied') {
    fail('NOTIFICATION_PERMISSION_NEEDED', 'Notification permission is needed before subscription status can be read');
  }
  if (available === false || status === 'unavailable' || status === 'not-available' || status === 'unsupported') {
    fail('NOTIFICATIONS_UNAVAILABLE', 'Push notifications are unavailable for this account');
  }
  const knownStatuses = ['', 'subscribed', 'enabled', 'active', 'disabled', 'unsubscribed', 'not-subscribed', 'inactive', 'unknown', 'pending'];
  if (!knownStatuses.includes(status)) {
    status = 'unknown';
  }
  const resolvedStatus = status || 'unknown';
  const resolvedEnabled =
    enabled !== undefined
      ? enabled
      : resolvedStatus === 'subscribed' || resolvedStatus === 'enabled' || resolvedStatus === 'active';
  return {
    'notification-status': {
      accountId,
      status: resolvedStatus,
      enabled: resolvedEnabled,
      subscribed: resolvedEnabled,
      available: available !== undefined ? available : true,
      permission: permission || (resolvedEnabled ? 'granted' : 'unknown'),
    },
  };
}
