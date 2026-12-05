import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerWebPush } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerWebPush';

const doubles = vi.hoisted(() => {
	const repositories: Array<{ database: unknown; list: ReturnType<typeof vi.fn> }> = [];
	const senders: Array<{ options: unknown }> = [];
	class TrackerWebPushServiceDouble {
		constructor(readonly options: unknown) {
			senders.push(this);
		}
	}
	const TrackerItemReadRepositoryDouble = vi.fn(function (database: unknown) {
		const repository = { database, list: vi.fn(() => ['row']) };
		repositories.push(repository);
		return repository;
	});
	return {
		repositories,
		senders,
		TrackerWebPushServiceDouble,
		TrackerItemReadRepositoryDouble,
		openPushAsks: vi.fn(() => ['ask']),
		readCosSafetyNotice: vi.fn(() => 'notice'),
		completeCosSafetyNotice: vi.fn()
	};
});

vi.mock('../../src/services/projects-sessions/TrackerWebPushService', () => ({
	TrackerWebPushService: doubles.TrackerWebPushServiceDouble
}));
vi.mock('../../src/repositories/projects-sessions/TrackerItemReadRepository', () => ({
	TrackerItemReadRepository: doubles.TrackerItemReadRepositoryDouble
}));
vi.mock('../../src/services/projects-sessions/tracker-web-push-service/openPushAsks', () => ({
	openPushAsks: doubles.openPushAsks
}));
vi.mock(
	'../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosDelivery',
	() => ({
		readCosSafetyNotice: doubles.readCosSafetyNotice,
		completeCosSafetyNotice: doubles.completeCosSafetyNotice
	})
);

const unitId = 'service.projects-sessions-tracker-native-runtime-service-compose-tracker-web-push';
const symbol = 'composeTrackerWebPush';

function createStore() {
	return { database: {} };
}

beforeEach(() => {
	vi.clearAllMocks();
	doubles.repositories.length = 0;
	doubles.senders.length = 0;
});

test('not-composed: a spoke or a hub without webPush gets nothing', () => {
	const store = createStore();
	const spoke = composeTrackerWebPush(
		store as never,
		{
			role: 'spoke',
			webPush: { database: '/fake/t.sqlite' }
		} as never
	);
	const hubWithoutPush = composeTrackerWebPush(store as never, { role: 'hub' } as never);
	expect(spoke).toBeUndefined();
	expect(hubWithoutPush).toBeUndefined();
	expect(doubles.repositories).toHaveLength(0);
	expect(doubles.senders).toHaveLength(0);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'not-composed',
			evidence: 'examples-cases',
			file: 'not-composed.json'
		},
		[
			{
				name: 'spoke with webPush options composes nothing',
				input: { role: 'spoke', webPush: { database: '/fake/t.sqlite' } },
				output: null
			},
			{ name: 'hub without webPush composes nothing', input: { role: 'hub' }, output: null }
		]
	);
});

test('hub-options: a hub builds the sender with its push options and clock', () => {
	const store = createStore();
	const fetchFake = vi.fn();
	const now = () => 42;
	const result = composeTrackerWebPush(
		store as never,
		{
			role: 'hub',
			webPush: { database: '/fake/t.sqlite', fetch: fetchFake },
			now
		} as never
	) as unknown as { options: Record<string, unknown> };
	expect(result).toBeInstanceOf(doubles.TrackerWebPushServiceDouble);
	expect(result.options.database).toBe('/fake/t.sqlite');
	expect(result.options.fetch).toBe(fetchFake);
	expect(result.options.now).toBe(now);
	expect(doubles.repositories).toHaveLength(1);
	expect(doubles.repositories[0].database).toBe(store.database);
	recordExampleCases(
		{ unitId, symbol, state: 'hub-options', evidence: 'examples-cases', file: 'hub-options.json' },
		[
			{
				name: 'hub builds sender with push database, fetch, and clock',
				input: {
					role: 'hub',
					webPush: { database: '/fake/t.sqlite', fetch: 'fetchFake' },
					now: 'now() = 42'
				},
				output: {
					senderType: 'TrackerWebPushService',
					database: '/fake/t.sqlite',
					fetch: 'fetchFake',
					clockReturns: 42,
					repositoryConstructedWithStoreDatabase: true
				}
			}
		]
	);
});

test('asks-port: asks lists flagged items and filters them', () => {
	const store = createStore();
	const result = composeTrackerWebPush(
		store as never,
		{
			role: 'hub',
			webPush: { database: '/fake/t.sqlite', fetch: vi.fn() },
			now: () => 42
		} as never
	) as unknown as { options: { asks: () => unknown } };
	const repository = doubles.repositories[0];
	expect(repository.list).not.toHaveBeenCalled();
	const asks = result.options.asks();
	expect(asks).toEqual(['ask']);
	expect(repository.list).toHaveBeenCalledWith({ flagged: true, limit: 1000 }, 42);
	expect(doubles.openPushAsks).toHaveBeenCalledWith(['row']);
	recordExampleCases(
		{ unitId, symbol, state: 'asks-port', evidence: 'examples-cases', file: 'asks-port.json' },
		[
			{
				name: 'asks() reads flagged items at the clock time and returns push asks',
				input: { call: 'options.asks()', clockReturns: 42 },
				output: {
					asks: ['ask'],
					listArgs: [{ flagged: true, limit: 1000 }, 42],
					openPushAsksArgs: [['row']],
					listCalledBeforeAsks: false
				}
			}
		]
	);
});

test('safety-port: the safety port reads and completes the Chief of Staff notice', () => {
	const store = createStore();
	const result = composeTrackerWebPush(
		store as never,
		{
			role: 'hub',
			webPush: { database: '/fake/t.sqlite', fetch: vi.fn() },
			now: () => 42
		} as never
	) as unknown as {
		options: { safety: { read: () => unknown; complete: (generation: string) => unknown } };
	};
	const safety = result.options.safety;
	expect(safety.read()).toBe('notice');
	expect(doubles.readCosSafetyNotice).toHaveBeenCalledWith(store);
	safety.complete('g1');
	expect(doubles.completeCosSafetyNotice).toHaveBeenCalledWith(store, 'g1');
	recordExampleCases(
		{ unitId, symbol, state: 'safety-port', evidence: 'examples-cases', file: 'safety-port.json' },
		[
			{
				name: 'read returns the Chief of Staff notice',
				input: { call: 'options.safety.read()' },
				output: { notice: 'notice', readArgs: ['store'] }
			},
			{
				name: 'complete forwards the notice generation',
				input: { call: "options.safety.complete('g1')" },
				output: { completedArgs: ['store', 'g1'] }
			}
		]
	);
});
