function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export async function executeFilterRetiredLegacyFactories(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const raw = input ? input['active-domain-factories'] : undefined;
  if (raw === undefined || raw === null || !Array.isArray(raw)) {
    fail('NO_REGISTERED_UNITS', 'active-domain-factories input is required and must be an array');
  }
  const entries = raw as unknown[];
  if (entries.length === 0) {
    fail('NO_ACTIVE_FACTORIES', 'active-domain-factories input is empty');
  }
  const filtered: Record<string, unknown>[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      fail('MISSING_SCREENSHOT_METADATA', 'each factory entry must be an object with factory metadata');
    }
    const record = entry as Record<string, unknown>;
    const id = text(record.id);
    const name = text(record.name);
    const path = text(record.path);
    const status = text(record.status).trim().toLowerCase();
    const haystack = (id + ' ' + name + ' ' + path).toLowerCase();
    const statusHaystack = status + ' ' + haystack;
    const isNotActive = status.length > 0 && status !== 'active';
    const isRetired = /(retired|deprecated|archived|inactive|legacy)/.test(statusHaystack);
    const isPageShaped = /page/.test(haystack);
    if (isNotActive || isRetired || isPageShaped) {
      continue;
    }
    filtered.push({ ...record });
  }
  if (filtered.length === 0) {
    fail('NO_ACTIVE_FACTORIES', 'no active domain factories remain after filtering retired legacy factories');
  }
  return { 'active-domain-factories-filtered': filtered };
}
