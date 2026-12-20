type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function asStr(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}
function asList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(asStr).filter(Boolean);
  const s = asStr(v).trim();
  return s ? [s] : [];
}
function canon(v: unknown): string {
  return asStr(v).toLowerCase().replace(/[^a-z0-9]/g, '');
}
function canonKind(v: unknown): string {
  const c = canon(v);
  if (c === 'page' || c === 'pages') return 'pages';
  if (c === 'component' || c === 'components') return 'components';
  if (c === 'appfactory' || c === 'appfactories') return 'appfactories';
  if (c === 'serverfactory' || c === 'serverfactories') return 'serverfactories';
  if (c === 'adapter' || c === 'adapters') return 'adapters';
  if (c === 'platform' || c === 'platforms') return 'platforms';
  return c;
}
function boolVal(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}
function numVal(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
export async function executePresentPlatforms(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('PLATFORM_NOT_SET_UP', 'chosenPlatform is missing');
  const chosenRaw: unknown = input.chosenPlatform;
  let chosenId = '';
  let chosenProject = '';
  let chosenName = '';
  if (typeof chosenRaw === 'string') {
    chosenId = chosenRaw.trim();
  } else if (isRec(chosenRaw)) {
    chosenId = asStr(chosenRaw.id || chosenRaw.platformId || chosenRaw.name).trim();
    chosenProject = asStr(chosenRaw.projectId).trim();
    chosenName = asStr(chosenRaw.name).trim();
  } else if (typeof chosenRaw === 'number') {
    chosenId = String(chosenRaw);
  }
  if (!chosenId) fail('PLATFORM_NOT_SET_UP', 'chosenPlatform is missing and must identify a platform');
  if (!Array.isArray(input.classifiedParts)) fail('PART_PLACEMENT_UNKNOWN', 'classifiedParts is missing');
  if (!Array.isArray(input.platformVersions)) fail('VERSION_NOT_RECORDED', 'platformVersions is missing');
  if (!isRec(input.countsByKind)) fail('VERSION_NOT_RECORDED', 'countsByKind is missing');
  const classifiedParts: Rec[] = (input.classifiedParts as unknown[]).filter(isRec);
  const platformVersions: Rec[] = (input.platformVersions as unknown[]).filter(isRec);
  const countsByKind: Rec = input.countsByKind;
  const projects = new Set<string>();
  if (chosenProject) projects.add(chosenProject);
  for (const p of classifiedParts) {
    const x = asStr(p.projectId).trim();
    if (x) projects.add(x);
  }
  for (const v of platformVersions) {
    const x = asStr(v.projectId).trim();
    if (x) projects.add(x);
  }
  if (projects.size > 1) fail('PROJECT_MISMATCH', 'classifiedParts and platformVersions belong to different projects');
  let projectId = '';
  projects.forEach((v) => { projectId = v; });
  const versionByPlatform = new Map<string, Rec>();
  for (const v of platformVersions) {
    const pid = asStr(v.platformId || v.id).trim();
    if (!pid) continue;
    const existing = versionByPlatform.get(pid);
    const existingVersion = existing ? asStr(existing.version || existing.platformVersion) : '';
    const curVersion = asStr(v.version || v.platformVersion);
    if (!existing || (!existingVersion && curVersion)) versionByPlatform.set(pid, v);
  }
  const versionOf = (entry: Rec | undefined): string => (entry ? asStr(entry.version || entry.platformVersion) : '');
  const isRecorded = (entry: Rec | undefined): boolean => {
    if (!entry || !versionOf(entry)) return false;
    const s = canon(entry.status);
    return s !== 'notrecorded' && s !== 'missing' && s !== 'notsetup';
  };
  const partPlatformsOf = (p: Rec): string[] => {
    const out: string[] = [];
    const add = (id: string): void => {
      const t = id.trim();
      if (t && !out.includes(t)) out.push(t);
    };
    for (const id of asList(p.platformIds)) add(id);
    for (const id of asList(p.runsOn)) add(id);
    add(asStr(p.platformId));
    add(asStr(p.placement));
    add(asStr(p.partPlacement));
    add(asStr(p.platform));
    return out;
  };
  const partKind = (p: Rec): string => asStr(p.normalizedKind || p.kind || p.type || p.category) || 'unknown';
  const partShared = (p: Rec): boolean => {
    const a = boolVal(p.isShared);
    if (a !== undefined) return a;
    const b = boolVal(p.shared);
    if (b !== undefined) return b;
    return canon(p.classification || p.placementClassification || p.scope) === 'shared';
  };
  const partClassification = (p: Rec): string => {
    const c = asStr(p.classification || p.placementClassification).trim();
    if (c) return c;
    return partShared(p) ? 'shared' : 'onlyHere';
  };
  const kindRaw = input.kind === undefined || input.kind === null ? '' : asStr(input.kind).trim();
  const kindCanon = canonKind(kindRaw);
  const noKind = !kindRaw || kindCanon === 'all' || kindCanon === 'any';
  const scopeCanon = canon(input.scope);
  const scopeKind = scopeCanon === 'shared' ? 'shared' : scopeCanon === 'onlyhere' || scopeCanon === 'only' ? 'onlyHere' : 'all';
  const needle = asStr(input.searchText).trim().toLowerCase();
  const passes = (p: Rec): boolean => {
    if (!noKind && canonKind(partKind(p)) !== kindCanon) return false;
    if (scopeKind === 'shared' && !partShared(p)) return false;
    if (scopeKind === 'onlyHere' && partShared(p)) return false;
    if (needle) {
      const hay = [asStr(p.id), asStr(p.name), asStr(p.placement), asStr(p.partPlacement), partKind(p), partClassification(p), ...partPlatformsOf(p)].join(' ').toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  };
  const filteredParts = classifiedParts.filter(passes);
  const platformIdsAll: string[] = [];
  const addPid = (id: string): void => {
    const t = id.trim();
    if (t && !platformIdsAll.includes(t)) platformIdsAll.push(t);
  };
  addPid(chosenId);
  for (const v of platformVersions) addPid(asStr(v.platformId || v.id));
  for (const p of classifiedParts) for (const id of partPlatformsOf(p)) addPid(id);
  const cardFor = (pid: string): Rec => {
    const entry = versionByPlatform.get(pid);
    const recorded = isRecorded(entry);
    const setUp = !!entry;
    const status = !setUp ? 'not-set-up' : recorded ? 'recorded' : 'not-recorded';
    const referencing = classifiedParts.filter((p) => partPlatformsOf(p).includes(pid));
    const filteredRef = filteredParts.filter((p) => partPlatformsOf(p).includes(pid));
    const version = versionOf(entry) || null;
    const firstPart = referencing[0];
    const commitOf = (keys: string[]): string | null => {
      if (!entry) return null;
      for (const k of keys) {
        const val = asStr(entry[k]).trim();
        if (val) return val;
      }
      return null;
    };
    return {
      id: pid,
      platformId: pid,
      name: asStr(entry?.name) || (pid === chosenId && chosenName ? chosenName : pid),
      projectId: asStr(entry?.projectId) || projectId || null,
      placement: asStr(entry?.placement || entry?.partPlacement) || (firstPart ? asStr(firstPart.placement || firstPart.partPlacement) : '') || pid,
      version: version,
      platformVersion: version,
      commit: commitOf(['commit', 'recordCommit', 'platformCommit']),
      platformCommit: commitOf(['platformCommit', 'commit', 'recordCommit']),
      recordCommit: commitOf(['recordCommit', 'commit']),
      date: entry?.date ?? null,
      recordedAt: entry ? entry.recordedAt ?? entry.date ?? null : null,
      stale: entry ? boolVal(entry.stale) ?? false : false,
      status: status,
      isSetUp: setUp,
      setUp: setUp,
      isNotSetUp: !setUp,
      notSetUp: !setUp,
      isRecorded: recorded,
      recorded: recorded,
      isVersionRecorded: recorded,
      versionNotRecorded: !recorded,
      notRecorded: !recorded,
      isChosen: pid === chosenId,
      chosen: pid === chosenId,
      partCount: referencing.length,
      filteredPartCount: filteredRef.length,
      sharedPartCount: referencing.filter(partShared).length,
      onlyHerePartCount: referencing.filter((p) => !partShared(p)).length,
      displayState: 'displayed',
      state: 'displayed'
    };
  };
  const platformCards = platformIdsAll.map(cardFor).sort((a, b) => {
    const ac = a.isChosen === true ? 0 : 1;
    const bc = b.isChosen === true ? 0 : 1;
    if (ac !== bc) return ac - bc;
    return asStr(a.name).localeCompare(asStr(b.name)) || asStr(a.id).localeCompare(asStr(b.id));
  });
  const canonicalKinds = ['pages', 'components', 'appFactories', 'serverFactories', 'adapters'];
  const countKeys = [...canonicalKinds.filter((k) => Object.prototype.hasOwnProperty.call(countsByKind, k)), ...Object.keys(countsByKind).filter((k) => !canonicalKinds.includes(k)).sort()];
  const countsTable: Rec[] = [];
  for (const k of countKeys) {
    countsTable.push({
      kind: k,
      label: k,
      count: numVal(countsByKind[k]),
      filteredCount: filteredParts.filter((p) => canonKind(partKind(p)) === canonKind(k)).length,
      isSelected: !noKind && canonKind(k) === kindCanon,
      displayState: 'displayed'
    });
  }
  const unknownFiltered = filteredParts.filter((p) => canonKind(partKind(p)) === 'unknown').length;
  if (unknownFiltered > 0 && !countKeys.some((k) => canonKind(k) === 'unknown')) {
    countsTable.push({
      kind: 'unknown',
      label: 'unknown',
      count: unknownFiltered,
      filteredCount: unknownFiltered,
      isSelected: !noKind && kindCanon === 'unknown',
      displayState: 'displayed'
    });
  }
  const totalCount = countKeys.reduce((sum, k) => sum + numVal(countsByKind[k]), 0);
  countsTable.push({
    kind: 'total',
    label: 'total',
    count: totalCount,
    filteredCount: filteredParts.length,
    isSelected: false,
    displayState: 'displayed'
  });
  const enrichPart = (p: Rec): Rec => {
    const pids = partPlatformsOf(p);
    const placement = asStr(p.placement || p.partPlacement).trim();
    const placementUnknown = !placement || canon(placement) === 'unknown';
    const kindName = partKind(p);
    const unknown = placementUnknown || canonKind(kindName) === 'unknown' || canon(p.classification) === 'unknown';
    const shared = partShared(p);
    const entries: Rec[] = [];
    for (const id of pids) {
      const e = versionByPlatform.get(id);
      if (e) entries.push(e);
    }
    const versionNotRecorded = pids.length === 0 || pids.some((id) => !isRecorded(versionByPlatform.get(id)));
    const notSetUp = pids.length === 0 || pids.some((id) => !versionByPlatform.has(id));
    return {
      ...p,
      platformIds: pids,
      platforms: pids,
      runsOn: Array.isArray(p.runsOn) ? p.runsOn : pids,
      normalizedKind: kindName,
      kind: kindName,
      classification: partClassification(p),
      placementClassification: asStr(p.placementClassification || p.classification) || partClassification(p),
      isShared: shared,
      shared: shared,
      isUnknown: unknown,
      unknown: unknown,
      placementUnknown: placementUnknown,
      isPlacementUnknown: placementUnknown,
      placementKnown: !placementUnknown,
      platformVersions: entries,
      versions: entries,
      versionNotRecorded: versionNotRecorded,
      notRecorded: versionNotRecorded,
      isVersionRecorded: !versionNotRecorded,
      notSetUp: notSetUp,
      isNotSetUp: notSetUp,
      onChosenPlatform: pids.includes(chosenId),
      displayState: 'displayed',
      state: 'displayed'
    };
  };
  const platformParts = filteredParts.filter((p) => partPlatformsOf(p).includes(chosenId)).map(enrichPart);
  const partPlatforms = filteredParts.map((p) => {
    const enriched = enrichPart(p);
    const pids = partPlatformsOf(p);
    return {
      ...enriched,
      partId: asStr(p.id) || null,
      partName: asStr(p.name) || asStr(p.id) || null,
      chosenPlatform: chosenId,
      isOnChosenPlatform: pids.includes(chosenId),
      platformDetails: pids.map(cardFor),
      platformEntries: pids.map(cardFor)
    };
  });
  return {
    platformCards: platformCards,
    countsTable: countsTable,
    platformParts: platformParts,
    partPlatforms: partPlatforms
  };
}
