type ErrorCode = 'ENVIRONMENT_ASLEEP' | 'APP_NOT_SHOWN_IN_HUB' | 'NOT_LIVE' | 'UNAUTHORIZED_ACCESS';
type TerminalState = 'ready' | 'asleep' | 'not-live' | 'secure-browser';

interface ProjectView {
  record: Record<string, unknown>;
  id: string;
  name: string;
  baseAddress: string | null;
  secureBrowser: boolean;
}

interface EnvironmentView {
  record: Record<string, unknown>;
  id: string;
  name: string;
  version: string | number | null;
  revision: string | number | null;
  address: string | null;
  secureBrowser: boolean;
  asleep: boolean;
  notLive: boolean;
  accessDenied: boolean;
}

const ADDRESS_KEYS = ['address', 'url', 'viewerUrl', 'viewerAddress', 'targetUrl', 'targetAddress', 'endpoint', 'location', 'link', 'href'];

function fail(code: ErrorCode, message: string): never {
  const error = new Error(message) as Error & { code: ErrorCode };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function scalar(value: unknown): string | number | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function firstScalar(record: Record<string, unknown>, keys: string[]): string | number | null {
  for (const key of keys) {
    const found = scalar(record[key]);
    if (found !== null) return found;
  }
  return null;
}

function firstText(record: Record<string, unknown>, keys: string[]): string | null {
  const found = firstScalar(record, keys);
  return found === null ? null : String(found);
}

function boolValue(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const found = record[key];
    if (typeof found === 'boolean') return found;
    if (typeof found === 'string') {
      const word = found.trim().toLowerCase();
      if (word === 'true') return true;
      if (word === 'false') return false;
    }
  }
  return undefined;
}

function normalizedWord(value: string | null): string {
  return value === null ? '' : value.trim().toLowerCase().replace(/_/g, '-');
}

function looksLikeAddress(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.includes('://') || (trimmed.includes('.') && !trimmed.includes(' '));
}

function hostOf(value: string): string {
  let rest = value.trim();
  const schemeAt = rest.indexOf('://');
  if (schemeAt >= 0) rest = rest.slice(schemeAt + 3);
  rest = rest.split('/')[0].split('?')[0].split('#')[0];
  rest = rest.split(':')[0];
  return rest.trim().toLowerCase();
}

function stringList(record: Record<string, unknown>, keys: string[]): string[] {
  for (const key of keys) {
    const found = record[key];
    if (Array.isArray(found)) {
      const out: string[] = [];
      for (const item of found) {
        if (isRecord(item)) {
          const itemText = firstText(item, ['id', 'environmentId', 'name', 'environment', 'host', ...ADDRESS_KEYS]);
          if (itemText !== null) out.push(itemText);
        } else {
          const itemScalar = scalar(item);
          if (itemScalar !== null) out.push(String(itemScalar));
        }
      }
      if (out.length > 0) return out;
    } else {
      const foundScalar = scalar(found);
      if (foundScalar !== null) return [String(foundScalar)];
    }
  }
  return [];
}

function hasToken(word: string, tokens: string[]): boolean {
  return tokens.some((token) => word === token || word.includes(token));
}

function projectView(raw: unknown): ProjectView {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const text = raw.trim();
    return { record: { id: text, name: text }, id: text, name: text, baseAddress: looksLikeAddress(text) ? text : null, secureBrowser: false };
  }
  if (!isRecord(raw)) {
    fail('UNAUTHORIZED_ACCESS', 'project is missing or has an unsupported shape');
  }
  const id = firstText(raw, ['id', 'projectId', 'slug', 'name', 'title']) ?? 'project';
  const name = firstText(raw, ['name', 'title', 'label', 'id', 'projectId']) ?? id;
  const factoryWord = normalizedWord(firstText(raw, ['factory', 'serverFactory', 'viewerFactory', 'factoryType', 'browserType', 'viewerKind', 'type']));
  const secureBrowser = boolValue(raw, ['secureBrowser', 'secure_browser', 'useSecureBrowser']) === true || factoryWord.includes('secure');
  return { record: raw, id, name, baseAddress: firstText(raw, ['baseUrl', 'baseAddress', 'origin', 'hostUrl', ...ADDRESS_KEYS, 'host', 'hostname']), secureBrowser };
}

