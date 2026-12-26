import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import type { HomeDeps } from '../../src/routes/api/hub-home/homePolicy.types';

const root = 'https://hub.example.test/api/hub-home';
const hidden = [404, { error: 'not-found' }];
const unreadable = [200, { granted: false, snapshot: null }];
const granted = [200, { granted: true, actorId: 'owner', snapshot: null, controlled: [] }];
const session = (id: string, kind: string, resource: string) => ({
	actor: { id },
	kind,
	resource
});

async function answer(
	ownerId: string | undefined,
	found: unknown,
	method = 'GET',
	path = ''
): Promise<unknown[]> {
	const deps = {
		ownerId,
		sessions: { resolve: async () => found },
		now: 0
	} as unknown as HomeDeps;
	const response = await serveHubHome(new Request(root + path, { method }), deps);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	return [response.status, await response.json()];
}

const refused: [string, string | undefined, unknown][] = [
	['no owner configured', undefined, session('owner', 'browser', 'projects')],
	['blank owner', '', session('', 'browser', 'projects')],
	['no session', 'owner', null],
	['another person', 'owner', session('member', 'browser', 'projects')],
	['session without an actor id', 'owner', { actor: {}, kind: 'browser' }]
];

test.each(refused)('%s gets nothing', async (_name, ownerId, found) => {
	expect(await answer(ownerId, found)).toEqual(unreadable);
	expect(await answer(ownerId, found, 'PUT')).toEqual(hidden);
	expect(await answer(ownerId, found, 'GET', '/doc')).toEqual(hidden);
});

test('the owner in a browser reads Home, whatever the scope', async () => {
	for (const resource of ['projects', 'accounts'])
		expect(await answer('owner', session('owner', 'browser', resource))).toEqual(granted);
});

test('the owner in a native app with project scope reads Home and publishes, without chat writes', async () => {
	const app = session('owner', 'native', 'projects');
	expect(await answer('owner', app)).toEqual(granted);
	expect(await answer('owner', app, 'PUT')).toEqual([503, { error: 'unavailable' }]);
	expect(await answer('owner', app, 'POST', '/chat')).toEqual(hidden);
});

test('any other kind or scope of the owner is hidden, the read too', async () => {
	for (const found of [
		session('owner', 'native', 'accounts'),
		session('owner', 'cli', 'projects')
	]) {
		expect(await answer('owner', found)).toEqual(hidden);
		expect(await answer('owner', found, 'PUT')).toEqual(hidden);
	}
});

test('a failing session check says nothing about Home', async () => {
	const deps = {
		ownerId: 'owner',
		sessions: {
			resolve: async () => {
				throw new Error('down');
			}
		},
		now: 0
	} as unknown as HomeDeps;
	const response = await serveHubHome(new Request(root), deps);
	expect(response.status).toBe(503);
});
