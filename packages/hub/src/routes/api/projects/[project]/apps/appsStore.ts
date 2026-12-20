import { z } from 'zod';
import { normAppsEnv } from '../../../../../lib/factories/AppsServerFactory';
import type {
	AppsApprovalRecord,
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

const projectSchema = z.strictObject({
	id: z.string().trim().min(1).max(128),
	name: z.string().trim().min(1).max(128),
	ownerId: z.string().trim().min(1).max(128),
	memberIds: z.array(z.string().trim().min(1).max(128)),
	allowedHosts: z.array(z.string().trim().min(1).max(255)).optional(),
	shownInHub: z.boolean().optional(),
	revision: z.string().trim().min(1).max(64),
	environments: z.array(
		z.strictObject({
			environment: z.string().trim().min(1).max(64),
			address: z.string().trim().min(1).max(512),
			version: z.string().trim().min(1).max(64),
			health: z.enum(HEALTH_VALUES),
			live: z.boolean().optional(),
			asleep: z.boolean().optional(),
			secureBrowser: z.boolean().optional()
		})
	)
});

const approvalSchema = z.strictObject({
	projectId: z.string().trim().min(1).max(128),
	approved: z.boolean(),
	approvedBy: z.string().trim().min(1).max(120),
	environment: z.string().trim().min(1).max(64),
	version: z.string().trim().min(1).max(64),
	approvedAt: z.string().trim().max(64).optional(),
	expiresAt: z.string().trim().max(64).optional()
});

const receiptSchema = z.strictObject({
	projectId: z.string().trim().min(1).max(128),
	environment: z.string().trim().min(1).max(64),
	versionToRelease: z.string().trim().min(1).max(64),
	idempotencyKey: z.string().trim().min(8).max(128),
	newVersionStarts: z.boolean().optional(),
	refused: z.boolean().optional(),
	refusedBy: z.string().trim().min(1).max(120).optional(),
	recordedAt: z.string().trim().min(1).max(64)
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

async function readStoredProject(
	bucket: OverviewBucket,
	ownerId: string,
	projectId: string
): Promise<AppsProjectRecord | null> {
	if (!ownerId || !projectId.trim()) return null;
	const raw = await readJson<unknown>(
		bucket,
		await appsKeyFor(ownerId, 'projects', projectId.trim())
	);
	const parsed = projectSchema.safeParse(raw);
	if (!parsed.success) return null;
	return parsed.data.ownerId === ownerId && parsed.data.id === projectId.trim()
		? parsed.data
		: null;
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

/**
 * Owner-isolated R2 store adapter using the existing Hub CACHE bucket and overviewKey namespace.
 * Reads server-authoritative project environments, approvals and receipts; fails closed on gaps.
 */
export function createAppsBucketStore(
	bucket: OverviewBucket,
	ownerId: string,
	now = Date.now()
): AppsRouteStore {
	const owner = ownerId.trim();
	return {
		getProject: (projectId) => readStoredProject(bucket, owner, projectId),
		getApproval: async (projectId, env, version) => {
			const normalizedEnv = normAppsEnv(env);
			const key = await appsKeyFor(
				owner,
				'approvals',
				projectId.trim(),
				normalizedEnv,
				version.trim()
			);
			const raw = await readJson<unknown>(bucket, key);
			return validApproval(
				raw,
				{ projectId: projectId.trim(), env: normalizedEnv, version: version.trim() },
				now
			);
		},
		getReceipt: (projectId, idempotencyKey) =>
			readStoredReceipt(bucket, owner, projectId, idempotencyKey),
		getIntent: async (key) => {
			const raw = await readJson<AppsReleaseIntent>(
				bucket,
				await appsKeyFor(owner, 'intents', key)
			);
			return raw?.idempotencyKey === key ? raw : null;
		},
		getOutcome: async (key) => {
			const raw = await readJson<AppsReleaseOutcome>(
				bucket,
				await appsKeyFor(owner, 'outcomes', key)
			);
			return raw?.idempotencyKey === key ? raw : null;
		},
		saveIntent: async (intent) =>
			writeJson(bucket, await appsKeyFor(owner, 'intents', intent.idempotencyKey), intent),
		saveOutcome: async (outcome) =>
			writeJson(bucket, await appsKeyFor(owner, 'outcomes', outcome.idempotencyKey), outcome)
	};
}
