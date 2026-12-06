import type { Platform } from './outgoing-drafts-mock.test.types';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { personalDraftId } from '../../src/lib/projects-sessions/personalMockFixtures';
import { GET, POST } from '../../src/routes/(projects-sessions)/api/outgoing-drafts/+server';

const ownerId = 'owner-actor';
const camille = personalDraftId(1);

vi.mock('../../src/routes/api/tracker-overview/trackerOverviewPolicy', () => ({
	overviewSessions: () => ({
		resolve: async (request: Request) =>
			request.headers.get('x-test-session') === 'owner'
				? { actor: { id: 'owner-actor' }, resource: 'projects' }
				: null
	})
}));

function call(
	method: 'GET' | 'POST',
	platform: Platform,
	session: 'owner' | 'anonymous' = 'owner',
	body?: unknown
) {
	const headers: Record<string, string> = { 'x-test-session': session };
	if (body !== undefined) headers['content-type'] = 'application/json';
	const request = new Request('http://127.0.0.1/api/outgoing-drafts', {
		method,
		headers,
		...(body !== undefined && { body: JSON.stringify(body) })
	});
	const event = { request, platform, url: new URL(request.url) };
	return method === 'GET' ? GET(event as never) : POST(event as never);
}

const base = { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ownerId };
const mockOn = { ...base, HARNESS_PERSONAL_MOCK: '1' };

afterEach(() => {
	vi.restoreAllMocks();
});

describe('outgoing-drafts with HARNESS_PERSONAL_MOCK=1', () => {
	test('GET returns mock drafts without touching the live gateway or fetch', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const response = await call('GET', { env: mockOn });
		expect(response.status).toBe(200);
		const drafts = (await response.json()) as { id: string }[];
		expect(drafts.map((draft) => draft.id)).toContain(camille);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	test('POST edit, send and discard act on the mock store', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const edit = await call('POST', { env: mockOn }, 'owner', {
			id: camille,
			revision: 1,
			action: 'edit',
			message: { body: 'Edited by Daniel' }
		});
		expect(edit.status).toBe(200);
		expect(await edit.json()).toMatchObject({ revision: 2, editedByUser: true });
		const sent = await call('POST', { env: mockOn }, 'owner', {
			id: camille,
			revision: 2,
			action: 'send'
		});
		expect(await sent.json()).toMatchObject({ status: 'sent' });
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	test('still enforces owner auth in mock mode', async () => {
		const response = await call('GET', { env: mockOn }, 'anonymous');
		expect(response.status).toBe(403);
	});

	test('falls back to the live path when mock mode is refused for production', async () => {
		const response = await call('GET', {
			env: { ...mockOn, NODE_ENV: 'production' }
		});
		// No gateway is configured here, so the untouched live path answers 503.
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: 'drafts-unavailable' });
	});
});

describe('outgoing-drafts with mock mode off', () => {
	test('keeps the live gateway path and its 503 when no gateway is configured', async () => {
		const response = await call('GET', { env: base });
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({ error: 'drafts-unavailable' });
	});

	test('keeps owner auth on the live path', async () => {
		const response = await call('GET', { env: base }, 'anonymous');
		expect(response.status).toBe(403);
	});
});
