export async function executeReadAgentSessions(input: Record<string, unknown>, deps: { sessions: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const rawValue: unknown = input?.['agent-sessions'] ?? input?.sessions ?? input?.agentSessions;
  if (rawValue === undefined || rawValue === null) {
    return { 'agent-sessions': [] };
  }
  const raw: unknown[] = Array.isArray(rawValue) ? rawValue : [];
  const authorized: Record<string, unknown>[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const session = item as Record<string, unknown>;
    if (session.authorized === false) continue;
    authorized.push(session);
  }
  if (authorized.length === 0) {
    return fail('NO_AUTHORIZED_SESSIONS', 'No authorized agent sessions');
  }
  const sessions = authorized.map((session) => {
    const status = session.status;
    if (status !== 'active' && status !== 'idle') {
      return fail('UNKNOWN_STATUS', 'Unknown agent session status');
    }
    return {
      id: session.id ?? session.sessionId ?? session.agentId ?? null,
      currentTask: session.currentTask ?? session.current_task ?? session.task ?? null,
      model: session.model ?? null,
      status,
    };
  });
  return { 'agent-sessions': sessions };
}
