export async function executeDeduplicateAndProject(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const changes = input['accepted-changes'];
  const fail = (code: string): never => { const error = new Error(code) as Error & { code: string }; error.code = code; throw error; };
  if (!Array.isArray(changes)) return fail('INVALID_CHANGE');
  if (changes.length === 0) return { 'projected-tasks': [] };
  const projected: unknown[] = [];
  for (const change of changes) {
    if (change === null || typeof change !== 'object' || Array.isArray(change)) return fail('INVALID_CHANGE');
    const record = change as Record<string, unknown>;
    if (typeof record.item !== 'string' || record.item.length === 0 || record.body === undefined) return fail('INVALID_CHANGE');
    let result: Record<string, unknown>;
    try { result = await deps.tracker('write', { item: record.item, body: record.body }); }
    catch (error) {
      const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
      return fail(code === 'INVALID_CHANGE' || code === 'UNAUTHORIZED' || code === 'UNAVAILABLE' ? code : 'UNAVAILABLE');
    }
    if (result.ok !== true || result.item === undefined) return fail('UNAVAILABLE');
    projected.push(result.item);
  }
  return { 'projected-tasks': projected };
}