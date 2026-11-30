import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { composeTrackerIgnoreExpiry } from '../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerIgnoreExpiry';
import { trackerTimeZone } from '../../src/utils/projects-sessions/normalizeTrackerDue';
import type { TrackerNativeRuntimeOptions } from '../../src/services/projects-sessions/TrackerNativeRuntimeService.types';

const mocks = vi.hoisted(() => ({
	restore: vi.fn(),
	constructed: [] as unknown[],
	plan: vi.fn((_item?: unknown, _clock?: unknown): unknown => ({ status: 'open' }))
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
	planTrackerIgnoreExpiry: mocks.plan
}));

const unitId =
	'service.projects-sessions-tracker-native-runtime-service-compose-tracker-ignore-expiry';
const symbol = 'composeTrackerIgnoreExpiry';
const evidence = 'examples-cases';
const store = { node: 'node-a' } as never;

function options(value: Record<string, unknown>): TrackerNativeRuntimeOptions {
	return value as never;
}

function restoreCallback(index: number): (item: unknown) => unknown {
	const call = mocks.restore.mock.calls[index] as unknown[] | undefined;
	return call?.[0] as (item: unknown) => unknown;
}

beforeEach(() => {
	mocks.restore.mockClear();
	mocks.plan.mockClear();
	mocks.constructed.length = 0;
});

test('a spoke gets no sweep', () => {
	const result = composeTrackerIgnoreExpiry(store, options({ role: 'spoke', node: 'node-a' }));
	expect(result).toBeUndefined();
	expect(mocks.constructed).toHaveLength(0);
	recordExampleCases({ unitId, symbol, state: 'spoke-none', evidence, file: 'spoke-none.json' }, [
		{ name: 'spoke returns no sweep', input: { role: 'spoke' }, output: null }
	]);
});

test('a hub sweep restores with a fresh clock each run', () => {
	const now = vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(20);
	const sweep = composeTrackerIgnoreExpiry(store, options({ role: 'hub', now, timeZone: 'UTC' }));
	expect(mocks.constructed).toEqual([store]);
	expect(mocks.restore).not.toHaveBeenCalled();
	const second = sweep as () => void;
	second();
	second();
	expect(mocks.restore).toHaveBeenCalledTimes(2);
	const first = restoreCallback(0);
	const later = restoreCallback(1);
	expect(first({ id: 'x' })).toEqual({ status: 'open' });
	expect(mocks.plan).toHaveBeenNthCalledWith(
		1,
		{ id: 'x' },
		{ now: 10, node: 'node-a', timeZone: 'UTC' }
	);
	expect(later({ id: 'x' })).toEqual({ status: 'open' });
	expect(mocks.plan).toHaveBeenNthCalledWith(
		2,
		{ id: 'x' },
		{ now: 20, node: 'node-a', timeZone: 'UTC' }
	);
	recordExampleCases({ unitId, symbol, state: 'hub-sweep', evidence, file: 'hub-sweep.json' }, [
		{
			name: 'first sweep plans with clock 10',
			input: { role: 'hub', timeZone: 'UTC' },
			output: { status: 'open' }
		},
		{
			name: 'second sweep plans with clock 20',
			input: { role: 'hub', timeZone: 'UTC' },
			output: { status: 'open' }
		}
	]);
});

test('the time zone defaults to the Tracker zone', () => {
	const sweep = composeTrackerIgnoreExpiry(
		store,
		options({ role: 'hub', now: () => 5 })
	) as () => void;
	sweep();
	const restore = restoreCallback(0);
	expect(restore({ id: 'y' })).toEqual({ status: 'open' });
	expect(mocks.plan).toHaveBeenCalledWith(
		{ id: 'y' },
		{ now: 5, node: 'node-a', timeZone: trackerTimeZone }
	);
	recordExampleCases(
		{ unitId, symbol, state: 'default-zone', evidence, file: 'default-zone.json' },
		[
			{
				name: 'default zone is the Tracker zone',
				input: { role: 'hub', now: 5 },
				output: { now: 5, node: 'node-a', timeZone: trackerTimeZone }
			}
		]
	);
});