function environmentView(raw: unknown, index: number, fallbackId?: string): EnvironmentView {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const text = String(raw).trim();
    if (text.length === 0) {
      fail('NOT_LIVE', 'environment entry is missing');
    }
    const address = looksLikeAddress(text) ? text : null;
    return { record: { id: text, name: text, address }, id: text, name: text, version: null, revision: null, address, secureBrowser: false, asleep: false, notLive: false, accessDenied: false };
  }
  if (!isRecord(raw)) {
    fail('NOT_LIVE', 'environment entry has an unsupported shape');
  }
  const id = firstText(raw, ['id', 'environmentId', 'environment', 'envId', 'key', 'name', 'title']) ?? fallbackId ?? `environment-${index + 1}`;
  const name = firstText(raw, ['name', 'title', 'label', 'environment', 'id']) ?? id;
  const version = firstScalar(raw, ['version', 'appVersion', 'releaseVersion', 'envVersion']);
  const explicitRevision = firstScalar(raw, ['revision', 'rev', 'environmentRevision', 'releaseRevision', 'buildRevision']);
  const revision = explicitRevision ?? version;
  const address = firstText(raw, [...ADDRESS_KEYS, 'hostUrl', 'host', 'hostname', 'domain']);
  const statusWord = normalizedWord(firstText(raw, ['status', 'state', 'lifecycle', 'runtimeState', 'accessState', 'phase']));
  const factoryWord = normalizedWord(firstText(raw, ['factory', 'serverFactory', 'viewerFactory', 'factoryType', 'browserType', 'viewerKind', 'type']));
  const secureBrowser = boolValue(raw, ['secureBrowser', 'secure_browser', 'useSecureBrowser']) === true || statusWord === 'secure-browser' || factoryWord.includes('secure');
  const asleepFlag = boolValue(raw, ['asleep', 'isAsleep', 'hibernated', 'isHibernated', 'suspended', 'isSuspended']);
  const asleep = asleepFlag === true || hasToken(statusWord, ['asleep', 'sleeping', 'hibernate', 'hibernated', 'suspended', 'standby']);
  const liveFlag = boolValue(raw, ['live', 'isLive', 'online', 'isOnline']);
  const notLiveStatus = hasToken(statusWord, ['not-live', 'not live', 'offline', 'stopped', 'stop', 'draft', 'unpublished', 'archived', 'disabled', 'inactive', 'terminated', 'unavailable', 'not-running', 'not running', 'error', 'failed']);
  const notLive = !asleep && (liveFlag === false || notLiveStatus);
  const accessDenied = boolValue(raw, ['accessDenied', 'accessBlocked', 'blocked']) === true || boolValue(raw, ['accessGranted', 'hasAccess', 'canAccess']) === false;
  return { record: raw, id, name, version, revision, address, secureBrowser, asleep, notLive, accessDenied };
}

function terminalState(view: EnvironmentView, projectSecure: boolean): TerminalState {
  if (view.asleep) return 'asleep';
  if (view.notLive) return 'not-live';
  if (view.secureBrowser || projectSecure) return 'secure-browser';
  return 'ready';
}

function checkAllowedHosts(project: ProjectView, values: string[]): void {
  const allowedHosts = stringList(project.record, ['allowedHosts', 'authorizedHosts']);
  if (allowedHosts.length === 0) return;
  const allowed = allowedHosts.map((host) => hostOf(host)).filter((host) => host.length > 0);
  for (const value of values) {
    if (!looksLikeAddress(value)) continue;
    const host = hostOf(value);
    if (host.length > 0 && !allowed.includes(host)) {
      fail('UNAUTHORIZED_ACCESS', 'project host is not authorized for the chosen environment');
    }
  }
}

