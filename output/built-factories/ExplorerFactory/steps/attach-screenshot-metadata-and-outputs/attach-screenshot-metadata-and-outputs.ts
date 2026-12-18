type Rec = Record<string, unknown>;
function isRec(v: unknown): v is Rec { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function asArray(v: unknown): unknown[] { return Array.isArray(v) ? v : []; }
function num(v: unknown): number | undefined { const n = typeof v === 'number' ? v : typeof v === 'string' ? parseInt(v, 10) : NaN; return Number.isFinite(n) ? n : undefined; }
function str(v: unknown): string | undefined { return typeof v === 'string' && v.length > 0 ? v : undefined; }
function fail(code: string, message: string): never { const e = new Error(message) as Error & { code: string }; e.code = code; throw e; }
function revisionOf(r: Rec): string | undefined { return str(r.revision) ?? str(r.gitRevision) ?? str(r.commit) ?? str(r.sha) ?? str(r.headRevision) ?? str(r.contentHash) ?? str(r.hash) ?? (isRec(r.provenance) ? (str(r.provenance.revision) ?? str(r.provenance.commit) ?? str(r.provenance.sha)) : undefined) ?? (isRec(r.revisionProvenance) ? (str(r.revisionProvenance.revision) ?? str(r.revisionProvenance.commit)) : undefined); }
function widthFromPath(r: Rec): number | undefined { const p = str(r.path) ?? str(r.url) ?? str(r.src) ?? str(r.file) ?? ''; const m = p.match(/(1440|768|390)/); return m ? parseInt(m[1], 10) : undefined; }
function collectScreenshots(raw: unknown): Rec[] {
  const out: Rec[] = [];
  const seen = new Set<string>();
  const push = (entry: Rec, width: number, dark: boolean | undefined) => {
    const key = [width, str(entry.path) ?? str(entry.url) ?? str(entry.src) ?? '', revisionOf(entry) ?? '', str(entry.capturedAt) ?? ''].join('|');
    if (seen.has(key)) return; seen.add(key);
    out.push({ ...entry, width, darkMode: dark !== false, revision: revisionOf(entry) ?? null, capturedAt: str(entry.capturedAt) ?? str(entry.captured_at) ?? null });
  };
  const walk = (v: unknown, inheritedWidth?: number, inheritedDark?: boolean): void => {
    if (Array.isArray(v)) { for (const item of v) walk(item, inheritedWidth, inheritedDark); return; }
    if (!isRec(v)) return;
    const ownWidth = num(v.width) ?? num(v.viewportWidth) ?? num(v.viewport_width) ?? num(v.w) ?? (isRec(v.dimensions) ? num(v.dimensions.width) : undefined) ?? (isRec(v.viewport) ? num(v.viewport.width) : undefined) ?? (isRec(v.size) ? num(v.size.width) : undefined) ?? widthFromPath(v);
    const modeStr = (str(v.theme) ?? str(v.mode) ?? str(v.colorScheme) ?? str(v.color_mode) ?? str(v.variant) ?? '').toLowerCase();
    const ownDark: boolean | undefined = v.darkMode === true || v.dark === true || modeStr.includes('dark') ? true : (v.darkMode === false || v.dark === false || modeStr.includes('light') ? false : undefined);
    const width = ownWidth ?? inheritedWidth;
    const dark = ownDark ?? inheritedDark;
    const hasMeta = !!(str(v.path) || str(v.url) || str(v.src) || str(v.file) || str(v.revision) || str(v.capturedAt) || str(v.status) || str(v.contentHash));
    if (Array.isArray(v.widths)) { for (const w of v.widths) { const wn = num(w); if (wn !== undefined) push(v, wn, dark); } }
    else if (width !== undefined && hasMeta) { push(v, width, dark); }
    for (const [k, val] of Object.entries(v)) {
      const kw = /^\d+$/.test(k) ? num(k) : undefined;
      const lk = k.toLowerCase();
      const kd: boolean | undefined = lk.includes('dark') ? true : lk.includes('light') ? false : undefined;
      walk(val, kw ?? width, kd ?? dark);
    }
  };
  walk(raw);
  return out;
}
export async function executeAttachScreenshotMetadataAndOutputs(input: Record<string, unknown>, deps: { read: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const registeredUnits = asArray(input['registered-units'] ?? input['registeredUnits']);
  if (registeredUnits.length === 0) fail('NO_REGISTERED_UNITS', 'registered-units is empty');
  const activeFactories = asArray(input['active-domain-factories-filtered'] ?? input['activeDomainFactoriesFiltered'] ?? input['active-factories']);
  if (activeFactories.length === 0) fail('NO_ACTIVE_FACTORIES', 'active-domain-factories-filtered is empty');
  const usedByLinks = asArray(input['used-by-links'] ?? input['usedByLinks']);
  const statuses = asArray(input['statuses']);
  const requiredWidths = [1440, 768, 390];
  let screenshots = collectScreenshots(input['TestFactory-screenshots'] ?? input['testFactoryScreenshots'] ?? input['screenshots']);
  const present = (list: Rec[]) => new Set(list.filter(s => s.darkMode !== false).map(s => num(s.width)).filter((n): n is number => n !== undefined));
  let have = present(screenshots);
  if (requiredWidths.some(w => !have.has(w))) {
    const fallback: Rec[] = [];
    for (const s of statuses) { if (isRec(s) && isRec(s.screenshotMetadata)) fallback.push(...collectScreenshots(s.screenshotMetadata)); }
    if (fallback.length > 0) { screenshots = [...screenshots, ...fallback]; have = present(screenshots); }
  }
  const darkScreenshots = screenshots.filter(s => s.darkMode !== false && requiredWidths.includes(num(s.width) ?? -1));
  if (requiredWidths.some(w => !have.has(w))) fail('MISSING_SCREENSHOT_METADATA', 'TestFactory-screenshots lacks required dark-mode metadata for widths 1440, 768, and 390');
  const orderedScreenshots = requiredWidths.flatMap(w => darkScreenshots.filter(s => num(s.width) === w));
  const revision = orderedScreenshots.map(revisionOf).find((x): x is string => x !== undefined) ?? null;
  const capturedAt = orderedScreenshots.map(s => str(s.capturedAt)).find((x): x is string => x !== undefined) ?? null;
  const revisions = Array.from(new Set(orderedScreenshots.map(revisionOf).filter((x): x is string => x !== undefined)));
  const provenance: Rec = { revision, revisions, capturedAt, source: 'TestFactory-screenshots', darkMode: true, widths: [...requiredWidths] };
  const statusById = new Map<string, Rec>();
  for (const s of statuses) { if (isRec(s)) { const id = str(s.id) ?? str(s.name); if (id) statusById.set(id, s); } }
  const linksFor = (factoryId: string) => usedByLinks.filter(l => isRec(l) && (str(l.to) === factoryId || str(l.target) === factoryId || str(l.factoryId) === factoryId));
  const statusScreenshot = (st: Rec | undefined) => isRec(st?.screenshotMetadata) ? st.screenshotMetadata : undefined;
  const listCards = activeFactories.filter(isRec).map(f => {
    const id = str(f.id) ?? str(f.name) ?? 'unknown';
    const st = statusById.get(id);
    const links = linksFor(id).filter(isRec);
    const meta: Rec = { ...(statusScreenshot(st) ?? {}), darkMode: true, widths: [...requiredWidths], screenshots: orderedScreenshots, revision, revisions, capturedAt, provenance };
    return { id, name: str(f.name) ?? str(st?.name) ?? id, path: str(f.path) ?? str(st?.path) ?? null, status: str(st?.status) ?? str(f.status) ?? null, mounted: st?.mounted ?? null, built: st?.built ?? null, screenshotMetadata: meta, screenshots: orderedScreenshots, darkModeScreenshots: orderedScreenshots, revisionProvenance: provenance, revision, capturedAt, usedBy: links, usedByLinks: links, unitIds: links.map(l => str(l.unitId) ?? str(l.from) ?? str(l.source)).filter((x): x is string => x !== undefined), units: links };
  });
  const registered = registeredUnits.filter(isRec);
  const detailContracts = activeFactories.filter(isRec).map(f => {
    const id = str(f.id) ?? str(f.name) ?? 'unknown';
    const st = statusById.get(id);
    const links = linksFor(id).filter(isRec);
    const linkedUnitIds = new Set(links.map(l => str(l.unitId) ?? str(l.from) ?? str(l.source)).filter((x): x is string => x !== undefined));
    const units = registered.filter(u => linkedUnitIds.size === 0 || linkedUnitIds.has(str(u.id) ?? ''));
    const meta: Rec = { ...(statusScreenshot(st) ?? {}), darkMode: true, widths: [...requiredWidths], screenshots: orderedScreenshots, revision, revisions, capturedAt, provenance };
    return { id, factoryId: id, name: str(f.name) ?? str(st?.name) ?? id, path: str(f.path) ?? str(st?.path) ?? null, status: str(st?.status) ?? str(f.status) ?? null, mounted: st?.mounted ?? null, built: st?.built ?? null, units, unitContracts: units.map(u => ({ id: str(u.id) ?? null, name: str(u.name) ?? null, path: str(u.path) ?? null, status: str(u.status) ?? null, usedByLinks: links.filter(l => (str(l.unitId) ?? str(l.from) ?? str(l.source)) === str(u.id)), screenshotMetadata: meta, revisionProvenance: provenance })), usedByLinks: links, screenshotMetadata: meta, darkModeScreenshots: orderedScreenshots, screenshots: orderedScreenshots, revisionProvenance: provenance, revision, capturedAt };
  });
  const liveCount = statuses.filter(s => isRec(s) && str(s.status)?.toLowerCase() === 'live').length;
  const overviewCounts: Rec = { registeredUnits: registeredUnits.length, totalRegisteredUnits: registeredUnits.length, activeFactories: activeFactories.length, totalActiveFactories: activeFactories.length, usedByLinks: usedByLinks.length, totalUsedByLinks: usedByLinks.length, statuses: statuses.length, totalStatuses: statuses.length, live: liveCount, liveCount, mounted: statuses.filter(s => isRec(s) && s.mounted === true).length, mountedCount: statuses.filter(s => isRec(s) && s.mounted === true).length, built: statuses.filter(s => isRec(s) && s.built === true).length, builtCount: statuses.filter(s => isRec(s) && s.built === true).length, screenshots: orderedScreenshots.length, screenshotCount: orderedScreenshots.length, darkModeScreenshots: orderedScreenshots.length, widths: [...requiredWidths], darkModeWidths: [...requiredWidths], revision, revisions, capturedAt, revisionProvenance: provenance };
  return { 'overview-counts': overviewCounts, 'list-cards': listCards, 'detail-contracts': detailContracts };
}
