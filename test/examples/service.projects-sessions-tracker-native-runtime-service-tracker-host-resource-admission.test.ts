import { homedir } from 'node:os';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerHostResourceAdmission,
	trackerHostRamSlots
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostResourceAdmission';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerHostLaunchConfig } from '../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type { TrackerOccupiedRun } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission.types';
import type { TrackerHostResources } from '../../src/utils/projects-sessions/trackerHostResources.types';

const recordBase = {
	unitId:
		'service.projects-sessions-tracker-native-runtime-service-tracker-host-resource-admission',
	symbol: 'trackerHostResourceAdmission',
	evidence: 'examples-cases'
};

function makeStore(node: string, projectName = 'other-project') {
	const get = vi.fn(() => ({ name: projectName }));
	return {
		node,
		database: { prepare: vi.fn(() => ({ get })) }
	} as unknown as TrackerPersistenceService;
}

function makeRuns(count: number): TrackerOccupiedRun[] {
	return Array.from(
		{ length: count },
		(_, index) => ({ itemId: `item-${index}` }) as TrackerOccupiedRun
	);
}

function makeResources(overrides: Partial<TrackerHostResources> = {}): TrackerHostResources {
	return {
		cores: () => 4,
		load: () => [0.1, 0.1],
		memory: () => ({ availableMB: 8000, freePercent: 50 }),
		volume: () => ({ freeGB: 500 }),
		...overrides
	};
}

const route = { repo: '/tmp/repo' } as never;

test('non-harbor budget holds a launch on harbor-mbp-2 when full', () => {
	const store = makeStore('harbor-mbp-2');
	const config = { nonHarborSessionLimit: 2 } as unknown as TrackerHostLaunchConfig;
	const occupied = () => makeRuns(2);
	const admit = trackerHostResourceAdmission(store, config, { occupied });
	const result = admit({ id: 'x', project: 'Other' } as never, route);
	expect(result).toBe('Tracker host resource hold: 2/2 non-Harbor sessions running');
	recordExampleCases(
		{
			...recordBase,
			state: 'non-harbor-session-limit-holds-launch-on-mb2',
			file: 'non-harbor-session-limit-holds-launch-on-mb2.json'
		},
		[
			{
				name: 'full non-Harbor budget holds',
				input: { node: 'harbor-mbp-2', limit: 2, running: 2 },
				output: result
			}
		]
	);
});

test('a harbor item is not counted or held', () => {
	const config = { nonHarborSessionLimit: 2 } as unknown as TrackerHostLaunchConfig;
	const harborAdmit = trackerHostResourceAdmission(makeStore('harbor-mbp-2'), config, {
		occupied: () => makeRuns(2)
	});
	const harborResult = harborAdmit({ id: 'x', project: ' Harbor ' } as never, route);
	const otherNodeAdmit = trackerHostResourceAdmission(makeStore('grok-box'), config, {
		occupied: () => makeRuns(2)
	});
	const otherNodeResult = otherNodeAdmit({ id: 'x', project: 'Other' } as never, route);
	expect(harborResult).toBeNull();
	expect(otherNodeResult).toBeNull();
	recordExampleCases(
		{
			...recordBase,
			state: 'harbor-project-is-exempt-from-the-budget',
			file: 'harbor-project-is-exempt-from-the-budget.json'
		},
		[
			{
				name: 'harbor item on harbor-mbp-2 is exempt',
				input: { project: ' Harbor ' },
				output: harborResult
			},
			{
				name: 'non-harbor item on grok-box is not budgeted',
				input: { node: 'grok-box' },
				output: otherNodeResult
			}
		]
	);
});

test('fewer budgeted runs than the limit admit the launch', () => {
	const config = { nonHarborSessionLimit: 2 } as unknown as TrackerHostLaunchConfig;
	const oneRun = trackerHostResourceAdmission(makeStore('harbor-mbp-2'), config, {
		occupied: () => makeRuns(1)
	})({ id: 'x', project: 'Other' } as never, route);
	const harborRuns = trackerHostResourceAdmission(makeStore('harbor-mbp-2', 'harbor'), config, {
		occupied: () => makeRuns(2)
	})({ id: 'x', project: 'Other' } as never, route);
	expect(oneRun).toBeNull();
	expect(harborRuns).toBeNull();
	recordExampleCases(
		{ ...recordBase, state: 'budget-below-limit-admits', file: 'budget-below-limit-admits.json' },
		[
			{ name: 'one budgeted run admits', input: { running: 1, limit: 2 }, output: oneRun },
			{
				name: 'two harbor runs admit',
				input: { running: 2, limit: 2, project: 'harbor' },
				output: harborRuns
			}
		]
	);
});

test('a loaded grok-box returns a resource hold with the load text', () => {
	const store = makeStore('grok-box');
	const resources = makeResources({ load: () => [1, 10] });
	const admit = trackerHostResourceAdmission(store, {} as TrackerHostLaunchConfig, {
		resources,
		occupied: () => []
	});
	const result = admit({ id: 'x', project: 'p' } as never, route);
	expect(result).toBe('Tracker host resource hold: the shared box is busy (5-min load 10.00 > 4)');
	recordExampleCases(
		{
			...recordBase,
			state: 'busy-shared-box-holds-with-load-message',
			file: 'busy-shared-box-holds-with-load-message.json'
		},
		[{ name: 'loaded grok-box holds', input: { load: [1, 10], cores: 4 }, output: result }]
	);
});

test('a healthy host admits, and trackerHostRamSlots is unbounded off the Macs', () => {
	const volume = vi.fn(() => ({ freeGB: 500 }));
	const store = makeStore('grok-box');
	const admit = trackerHostResourceAdmission(store, {} as TrackerHostLaunchConfig, {
		resources: makeResources({ volume }),
		occupied: () => []
	});
	const result = admit({ id: 'x', project: 'p' } as never, route);
	expect(result).toBeNull();
	expect(volume.mock.calls.map(([path]) => path)).toEqual([homedir(), '/tmp/repo']);
	const grokSlots = trackerHostRamSlots('grok-box', makeResources());
	const macUnbounded = trackerHostRamSlots('daniel-primary-mbp');
	const macReserved = trackerHostRamSlots(
		'daniel-primary-mbp',
		makeResources({ memory: () => ({ availableMB: 8192, freePercent: null }) })
	);
	expect(grokSlots).toBe(Infinity);
	expect(macUnbounded).toBe(Infinity);
	expect(macReserved).toBe(0);
	recordExampleCases(
		{
			...recordBase,
			state: 'healthy-host-and-ram-slot-helper',
			file: 'healthy-host-and-ram-slot-helper.json'
		},
		[
			{ name: 'healthy host admits', input: { load: [0.1, 0.1] }, output: result },
			{ name: 'grok-box RAM slots unbounded', input: { node: 'grok-box' }, output: grokSlots },
			{
				name: 'mac without resources unbounded',
				input: { node: 'daniel-primary-mbp' },
				output: macUnbounded
			},
			{
				name: 'mac with null free percent has zero slots',
				input: { node: 'daniel-primary-mbp', freePercent: null },
				output: macReserved
			}
		]
	);
});
