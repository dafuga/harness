export async function executePullTasksAndChanges(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string): never => { const error = new Error(code) as Error & { code: string }; error.code = code; throw error; };
  const request = input['authorized-request'];
  const cursor = input['last-seen-cursor'];
  if (!request || typeof request !== 'object' || Array.isArray(request) || (request as Record<string, unknown>).authorized !== true) return fail('UNAUTHORIZED');
  if (cursor === undefined || cursor === null || (typeof cursor !== 'string' && typeof cursor !== 'number')) return fail('INVALID_CHANGE');
  let result: Record<string, unknown>;
  try {
    result = await deps.tracker('read', { item: { request, cursor } });
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (code === 'UNAUTHORIZED' || code === 'INVALID_CHANGE') return fail(code);
    return fail('UNAVAILABLE');
  }
  const content = result?.content;
  if (!content || typeof content !== 'object' || Array.isArray(content)) return fail('INVALID_CHANGE');
  const data = content as Record<string, unknown>;
  if (!Array.isArray(data.tasks) || !Array.isArray(data.changes) || data.changes.some(change => !change || typeof change !== 'object' || Array.isArray(change))) return fail('INVALID_CHANGE');
  return { 'authorized-tasks': data.tasks, 'changes-since-cursor': data.changes };
}