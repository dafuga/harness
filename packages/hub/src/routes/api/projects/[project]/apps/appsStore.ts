import { z } from 'zod';
import { normAppsEnv } from '../../../../../lib/factories/AppsServerFactory';
import type {
	AppsApprovalRecord,
	AppsBuildOpenIntent,
	AppsProjectRecord,
	AppsReleaseIntent,
	AppsReleaseOutcome
} from '../../../../../lib/factories/AppsServerFactory.types';
import { overviewKey } from '../../../tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../../tracker-overview/trackerOverviewCache.types';
import type { AppsServerReceipt } from './appsStore.types';
import type { AppsRouteStore } from './serveApps.types';

const NAMESPACE = 'apps-server/v1/';
const HEALTH_VALUES = [
	'healthy',
	'degraded',
	'unhealthy',
	'asleep',
	'not-live',
	'unknown'
] as const;

const text = (min = 1, max = 128) => z.string().trim().min(min).max(max);
const buildSchema = z.strictObject({
	version: text(1, 64),
	commit: text(4, 64),
	builtAt: text(1, 64),
	note: text(0, 240),
	address: text(0, 512).nullable().optional(),
	openable: z.boolean().optional(),
	unavailableReason: text(0, 240).optional()
});
const projectSchema = z.strictObject({
	id: text(),
	name: text(),
	ownerId: text(),
	memberIds: z.array(text()),
	allowedHosts: z.array(text(1, 255)).optional(),
	shownInHub: z.boolean().optional(),
	revision: text(1, 64),
	environments: z.array(
		z.strictObject({
			environment: text(1, 64),
			address: text(1, 512),
			version: text(1, 64),
			health: z.enum(HEALTH_VALUES),
			live: z.boolean().optional(),
			asleep: z.boolean().optional(),
			secureBrowser: z.boolean().optional()
		})
	),
	builds: z.array(buildSchema).optional()
});
const approvalSchema = z.strictObject({
	projectId: text(),
	approved: z.boolean(),
	approvedBy: text(1, 120),
	environment: text(1, 64),
	version: text(1, 64),
	approvedAt: text(0, 64).optional(),
	expiresAt: text(0, 64).optional()
});
const receiptSchema = z.strictObject({
	projectId: text(),
	environment: text(1, 64),
	versionToRelease: text(1, 64),
	idempotencyKey: text(8, 128),
	newVersionStarts: z.boolean().optional(),
	refused: z.boolean().optional(),
	refusedBy: text(0, 120).optional(),
	recordedAt: text(1, 64)
});

async function digestHex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function ownerRoot(ownerId: string): Promise<string> {
	const key = await overviewKey(ownerId);
	const segment =
		key
			.split('/')
			.at(-1)
			?.replace(/\.json$/, '') ?? (await digestHex(ownerId));
	return `${NAMESPACE}${segment}/`;
}

async function readJson<T>(bucket: OverviewBucket, key: string): Promise<T | null> {
	const stored = await bucket.get(key);
	if (!stored) return null;
	try {
		return JSON.parse(await stored.text()) as T;
	} catch {
		return null;
	}
}

async function writeJson(bucket: OverviewBucket, key: string, value: unknown): Promise<void> {
	await bucket.put(key, JSON.stringify(value), {
		httpMetadata: { contentType: 'application/json' }
	});
}

function validApproval(
	raw: unknown,
	match: { projectId: string; env: string; version: string },
	now: number
): AppsApprovalRecord | null {
	const parsed = approvalSchema.safeParse(raw);
	if (!parsed.success) return null;
	const data = parsed.data;
	if (!data.approved || data.projectId !== match.projectId) return null;
	if (normAppsEnv(data.environment) !== match.env || data.version !== match.version) return null;
	if (data.expiresAt) {
		const expiresMs = Date.parse(data.expiresAt);
		if (!Number.isFinite(expiresMs) || expiresMs <= now) return null;
	}
	return {
		approved: data.approved,
		approvedBy: data.approvedBy,
		environment: normAppsEnv(data.environment),
		version: data.version,
		...(data.approvedAt ? { approvedAt: data.approvedAt } : {})
	};
}

