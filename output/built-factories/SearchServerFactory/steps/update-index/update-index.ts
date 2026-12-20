function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
function pickName(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const directKeys = ['name', 'entryName', 'vaultEntryName', 'title'];
    for (const key of directKeys) {
      const picked = pickName(record[key]);
      if (picked) return picked;
    }
    const nestedKeys = ['entry', 'vaultEntry', 'vault_entry', 'item'];
    for (const key of nestedKeys) {
      const picked = pickName(record[key]);
      if (picked) return picked;
    }
    if (typeof record.path === 'string') {
      const pathValue = record.path.trim();
      if (pathValue.length > 0 && !pathValue.includes('://')) {
        const segments = pathValue.split('/').filter((segment) => segment.length > 0);
        const last = segments[segments.length - 1];
        if (last) return last;
      }
    }
  }
  return undefined;
}
function isSafeName(name: string): boolean {
  return !name.includes('://') && !name.includes('?');
}
export async function executeUpdateIndex(
  input: Record<string, unknown>,
  deps: { search: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  void deps;
  if (!input || typeof input !== 'object') {
    throw makeError('INDEX_BEHIND', 'changes input is required to update the index');
  }
  if (input.authorized === false || input.unauthorized === true) {
    throw makeError('UNAUTHORIZED_CALLER', 'caller is not authorized to update the index');
  }
  const callerRole = typeof input.callerRole === 'string' ? input.callerRole : '';
  const caller = typeof input.caller === 'string' ? input.caller : '';
  if (callerRole === 'unauthenticated' || caller === 'anonymous' || caller === 'unauthenticated') {
    throw makeError('UNAUTHORIZED_CALLER', 'caller is not authorized to update the index');
  }
  const changes = input.changes;
  if (changes === undefined || changes === null) {
    throw makeError('INDEX_BEHIND', 'changes input is required to update the index');
  }
  let items: unknown[] = [];
  if (Array.isArray(changes)) {
    items = changes;
  } else if (typeof changes === 'object') {
    const record = changes as Record<string, unknown>;
    if (Array.isArray(record.entries)) items = record.entries;
    else if (Array.isArray(record.vaultEntries)) items = record.vaultEntries;
    else if (Array.isArray(record.items)) items = record.items;
    else items = [changes];
  } else if (typeof changes === 'string' && changes.trim().length > 0) {
    items = [changes];
  } else {
    throw makeError('INDEX_BEHIND', 'changes input is required to update the index');
  }
  if (items.length === 0) {
    throw makeError('INDEX_BEHIND', 'no changes supplied; the index is behind');
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const name = pickName(item);
    if (!name || !isSafeName(name) || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  if (names.length === 0) {
    throw makeError('RESULT_NOT_ACCESSIBLE', 'changed vault entries are not accessible by name');
  }
  const entries = names.map((name) => ({ name }));
  return { 'search-index': { entries, names: [...names], count: names.length } };
}
