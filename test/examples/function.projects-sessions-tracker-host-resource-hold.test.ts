import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHostResourceHold } from '../../src/utils/projects-sessions/trackerHostResourceHold';
import type { TrackerHostResources } from '../../src/utils/projects-sessions/trackerHostResources.types';

const healthyResources: TrackerHostResources = {
	cores: () => 4,
	load: () => [1, 2],
	memory: () => ({ availableMB: 8000, freePercent: 50 }),
	volume: () => ({ freeGB: 100 })
};

const request = { node: 'worker-1', paths: ['/work'], limits: {} };
const unitId = 'function.projects-sessions-tracker-host-resource-hold';

test('A healthy computer has no hold', () => {
	const output = trackerHostResourceHold(healthyResources, request);
	expect(output).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerHostResourceHold',
			state: 'healthy-computer-has-no-hold',
			evidence: 'examples-cases',
			file: 'healthy-computer-has-no-hold.json'
		},
		[
			{
				name: 'healthy worker with ample resources',
				input: {
					cores: 4,
					load: [1, 2],
					memory: { availableMB: 8000, freePercent: 50 },
					volume: { freeGB: 100 },
					request
				},
				output
			}
		]
	);
});

test('Holds an overloaded computer and a low-memory Mac', () => {
	const overloadedResources: TrackerHostResources = {
		...healthyResources,
		load: (): readonly [number, number] => [10, 7]
	};
	const overloadedRequest = request;
	const overloadedOutput = trackerHostResourceHold(overloadedResources, overloadedRequest);
	expect(overloadedOutput).toBe(
		'Tracker host resource hold: this computer is overloaded (5-min load 7.00 > 6)'
	);
	const macResources = {
		...healthyResources,
		memory: () => ({ availableMB: 8000, freePercent: 20 })
	};
	const macRequest = { ...request, node: 'harbor-mbp-2' };
	const macOutput = trackerHostResourceHold(macResources, macRequest);
	expect(macOutput).toBe('Tracker host resource hold: free memory 20% (need at least 25%)');
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerHostResourceHold',
			state: 'holds-an-overloaded-computer-and-a-low-memory-mac',
			evidence: 'examples-cases',
			file: 'holds-an-overloaded-computer-and-a-low-memory-mac.json'
		},
		[
			{
				name: 'worker above its sustained load limit',
				input: {
					cores: 4,
					load: [10, 7],
					memory: { availableMB: 8000, freePercent: 50 },
					volume: { freeGB: 100 },
					request: overloadedRequest
				},
				output: overloadedOutput
			},
			{
				name: 'Mac below its free memory reserve',
				input: {
					cores: 4,
					load: [1, 2],
					memory: { availableMB: 8000, freePercent: 20 },
					volume: { freeGB: 100 },
					request: macRequest
				},
				output: macOutput
			}
		]
	);
});

test('Applies the fleet disk floor to the home volume', () => {
	const resources = { ...healthyResources, volume: () => ({ freeGB: 20 }) };
	const diskRequest = { node: 'grok-box', paths: ['/home'], limits: {} };
	const output = trackerHostResourceHold(resources, diskRequest);
	expect(output).toBe(
		'Tracker host resource hold: only 20.0 GB disk free on /home (need at least 30 GB)'
	);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerHostResourceHold',
			state: 'applies-the-fleet-disk-floor-to-the-home-volume',
			evidence: 'examples-cases',
			file: 'applies-the-fleet-disk-floor-to-the-home-volume.json'
		},
		[
			{
				name: 'shared fleet home volume below the disk floor',
				input: {
					cores: 4,
					load: [0.5, 1],
					memory: { availableMB: 8000, freePercent: 50 },
					volume: { freeGB: 20 },
					request: diskRequest
				},
				output
			}
		]
	);
});

test('Holds when a volume cannot be read', () => {
	const resources = {
		...healthyResources,
		volume: () => {
			throw new Error('EACCES');
		}
	};
	const output = trackerHostResourceHold(resources, request);
	expect(output).toBe(
		'Tracker host resource hold: disk and inode availability could not be checked on /work'
	);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerHostResourceHold',
			state: 'holds-when-a-volume-cannot-be-read',
			evidence: 'examples-cases',
			file: 'holds-when-a-volume-cannot-be-read.json'
		},
		[
			{
				name: 'worker filesystem access denied',
				input: {
					cores: 4,
					load: [1, 2],
					memory: { availableMB: 8000, freePercent: 50 },
					volumeError: 'EACCES',
					request
				},
				output
			}
		]
	);
});