async function appsKeyFor(ownerId: string, section: string, ...parts: string[]) {
	const hashed = await Promise.all(parts.map((part) => digestHex(part)));
	return `${await ownerRoot(ownerId)}${section}/${hashed.join('/')}.json`;
}

const HOST_RE =
	/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:]+\])$/;

function normalizeStoredHosts(raw?: readonly string[]): string[] | null {
	if (!raw?.length) return null;
	const hosts = raw
		.map((entry) => entry.trim().toLowerCase())
		.filter((entry) => entry.length <= 253 && HOST_RE.test(entry));
	return hosts.length === raw.length ? [...new Set(hosts)] : null;
}

async function readStoredProject(
	bucket: OverviewBucket,
	ownerId: string,
	projectId: string
): Promise<AppsProjectRecord | null> {
	const id = projectId.trim();
	if (!ownerId || !id) return null;
	const raw = await readJson<unknown>(bucket, await appsKeyFor(ownerId, 'projects', id));
	const parsed = projectSchema.safeParse(raw);
	if (!parsed.success || parsed.data.ownerId !== ownerId || parsed.data.id !== id) return null;
	const allowedHosts = normalizeStoredHosts(parsed.data.allowedHosts);
	return allowedHosts ? { ...parsed.data, allowedHosts } : null;
}

async function readStoredReceipt(
	bucket: OverviewBucket,
	ownerId: string,
	projectId: string,
	idempotencyKey: string
): Promise<AppsServerReceipt | null> {
	const key = await appsKeyFor(ownerId, 'receipts', projectId.trim(), idempotencyKey.trim());
	const parsed = receiptSchema.safeParse(await readJson<unknown>(bucket, key));
	if (!parsed.success) return null;
	const data = parsed.data;
	if (
		data.projectId !== projectId.trim() ||
		data.idempotencyKey !== idempotencyKey.trim() ||
		!Number.isFinite(Date.parse(data.recordedAt))
	) {
		return null;
	}
	return { ...data, environment: normAppsEnv(data.environment) };
}

const readByKey = async <T extends { idempotencyKey: string }>(
	bucket: OverviewBucket,
	owner: string,
	section: string,
	key: string
): Promise<T | null> => {
	const raw = await readJson<T>(bucket, await appsKeyFor(owner, section, key));
	return raw?.idempotencyKey === key ? raw : null;
};

/**
 * Owner-isolated R2 store adapter using the existing Hub CACHE bucket and overviewKey namespace.
 * Reads server-authoritative project environments, builds, approvals and receipts; fails closed.
 */
export function createAppsBucketStore(
	bucket: OverviewBucket,
	ownerId: string,
	now = Date.now()
): AppsRouteStore {
	const owner = ownerId.trim();
	const save = (section: string) => async (item: { idempotencyKey: string }) =>
		writeJson(bucket, await appsKeyFor(owner, section, item.idempotencyKey), item);
	return {
		getProject: (projectId) => readStoredProject(bucket, owner, projectId),
		getApproval: async (projectId, env, version) => {
			const norm = normAppsEnv(env);
			const key = await appsKeyFor(owner, 'approvals', projectId.trim(), norm, version.trim());
			const match = { projectId: projectId.trim(), env: norm, version: version.trim() };
			return validApproval(await readJson<unknown>(bucket, key), match, now);
		},
		getReceipt: (projectId, key) => readStoredReceipt(bucket, owner, projectId, key),
		getIntent: (key) => readByKey<AppsReleaseIntent>(bucket, owner, 'intents', key),
		getOutcome: (key) => readByKey<AppsReleaseOutcome>(bucket, owner, 'outcomes', key),
		getBuildIntent: (key) => readByKey<AppsBuildOpenIntent>(bucket, owner, 'build-intents', key),
		saveIntent: save('intents'),
		saveOutcome: save('outcomes'),
		saveBuildIntent: save('build-intents')
	};
}
