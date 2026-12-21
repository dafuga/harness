export async function executeIssueDurableReceipts(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string): never => { const error = new Error(code) as Error & { code: string }; error.code = code; throw error; };
  const tasks = input['projected-tasks'];
  if (!Array.isArray(tasks) || !tasks.every((task: unknown) => task !== null && typeof task === 'object' && typeof (task as Record<string, unknown>).id === 'string' && ((task as Record<string, unknown>).id as string).length > 0)) return fail('INVALID_CHANGE');
  const receipts: unknown[] = [];
  for (const task of tasks as Record<string, unknown>[]) {
    let result: Record<string, unknown>;
    try {
      result = await deps.tracker('read', { item: task.id });
    } catch (error) {
      const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
      return fail(code === 'UNAUTHORIZED' || code === 'INVALID_CHANGE' ? code : 'UNAVAILABLE');
    }
    if (!result || result.content === undefined || result.content === null) return fail('UNAVAILABLE');
    receipts.push(result.content);
  }
  return { 'durable-receipts': receipts };
}