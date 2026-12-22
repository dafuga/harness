import { expect, test } from 'vitest';
import { serveFeatureDeliveries } from '../../src/routes/api/tracker-overview/deliveries/deliveryPolicy';
import { serveTrackerOverview } from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';
import type { OverviewDeps } from '../../src/routes/api/tracker-overview/trackerOverviewPolicy.types';
import { featureDeliveryApi } from '../../../../src/core/projects-sessions/featureDelivery';

const origin = 'https://hub.example.test';
const found = (id: string, kind: string, resource: string) => ({ actor: { id }, kind, resource });
const owner = found('owner', 'browser', 'projects');

const deps = (ownerId: string | undefined, session: unknown) =>
	({ ownerId, sessions: { resolve: async () => session }, now: 0 }) as unknown as OverviewDeps;

async function overview(ownerId: string | undefined, session: unknown, method = 'GET') {
	const response = await serveTrackerOverview(
		new Request(`${origin}/api/tracker-overview`, { method }),
		deps(ownerId, session)
	);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	return [response.status, await response.json()];
}

async function delivery(ownerId: string | undefined, session: unknown, method = 'GET') {
	const response = await serveFeatureDeliveries(
		new Request(`${origin}${featureDeliveryApi}?project=sample`, { method }),
		deps(ownerId, session)
	);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	return response.status;
}

const gates: [string, string | undefined, unknown, unknown[], number][] = [
	['no owner configured', undefined, owner, [404, { error: 'not-found' }], 404],
	['blank owner', '', found('', 'browser', 'projects'), [404, { error: 'not-found' }], 404],
	['no session', 'owner', null, [401, { error: 'session-required' }], 401],
	[
		'another person',
		'owner',
		found('member', 'browser', 'projects'),
		[403, { error: 'forbidden' }],
		403
	]
];

test.each(gates)('overview and deliveries: %s', async (_name, ownerId, session, body, status) => {
	expect(await overview(ownerId, session)).toEqual(body);
	expect(await overview(ownerId, session, 'PUT')).toEqual(body);
	expect(await delivery(ownerId, session)).toBe(status);
});

test('any session of the owner reads, whatever its kind and scope', async () => {
	for (const kind of ['browser', 'native'])
		for (const resource of ['projects', 'accounts']) {
			const session = found('owner', kind, resource);
			expect(await overview('owner', session)).toEqual([503, { status: 'unavailable' }]);
			expect(await delivery('owner', session)).toBe(503);
			expect(await delivery('owner', session, 'POST')).toBe(405);
		}
});

test('only the Mac app with project scope publishes the overview', async () => {
	const app = found('owner', 'native', 'projects');
	expect(await overview('owner', app, 'PUT')).toEqual([503, { error: 'unavailable' }]);
	for (const session of [owner, found('owner', 'native', 'accounts')])
		expect(await overview('owner', session, 'PUT')).toEqual([403, { error: 'forbidden' }]);
});
