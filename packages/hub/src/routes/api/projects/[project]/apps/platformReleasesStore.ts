import { z } from 'zod';
import type {
	PlatformId,
	PlatformReleaseRecord
} from '../../../../../lib/factories/PlatformsServerFactory.types';
import { overviewKey } from '../../../tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../../tracker-overview/trackerOverviewCache.types';
import type {
	PlatformReleaseInput,
	PlatformReleasesStore,
	RecordPlatformReleaseResult,
	StoredPlatformRelease
} from './platformReleasesStore.types';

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

async function readJson(bucket: OverviewBucket, key: string): Promise<unknown> {
	const stored = await bucket.get(key);
	if (!stored) return null;
	try {
		return JSON.parse(await stored.text()) as unknown;
	} catch {
		return null;
	}
}

async function writeJson(bucket: OverviewBucket, key: string, value: StoredPlatformRelease) {
	await bucket.put(key, JSON.stringify(value), {
		httpMetadata: { contentType: 'application/json' }
	});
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

function sameReleaseFields(a: StoredPlatformRelease, b: StoredPlatformRelease): boolean {
	return (
		a.version === b.version &&
		a.build === b.build &&
		Date.parse(a.recordedAt) === Date.parse(b.recordedAt) &&
		a.status === b.status &&
		Boolean(a.appStoreUnavailable) === Boolean(b.appStoreUnavailable)
	);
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

async function readStoredRelease(
	bucket: OverviewBucket,
	ownerId: string,
	projectId: string,
	platform: PlatformId
): Promise<StoredPlatformRelease | null> {
	const id = projectId.trim();
	if (!ownerId || !id) return null;
	const raw = await readJson(bucket, await releaseKeyFor(ownerId, id, platform));
	const parsed = storedReleaseSchema.safeParse(raw);
	if (!parsed.success) return null;
	const data = parsed.data;
	if (data.ownerId !== ownerId || data.projectId !== id || data.platform !== platform) return null;
	return data;
}

function compareExisting(
	existing: StoredPlatformRelease,
	incoming: StoredPlatformRelease
): RecordPlatformReleaseResult | 'write' {
	const sameKey =
		Boolean(incoming.idempotencyKey) && existing.idempotencyKey === incoming.idempotencyKey;
	if (sameKey) {
		return sameReleaseFields(existing, incoming)
			? { ok: true, record: existing, applied: false, replayed: true }
			: { ok: false, code: 'idempotency-conflict', existing };
	}
	if (sameReleaseFields(existing, incoming)) {
		return { ok: true, record: existing, applied: false, replayed: true };
	}
	if (Date.parse(incoming.recordedAt) < Date.parse(existing.recordedAt)) {
		return { ok: true, record: existing, applied: false, replayed: false };
	}
	return 'write';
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
	return {
		getRelease: (projectId, platform) => readStoredRelease(bucket, owner, projectId, platform),
		async listReleases(projectId) {
			const entries = await Promise.all(
				PLATFORM_IDS.map((platform) => readStoredRelease(bucket, owner, projectId, platform))
			);
			return entries
				.filter((entry): entry is StoredPlatformRelease => entry !== null)
				.map(toPublicPlatformRelease);
		},
		async recordRelease({ projectId, platform, release }) {
			const id = projectId.trim();
			const incoming = normalizeRelease(owner, id, platform, release);
			const key = await releaseKeyFor(owner, id, platform);
			const existing = await readStoredRelease(bucket, owner, id, platform);
			if (existing) {
				const decision = compareExisting(existing, incoming);
				if (decision !== 'write') return decision;
			}
			await writeJson(bucket, key, incoming);
			return { ok: true, record: incoming, applied: true, replayed: false };
		}
	};
}