function assertProjectAuthorized(project: ProjectView, identifiers: string[]): void {
  const record = project.record;
  if (boolValue(record, ['authorized', 'isAuthorized', 'hasAccess', 'canAccess', 'accessGranted']) === false) {
    fail('UNAUTHORIZED_ACCESS', 'project access is not authorized for this environment');
  }
  if (boolValue(record, ['accessDenied', 'accessBlocked', 'blocked']) === true) {
    fail('UNAUTHORIZED_ACCESS', 'project access is not authorized for this environment');
  }
  const accessWord = normalizedWord(firstText(record, ['access', 'permission', 'accessLevel']));
  if (['denied', 'unauthorized', 'no-access', 'none', 'blocked', 'forbidden'].includes(accessWord)) {
    fail('UNAUTHORIZED_ACCESS', 'project access is not authorized for this environment');
  }
  const lowered = identifiers.map((item) => item.trim().toLowerCase());
  const allowedEnvironments = stringList(record, ['allowedEnvironmentIds', 'authorizedEnvironmentIds', 'allowedEnvironments', 'authorizedEnvironments']);
  if (allowedEnvironments.length > 0 && lowered.length > 0) {
    const allowed = allowedEnvironments.map((item) => item.trim().toLowerCase());
    if (!lowered.some((item) => allowed.includes(item))) {
      fail('UNAUTHORIZED_ACCESS', 'project is not authorized for the chosen environment');
    }
  }
  checkAllowedHosts(project, identifiers);
}

function assertShownInHub(project: ProjectView): void {
  const record = project.record;
  if (boolValue(record, ['shownInHub', 'isShownInHub', 'visibleInHub', 'isVisibleInHub', 'hubVisible', 'inHub', 'appShownInHub']) === false) {
    fail('APP_NOT_SHOWN_IN_HUB', 'app is not shown in hub');
  }
  const visibility = normalizedWord(firstText(record, ['hubVisibility', 'visibility', 'hubStatus', 'shownInHubState']));
  const status = normalizedWord(firstText(record, ['status', 'state']));
  if (hasToken(visibility, ['not-shown', 'hidden', 'not-in-hub']) || status.includes('not-shown') || status.includes('not shown')) {
    fail('APP_NOT_SHOWN_IN_HUB', 'app is not shown in hub');
  }
}

function chosenIdentifiers(raw: unknown): string[] {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const text = String(raw).trim();
    return text.length > 0 ? [text] : [];
  }
  if (isRecord(raw)) {
    const keys = ['id', 'environmentId', 'environment', 'envId', 'key', 'name', 'title', ...ADDRESS_KEYS, 'host'];
    const out: string[] = [];
    for (const key of keys) {
      const found = scalar(raw[key]);
      if (found !== null) {
        const text = String(found);
        if (!out.includes(text)) out.push(text);
      }
    }
    return out;
  }
  return [];
}

function revisionNumber(view: EnvironmentView): number | null {
  const candidates: Array<string | number | null> = [view.revision, view.version];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      const parsed = Number(candidate.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function resolveChosenEnvironment(raw: unknown, views: EnvironmentView[], project: ProjectView): EnvironmentView | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < views.length) {
    const byIndex = views[raw];
    if (byIndex.id !== String(raw)) return byIndex;
  }
  const identifiers = chosenIdentifiers(raw).map((item) => item.trim().toLowerCase());
  if (identifiers.length === 0) return null;
  let pool = views.filter((view) => {
    const candidates = [view.id, view.name, view.address ?? ''].map((item) => item.trim().toLowerCase());
    return candidates.some((candidate) => candidate.length > 0 && identifiers.includes(candidate));
  });
  if (pool.length === 0) return null;
  const wantedRevision = firstScalar(project.record, ['revision', 'expectedRevision', 'environmentRevision', 'viewerRevision']);
  if (wantedRevision !== null) {
    const sameRevision = pool.filter((view) => String(view.revision ?? view.version ?? '') === String(wantedRevision));
    if (sameRevision.length > 0) pool = sameRevision;
  }
  // A revision miss falls through to the highest revision in the pool, so a retry is stable.
  let best: EnvironmentView | null = null;
  let bestScore = -Infinity;
  for (const view of pool) {
    const parsed = revisionNumber(view);
    const score = parsed === null ? -1 : parsed;
    if (best === null || score >= bestScore) {
      best = view;
      bestScore = score;
    }
  }
  return best;
}

