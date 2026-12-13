export async function executeLoadNeedsYou4(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const malformed = (message: string): Error => makeError('MALFORMED_REQUEST', message);
  const missing = (message: string): Error => makeError('MISSING_AUTHORIZED_DATA', message);
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const normalize = (value: unknown): string =>
    typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const validateDerived = (value: unknown): unknown => {
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value < 0) throw malformed('needsYou4 count must be a finite non-negative number');
      return value;
    }
    if (typeof value === 'string') {
      if (value.trim() === '') throw malformed('needsYou4 must not be empty');
      return value;
    }
    if (Array.isArray(value) || isRecord(value)) return value;
    throw malformed('needsYou4 has an unsupported shape');
  };

  if (!isRecord(input)) throw malformed('Input must be an object');
  const trackerOverview: unknown = input.trackerOverview;
  if (trackerOverview === undefined || trackerOverview === null) {
    throw missing('Authorized trackerOverview data is missing');
  }
  if (!isRecord(trackerOverview)) throw malformed('trackerOverview must be an object');

  const request = { method: 'GET', path: '/api/tracker-overview' } as const;
  void request;

  if (trackerOverview.authorized === false) throw missing('trackerOverview data is not authorized');
  if ('authorized' in trackerOverview && typeof trackerOverview.authorized !== 'boolean') {
    throw malformed('trackerOverview.authorized must be a boolean');
  }
  if (trackerOverview.error !== undefined && trackerOverview.error !== null) {
    throw malformed('trackerOverview contains an error');
  }

  const root: Record<string, unknown> = isRecord(trackerOverview.data) ? trackerOverview.data : trackerOverview;
  const candidates: Record<string, unknown>[] = [trackerOverview, root];
  const nestedKeys = ['counts', 'summary', 'stats', 'totals'];
  for (const base of [trackerOverview, root]) {
    for (const key of nestedKeys) {
      const nested: unknown = base[key];
      if (nested !== undefined && !isRecord(nested)) throw malformed('trackerOverview.' + key + ' must be an object');
      if (isRecord(nested)) candidates.push(nested);
    }
  }

  const directKeys = ['needsyou4', 'needsyou', 'needsyou4items', 'needsyouitems'];
  for (const candidate of candidates) {
    for (const key of Object.keys(candidate)) {
      if (directKeys.includes(normalize(key))) {
        return { needsYou4: validateDerived(candidate[key]) };
      }
    }
  }

  const sectionLists: unknown[] = [trackerOverview.sections, root.sections];
  for (const sections of sectionLists) {
    if (sections === undefined) continue;
    if (!Array.isArray(sections)) throw malformed('trackerOverview.sections must be an array');
    for (const section of sections) {
      if (!isRecord(section)) throw malformed('trackerOverview.sections entries must be objects');
      const label = [section.id, section.title, section.key, section.name, section.label]
        .map((part) => normalize(part))
        .join('');
      if (!label.includes('needsyou')) continue;
      for (const countKey of ['count', 'value', 'badge', 'total']) {
        if (section[countKey] !== undefined) return { needsYou4: validateDerived(section[countKey]) };
      }
      if (section.items !== undefined) {
        if (!Array.isArray(section.items)) throw malformed('Needs you section items must be an array');
        return { needsYou4: section.items };
      }
      return { needsYou4: validateDerived(section) };
    }
  }

  const itemLists: unknown[] = [trackerOverview.items, trackerOverview.tasks, root.items, root.tasks];
  for (const list of itemLists) {
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw malformed('trackerOverview items must be an array');
    const filtered = list.filter((item) => {
      if (!isRecord(item)) return false;
      if (item.needsYou === true || item.needs_you === true) return true;
      const bucket = [item.bucket, item.section, item.lane, item.category, item.status]
        .map((part) => normalize(part))
        .join('');
      return bucket.includes('needsyou');
    });
    return { needsYou4: filtered };
  }

  throw malformed('trackerOverview does not contain a recognizable Needs you 4 derivation');
}
