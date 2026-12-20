type CodedError = Error & { code: string };

type CanonicalKind = 'pages' | 'components' | 'appFactories' | 'serverFactories' | 'adapters';

type PlatformInfo = { canonicalId: string; keys: string[] };

type PlacementCollector = {
  refs: string[];
  shared: boolean;
  onlyHere: boolean;
  unknown: boolean;
  notSetUp: boolean;
};

const SHARED_TOKENS: ReadonlySet<string> = new Set([
  'shared',
  'all',
  'allplatforms',
  'everyplatform',
  'multiple',
  'multi',
  'multiplatform',
  'multipleplatforms',
  'sharedacrossplatforms',
  'acrossplatforms'
]);

const ONLY_HERE_TOKENS: ReadonlySet<string> = new Set([
  'onlyhere',
  'local',
  'single',
  'singleplatform',
  'thisplatform',
  'here',
  'onlythisplatform'
]);

const UNKNOWN_TOKENS: ReadonlySet<string> = new Set([
  'unknown',
  'missing',
  'none',
  'unset',
  'undetermined',
  'unspecified',
  'notrecorded'
]);

const NOT_SET_UP_TOKENS: ReadonlySet<string> = new Set([
  'notsetup',
  'notconfigured',
  'unconfigured',
  'notavailable'
]);

const PLACEMENT_FIELDS: string[] = [
  'placement',
  'placements',
  'platformId',
  'platformIds',
  'platforms',
  'runsOn',
  'runOn',
  'runningOn',
  'runsOnPlatforms',
  'sharedOn'
];

function fail(code: string, message: string): never {
  const err = new Error(code + ': ' + message) as CodedError;
  err.code = code;
  throw err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function fieldOf(obj: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (obj[name] !== undefined) {
      return obj[name];
    }
  }
  return undefined;
}

function alnumLower(value: string): string {
  let out = '';
  const lower = value.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    const ch = lower.charAt(i);
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) {
      out += ch;
    }
  }
  return out;
}

function projectOf(obj: Record<string, unknown>): string | null {
  const direct = textOf(fieldOf(obj, ['projectId', 'projectID', 'project_id']));
  if (direct !== null) {
    return direct;
  }
  const nested = obj.project;
  if (isRecord(nested)) {
    return textOf(fieldOf(nested, ['id', 'name']));
  }
  return textOf(nested);
}

function kindFromText(raw: string): CanonicalKind | null {
  const token = alnumLower(raw);
  if (token.length === 0) {
    return null;
  }
  if (token === 'ui' || token === 'widget' || token === 'widgets' || token === 'uicomponent' || token === 'uicomponents') {
    return 'components';
  }
  if (token === 'screen' || token === 'screens' || token === 'webpage' || token === 'webpages') {
    return 'pages';
  }
  if (token.includes('serverfactor')) {
    return 'serverFactories';
  }
  if (token.includes('appfactor') || token.includes('applicationfactor')) {
    return 'appFactories';
  }
  if (token.includes('adapter')) {
    return 'adapters';
  }
  if (token.includes('component')) {
    return 'components';
  }
  if (token.includes('page')) {
    return 'pages';
  }
  return null;
}

function kindOfPart(part: Record<string, unknown>): CanonicalKind | null {
  const direct = textOf(fieldOf(part, ['kind', 'type', 'category', 'partKind', 'itemKind', 'subtype']));
  if (direct !== null) {
    const mapped = kindFromText(direct);
    if (mapped !== null) {
      return mapped;
    }
  }
  const idText = textOf(part.id) ?? '';
  const nameText = textOf(part.name) ?? '';
  return kindFromText(idText + ' ' + nameText);
}

function addToken(raw: string, collector: PlacementCollector): void {
  const norm = alnumLower(raw);
  if (norm.length === 0) {
    collector.unknown = true;
    return;
  }
  if (SHARED_TOKENS.has(norm)) {
    collector.shared = true;
    return;
  }
  if (ONLY_HERE_TOKENS.has(norm)) {
    collector.onlyHere = true;
    return;
  }
  if (UNKNOWN_TOKENS.has(norm)) {
    collector.unknown = true;
    return;
  }
  if (NOT_SET_UP_TOKENS.has(norm)) {
    collector.notSetUp = true;
    return;
  }
  collector.refs.push(raw.trim());
}

function addValue(value: unknown, collector: PlacementCollector): void {
  if (typeof value === 'string' || typeof value === 'number') {
    const text = textOf(value);
    if (text === null) {
      collector.unknown = true;
    } else {
      addToken(text, collector);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      addValue(item, collector);
    }
    return;
  }
  if (isRecord(value)) {
    let handled = false;
    if (value.shared === true || value.isShared === true) {
      collector.shared = true;
      handled = true;
    }
    if (value.onlyHere === true || value.local === true) {
      collector.onlyHere = true;
      handled = true;
    }
    const idValue = textOf(fieldOf(value, ['platformId', 'id', 'name', 'platform']));
    if (idValue !== null) {
      addToken(idValue, collector);
      handled = true;
    }
    for (const name of PLACEMENT_FIELDS) {
      if (value[name] !== undefined) {
        addValue(value[name], collector);
        handled = true;
      }
    }
    if (!handled) {
      collector.unknown = true;
    }
    return;
  }
  collector.unknown = true;
}

