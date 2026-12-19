function fail(code: string): Error {
  const e: any = new Error(code);
  e.code = code;
  return e;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}
function isString(v: unknown): v is string {
  return typeof v === 'string';
}
function hasExactKeys(v: Record<string, unknown>, keys: string[]): boolean {
  const ks = Object.keys(v);
  if (ks.length !== keys.length) return false;
  return keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
}
function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (isRecord(v)) {
    const ks = Object.keys(v).sort();
    return '{' + ks.map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  const s = JSON.stringify(v);
  return s === undefined ? 'undefined' : s;
}
function validDesign(v: unknown): boolean {
  if (!isRecord(v) || !hasExactKeys(v, ['title', 'pages'])) return false;
  if (!isNonEmptyString(v.title)) return false;
  if (!Array.isArray(v.pages) || v.pages.length === 0) return false;
  for (const page of v.pages) {
    if (!isRecord(page) || !hasExactKeys(page, ['id', 'title', 'subtitle', 'layout', 'sections'])) return false;
    if (!isNonEmptyString(page.id) || !isNonEmptyString(page.title) || !isString(page.subtitle)) return false;
    if (page.layout !== 'board' && page.layout !== 'gallery' && page.layout !== 'list') return false;
    if (!Array.isArray(page.sections) || page.sections.length === 0) return false;
    for (const section of page.sections) {
      if (!isRecord(section) || !hasExactKeys(section, ['title', 'records'])) return false;
      if (!isNonEmptyString(section.title)) return false;
      if (!Array.isArray(section.records) || section.records.length === 0) return false;
      for (const record of section.records) {
        if (!isRecord(record) || !hasExactKeys(record, ['title', 'project', 'meta', 'detail', 'action'])) return false;
        if (!isNonEmptyString(record.title) || !isNonEmptyString(record.project) || !isNonEmptyString(record.meta) || !isNonEmptyString(record.detail) || !isNonEmptyString(record.action)) return false;
      }
    }
  }
  return true;
}
const NAV_KEYS = new Set(['href', 'link', 'url', 'route', 'navigate', 'navigateto', 'navigation', 'nav', 'target', 'pageid', 'destination', 'redirect', 'to']);
function hasBrokenNavigation(v: unknown, pageIds: Set<string>): boolean {
  if (Array.isArray(v)) return v.some((item) => hasBrokenNavigation(item, pageIds));
  if (!isRecord(v)) return false;
  for (const key of Object.keys(v)) {
    const val = (v as Record<string, unknown>)[key];
    if (NAV_KEYS.has(key.toLowerCase())) {
      if (typeof val === 'string') {
        const target = val.trim().replace(/^#\/?/, '').replace(/^\//, '');
        if (target.length > 0 && !pageIds.has(target) && !pageIds.has(val)) return true;
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === 'string' && item.trim().length > 0 && !pageIds.has(item) && !pageIds.has(item.trim().replace(/^#\/?/, '').replace(/^\//, ''))) return true;
        }
      }
    }
    if (hasBrokenNavigation(val, pageIds)) return true;
  }
  return false;
}
export async function executeSelfReviewDesign(input: Record<string, unknown>, deps: { ai: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  if (!isRecord(input)) throw fail('INVALID_REQUEST');
  if (!Object.prototype.hasOwnProperty.call(input, 'draftDesign') || !Object.prototype.hasOwnProperty.call(input, 'previousDesign')) throw fail('INVALID_REQUEST');
  const draftDesign: unknown = input.draftDesign;
  const previousDesign: unknown = input.previousDesign;
  if (draftDesign === undefined || draftDesign === null || !isRecord(draftDesign)) throw fail('INVALID_REQUEST');
  if (previousDesign === undefined) throw fail('INVALID_REQUEST');
  if (previousDesign !== null && !isRecord(previousDesign)) throw fail('INVALID_REQUEST');
  if (previousDesign !== null && !validDesign(previousDesign)) throw fail('INVALID_REQUEST');
  const rawPages: unknown = (draftDesign as Record<string, unknown>).pages;
  const pageIds = new Set<string>();
  const idList: string[] = [];
  if (Array.isArray(rawPages)) {
    for (const p of rawPages) {
      if (isRecord(p) && typeof p.id === 'string') { pageIds.add(p.id); idList.push(p.id); }
    }
  }
  if (Array.isArray(rawPages) && rawPages.length === 0) throw fail('BROKEN_NAVIGATION');
  if (hasBrokenNavigation(draftDesign, pageIds)) throw fail('BROKEN_NAVIGATION');
  const seen = new Set<string>();
  for (const id of idList) {
    if (seen.has(id)) throw fail('DUPLICATE_IDS');
    seen.add(id);
  }
  if (Array.isArray(rawPages)) {
    for (const p of rawPages) {
      if (!isRecord(p) || !Array.isArray(p.sections)) continue;
      for (const s of p.sections) {
        if (!isRecord(s) || !Array.isArray(s.records)) continue;
        for (const r of s.records) {
          if (isRecord(r) && (!Object.prototype.hasOwnProperty.call(r, 'action') || typeof r.action !== 'string' || r.action.trim().length === 0)) throw fail('MISSING_MOCK_ACTION');
        }
      }
    }
  }
  if (!validDesign(draftDesign)) throw fail('INVALID_SCHEMA');
  const draft = draftDesign as { title: string; pages: Array<{ id: string }> };
  const draftIds = draft.pages.map((p) => p.id);
  const draftIdSet = new Set<string>(draftIds);
  const previousPages: Array<Record<string, unknown>> = previousDesign === null ? [] : ((previousDesign as { pages: Array<Record<string, unknown>> }).pages as Array<Record<string, unknown>>);
  for (const prev of previousPages) {
    if (typeof prev.id === 'string' && !draftIdSet.has(prev.id)) throw fail('LOST_PAGES');
  }
  const changedPageIds: string[] = [];
  for (const page of draft.pages as unknown as Array<Record<string, unknown>>) {
    const id = page.id as string;
    const prev = previousPages.find((p) => p.id === id);
    if (!prev || canonical(prev) !== canonical(page)) changedPageIds.push(id);
  }
  if (previousDesign !== null && (canonical(previousDesign) === canonical(draftDesign) || changedPageIds.length === 0)) throw fail('NO_CHANGE');
  return { approvedDesign: draftDesign, changedPageIds };
}
