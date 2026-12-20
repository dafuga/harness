export async function executeMatchSyncedPage(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src = unwrapInput(input);
  checkKeys(src);
  const targets = parseTargets(src['comparison-targets']);
  const currentName = parseCurrentPage(src['current-page']);
  const syncOn = parseSyncMode(src['sync-mode']);
  const pageOverride = parsePageOverride(src['left-page-override']);
  const deviceOverride = parseDeviceOverride(src['left-device-override']);
  const leftPages = extractLeftPages(targets);
  const leftNames = leftPages ? leftPages.map(function (p) { return p.name; }) : [];
  const rightTarget = deriveRightTarget(targets, currentName);
  const deviceName = deviceNameFrom(deviceOverride);
  let chosen: PageInfo | null = null;
  let fallback: Record<string, unknown> | null = null;
  let requestedName: string | null = null;
  let clamped = false;
  if (syncOn) {
    requestedName = rightTarget;
    if (leftPages && leftPages.length > 0) {
      const found = findPage(leftPages, rightTarget);
      if (found) { chosen = found; } else { fallback = makeFallback(rightTarget, currentName, leftNames, deviceOverride, deviceName); }
    } else {
      chosen = { name: rightTarget, id: rightTarget, key: rightTarget, entry: rightTarget };
    }
  } else if (pageOverride.kind === 'index' && pageOverride.index !== null) {
    const oidx = pageOverride.index as number;
    requestedName = currentName;
    if (leftPages && leftPages.length > 0) {
      let idx = oidx;
      if (idx < 0) { idx = 0; clamped = true; }
      if (idx > leftPages.length - 1) { idx = leftPages.length - 1; clamped = true; }
      chosen = leftPages[idx];
    } else {
      chosen = { name: currentName, id: currentName, key: currentName, entry: currentName };
    }
  } else if (pageOverride.kind === 'name' && pageOverride.name !== null) {
    const oname = pageOverride.name as string;
    requestedName = oname;
    if (leftPages && leftPages.length > 0) {
      const found = findPage(leftPages, oname);
      if (found) { chosen = found; } else { chosen = leftPages[0]; clamped = true; }
    } else {
      chosen = { name: oname, id: oname, key: oname, entry: oname };
    }
  } else {
    requestedName = currentName;
    if (leftPages && leftPages.length > 0) {
      const found = findPage(leftPages, currentName);
      if (found) { chosen = found; } else { chosen = leftPages[0]; clamped = true; }
    } else {
      chosen = { name: currentName, id: currentName, key: currentName, entry: currentName };
    }
  }
  let matchingPage: Record<string, unknown> | null = null;
  if (!fallback && chosen) {
    matchingPage = {
      name: chosen.name,
      page: chosen.name,
      pageName: chosen.name,
      leftPage: chosen.name,
      id: chosen.id,
      key: chosen.key,
      device: deviceOverride,
      deviceName: deviceName,
      deviceOverride: deviceOverride,
      leftDeviceOverride: deviceOverride,
      syncMode: syncOn ? 'on' : 'off',
      synced: syncOn,
      rightPage: rightTarget,
      currentPage: currentName
    };
    if (leftPages && leftPages.length > 0) {
      matchingPage['availableLeftPages'] = leftNames;
      matchingPage['leftPages'] = leftNames;
    }
    if (requestedName !== null) { matchingPage['requestedPage'] = requestedName; }
    if (!syncOn && pageOverride.kind === 'name' && pageOverride.name) { matchingPage['leftPageOverride'] = pageOverride.name; }
    if (!syncOn && pageOverride.kind === 'index' && pageOverride.index !== null) { matchingPage['leftPageIndex'] = pageOverride.index; }
    if (clamped) { matchingPage['clamped'] = true; }
  }
  return { 'matching-page': matchingPage, 'not-in-version-fallback': fallback };
}
type PageInfo = { name: string; id: string; key: string; entry: unknown };
type PageOverride = { kind: string; name: string | null; index: number | null };
function fail(message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = 'PAGE_NOT_IN_VERSION';
  throw err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asName(value: unknown): string | null {
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) { return String(value); }
  return null;
}
function nameFromValue(value: unknown): string | null {
  const direct = asName(value);
  if (direct !== null) { return direct; }
  if (isRecord(value)) {
    const keys = ['name', 'page', 'pageName', 'currentPage', 'selectedPage', 'label', 'title', 'id', 'key'];
    for (const k of keys) {
      const n = asName(value[k]);
      if (n !== null) { return n; }
    }
  }
  return null;
}
function firstNameFrom(record: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    if (k in record) {
      const n = nameFromValue(record[k]);
      if (n !== null) { return n; }
    }
  }
  return null;
}
function unwrapInput(input: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(input)) { return fail('input must be an object'); }
  if ('comparison-targets' in input) { return input; }
  const nestedKeys = ['input', 'inputs', '$input'];
  for (const k of nestedKeys) {
    const nested = input[k];
    if (isRecord(nested) && 'comparison-targets' in nested) { return nested; }
  }
  return input;
}
function checkKeys(src: Record<string, unknown>): void {
  const keys = ['comparison-targets', 'current-page', 'sync-mode', 'left-page-override', 'left-device-override'];
  for (const k of keys) {
    if (!(k in src)) { fail('missing required input: ' + k); }
  }
}
function parseTargets(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) { fail('comparison-targets must be an object'); }
  const rec = value as Record<string, unknown>;
  if (Object.keys(rec).length === 0) { fail('comparison-targets must not be empty'); }
  if ('left' in rec) {
    const l = rec['left'];
    if (l === null || typeof l === 'number' || typeof l === 'boolean' || Array.isArray(l)) { fail('invalid left comparison target'); }
  }
  if ('right' in rec) {
    const r = rec['right'];
    if (typeof r === 'number' || typeof r === 'boolean' || Array.isArray(r)) { fail('invalid right comparison target'); }
  }
  return rec;
}
function parseCurrentPage(value: unknown): string {
  if (typeof value === 'string') {
    const t = value.trim();
    if (t.length > 0) { return t; }
    fail('current-page must not be empty');
  }
  if (isRecord(value)) {
    const n = nameFromValue(value);
    if (n !== null) { return n; }
  }
  return fail('invalid current-page');
}
function parseSyncMode(value: unknown): boolean {
  if (typeof value === 'boolean') { return value; }
  if (typeof value === 'number') {
    if (value === 1) { return true; }
    if (value === 0) { return false; }
    fail('invalid sync-mode');
  }
  if (typeof value === 'string') {
    const m = value.trim().toLowerCase();
    const onValues = ['on', 'sync', 'synced', 'synchronized', 'matched', 'enabled', 'true', 'yes', 'y', '1', 'same-page'];
    const offValues = ['off', 'independent', 'unsynced', 'not-synced', 'unmatched', 'disabled', 'false', 'no', 'n', '0', 'manual'];
    if (onValues.indexOf(m) >= 0) { return true; }
    if (offValues.indexOf(m) >= 0) { return false; }
    fail('invalid sync-mode: ' + value);
  }
  if (isRecord(value)) {
    const directKeys = ['synced', 'sync', 'isSynced', 'enabled', 'on'];
    for (const k of directKeys) {
      if (k in value) { return parseSyncMode(value[k]); }
    }
    const modeKeys = ['mode', 'state', 'value', 'status', 'kind'];
    for (const k of modeKeys) {
      if (k in value) {
        const mv = value[k];
        if (typeof mv === 'string' || typeof mv === 'boolean' || typeof mv === 'number') { return parseSyncMode(mv); }
      }
    }
  }
  return fail('invalid sync-mode');
}
function parsePageOverride(value: unknown): PageOverride {
  if (value === null || value === undefined) { return { kind: 'none', name: null, index: null }; }
  if (typeof value === 'string') {
    const t = value.trim();
    if (t.length === 0) { return { kind: 'none', name: null, index: null }; }
    return { kind: 'name', name: t, index: null };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { kind: 'index', name: null, index: Math.trunc(value) };
  }
  if (isRecord(value)) {
    const n = nameFromValue(value);
    if (n !== null) { return { kind: 'name', name: n, index: null }; }
    const idxKeys = ['index', 'pageIndex', 'page_index', 'position'];
    for (const k of idxKeys) {
      const iv = value[k];
      if (typeof iv === 'number' && Number.isFinite(iv)) { return { kind: 'index', name: null, index: Math.trunc(iv) }; }
    }
    if (Object.keys(value).length === 0) { return { kind: 'none', name: null, index: null }; }
  }
  return fail('invalid left-page-override');
}
function parseDeviceOverride(value: unknown): unknown {
  if (value === null || value === undefined) { return null; }
  if (typeof value === 'string') {
    return value.trim().length > 0 ? value : null;
  }
  if (isRecord(value)) { return value; }
  return fail('invalid left-device-override');
}
function deviceNameFrom(value: unknown): string | null {
  if (typeof value === 'string') { return asName(value); }
  if (isRecord(value)) {
    return firstNameFrom(value, ['device', 'deviceName', 'name', 'id', 'key', 'type', 'label']);
  }
  return null;
}
function findPage(pages: PageInfo[], name: string): PageInfo | null {
  for (const p of pages) { if (p.name === name) { return p; } }
  return null;
}
function infoFromEntries(entries: unknown[]): PageInfo[] {
  const out: PageInfo[] = [];
  for (const entry of entries) {
    const n = nameFromValue(entry);
    if (n === null) { continue; }
    let id = n;
    let key = n;
    if (isRecord(entry)) {
      const idn = asName(entry['id']);
      if (idn !== null) { id = idn; }
      const kn = asName(entry['key']);
      if (kn !== null) { key = kn; }
    }
    out.push({ name: n, id: id, key: key, entry: entry });
  }
  return out;
}
function infosFromCandidate(value: unknown): PageInfo[] | null {
  if (Array.isArray(value)) { return infoFromEntries(value); }
  if (isRecord(value)) { return infoFromEntries(Object.keys(value)); }
  if (typeof value === 'string') {
    const n = asName(value);
    if (n !== null) { return [{ name: n, id: n, key: n, entry: value }]; }
  }
  return null;
}
function findPageArray(obj: Record<string, unknown>, depth: number): unknown | null {
  if (depth > 4) { return null; }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (Array.isArray(v) && k.toLowerCase().indexOf('page') >= 0) { return v; }
    if (isRecord(v)) {
      const found = findPageArray(v, depth + 1);
      if (found !== null) { return found; }
    }
  }
  return null;
}
function findNamedArray(obj: Record<string, unknown>, wanted: string[], depth: number): unknown | null {
  if (depth > 4) { return null; }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (wanted.indexOf(k) >= 0 && (Array.isArray(v) || isRecord(v))) { return v; }
    if (isRecord(v)) {
      const found = findNamedArray(v, wanted, depth + 1);
      if (found !== null) { return found; }
    }
    if (Array.isArray(v)) {
      for (const item of v) {
        if (isRecord(item)) {
          const ff = findNamedArray(item, wanted, depth + 1);
          if (ff !== null) { return ff; }
        }
      }
    }
  }
  return null;
}
function extractLeftPages(raw: Record<string, unknown>): PageInfo[] | null {
  const candidates: unknown[] = [];
  const leftRaw = raw['left'];
  if (isRecord(leftRaw)) {
    const lk = ['pages', 'availablePages', 'pageNames', 'availableLeftPages', 'leftPages', 'pageList', 'availablePageNames', 'page_names'];
    for (const k of lk) { if (k in leftRaw) { candidates.push(leftRaw[k]); } }
    const foundLeft = findPageArray(leftRaw, 0);
    if (foundLeft !== null) { candidates.push(foundLeft); }
  }
  const tk = ['leftPages', 'availableLeftPages', 'leftPageNames', 'pagesLeft', 'leftPageList'];
  for (const k of tk) { if (k in raw) { candidates.push(raw[k]); } }
  const foundNamed = findNamedArray(raw, ['leftPages', 'availableLeftPages', 'leftPageNames', 'availablePages'], 0);
  if (foundNamed !== null) { candidates.push(foundNamed); }
  if ('pages' in raw) { candidates.push(raw['pages']); }
  for (const c of candidates) {
    const infos = infosFromCandidate(c);
    if (infos !== null && infos.length > 0) { return infos; }
  }
  if (isRecord(leftRaw)) {
    const sn = firstNameFrom(leftRaw, ['page', 'pageName', 'currentPage', 'selectedPage']);
    if (sn !== null) { return [{ name: sn, id: sn, key: sn, entry: sn }]; }
  }
  return null;
}
function deriveRightTarget(raw: Record<string, unknown>, currentName: string): string {
  const rightRaw = raw['right'];
  if (isRecord(rightRaw)) {
    const n = firstNameFrom(rightRaw, ['page', 'pageName', 'currentPage', 'selectedPage', 'current_page', 'page_name']);
    if (n !== null) { return n; }
  }
  const direct = firstNameFrom(raw, ['rightPage', 'right-page', 'page', 'pageName', 'currentPage', 'current-page']);
  if (direct !== null) { return direct; }
  return currentName;
}
function makeFallback(target: string, currentName: string, leftNames: string[], deviceOverride: unknown, deviceName: string | null): Record<string, unknown> {
  return {
    name: target,
    page: target,
    pageName: target,
    requestedPage: target,
    rightPage: target,
    currentPage: currentName,
    reason: 'PAGE_NOT_IN_VERSION',
    code: 'PAGE_NOT_IN_VERSION',
    availableLeftPages: leftNames,
    availablePages: leftNames,
    leftPages: leftNames,
    pageNames: leftNames,
    device: deviceOverride,
    deviceName: deviceName,
    deviceOverride: deviceOverride,
    leftDeviceOverride: deviceOverride,
    syncMode: 'on',
    synced: true
  };
}
