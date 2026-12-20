import { describe, expect, test, vi } from 'vitest';
import { readProjectApps } from '../../src/lib/projects-sessions/hub-home/appViewerAdapter';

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
			credentials: 'same-origin'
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
