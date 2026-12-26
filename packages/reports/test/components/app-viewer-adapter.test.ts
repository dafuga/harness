import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import AppPageModal from '../../src/components/projects-sessions/hub-home/AppPageModal.svelte';
import {
	readProjectAppComments,
	readProjectApps,
	submitProjectAppComment
} from '../../src/lib/projects-sessions/hub-home/appViewerAdapter';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});
}

const VALID_PAYLOAD = {
	projectId: 'proj/alpha',
	revision: 'rev-7',
	environmentsInOrder: [
		{
			order: 0,
			environment: 'production',
			address: 'https://prod.example.test/',
			version: 'v1.2.0',
			health: 'healthy',
			live: true,
			asleep: false,
			secureBrowser: false
		},
		{
			order: 1,
			environment: 'staging',
			address: 'https://staging.example.test/app',
			version: 'v1.3.0',
			health: 'asleep',
			live: true,
			asleep: true,
			secureBrowser: false
		}
	]
};

describe('readProjectApps happy path and ordering', () => {
	test('fetches scoped route and projects canonical order through AppsFactory', async () => {
		const fetcher = vi.fn(async () => jsonResponse(VALID_PAYLOAD));
		const res = await readProjectApps({
			projectId: 'proj/alpha',
			projectName: 'Alpha',
			allowedHosts: ['staging.example.test', 'prod.example.test'],
			preferredEnvironment: 'staging',
			fetcher
		});
		expect(fetcher).toHaveBeenCalledWith('/api/projects/proj%2Falpha/apps', {
			method: 'GET',
			credentials: 'same-origin',
			redirect: 'error',
			cache: 'no-store'
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.environments.map((e) => e.id)).toEqual(['staging', 'production']);
		expect(res.selectedEnvironmentId).toBe('staging');
		expect(res.environments[0].state).toBe('asleep');
		expect(res.environments[1].address).toBe('https://prod.example.test/');
	});

	test('propagates secure-browser mode when project disallows Hub embedding', async () => {
		const fetcher = vi.fn(async () => jsonResponse(VALID_PAYLOAD));
		const res = await readProjectApps({
			projectId: 'proj/alpha',
			allowedHosts: ['prod.example.test', 'staging.example.test'],
			preferredEnvironment: 'production',
			shownInHub: false,
			fetcher
		});
		expect(res.ok).toBe(true);
		if (!res.ok) return;
		expect(res.openInSecureBrowser).toBe(true);
		expect(res.environments[0].state).toBe('asleep');
		expect(res.environments[1].state).toBe('secure-browser');
	});
});

describe('readProjectApps isolation and failures', () => {
	test('enforces trusted host allowlist and fails closed on empty allowlist', async () => {
		const fetcher = vi.fn(async () => jsonResponse(VALID_PAYLOAD));
		const blocked = await readProjectApps({
			projectId: 'proj/alpha',
			allowedHosts: ['other.example.test'],
			preferredEnvironment: 'production',
			fetcher
		});
		expect(blocked).toMatchObject({ ok: false, reason: 'host-blocked' });

		const emptyList = await readProjectApps({
			projectId: 'proj/alpha',
			allowedHosts: [],
			fetcher
		});
		expect(emptyList).toMatchObject({ ok: false, reason: 'host-blocked' });
	});

	test('rejects mismatched project responses and HTTP/network failures safely', async () => {
		const mismatch = await readProjectApps({
			projectId: 'proj-a',
			fetcher: async () => jsonResponse({ ...VALID_PAYLOAD, projectId: 'proj-b' })
		});
		expect(mismatch).toMatchObject({ ok: false, reason: 'invalid-response' });

		const missing = await readProjectApps({
			projectId: 'proj-a',
			fetcher: async () => jsonResponse({ error: 'not-found' }, 404)
		});
		expect(missing).toMatchObject({ ok: false, reason: 'not-found', status: 404 });

		const down = await readProjectApps({
			projectId: 'proj-a',
			fetcher: async () => jsonResponse({ error: 'unavailable' }, 503)
		});
		expect(down).toMatchObject({ ok: false, reason: 'unavailable', status: 503 });

		const offline = await readProjectApps({
			projectId: 'proj-a',
			fetcher: async () => {
				throw new Error('offline');
			}
		});
		expect(offline).toMatchObject({ ok: false, reason: 'unavailable' });

		const badJson = await readProjectApps({
			projectId: 'proj-a',
			fetcher: async () => new Response('not-json', { status: 200 })
		});
		expect(badJson).toMatchObject({ ok: false, reason: 'invalid-response' });
	});
});

const STAGING_ITEM = {
	id: 'staging',
	name: 'Staging',
	version: 'v1.3.0',
	revision: 'rev-7',
	address: 'https://staging.example.test/app',
	health: 'healthy' as const,
	state: 'ready' as const,
	canBeOpened: 'yes' as const
};
const COMMENT_ROW = {
	id: 'req-bad-receipt-1',
	projectId: 'proj-alpha',
	partId: 'part-hero',
	pageId: 'page-home',
	versionId: 'staging::v1.3.0',
	authorId: 'owner-1',
	body: 'Test',
	revision: 'rev-7',
	status: 'waiting',
	visible: true,
	createdAt: '2026-12-20T15:00:00.000Z'
};
test('rejects tampered receipts and mismatched readback scope', async () => {
	const bundle = {
		idempotencyKey: COMMENT_ROW.id,
		projectId: 'proj-other',
		revision: 'rev-7',
		commentIds: [COMMENT_ROW.id],
		replayed: false,
		typedIntentOnly: true,
		liveCall: false,
		taskIntents: []
	};
	const tampered = async () => Response.json({ comment: COMMENT_ROW, bundle }, { status: 202 });
	const submission = {
		projectId: 'proj-alpha',
		environmentId: 'staging',
		version: 'v1.3.0',
		text: 'Test',
		requestId: COMMENT_ROW.id,
		part: 'part-hero',
		page: 'page-home'
	};
	await expect(
		submitProjectAppComment({
			submission,
			environment: STAGING_ITEM,
			allowedHosts: ['staging.example.test'],
			fetcher: tampered
		})
	).rejects.toThrow('receipt verification failed');
	const readback = vi.fn(async () =>
		Response.json({ comments: [{ ...COMMENT_ROW, projectId: 'proj-other' }], replies: [] })
	);
	const leaked = await readProjectAppComments({
		projectId: 'proj-alpha',
		environment: STAGING_ITEM,
		allowedHosts: ['staging.example.test'],
		fetcher: readback
	});
	expect(readback).toHaveBeenCalledWith(
		expect.stringContaining('/api/projects/proj-alpha/comments?'),
		{ method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store' }
	);
	expect(leaked).toMatchObject({
		ok: false,
		reason: 'invalid-response',
		comments: { canComment: false, messages: [] }
	});
});

test('AppPageModal renders cleanly without fake comments before load', () => {
	const props = {
		projectId: 'proj-alpha',
		projectName: 'Alpha',
		allowedHosts: ['staging.example.test'],
		initialOpen: true,
		onClose: () => {}
	};
	const html = render(AppPageModal, { props }).body;
	expect(html).toContain('Alpha');
	expect(html).toContain('Loading environments…');
	expect(html).not.toContain('<iframe');
});
