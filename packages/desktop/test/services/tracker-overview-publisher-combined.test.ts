import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTrackerOverviewPublisher } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createTrackerOverviewPublisher';
import { HostedFailureValidator } from '../../src/validators/development-tooling/HostedFailureValidator';
import { TRACKER_GET_URLS } from '../../../reports/src/lib/projects-sessions/project-overview/trackerReadTargets';

vi.mock(
	'../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/liveQuotaSources',
	() => ({
		liveQuotaSources: () => []
	})
);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function combinedPublisher() {
	const reads: string[] = [];
	const homes: string[] = [];
	const owner = { origin: 'https://hub.example.invalid', principalId: 'owner', token: 'fixture' };
	const connection = { version: 1, delay: 0, status: 'in_progress' };
	const put = vi.fn(async (_credential: typeof owner, _body: string) => {});
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		if (url === owner.origin + '/api/hub-home') {
			homes.push(String(init.body));
			return Response.json({});
		}
		reads.push(url);
		if (url !== TRACKER_GET_URLS.items) return Response.json([]);
		const item = {
			id: 'task',
			agent: 'desktop',
			project: 'Home directory',
			title: 'Flight ' + connection.version,
			status: connection.status,
			updated_at: new Date().toISOString(),
			stage: 'build'
		};
		await new Promise((resolve) => setTimeout(resolve, connection.delay));
		return Response.json([
			item,
			{ ...item, id: 'hidden', sensitive: true, title: 'Private title' }
		]);
	});
	const publisher = createTrackerOverviewPublisher({
		authority: { authorize: async () => owner, version: () => connection.version, put },
		env: {
			HARNESS_TRACKER_OVERVIEW_PUBLISH: '1',
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: owner.principalId,
			HARNESS_HUB_HOME_PUBLISH: '1'
		}
	})!;
	return { publisher, connection, put, reads, homes };
}

test('combined owner publication reads once and keeps Home details out of the overview', async () => {
	const { publisher, connection, put, reads, homes } = combinedPublisher();
	connection.delay = 4400;
	publisher.start();
	await vi.advanceTimersByTimeAsync(9000);
	publisher.stop();
	expect(reads.sort()).toEqual(
		[
			TRACKER_GET_URLS.items,
			TRACKER_GET_URLS.homeRuns,
			TRACKER_GET_URLS.machines,
			TRACKER_GET_URLS.providerPreference
		].sort()
	);
	const overview = put.mock.calls[0][1];
	expect(overview).toContain('Flight 1');
	expect(overview).toContain('"stage":"build"');
	expect(overview).not.toContain('Home directory');
	expect(homes).toHaveLength(1);
	expect(JSON.parse(homes[0])).toMatchObject({
		overview: JSON.parse(overview),
		projectDirectory: [{ name: 'Home directory' }]
	});
	expect(homes[0]).not.toContain('Private title');
	expect(overview).not.toContain('Private title');
});

test('a shared timeout clears both outputs and the next flight reads fresh data', async () => {
	const { publisher, connection, put, homes, reads } = combinedPublisher();
	publisher.start();
	await vi.advanceTimersByTimeAsync(100);
	connection.delay = 9000;
	await vi.advanceTimersByTimeAsync(28000);
	expect(homes).toHaveLength(2);
	expect(JSON.parse(homes[1]).overview).toEqual({ status: 'unavailable' });
	expect(put.mock.calls[1][1]).toBe('{"status":"unavailable"}');
	connection.delay = 0;
	connection.version++;
	await vi.advanceTimersByTimeAsync(12000);
	publisher.stop();
	expect(homes[2]).toContain('Flight 2');
	expect(homes[2]).not.toContain('Flight 1');
	expect(reads.filter((url) => url === TRACKER_GET_URLS.items)).toHaveLength(3);
});

test('revocation while reading or writing and a refused PUT discard pending Home work', async () => {
	const { publisher, connection, put, homes, reads } = combinedPublisher();
	connection.delay = 100;
	publisher.start();
	await vi.advanceTimersByTimeAsync(50);
	connection.version++;
	await vi.advanceTimersByTimeAsync(100);
	expect(put).not.toHaveBeenCalled();
	put.mockImplementationOnce(async () => {
		connection.version++;
	});
	put.mockRejectedValueOnce(new HostedFailureValidator('denied', 403));
	await vi.advanceTimersByTimeAsync(60000);
	expect(put).toHaveBeenCalledTimes(2);
	expect(homes).toEqual([]);
	expect(reads.filter((url) => url === TRACKER_GET_URLS.items)).toHaveLength(3);
	connection.version++;
	await vi.advanceTimersByTimeAsync(20200);
	publisher.stop();
	expect(homes).toHaveLength(1);
	expect(homes[0]).toContain('Flight 4');
});

test('Home can show an unfamiliar status while the strict overview fails closed', async () => {
	const { publisher, connection, put, homes } = combinedPublisher();
	connection.status = 'future';
	publisher.start();
	await vi.advanceTimersByTimeAsync(100);
	publisher.stop();
	expect(put.mock.calls[0][1]).toBe('{"status":"unavailable"}');
	expect(homes[0]).toContain('Home directory');
});