export async function executeClassifyParts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const source: Record<string, unknown> = isRecord(input) ? input : {};
  const platformsRaw = fieldOf(source, ['platforms', 'platform']);
  if (!Array.isArray(platformsRaw) || platformsRaw.length === 0) {
    fail('PLATFORM_NOT_SET_UP', 'platforms input is missing or empty and no platform is set up');
  }
  const platformValues: unknown[] = platformsRaw;
  const partsRaw = fieldOf(source, ['parts', 'part', 'items']);
  if (!Array.isArray(partsRaw)) {
    fail('PART_PLACEMENT_UNKNOWN', 'parts input is missing');
  }
  const partValues: unknown[] = partsRaw;
  const projectIds = new Set<string>();
  const platformInfos: PlatformInfo[] = [];
  const platformByKey = new Map<string, string>();
  const allPlatformIds: string[] = [];
  for (const entry of platformValues) {
    if (!isRecord(entry)) {
      fail('PLATFORM_NOT_SET_UP', 'each platform entry must be an object');
    }
    const canonicalId = textOf(fieldOf(entry, ['id', 'name', 'key', 'slug']));
    if (canonicalId === null) {
      fail('PLATFORM_NOT_SET_UP', 'each platform needs an id or a name');
    }
    if (textOf(entry.version) === null) {
      fail('VERSION_NOT_RECORDED', 'platform ' + canonicalId + ' has no recorded version');
    }
    const project = projectOf(entry);
    if (project !== null) {
      projectIds.add(project);
    }
    const keys: string[] = [];
    const keyCandidates: unknown[] = [entry.id, entry.name, entry.placement, entry.platformId];
    for (const candidate of keyCandidates) {
      const text = textOf(candidate);
      if (text !== null) {
        const lower = text.trim().toLowerCase();
        const alnum = alnumLower(text);
        if (!keys.includes(lower)) keys.push(lower);
        if (alnum.length > 0 && !keys.includes(alnum)) keys.push(alnum);
        if (!platformByKey.has(lower)) platformByKey.set(lower, canonicalId);
        if (alnum.length > 0 && !platformByKey.has(alnum)) platformByKey.set(alnum, canonicalId);
      }
    }
    if (!allPlatformIds.includes(canonicalId)) {
      allPlatformIds.push(canonicalId);
    }
    platformInfos.push({ canonicalId, keys });
  }
  const partRecords: Record<string, unknown>[] = [];
  for (const entry of partValues) {
    if (!isRecord(entry)) {
      fail('PART_PLACEMENT_UNKNOWN', 'each part entry must be an object');
    }
    const label = textOf(fieldOf(entry, ['id', 'name'])) ?? 'unnamed part';
    if (textOf(entry.version) === null) {
      fail('VERSION_NOT_RECORDED', 'part ' + label + ' has no recorded version');
    }
    const project = projectOf(entry);
    if (project !== null) {
      projectIds.add(project);
    }
    partRecords.push(entry);
  }
  if (projectIds.size > 1) {
    fail('PROJECT_MISMATCH', 'platforms and parts belong to different projects');
  }
  let defaultPlatformId: string = allPlatformIds[0] ?? '';
  for (const info of platformInfos) {
    const haystack = alnumLower(info.canonicalId + ' ' + info.keys.join(' '));
    if (haystack.includes('platformsfactory')) {
      defaultPlatformId = info.canonicalId;
      break;
    }
  }
  const countsByKind: Record<CanonicalKind, number> = {
    pages: 0,
    components: 0,
    appFactories: 0,
    serverFactories: 0,
    adapters: 0
  };
  const classifiedParts: Record<string, unknown>[] = [];
  for (const part of partRecords) {
    const label = textOf(fieldOf(part, ['id', 'name'])) ?? 'unnamed part';
    const collector: PlacementCollector = { refs: [], shared: false, onlyHere: false, unknown: false, notSetUp: false };
    for (const name of PLACEMENT_FIELDS) {
      if (part[name] !== undefined) {
        addValue(part[name], collector);
      }
    }
    if (part.shared === true || part.isShared === true) {
      collector.shared = true;
    }
    if (part.onlyHere === true || part.local === true) {
      collector.onlyHere = true;
    }
    if (collector.notSetUp) {
      fail('PLATFORM_NOT_SET_UP', 'part ' + label + ' references a platform that is not set up');
    }
    if (collector.refs.length === 0 && !collector.shared && !collector.onlyHere) {
      fail('PART_PLACEMENT_UNKNOWN', 'part ' + label + ' placement cannot be determined');
    }
    const resolved: string[] = [];
    for (const ref of collector.refs) {
      const byAlnum = platformByKey.get(alnumLower(ref));
      const byLower = platformByKey.get(ref.trim().toLowerCase());
      const canonical = byAlnum ?? byLower;
      if (canonical === undefined) {
        fail('PLATFORM_NOT_SET_UP', 'part ' + label + ' references platform ' + ref + ' which is not set up');
      }
      if (!resolved.includes(canonical)) {
        resolved.push(canonical);
      }
    }
    let runsOn: string[];
    if (collector.shared) {
      runsOn = resolved.length > 1 ? resolved.slice() : allPlatformIds.slice();
    } else if (resolved.length > 0) {
      runsOn = resolved.slice();
    } else {
      runsOn = [defaultPlatformId];
    }
    const classification = runsOn.length > 1 ? 'shared' : 'onlyHere';
    const kind = kindOfPart(part);
    if (kind !== null) {
      countsByKind[kind] += 1;
    }
    const classified: Record<string, unknown> = { ...part };
    classified.classification = classification;
    classified.placementClassification = classification;
    classified.isShared = classification === 'shared';
    classified.shared = classification === 'shared';
    classified.platformIds = runsOn.slice();
    classified.runsOn = runsOn.slice();
    classified.normalizedKind = kind ?? 'unknown';
    if (classified.kind === undefined && kind !== null) {
      classified.kind = kind;
    }
    classifiedParts.push(classified);
  }
  const output: Record<string, unknown> = { classifiedParts, countsByKind };
  return output;
}
