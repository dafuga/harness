function fail(code: string): never { const e = new Error(code) as Error & { code: string }; e.code = code; throw e; }
function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function nonEmpty(v: unknown): v is string { return typeof v === 'string' && v.trim().length > 0; }
function stable(v: unknown): string { if (v === null || typeof v !== 'object') return JSON.stringify(v); if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'; const o = v as Record<string, unknown>; return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}'; }
function clone(v: unknown): unknown { return JSON.parse(JSON.stringify(v)); }
export async function executeSelfReviewDesign(input: Record<string, unknown>, deps: { ai: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  if (!isRecord(input)) fail('INVALID_REQUEST');
  const draft = input.draftDesign;
  const prev = input.previousDesign;
  if (!isRecord(draft) || !isRecord(prev)) fail('INVALID_REQUEST');
  if (!Array.isArray(draft.pages) || !Array.isArray(prev.pages)) fail('INVALID_REQUEST');
  if (prev.pages.length === 0) fail('INVALID_REQUEST');
  const prevPages = prev.pages as unknown[];
  for (const p of prevPages) { if (!isRecord(p) || !nonEmpty(p.id)) fail('INVALID_REQUEST'); }
  const pages = draft.pages as unknown[];
  if (pages.length === 0) fail('INVALID_SCHEMA');
  type Page = { id: string; path: string; sections: Record<string, unknown>[]; elements: Record<string, unknown>[]; raw: Record<string, unknown> };
  const norm: Page[] = [];
  const pageIds = new Set<string>();
  const pagePaths = new Set<string>();
  for (const p of pages) {
    if (!isRecord(p)) fail('INVALID_SCHEMA');
    if (!nonEmpty(p.id) || !nonEmpty(p.title) || !nonEmpty(p.path)) fail('INVALID_SCHEMA');
    if (!(p.path as string).startsWith('/')) fail('INVALID_SCHEMA');
    if (!Array.isArray(p.sections)) fail('INVALID_SCHEMA');
    let elements: unknown[] = [];
    if (p.elements !== undefined) { if (!Array.isArray(p.elements)) fail('INVALID_SCHEMA'); elements = p.elements; }
    const sections: Record<string, unknown>[] = [];
    for (const s of p.sections as unknown[]) {
      if (!isRecord(s) || !nonEmpty(s.id) || !nonEmpty(s.title)) fail('INVALID_SCHEMA');
      if (s.mockRecords !== undefined) {
        if (!Array.isArray(s.mockRecords)) fail('INVALID_SCHEMA');
        for (const r of s.mockRecords as unknown[]) { if (!isRecord(r) || !nonEmpty(r.id) || !nonEmpty(r.title)) fail('INVALID_SCHEMA'); if (r.summary !== undefined && typeof r.summary !== 'string') fail('INVALID_SCHEMA'); }
      }
      sections.push(s);
    }
    const els: Record<string, unknown>[] = [];
    for (const el of elements) {
      if (!isRecord(el) || !nonEmpty(el.id) || !nonEmpty(el.type) || !nonEmpty(el.label)) fail('INVALID_SCHEMA');
      if (el.action !== undefined) {
        if (!isRecord(el.action) || !nonEmpty(el.action.type)) fail('INVALID_SCHEMA');
        if (el.action.type === 'navigate' && !nonEmpty(el.action.target)) fail('INVALID_SCHEMA');
      }
      els.push(el);
    }
    pageIds.add(p.id as string); pagePaths.add(p.path as string);
    norm.push({ id: p.id as string, path: p.path as string, sections, elements: els, raw: p });
  }
  if (pageIds.size !== norm.length) fail('DUPLICATE_IDS');
  for (const pg of norm) {
    const secIds = new Set<string>(); const elIds = new Set<string>(); const recIds = new Set<string>();
    for (const s of pg.sections) { if (secIds.has(s.id as string)) fail('DUPLICATE_IDS'); secIds.add(s.id as string); if (Array.isArray(s.mockRecords)) for (const r of s.mockRecords as Record<string, unknown>[]) { if (recIds.has(r.id as string)) fail('DUPLICATE_IDS'); recIds.add(r.id as string); } }
    for (const el of pg.elements) { if (elIds.has(el.id as string)) fail('DUPLICATE_IDS'); elIds.add(el.id as string); }
  }
  for (const p of prevPages) { const id = (p as Record<string, unknown>).id as string; if (!pageIds.has(id)) fail('LOST_PAGES'); }
  for (const pg of norm) {
    for (const el of pg.elements) {
      const mockAction = el.mockAction;
      let navTarget: string | undefined;
      const act = isRecord(el.action) ? el.action : undefined;
      if (act && act.type === 'navigate' && nonEmpty(act.target)) navTarget = act.target as string;
      else if (typeof mockAction === 'string' && mockAction.startsWith('navigate:')) navTarget = mockAction.slice('navigate:'.length).trim();
      if (navTarget !== undefined) {
        const ok = pageIds.has(navTarget) || pagePaths.has(navTarget) || pagePaths.has('/' + navTarget) || pageIds.has(navTarget.replace(/^\//, ''));
        if (!ok || navTarget.length === 0) fail('BROKEN_NAVIGATION');
      }
      if (mockAction !== undefined && !nonEmpty(mockAction)) fail('MISSING_MOCK_ACTION');
      const interactive = ['button', 'link', 'a', 'submit', 'menuitem'].includes((el.type as string).toLowerCase());
      if (el.action !== undefined && (mockAction === undefined || !nonEmpty(mockAction))) fail('MISSING_MOCK_ACTION');
      if (interactive && el.action === undefined && (mockAction === undefined || !nonEmpty(mockAction))) fail('MISSING_MOCK_ACTION');
    }
  }
  const prevById = new Map<string, Record<string, unknown>>();
  for (const p of prevPages) { const r = p as Record<string, unknown>; prevById.set(r.id as string, r); }
  const changedPageIds: string[] = [];
  for (const pg of norm) { const old = prevById.get(pg.id); if (!old || stable(old) !== stable(pg.raw)) changedPageIds.push(pg.id); }
  if (changedPageIds.length === 0) fail('NO_CHANGE');
  return { approvedDesign: clone(draft), changedPageIds };
}