function resolveAddress(view: EnvironmentView, project: ProjectView): string {
  if (view.address !== null && view.address.trim().length > 0) return view.address.trim();
  const host = firstText(view.record, ['host', 'hostname', 'domain']);
  if (host !== null && host.trim().length > 0) return host.trim();
  if (project.baseAddress !== null && project.baseAddress.trim().length > 0) {
    const base = project.baseAddress.trim().replace(/\/+$/, '');
    const segment = view.id.trim().replace(/^\/+/, '');
    return segment.length > 0 ? `${base}/${segment}` : base;
  }
  return view.id;
}

export async function executePrepareViewerTarget(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const source: Record<string, unknown> = isRecord(input) ? input : {};
  const projectRaw = source['project'];
  const environmentsRaw = source['environments'];
  const chosenRaw = source['chosen environment'] ?? source['chosenEnvironment'] ?? source['selected environment'] ?? source['selectedEnvironment'] ?? source['environment'];
  if (projectRaw === undefined || projectRaw === null || (typeof projectRaw === 'string' && projectRaw.trim().length === 0)) {
    fail('UNAUTHORIZED_ACCESS', 'project is missing');
  }
  if (chosenRaw === undefined || chosenRaw === null || (typeof chosenRaw === 'string' && chosenRaw.trim().length === 0)) {
    fail('NOT_LIVE', 'chosen environment is missing');
  }
  if (environmentsRaw === undefined || environmentsRaw === null) {
    fail('NOT_LIVE', 'environments are missing');
  }
  const project = projectView(projectRaw);
  const identifiers = chosenIdentifiers(chosenRaw);
  assertProjectAuthorized(project, identifiers);
  assertShownInHub(project);
  let views: EnvironmentView[];
  if (Array.isArray(environmentsRaw)) {
    views = environmentsRaw.map((entry, index) => environmentView(entry, index));
  } else if (isRecord(environmentsRaw)) {
    const singleKeys = ['id', 'environmentId', 'envId', 'environment', 'address', 'url', 'viewerUrl', 'status', 'version', 'revision'];
    const looksSingle = singleKeys.some((key) => key in environmentsRaw);
    if (looksSingle) {
      views = [environmentView(environmentsRaw, 0)];
    } else {
      views = Object.entries(environmentsRaw).map(([key, entry], index) => environmentView(entry, index, key));
    }
  } else if (typeof environmentsRaw === 'string' || typeof environmentsRaw === 'number') {
    views = [environmentView(environmentsRaw, 0)];
  } else {
    fail('NOT_LIVE', 'environments have an unsupported shape');
  }
  if (views.length === 0) {
    fail('NOT_LIVE', 'environments are missing');
  }
  let chosen = resolveChosenEnvironment(chosenRaw, views, project);
  if (chosen === null && isRecord(chosenRaw)) {
    chosen = environmentView(chosenRaw, views.length);
    views = [...views, chosen];
  }
  if (chosen === null) {
    fail('NOT_LIVE', 'chosen environment is missing from environments');
  }
  if (chosen.accessDenied) {
    fail('UNAUTHORIZED_ACCESS', 'chosen environment is not authorized for this project');
  }
  const addressToShow = resolveAddress(chosen, project);
  checkAllowedHosts(project, [addressToShow]);
  const state = terminalState(chosen, project.secureBrowser);
  if (state === 'asleep') {
    fail('ENVIRONMENT_ASLEEP', 'chosen environment is asleep');
  }
  if (state === 'not-live') {
    fail('NOT_LIVE', 'chosen environment is not live');
  }
  const environmentList = views.map((view) => {
    const viewState = terminalState(view, project.secureBrowser);
    return {
      id: view.id,
      name: view.name,
      version: view.version,
      revision: view.revision,
      address: view === chosen ? addressToShow : view.address,
      status: viewState,
      'can be opened': viewState === 'ready' || viewState === 'secure-browser',
    };
  });
  return {
    'address to show': addressToShow,
    'environment list': environmentList,
    'can be opened': state === 'ready' || state === 'secure-browser',
  };
}