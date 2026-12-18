type AnyRecord = Record<string, unknown>;

function asRecord(value: unknown): AnyRecord {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as AnyRecord;
  }
  return {};
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function fail(code: string, message: string): never {
  throw Object.assign(new Error(message), { code });
}

export async function executeResolveChatHandoff(input: Record<string, unknown>, deps: { sessions: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const knownStatuses = new Set([
    'active', 'idle', 'busy', 'running', 'thinking', 'working', 'pending', 'queued',
    'waiting', 'blocked', 'paused', 'stopped', 'done', 'complete', 'completed',
    'finished', 'succeeded', 'success', 'failed', 'failure', 'error', 'offline',
    'online', 'available', 'away', 'discussing', 'reviewing', 'building', 'testing',
    'starting', 'ready', 'open', 'closed'
  ]);
  const raw = input ? input['classified-agents'] : undefined;
  let agents: unknown[] = [];
  if (Array.isArray(raw)) {
    agents = raw;
  } else if (raw !== null && typeof raw === 'object') {
    const holder = raw as AnyRecord;
    const nested = holder['agents'] ?? holder['sessions'] ?? holder['authorized-sessions'] ?? holder['authorizedSessions'] ?? holder['classified-agents'];
    if (Array.isArray(nested)) agents = nested;
  }
  if (agents.length === 0) {
    fail('NO_AUTHORIZED_SESSIONS', 'classified-agents contains no authorized session');
  }
  for (const entry of agents) {
    const agent = asRecord(entry);
    const statusValue = agent['status'];
    if (statusValue !== undefined && statusValue !== null) {
      const status = asString(statusValue).trim().toLowerCase();
      if (status === '' || !knownStatuses.has(status)) {
        fail('UNKNOWN_STATUS', 'classified-agents contains an unknown agent status');
      }
    }
  }
  const payloads: AnyRecord[] = [];
  for (const entry of agents) {
    const agent = asRecord(entry);
    const openChat = asRecord(agent['openChat']);
    const desktopInfo = asRecord(agent['desktop']);
    const phoneInfo = asRecord(agent['phone']);
    const sessionId = asString(agent['sessionId']) || asString(agent['id']) || asString(openChat['sessionId']) || asString(openChat['id']);
    const target = asString(agent['openChatTarget']) || asString(openChat['target']) || (sessionId ? 'chat/' + sessionId : '');
    const label = asString(openChat['label']) || asString(agent['openChatLabel']) || 'Open chat';
    const unauthorized = agent['authorized'] === false || agent['canOpenChat'] === false || agent['openChatAllowed'] === false || asString(agent['access']).trim().toLowerCase() === 'denied' || asString(agent['permission']).trim().toLowerCase() === 'denied';
    if (unauthorized) continue;
    if (!sessionId && !target) continue;
    const status = asString(agent['status']).trim().toLowerCase() || 'active';
    const displayName = asString(agent['desktopDisplayName']) || asString(agent['phoneDisplayName']) || asString(agent['displayName']) || asString(agent['title']) || asString(desktopInfo['displayName']) || asString(phoneInfo['displayName']) || sessionId;
    const title = asString(agent['title']) || displayName;
    const id = asString(agent['id']) || sessionId;
    const desktopOverlay: AnyRecord = {
      surface: 'desktop-overlay',
      presentation: 'bottom-right desktop overlay',
      position: 'bottom-right',
      target,
      label,
      sessionId,
      id
    };
    const phoneSheet: AnyRecord = {
      surface: 'phone-sheet',
      presentation: 'full-screen phone sheet',
      presentationMode: 'full-screen',
      fullScreen: true,
      target,
      label,
      sessionId,
      id
    };
    payloads.push({
      id,
      sessionId,
      displayName,
      title,
      currentTask: asString(agent['currentTask']) || title,
      model: asString(agent['model']),
      status,
      target,
      openChatTarget: target,
      label,
      openChat: { label, target, sessionId, id },
      desktop: desktopOverlay,
      phone: phoneSheet,
      desktopOverlay,
      phoneSheet
    });
  }
  if (payloads.length === 0) {
    fail('NO_AUTHORIZED_SESSIONS', 'classified-agents contains no authorized session');
  }
  return { 'handoff-payloads': payloads };
}
