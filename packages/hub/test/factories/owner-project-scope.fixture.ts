import { createHash } from 'node:crypto';
import type { AppsProjectRecord } from '../../src/lib/factories/AppsServerFactory.types';
import { PrototypeBundleRepository } from '../../src/repositories/projects-sessions/PrototypeBundleRepository';
import { createProvisionedOwnerCommentsStore } from '../../src/routes/api/projects/[project]/comments/serveCommentsProject';
import type { OwnerProjectBucket } from '../../src/routes/api/projects/[project]/ownerProjectScope.types';
import { overviewKey } from '../../src/routes/api/tracker-overview/trackerOverviewCache';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

export const ORIGIN = 'https://hub.example';
export const HUB_CONFIG = {
	HARNESS_PUBLIC_ORIGIN: ORIGIN,
	HARNESS_ENVIRONMENT: 'staging' as const
};

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export async function appsProjectKey(ownerId: string, projectId: string): Promise<string> {
	const ownerFile = (await overviewKey(ownerId))
		.split('/')
		.at(-1)!
		.replace(/\.json$/, '');
	return `apps-server/v1/${ownerFile}/projects/${sha256(projectId)}.json`;
}

export function makeOwnerBucket(): OwnerProjectBucket {
	const raw = new Map<string, { body: string; etag: string }>();
	let seq = 0;
	return {
		async get(key: string) {
			const row = raw.get(key);
			return row
				? ({ key, etag: row.etag, text: async () => row.body } as unknown as R2ObjectBody)
				: null;
		},
		async put(key: string, value: unknown, options?: R2PutOptions) {
			const existing = raw.get(key);
			const onlyIf = options?.onlyIf as
				| { etagMatches?: string; etagDoesNotMatch?: string }
				| undefined;
			if (onlyIf?.etagDoesNotMatch === '*' && existing) return null;
			if (onlyIf?.etagMatches && existing?.etag !== onlyIf.etagMatches) return null;
			const body =
				typeof value === 'string' ? value : new TextDecoder().decode(value as Uint8Array);
			const etag = `etag-${++seq}`;
			raw.set(key, { body, etag });
			return { key, etag } as unknown as R2Object;
		},
		async delete(key: string) {
			raw.delete(key);
		},
		async list(options?: R2ListOptions) {
			const prefix = options?.prefix ?? '';
			const objects = [...raw.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key }));
			return { objects, truncated: false } as unknown as R2Objects;
		}
	} as unknown as OwnerProjectBucket;
}

export const sampleApp = (overrides: Partial<AppsProjectRecord> = {}): AppsProjectRecord => ({
	id: 'proj-private',
	name: 'Private App',
	ownerId: OWNER.id,
	memberIds: ['legacy-member'],
	allowedHosts: ['App.Private.Example'],
	shownInHub: true,
	revision: 'rev-1',
	environments: [
		{
			environment: 'staging',
			address: 'https://app.private.example',
			version: '1.0.0',
			health: 'healthy'
		}
	],
	builds: [
		{
			version: '1.0.0',
			commit: 'abc1234',
			builtAt: '2026-12-20T12:00:00Z',
			note: 'Initial build'
		}
	],
	...overrides
});

export const postJson = (path: string, body: unknown, token: string, origin = ORIGIN) =>
	new Request(`${ORIGIN}${path}`, {
		method: 'POST',
		headers: { origin, 'content-type': 'application/json', authorization: `Bearer ${token}` },
		body: JSON.stringify(body)
	});

export const commentBody = (id: string, versionId: string, revision: string, host: string) => ({
	commentId: id,
	partId: 'part-nav',
	pageId: 'home',
	versionId,
	body: `Note ${id}`,
	expectedRevision: revision,
	host,
	idempotencyKey: `key-${id}-0001`
});

export async function setupOwnerScope() {
	const f = overviewFixture();
	const bucket = makeOwnerBucket();
	const now = f.homeDeps().now;
	const ctx = { bucket, ownerId: OWNER.id, config: HUB_CONFIG, hubVersion: 'hub-v1', now };
	const ownerToken = await f.native(OWNER);
	const otherToken = await f.native(OTHER);
	const commentDeps = (hasRelayGateway: boolean) => ({
		ownerId: OWNER.id,
		sessions: f.homeDeps().sessions,
		store: createProvisionedOwnerCommentsStore(ctx, { hasRelayGateway })
	});
	const getReq = (path: string, token = ownerToken) =>
		new Request(`${ORIGIN}${path}`, { headers: { authorization: `Bearer ${token}` } });
	return { f, bucket, now, ctx, ownerToken, otherToken, commentDeps, getReq };
}

export async function importProto(
	bucket: OwnerProjectBucket,
	now: number,
	html: string,
	previous: string | null = null
) {
	const repo = new PrototypeBundleRepository({ bucket, ownerId: OWNER.id, now: () => now });
	return repo.importRevision({
		project: 'nk-proto',
		name: 'NK Proto',
		html,
		previous,
		sha256: sha256(html)
	});
}
