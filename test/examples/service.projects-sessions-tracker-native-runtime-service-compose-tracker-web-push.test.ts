import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerWebPush } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerWebPush';

const UNIT = 'service.projects-sessions-tracker-native-runtime-service-compose-tracker-web-push';
const SYMBOL = 'composeTrackerWebPush';

interface SenderOptions {
	database: string;
	fetch: unknown;
	now: () => number;
	asks: () => unknown[];
	safety: { read: () => unknown; complete: (generation: string) => unknown };
}

const fakes = vi.hoisted(() => {
	class FakeTrackerWebPushService {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	}
	const repositoryDatabases: unknown[] = [];
	const listMock = vi.fn(() => ['row']);
	return {
		FakeTrackerWebPushService,
		repositoryDatabases,
		listMock,
		FakeReadRepository: vi.fn(function (database: unknown) {
			repositoryDatabases.push(database);
			return { list: listMock };
		}),
		openPushAsks: vi.fn(() => ['ask']),
		readCosSafetyNotice: vi.fn(() => 'notice'),
		completeCosSafetyNotice: vi.fn()
	};
});

vi.mock('../../src/services/projects-sessions/TrackerWebPushService', () => ({
	TrackerWebPushService: fakes.FakeTrackerWebPushService
}));

vi.mock('../../src/repositories/projects-sessions/TrackerItemReadRepository', () => ({
	TrackerItemReadRepository: fakes.FakeReadRepository
}));

vi.mock('../../src/services/projects-sessions/tracker-web-push-service/openPushAsks', () => ({
	openPushAsks: fakes.openPushAsks
}));

vi.mock(
	'../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosDelivery',
	() => ({
		readCosSafetyNotice: fakes.readCosSafetyNotice,
		completeCosSafetyNotice: fakes.completeCosSafetyNotice
	})
);

function optionsOf(result: unknown): SenderOptions {
	return (result as { options: SenderOptions }).options;
}

function makeStore() {
	return { database: {} };
}

test('a spoke or a hub without webPush gets nothing', () => {
	vi.clearAllMocks();
	fakes.repositoryDatabases.length = 0;
	const store = makeStore();
	const spoke = composeTrackerWebPush(
		store as never,
		{ role: 'spoke', webPush: { database: '/fake/t.sqlite' } } as never
	);
	const hubWithoutPush = composeTrackerWebPush(store as never, { role: 'hub' } as never);
	expect(spoke).toBeUndefined();
	expect(hubWithoutPush).toBeUndefined();
	expect(fakes.repositoryDatabases).toEqual([]);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'not-composed',
			evidence: 'examples-cases',
			file: 'not-composed.json'
		},
		[
			{ name: 'spoke gets no sender', input: { role: 'spoke' }, output: undefined },
			{ name: 'hub without webPush gets no sender', input: { role: 'hub' }, output: undefined }
		]
	);
});

test('a hub builds the sender with its push options and clock', () => {
	vi.clearAllMocks();
	fakes.repositoryDatabases.length = 0;
	const store = makeStore();
	const fetchFake = vi.fn();
	const now = () => 42;
	const result = composeTrackerWebPush(
		store as never,
		{
			role: 'hub',
			webPush: { database: '/fake/t.sqlite', fetch: fetchFake },
			now
		} as never
	);
	const options = optionsOf(result);
	expect(result).toBeInstanceOf(fakes.FakeTrackerWebPushService);
	expect(options.database).toBe('/fake/t.sqlite');
	expect(options.fetch).toBe(fetchFake);
	expect(options.now).toBe(now);
	expect(fakes.repositoryDatabases).toEqual([store.database]);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'hub-options',
			evidence: 'examples-cases',
			file: 'hub-options.json'
		},
		[
			{
				name: 'hub sender gets web push options',
				input: { role: 'hub', database: '/fake/t.sqlite' },
				output: { database: options.database, now: options.now() }
			}
		]
	);
});

test('asks lists flagged items and filters them', () => {
	vi.clearAllMocks();
	fakes.repositoryDatabases.length = 0;
	const store = makeStore();
	const options = optionsOf(
		composeTrackerWebPush(
			store as never,
			{
				role: 'hub',
				webPush: { database: '/fake/t.sqlite', fetch: vi.fn() },
				now: () => 42
			} as never
		)
	);
	expect(fakes.listMock).not.toHaveBeenCalled();
	expect(options.asks()).toEqual(['ask']);
	expect(fakes.listMock).toHaveBeenCalledWith({ flagged: true, limit: 1000 }, 42);
	expect(fakes.openPushAsks).toHaveBeenCalledWith(['row']);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'asks-port',
			evidence: 'examples-cases',
			file: 'asks-port.json'
		},
		[
			{
				name: 'asks returns filtered flagged items',
				input: { flagged: true, limit: 1000 },
				output: ['ask']
			}
		]
	);
});

test('the safety port reads and completes the Chief of Staff notice', () => {
	vi.clearAllMocks();
	fakes.repositoryDatabases.length = 0;
	const store = makeStore();
	const options = optionsOf(
		composeTrackerWebPush(
			store as never,
			{
				role: 'hub',
				webPush: { database: '/fake/t.sqlite', fetch: vi.fn() },
				now: () => 42
			} as never
		)
	);
	expect(options.safety.read()).toBe('notice');
	expect(fakes.readCosSafetyNotice).toHaveBeenCalledWith(store);
	options.safety.complete('g1');
	expect(fakes.completeCosSafetyNotice).toHaveBeenCalledWith(store, 'g1');
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'safety-port',
			evidence: 'examples-cases',
			file: 'safety-port.json'
		},
		[
			{ name: 'safety read returns the notice', input: {}, output: 'notice' },
			{ name: 'safety complete passes the generation', input: 'g1', output: undefined }
		]
	);
});
