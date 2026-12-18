export async function executePreserveEmptyOfflineStates(input: Record<string, unknown>, deps: { hub: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const makeError = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== 'object') {
    throw makeError('EMPTY_OVERVIEW', 'summary-tiles missing: no home overview input');
  }
  const offline =
    input['offline'] === true ||
    input['state'] === 'offline' ||
    input['status'] === 'offline' ||
    input['connectivity'] === 'offline' ||
    input['online'] === false;
  let raw: unknown = input['summary-tiles'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj['tiles'])) raw = obj['tiles'];
    else if (Array.isArray(obj['summary-tiles'])) raw = obj['summary-tiles'];
  }
  if (raw === undefined || raw === null || !Array.isArray(raw)) {
    if (offline) throw makeError('OFFLINE', 'offline and summary-tiles missing');
    throw makeError('EMPTY_OVERVIEW', 'summary-tiles missing or not an array');
  }
  const tiles = raw.map((t) => (t && typeof t === 'object' ? { ...(t as Record<string, unknown>) } : t));
  const isEmpty = tiles.length === 0;
  const state = offline ? 'offline' : isEmpty ? 'empty' : 'ready';
  let totalCount = 0;
  for (const t of tiles as Array<Record<string, unknown>>) {
    if (t && typeof t === 'object') {
      const v = typeof t['count'] === 'number' ? (t['count'] as number) : typeof t['value'] === 'number' ? (t['value'] as number) : 0;
      if (Number.isFinite(v)) totalCount += v;
    }
  }
  const homeOverview: Record<string, unknown> = {
    state,
    status: state,
    tiles,
    summaryTiles: tiles,
    'summary-tiles': tiles,
    tileCount: tiles.length,
    totalCount,
    count: totalCount,
    isEmpty,
    empty: isEmpty,
    isOffline: offline,
    offline,
  };
  return { 'home-overview': homeOverview };
}
