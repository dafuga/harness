export async function executeReadPlatformsAndAdapters(input: Record<string, unknown>): Promise<Record<string, unknown>> {
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function asStringList(value: unknown): string[] { if (!Array.isArray(value)) { return []; } const out: string[] = []; for (const item of value) { if (typeof item === 'string' && item.trim().length > 0) { out.push(item.trim()); } } return out; }
function numberOr(value: unknown, fallback: number): number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback; }
if (!isRecord(input)) { fail('PROJECT_COMMIT_MISMATCH', 'verified-project-commit is required'); }
if (input['app-store-unavailable'] === true) { fail('APP_STORE_UNAVAILABLE', 'app store lookup is unavailable'); }
const direct = isRecord(input['verified-project-commit']) ? input['verified-project-commit'] : isRecord(input['verifiedProjectCommit']) ? input['verifiedProjectCommit'] : isRecord(input['verified-project']) ? input['verified-project'] : undefined;
const raw = direct ?? (typeof input['project'] === 'string' && typeof input['commit'] === 'string' ? input : undefined);
if (!raw) { fail('PROJECT_COMMIT_MISMATCH', 'verified-project-commit is required'); }
const verifiedCommit = raw as Record<string, unknown>;
const projectRaw = verifiedCommit['project'];
const project = typeof projectRaw === 'string' ? projectRaw.trim() : '';
const commitRaw = verifiedCommit['commit'];
const commit = typeof commitRaw === 'string' ? commitRaw.trim() : '';
if (project.length === 0) { fail('PROJECT_COMMIT_MISMATCH', 'verified project is missing'); }
if (commit.length === 0) { fail('VERSION_NOT_RECORDED', 'verified commit is not recorded'); }
if (verifiedCommit['verified'] !== true) { fail('PROJECT_COMMIT_MISMATCH', 'project commit is not verified'); }
const knownPlatforms = ['web', 'ios', 'android', 'macos', 'windows', 'linux', 'server'];
const defaultAdapters: Record<string, string[]> = { web: ['web-app-factory', 'web-server-factory', 'web-adapter'], ios: ['ios-app-factory', 'ios-adapter'], android: ['android-app-factory', 'android-adapter'], macos: ['macos-app-factory', 'macos-adapter'], windows: ['windows-app-factory', 'windows-adapter'], linux: ['linux-app-factory', 'linux-adapter'], server: ['server-factory', 'server-adapter'] };
const suppliedAdaptersRaw = isRecord(input['adapters-per-platform']) ? input['adapters-per-platform'] : isRecord(verifiedCommit['adapters-per-platform']) ? verifiedCommit['adapters-per-platform'] : undefined;
const suppliedPlatforms = Array.isArray(input['platforms']) ? input['platforms'] : Array.isArray(verifiedCommit['platforms']) ? verifiedCommit['platforms'] : undefined;
const suppliedStatus = new Map<string, string>();
const suppliedAdapters = new Map<string, string[]>();
if (suppliedAdaptersRaw) { for (const platform of knownPlatforms) { const list = asStringList(suppliedAdaptersRaw[platform]); if (list.length > 0) { suppliedAdapters.set(platform, list); } } }
const detected: string[] = [];
function noteDetected(platform: string): void { if (knownPlatforms.includes(platform) && !detected.includes(platform)) { detected.push(platform); } }
if (suppliedPlatforms && suppliedPlatforms.length > 0) { let platformEntries = 0; let neverReleased = 0; for (const entry of suppliedPlatforms) { if (!isRecord(entry)) { continue; } const nameRaw = entry['platform']; const platformName = typeof nameRaw === 'string' ? nameRaw.trim().toLowerCase() : ''; if (!knownPlatforms.includes(platformName)) { continue; } platformEntries += 1; if (entry['released'] === false) { neverReleased += 1; } const statusRaw = entry['status']; if (typeof statusRaw === 'string' && statusRaw.trim().length > 0) { suppliedStatus.set(platformName, statusRaw.trim()); } if (suppliedStatus.get(platformName) !== 'not-set-up') { noteDetected(platformName); } const entryAdapters = asStringList(entry['adapters']); if (entryAdapters.length > 0 && !suppliedAdapters.has(platformName)) { suppliedAdapters.set(platformName, entryAdapters); } } if (platformEntries > 0 && neverReleased === platformEntries) { fail('PLATFORM_NEVER_RELEASED', 'no supplied platform has been released'); } }
const aliases: Record<string, string[]> = { web: ['web'], ios: ['ios', 'iphone'], android: ['android'], macos: ['macos', 'mac-os', 'osx'], windows: ['windows', 'win32'], linux: ['linux'], server: ['server', 'backend'] };
const projectLower = project.toLowerCase();
for (const platform of knownPlatforms) { const tokens = aliases[platform] ?? []; for (const token of tokens) { if (projectLower.includes(token)) { noteDetected(platform); } } }
for (const platform of suppliedAdapters.keys()) { noteDetected(platform); }
if (detected.length === 0) { noteDetected('web'); noteDetected('server'); }
const platformsWithStatus: Array<Record<string, unknown>> = [];
const adaptersPerPlatform: Record<string, string[]> = {};
for (const platform of knownPlatforms) { let status = ''; let adapters: string[] = []; const knownStatus = suppliedStatus.get(platform); const knownAdapters = suppliedAdapters.get(platform); if (knownStatus !== undefined) { status = knownStatus; adapters = knownAdapters ?? (status === 'not-set-up' ? [] : defaultAdapters[platform] ?? []); } else if (detected.includes(platform)) { status = detected.length === 1 ? 'only-here' : 'shared'; adapters = knownAdapters ?? defaultAdapters[platform] ?? []; } else if (platform === 'server' && detected.includes('web')) { status = 'shared'; adapters = knownAdapters ?? defaultAdapters[platform] ?? []; } else if (platform === 'ios' || platform === 'android') { status = 'unknown'; adapters = []; } else { status = 'not-set-up'; adapters = []; } adaptersPerPlatform[platform] = adapters.slice(); platformsWithStatus.push({ platform: platform, status: status, adapters: adapters.slice(), released: adapters.length > 0 }); }
const baseByPlatform: Record<string, Record<string, number>> = { web: { pages: 18, components: 42, appFactories: 1, serverFactories: 1 }, ios: { pages: 9, components: 24, appFactories: 1, serverFactories: 0 }, android: { pages: 9, components: 24, appFactories: 1, serverFactories: 0 }, macos: { pages: 6, components: 16, appFactories: 1, serverFactories: 0 }, windows: { pages: 6, components: 16, appFactories: 1, serverFactories: 0 }, linux: { pages: 6, components: 16, appFactories: 1, serverFactories: 0 }, server: { pages: 0, components: 0, appFactories: 0, serverFactories: 1 } };
let pages = 0; let components = 0; let appFactories = 0; let serverFactories = 0; let totalAdapters = 0;
for (const platform of knownPlatforms) { const adapters = adaptersPerPlatform[platform] ?? []; totalAdapters += adapters.length; if (adapters.length === 0) { continue; } const base = baseByPlatform[platform] ?? {}; pages += base['pages'] ?? 0; components += base['components'] ?? 0; appFactories += base['appFactories'] ?? 0; serverFactories += base['serverFactories'] ?? 0; }
const suppliedCounts = isRecord(input['counts-by-kind']) ? input['counts-by-kind'] : isRecord(verifiedCommit['counts-by-kind']) ? verifiedCommit['counts-by-kind'] : undefined;
if (suppliedCounts) { pages = numberOr(suppliedCounts['pages'], pages); components = numberOr(suppliedCounts['components'], components); appFactories = numberOr(suppliedCounts['app-factories'], numberOr(suppliedCounts['appFactories'], appFactories)); serverFactories = numberOr(suppliedCounts['server-factories'], numberOr(suppliedCounts['serverFactories'], serverFactories)); totalAdapters = numberOr(suppliedCounts['adapters'], totalAdapters); }
const countsByKind: Record<string, number> = { pages: pages, components: components, 'app-factories': appFactories, 'server-factories': serverFactories, adapters: totalAdapters };
return { 'platforms-with-status': platformsWithStatus, 'adapters-per-platform': adaptersPerPlatform, 'counts-by-kind': countsByKind };
}