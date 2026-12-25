import { z } from 'zod';
import type { PlatformId, PlatformReleaseRecord } from './PlatformsServerFactory.types';
import { overviewKey } from '../../routes/api/tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../routes/api/tracker-overview/trackerOverviewCache.types';
import type {
	PlatformReleaseInput,
	PlatformReleasesStore,
	StoredPlatformRelease
} from './PlatformsServerFactory.releaseStore.types';

const NAMESPACE = 'apps-server/v1/';
const SECTION = 'platform-releases';
const PLATFORM_IDS = ['ios', 'macos', 'web', 'worker', 'cli', 'android'] as const;

const text = (min = 1, max = 128) => z.string().trim().min(min).max(max);
const validTimestamp = (value: string) => Number.isFinite(Date.parse(value));

const hasReleaseSignal = (data: {
	version?: string | null;
	build?: string | null;
	status?: string | null;
	appStoreUnavailable?: boolean;
}) => Boolean(data.version || data.build || data.status || data.appStoreUnavailable === true);

/** Strict schema for incoming POST /api/projects/[project]/platforms/[platform]/release bodies. */
export const platformReleaseInputSchema = z
	.strictObject({
		version: text(1, 64).nullable().optional(),
		build: text(1, 128).nullable().optional(),
		recordedAt: text(1, 64).refine(validTimestamp, 'Invalid ISO timestamp.'),
		status: text(1, 64).nullable().optional(),
		appStoreUnavailable: z.boolean().optional(),
		idempotencyKey: text(8, 128).optional()
	})
	.refine(
		hasReleaseSignal,
		'At least one of version, build, status or appStoreUnavailable is required.'
	);

const storedReleaseSchema = z.strictObject({
	ownerId: text(),
	projectId: text(),
	platform: z.enum(PLATFORM_IDS),
	version: text(1, 64).nullable(),
	build: text(1, 128).nullable(),
	recordedAt: text(1, 64).refine(validTimestamp, 'Invalid ISO timestamp.'),
	status: text(1, 64).nullable(),
	appStoreUnavailable: z.boolean().optional(),
	idempotencyKey: text(8, 128).optional()
});

async function digestHex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function releaseKeyFor(
	ownerId: string,
	projectId: string,
	platform: PlatformId
): Promise<string> {
	const overview = await overviewKey(ownerId);
	const segment =
		overview
			.split('/')
			.at(-1)
			?.replace(/\.json$/, '') ?? (await digestHex(ownerId));
	const [projectHash, platformHash] = await Promise.all([
		digestHex(projectId),
		digestHex(platform)
	]);
	return `${NAMESPACE}${segment}/${SECTION}/${projectHash}/${platformHash}.json`;
}

async function readJson(stored: { text(): Promise<string> } | null): Promise<unknown> {
	if (!stored) return null;
	try {
		return JSON.parse(await stored.text()) as unknown;
	} catch {
		return null;
	}
}

/** True when the write was made: nothing had changed since the version named. */
async function writeJson(
	bucket: OverviewBucket,
	key: string,
	value: StoredPlatformRelease,
	etag: string | null
) {
	const written = await bucket.put(key, JSON.stringify(value), {
		httpMetadata: { contentType: 'application/json' },
		onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' }
	});
	return Boolean(written);
}

function normalizeRelease(
	ownerId: string,
	projectId: string,
	platform: PlatformId,
	release: PlatformReleaseInput
): StoredPlatformRelease {
	return {
		ownerId,
		projectId,
		platform,
		version: release.version ?? null,
		build: release.build ?? null,
		recordedAt: new Date(Date.parse(release.recordedAt)).toISOString(),
		status: release.status ?? null,
		...(release.appStoreUnavailable !== undefined
			? { appStoreUnavailable: release.appStoreUnavailable }
			: {}),
		...(release.idempotencyKey ? { idempotencyKey: release.idempotencyKey } : {})
	};
}

/** Projects a stored release record into the public shape without owner or internal keys. */
export function toPublicPlatformRelease(record: StoredPlatformRelease): PlatformReleaseRecord {
	return {
		platform: record.platform,
		version: record.version,
		build: record.build,
		recordedAt: record.recordedAt,
		status: record.status,
		...(record.appStoreUnavailable !== undefined
			? { appStoreUnavailable: record.appStoreUnavailable }
			: {})
	};
}

async function readStored(
	bucket: OverviewBucket,
	ownerId: string,
	projectId: string,
	platform: PlatformId
): Promise<{ record: StoredPlatformRelease | null; etag: string | null }> {
	const id = projectId.trim();
	if (!ownerId || !id) return { record: null, etag: null };
	const stored = await bucket.get(await releaseKeyFor(ownerId, id, platform));
	// An unreadable record is replaced, still only if it has not changed since.
	const etag = stored?.etag ?? null;
	const data = storedReleaseSchema.safeParse(await readJson(stored)).data;
	const own = data?.ownerId === ownerId && data.projectId === id && data.platform === platform;
	return { record: own ? data : null, etag };
}

/**
 * Owner-isolated R2 store for per-platform release records in the existing apps-server/v1/
 * namespace. Fails closed on corrupt/cross-owner reads and keeps the latest recordedAt.
 */
export function createPlatformReleasesStore(
	bucket: OverviewBucket,
	ownerId: string
): PlatformReleasesStore {
	const owner = ownerId.trim();
	const readRelease = (projectId: string, platform: PlatformId) =>
		readStored(bucket, owner, projectId, platform);
	return {
		readRelease,
		getRelease: async (projectId, platform) => (await readRelease(projectId, platform)).record,
		async listReleases(projectId) {
			const entries = await Promise.all(
				PLATFORM_IDS.map(async (platform) => (await readRelease(projectId, platform)).record)
			);
			return entries
				.filter((entry): entry is StoredPlatformRelease => entry !== null)
				.map(toPublicPlatformRelease);
		},
		draftRelease: ({ projectId, platform, release }) =>
			normalizeRelease(owner, projectId.trim(), platform, release),
		async putRelease(record, etag) {
			const key = await releaseKeyFor(owner, record.projectId, record.platform);
			return (await writeJson(bucket, key, record, etag)) ? 'new' : 'already there';
		}
	};
}
