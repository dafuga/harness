import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerIgnoreExpiry } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerIgnoreExpiry';
import { trackerTimeZone } from '../../src/utils/projects-sessions/normalizeTrackerDue';

const UNIT_ID =
	'service.projects-sessions-tracker-native-runtime-service-compose-tracker-ignore-expiry';
const SYMBOL = 'composeTrackerIgnoreExpiry';

const mocks = vi.hoisted(() => ({
	constructed: [] as unknown[],
	restore: vi.fn(),
	planTrackerIgnoreExpiry: vi.fn(() => ({ status: 'open' }))
}));

vi.mock('../../src/repositories/projects-sessions/TrackerIgnoreExpiryRepository', () => ({
	TrackerIgnoreExpiryRepository: class {
		restore = mocks.restore;
		constructor(store: unknown) {
			mocks.constructed.push(store);
		}
	}
}));

vi.mock('../../src/utils/projects-sessions/planTrackerIgnoreExpiry', () => ({
	planTrackerIgnoreExpiry: mocks.planTrackerIgnoreExpiry
}));

const store = { node: 'node-a' } as never;

beforeEach(() => {
	vi.clearAllMocks();
	mocks.constructed.length = 0;
});

test('spoke role gets no sweep and never builds the repository', () => {
	const sweep = composeTrackerIgnoreExpiry(store, { role: 'spoke', node: 'node-a' } as never);
	expect(sweep).toBeUndefined();
	expect(mocks.constructed).toHaveLength(0);
	expect(mocks.restore).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'spoke-none',
			evidence: 'examples-cases',
			file: 'spoke-none.json'
		},
		[
			{
				name: 'spoke compose returns no sweep',
				input: { role: 'spoke', node: 'node-a' },
				output: null
			},
			{
				name: 'spoke compose builds no repository',
				input: { role: 'spoke', store: 'node-a' },
				output: { constructed: 0, restoreCalls: 0 }
			}
		]
	);
});

test('hub sweep restores with a fresh clock each run', () => {
	const now = vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(20);
	const sweep = composeTrackerIgnoreExpiry(store, { role: 'hub', now, timeZone: 'UTC' } as never);
	expect(mocks.constructed).toEqual([store]);
	expect(mocks.restore).not.toHaveBeenCalled();
	expect(sweep).toBeTypeOf('function');
	sweep?.();
	sweep?.();
	expect(mocks.restore).toHaveBeenCalledTimes(2);
	const [first, second] = mocks.restore.mock.calls.map(
		(call) => call[0] as (item: unknown) => unknown
	);
	expect(first({ id: 'x' })).toEqual({ status: 'open' });
	expect(second({ id: 'x' })).toEqual({ status: 'open' });
	expect(mocks.planTrackerIgnoreExpiry).toHaveBeenNthCalledWith(
		1,
		{ id: 'x' },
		{ now: 10, node: 'node-a', timeZone: 'UTC' }
	);
	expect(mocks.planTrackerIgnoreExpiry).toHaveBeenNthCalledWith(
		2,
		{ id: 'x' },
		{ now: 20, node: 'node-a', timeZone: 'UTC' }
	);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'hub-sweep',
			evidence: 'examples-cases',
			file: 'hub-sweep.json'
		},
		[
			{
				name: 'hub compose builds one repository with the store',
				input: { role: 'hub', timeZone: 'UTC' },
				output: { constructed: 1, restoreCalls: 0, sweep: 'function' }
			},
			{
				name: 'first sweep plans with clock 10',
				input: { item: { id: 'x' }, clock: { now: 10, node: 'node-a', timeZone: 'UTC' } },
				output: { status: 'open' }
			},
			{
				name: 'second sweep plans with clock 20',
				input: { item: { id: 'x' }, clock: { now: 20, node: 'node-a', timeZone: 'UTC' } },
				output: { status: 'open' }
			}
		]
	);
});

test('default time zone is the Tracker zone', () => {
	const sweep = composeTrackerIgnoreExpiry(store, { role: 'hub', now: () => 5 } as never);
	expect(sweep).toBeTypeOf('function');
	sweep?.();
	const [plan] = mocks.restore.mock.calls[0] as [(item: unknown) => unknown];
	expect(plan({ id: 'x' })).toEqual({ status: 'open' });
	expect(mocks.planTrackerIgnoreExpiry).toHaveBeenCalledWith(
		{ id: 'x' },
		{ now: 5, node: 'node-a', timeZone: trackerTimeZone }
	);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'default-zone',
			evidence: 'examples-cases',
			file: 'default-zone.json'
		},
		[
			{
				name: 'hub sweep without timeZone uses the Tracker zone',
				input: { role: 'hub', now: 5 },
				output: { status: 'open', timeZone: trackerTimeZone }
			}
		]
	);
});
