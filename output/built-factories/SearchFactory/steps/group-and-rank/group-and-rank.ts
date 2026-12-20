export async function executeGroupAndRank(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const codedError = (code: string, message: string): Error & { code: string } => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const stringValue = (value: unknown): string => (typeof value === 'string' ? value : '');
  const numberValue = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  if (!isRecord(input)) {
    throw codedError('NO_MATCHES', 'GroupAndRank requires an input object.');
  }
  const offline = input.offline === true || input.offline === 'true';
  const queryCandidates: unknown[] = [input.query, input.q, input.searchTerm, input.search, input.term];
  let terms: string[] = [];
  for (const candidate of queryCandidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      terms = candidate.toLowerCase().split(/\s+/).filter((term) => term.length > 0);
      break;
    }
  }
  let rawEntries: unknown[];
  let offlineFallback = false;
  if (offline) {
    const cached = input.cachedEntries;
    if (!Array.isArray(cached) || cached.length === 0) {
      throw codedError('SERVER_OFFLINE', 'Server is offline and no cached entries are available.');
    }
    rawEntries = cached;
    offlineFallback = true;
  } else {
    const results = input.results;
    if (!Array.isArray(results) || results.length === 0) {
      throw codedError('NO_MATCHES', 'No matches to group and rank.');
    }
    rawEntries = results;
  }
  const normalizeEntry = (value: unknown, index: number): Record<string, unknown> => {
    if (!isRecord(value)) {
      const label = typeof value === 'string' && value.trim().length > 0 ? value : 'entry ' + String(index + 1);
      const fallback: Record<string, unknown> = { rank: index + 1, group: 'other', kind: 'other', title: label, text: label };
      if (terms.length > 0) {
        fallback.score = terms.some((term) => label.toLowerCase().includes(term)) ? 1 : 0;
      }
      return fallback;
    }
    const entry: Record<string, unknown> = { ...value };
    const kind = stringValue(value.kind) || stringValue(value.group) || 'other';
    entry.kind = kind;
    entry.group = stringValue(value.group) || kind;
    const title = stringValue(value.title) || stringValue(value.text);
    const text = stringValue(value.text) || stringValue(value.title);
    if (title.length > 0) entry.title = title;
    if (text.length > 0) entry.text = text;
    if (numberValue(value.rank) === undefined) entry.rank = index + 1;
    if (numberValue(value.score) === undefined && terms.length > 0) {
      const haystack = (title + ' ' + text + ' ' + kind).toLowerCase();
      const hits = terms.filter((term) => haystack.includes(term)).length;
      entry.score = hits / terms.length;
    }
    return entry;
  };
  let entries = rawEntries.map((value, index) => normalizeEntry(value, index));
  if (offline && terms.length > 0) {
    entries = entries.filter((entry) => {
      const haystack = (stringValue(entry.title) + ' ' + stringValue(entry.text) + ' ' + stringValue(entry.kind) + ' ' + stringValue(entry.group)).toLowerCase();
      return terms.some((term) => haystack.includes(term));
    });
    if (entries.length === 0) {
      throw codedError('NO_MATCHES', 'No matches found in cached entries.');
    }
  }
  if (entries.length === 0) {
    throw codedError('NO_MATCHES', 'No matches to group and rank.');
  }
  const compareEntries = (a: Record<string, unknown>, b: Record<string, unknown>): number => {
    const scoreA = numberValue(a.score) ?? 0;
    const scoreB = numberValue(b.score) ?? 0;
    if (scoreB !== scoreA) return scoreB - scoreA;
    const rankA = numberValue(a.rank) ?? Number.MAX_SAFE_INTEGER;
    const rankB = numberValue(b.rank) ?? Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    const labelA = stringValue(a.title) || stringValue(a.text);
    const labelB = stringValue(b.title) || stringValue(b.text);
    return labelA.localeCompare(labelB);
  };
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const entry of entries) {
    const key = stringValue(entry.kind) || stringValue(entry.group) || 'other';
    entry.kind = key;
    if (stringValue(entry.group).length === 0) entry.group = key;
    const existing = groups.get(key);
    if (existing) existing.push(entry);
    else groups.set(key, [entry]);
  }
  for (const list of groups.values()) list.sort(compareEntries);
  const orderedKeys = Array.from(groups.keys()).sort((keyA, keyB) => {
    const listA = groups.get(keyA) ?? [];
    const listB = groups.get(keyB) ?? [];
    const topA = (listA[0] ?? {}) as Record<string, unknown>;
    const topB = (listB[0] ?? {}) as Record<string, unknown>;
    const compared = compareEntries(topA, topB);
    return compared !== 0 ? compared : keyA.localeCompare(keyB);
  });
  const grouped: Record<string, Record<string, unknown>[]> = {};
  for (const key of orderedKeys) grouped[key] = groups.get(key) ?? [];
  const firstKey = orderedKeys[0] as string | undefined;
  const firstList = firstKey ? grouped[firstKey] : undefined;
  const best = firstList && firstList.length > 0 ? firstList[0] as Record<string, unknown> : undefined;
  if (!best) throw codedError('NO_MATCHES', 'No matches to group and rank.');
  const suggestion = stringValue(best.title) || stringValue(best.text) || stringValue(best.kind) || 'other';
  return { 'grouped-results': grouped, offlineFallback, suggestion };
}
