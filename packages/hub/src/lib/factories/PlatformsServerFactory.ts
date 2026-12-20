import { executeVerifyProjectAndCommit } from '../../../../../output/built-factories/PlatformsServerFactory/steps/verify-project-and-commit/verify-project-and-commit';
import { HARNESS_PLATFORM_EVIDENCE } from './PlatformsServerFactory.data';
import type {
	PlatformCodeEvidence,
	PlatformDetailResponse,
	PlatformId,
	PlatformRecord,
	PlatformReleaseRecord,
	PlatformReleaseSource,
	PlatformsListResponse,
	PlatformsQueryInput,
	PlatformsServerErrorCode,
	PlatformsServerResult
} from './PlatformsServerFactory.types';

const ENV_PRIORITY: Readonly<Record<string, number>> = {
	production: 0,
	staging: 1,
	preview: 2,
	development: 3
};

const KNOWN_PLATFORM_IDS: readonly PlatformId[] = [
	'ios',
	'macos',
	'web',
	'worker',
	'cli',
	'android'
];

const cleanText = (value?: string | null): string | null => {
	const trimmed = value?.trim();
	return trimmed ? trimmed : null;
};

const platformsFail = <T>(
	code: PlatformsServerErrorCode,
	message: string
): PlatformsServerResult<T> => ({ ok: false, code, message });

/** @pure Returns true when the string is one of the six declared Harness platform IDs. */
export function isPlatformId(raw: string): raw is PlatformId {
	return (KNOWN_PLATFORM_IDS as readonly string[]).includes(raw);
}

function pickPrimaryEnv(source: PlatformReleaseSource) {
	const envs = [...(source.environments ?? [])].sort(
		(a, b) =>
			(ENV_PRIORITY[a.environment.toLowerCase()] ?? 4) -
			(ENV_PRIORITY[b.environment.toLowerCase()] ?? 4)
	);
	return envs[0];
}

function pickMatchingBuild(source: PlatformReleaseSource, envVersion: string | undefined) {
	const builds = source.builds ?? [];
	const target = envVersion?.trim();
	return target ? builds.find((b) => b.version.trim() === target) : builds[0];
}

const isLiveEnv = (env: { live?: boolean; health: string } | undefined): boolean =>
	Boolean(env && env.live !== false && env.health !== 'not-live');

function webReleaseFromSource(source?: PlatformReleaseSource | null): PlatformReleaseRecord | null {
	if (!source) return null;
	const env = pickPrimaryEnv(source);
	const build = pickMatchingBuild(source, env?.version);
	const [version, commit, recordedAt] = [
		cleanText(env?.version ?? build?.version),
		cleanText(build?.commit),
		cleanText(build?.builtAt)
	];
	if (![version, commit, recordedAt].some(Boolean)) return null;
	return {
		platform: 'web',
		version,
		build: commit,
		recordedAt,
		status: isLiveEnv(env) ? 'Live' : 'Release unknown'
	};
}

function shouldReplaceRelease(
	current: PlatformReleaseRecord | undefined,
	candidate: PlatformReleaseRecord
): boolean {
	if (!current) return true;
	const candidateMs = candidate.recordedAt ? Date.parse(candidate.recordedAt) : Number.NaN;
	const currentMs = current.recordedAt ? Date.parse(current.recordedAt) : Number.NaN;
	if (Number.isFinite(currentMs) && Number.isFinite(candidateMs)) return candidateMs >= currentMs;
	if (Number.isFinite(candidateMs) && !Number.isFinite(currentMs)) return true;
	if (!Number.isFinite(candidateMs) && Number.isFinite(currentMs)) return false;
	return true;
}

function resolveReleaseMap(
	source?: PlatformReleaseSource | null,
	explicit?: readonly PlatformReleaseRecord[]
): ReadonlyMap<PlatformId, PlatformReleaseRecord> {
	const map = new Map<PlatformId, PlatformReleaseRecord>();
	const webRelease = webReleaseFromSource(source);
	if (webRelease) map.set('web', webRelease);
	for (const entry of explicit ?? []) {
		if (shouldReplaceRelease(map.get(entry.platform), entry)) {
			map.set(entry.platform, entry);
		}
	}
	return map;
}

function platformStatus(
	evidence: PlatformCodeEvidence,
	release: PlatformReleaseRecord | undefined
): string {
	if (!evidence.configured) return 'Not set up';
	const explicitStatus = cleanText(release?.status);
	if (explicitStatus) return explicitStatus;
	if (cleanText(release?.version)) return 'Live';
	return 'Release unknown';
}

function projectPlatform(
	evidence: PlatformCodeEvidence,
	release: PlatformReleaseRecord | undefined
): PlatformRecord {
	const version = cleanText(release?.version);
	const build = cleanText(release?.build);
	const recordedAt = cleanText(release?.recordedAt);
	return {
		id: evidence.id,
		name: evidence.name,
		description: evidence.description,
		technology: evidence.technology,
		path: evidence.path,
		status: platformStatus(evidence, release),
		version,
		build,
		recordedAt,
		adapters: evidence.adapters.map((adapter) => ({ ...adapter }))
	};
}

function verifyProjectAndRevision(
	input: PlatformsQueryInput
): PlatformsServerResult<{ projectId: string; revision: string }> {
	const projectId = cleanText(input.projectId);
	const revision = cleanText(input.revision);
	if (!projectId || !revision) {
		return platformsFail('PROJECT_NOT_FOUND', 'Project not found.');
	}
	const expected = cleanText(input.expectedCommit);
	if (expected && expected !== revision) {
		return platformsFail(
			'PROJECT_COMMIT_MISMATCH',
			'Requested commit does not match current project revision.'
		);
	}
	return { ok: true, data: { projectId, revision } };
}

/** @pure Projects verified platforms and adapters for an authorized project without sample data. */
export function listProjectPlatforms(
	input: PlatformsQueryInput
): PlatformsServerResult<PlatformsListResponse> {
	const verified = verifyProjectAndRevision(input);
	if (!verified.ok) return verified;
	const { projectId, revision } = verified.data;
	if (projectId !== 'harness') {
		return { ok: true, data: { projectId, revision, platforms: [] } };
	}
	const releases = resolveReleaseMap(input.releaseSource, input.releases);
	const platforms = HARNESS_PLATFORM_EVIDENCE.map((evidence) =>
		projectPlatform(evidence, releases.get(evidence.id))
	);
	return { ok: true, data: { projectId, revision, platforms } };
}

/** @pure Projects a single platform entry by ID for an authorized project. */
export function getProjectPlatform(
	input: PlatformsQueryInput,
	platformId: string
): PlatformsServerResult<PlatformDetailResponse> {
	const listed = listProjectPlatforms(input);
	if (!listed.ok) return listed;
	const id = platformId.trim().toLowerCase();
	const found = isPlatformId(id) ? listed.data.platforms.find((p) => p.id === id) : undefined;
	if (!found) {
		return platformsFail('PROJECT_NOT_FOUND', 'Platform not found.');
	}
	return {
		ok: true,
		data: {
			projectId: listed.data.projectId,
			revision: listed.data.revision,
			platform: found
		}
	};
}

export async function matchesProject(input: PlatformsQueryInput, requested: string) {
	if (input.projectId !== requested) return false;
	try {
		await executeVerifyProjectAndCommit({
			project: input.projectId,
			commit: input.revision,
			expectedProject: requested,
			expectedCommit: input.expectedCommit
		});
		return true;
	} catch {
		return false;
	}
}
