import { describe, expect, it, vi } from 'vitest';
import {
	openCompareBuild,
	readCompareSources
} from '../../src/lib/projects-sessions/hub-home/CompareFactory.adapter';

const REV_NEW = 'a'.repeat(64);
const REV_OLD = 'b'.repeat(64);

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), { status });
}

const REAL_APPS_ENVELOPE = {
	projectId: 'proj-1',
	revision: 'rev-1',
	environmentsInOrder: [
		{
			order: 0,
			environment: 'staging',
			address: 'https://staging.example.com',
			version: '2.15.1',
			health: 'healthy',
			live: true,
			asleep: false,
			secureBrowser: false
		}
	],
	byEnvironment: {
		staging: { address: 'https://staging.example.com', version: '2.15.1', health: 'healthy' }
	}
};

const REAL_COMMENTS_ENVELOPE = {
	comments: [
		{
			id: 'c1',
			projectId: 'proj-1',
			partId: 'card',
			pageId: 'home',
			versionId: '2.15.0',
			authorId: 'owner-1',
			authorKind: 'person',
			body: 'Tighten padding',
			revision: 'rev-1',
			status: 'working',
			visible: true,
			createdAt: '2026-12-20T15:00:00.000Z'
		},
		{
			id: 'c-hidden',
			projectId: 'proj-1',
			versionId: '2.15.0',
			status: 'waiting',
			visible: false
		}
	],
	replies: []
};

const REAL_BUILDS_ENVELOPE = {
	projectId: 'proj-1',
	revision: 'rev-b1',
	builds: [
		{
			version: '2.15.1',
			commit: 'abc1234',
			builtAt: '2026-12-20T15:00:00Z',
			note: 'Current',
			openable: true,
			unavailableReason: null,
			nearestOpenableVersion: null,
			environments: ['staging']
		}
	]
};

const REAL_PROTO_HISTORY = {
	project: 'hub',
	name: 'Harness Hub',
	latestRevision: REV_NEW,
	revisions: [
		{
			revision: REV_NEW,
			importedAt: '2026-12-20T15:00:00Z',
			bytes: 1024,
			latest: true,
			commentCount: 1
		},
		{
			revision: REV_OLD,
			name: 'Harness Hub',
			importedAt: null,
			bytes: 980,
			latest: false,
			commentCount: 0
		}
	]
};

const OPEN_INTENT = {
	action: 'open',
	method: 'POST',
	endpoint: '/api/projects/proj-1/apps/builds/2.14.2/open',
	projectId: 'proj-1',
	version: '2.14.2',
	commit: 'a07d5c3',
	address: 'https://build.example.com',
	expectedRevision: 'rev-1',
	currentRevision: 'rev-1',
	idempotencyKey: 'key-1',
	replayed: false,
	typedIntentOnly: true,
	liveCall: false,
	executedProductionAction: false
};

describe('CompareFactory real-endpoint adapter', () => {
	it('preserves full 64-char revisions and reads real Apps/Comments envelopes', async () => {
		const calls: Array<{ url: string; init?: RequestInit }> = [];
		const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			if (url.endsWith('/apps')) return jsonResponse(REAL_APPS_ENVELOPE);
			if (url.endsWith('/apps/builds')) return jsonResponse(REAL_BUILDS_ENVELOPE);
			if (url.endsWith('/comments')) return jsonResponse(REAL_COMMENTS_ENVELOPE);
			return jsonResponse(REAL_PROTO_HISTORY);
		});
		const loaded = await readCompareSources({
			projectId: 'proj-1',
			prototypeProjectSlug: 'hub',
			fetcher
		});
		expect(loaded.ok).toBe(true);
		if (!loaded.ok) return;
		expect(loaded.prototypeVersions.map((v) => v.revision)).toEqual([REV_NEW, REV_OLD]);
		expect(loaded.prototypeVersions[0].version).toBe(REV_NEW.slice(0, 7));
		expect(loaded.prototypeVersions[1].note).toBe('Earlier revision');
		expect(loaded.builds[0]?.unavailableReason).toBeUndefined();
		expect(loaded.builds[0]?.nearestOpenableVersion).toBeUndefined();
		expect(loaded.comments.map((c) => c.id)).toEqual(['c1']);
		expect(calls.some((c) => c.url.includes('history=1'))).toBe(true);
		expect(calls.every((c) => c.init?.cache === 'no-store' && c.init?.redirect === 'error')).toBe(
			true
		);
	});

	it('allows prototype-only projects when /apps returns 404', async () => {
		const loaded = await readCompareSources({
			projectId: 'proto-only',
			prototypeProjectSlug: 'hub',
			fetcher: async (url) => {
				if (url.includes('history=1')) return jsonResponse(REAL_PROTO_HISTORY);
				if (url.endsWith('/comments')) return jsonResponse(REAL_COMMENTS_ENVELOPE);
				return new Response(null, { status: 404 });
			}
		});
		expect(loaded.ok).toBe(true);
		if (!loaded.ok) return;
		expect(loaded.environments).toEqual([]);
		expect(loaded.revision).toBe(REV_NEW);
		expect(loaded.prototypeVersions[1].revision).toBe(REV_OLD);
	});
});

describe('CompareFactory adapter error masking', () => {
	it('masks 401/403/404 and rejects mismatched projectId responses', async () => {
		const masked = await readCompareSources({
			projectId: 'proj-1',
			fetcher: async () => new Response(null, { status: 404 })
		});
		expect(masked).toMatchObject({ ok: false, reason: 'UNAUTHORIZED_ACCESS', status: 404 });
		const forbidden = await readCompareSources({
			projectId: 'proj-1',
			prototypeProjectSlug: 'hub',
			fetcher: async (url) =>
				url.includes('history=1')
					? jsonResponse(REAL_PROTO_HISTORY)
					: new Response(null, { status: 403 })
		});
		expect(forbidden).toMatchObject({ ok: false, reason: 'UNAUTHORIZED_ACCESS', status: 403 });
		const mismatch = await readCompareSources({
			projectId: 'proj-1',
			fetcher: async (url) =>
				jsonResponse(
					url.endsWith('/apps')
						? { projectId: 'other', revision: 'r1', environmentsInOrder: [] }
						: {}
				)
		});
		expect(mismatch).toMatchObject({ ok: false, reason: 'INVALID_RESPONSE' });
	});
});

describe('CompareFactory build open intent', () => {
	it('validates POST /apps/builds/[version]/open intent and fallback', async () => {
		const opened = await openCompareBuild({
			projectId: 'proj-1',
			version: '2.14.2',
			expectedRevision: 'rev-1',
			idempotencyKey: 'key-1',
			fetcher: async () => jsonResponse({ intent: OPEN_INTENT }, 202)
		});
		expect(opened.ok).toBe(true);
		const fallback = await openCompareBuild({
			projectId: 'proj-1',
			version: '2.14.0',
			expectedRevision: 'rev-1',
			fetcher: async () =>
				jsonResponse({ nearestOpenableVersion: '2.14.2', message: 'Old build unavailable.' }, 409)
		});
		expect(fallback).toMatchObject({
			ok: false,
			reason: 'OLD_BUILD_UNAVAILABLE',
			nearestOpenableVersion: '2.14.2',
			status: 409
		});
	});
});
