import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { TrackerResourceSample } from '../../src/utils/projects-sessions/trackerMachine.types';
import { trackerMachineStatus } from '../../src/utils/projects-sessions/trackerMachineStatus';

const healthy: TrackerResourceSample = {
	at: '2026-11-29T12:00:00.000Z',
	platform: 'darwin',
	cores: 8,
	load: [2, 2, 2],
	cpu_busy_pct: 20,
	ram: {
		total_mb: 16384,
		used_mb: 8192,
		available_mb: 8192,
		available_pct: 50,
		pressure: 'normal'
	},
	swap: { total_mb: 0, used_mb: 0 },
	disks: [{ mount: '/', total_gb: 500, free_gb: 200, free_pct: 40 }],
	agents: { claude: 0, codex: 0, test_runners: 0, browsers: 0 },
	top_cpu: [],
	top_rss: []
};
const now = Date.parse('2026-11-29T12:01:00.000Z');

test('Reports ok for a fresh healthy sample', () => {
	const output = trackerMachineStatus(healthy, [], now);
	expect(output).toEqual({ status: 'ok', reasons: [], age_s: 60 });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-machine-status',
			symbol: 'trackerMachineStatus',
			state: 'reports-ok-for-a-fresh-healthy-sample',
			evidence: 'examples-cases',
			file: 'reports-ok-for-a-fresh-healthy-sample.json'
		},
		[{ name: 'fresh healthy resource sample', input: { latest: healthy, recent: [], now }, output }]
	);
});

test('Reports offline without a sample or when stale', () => {
	const missing = trackerMachineStatus(null, [], 0);
	const staleNow = Date.parse('2026-11-29T12:10:00.000Z');
	const stale = trackerMachineStatus(healthy, [], staleNow);
	expect(missing).toEqual({ status: 'offline', reasons: ['never reported a sample'], age_s: null });
	expect(stale).toEqual({ status: 'offline', reasons: ['no sample for 10 min'], age_s: 600 });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-machine-status',
			symbol: 'trackerMachineStatus',
			state: 'reports-offline-without-a-sample-or-when-stale',
			evidence: 'examples-cases',
			file: 'reports-offline-without-a-sample-or-when-stale.json'
		},
		[
			{
				name: 'no resource sample has ever arrived',
				input: { latest: null, recent: [], now: 0 },
				output: missing
			},
			{
				name: 'healthy sample is ten minutes old',
				input: { latest: healthy, recent: [], now: staleNow },
				output: stale
			}
		]
	);
});

test('Reports overloaded when five-minute load exceeds the limit', () => {
	const sample = { ...healthy, load: [14, 13, 12] };
	const output = trackerMachineStatus(sample, [], now);
	expect(output).toEqual({
		status: 'overloaded',
		reasons: ['5-min load 13 > 12 (1.5x 8 cores)'],
		age_s: 60
	});
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-machine-status',
			symbol: 'trackerMachineStatus',
			state: 'reports-overloaded-when-five-minute-load-exceeds-the-limit',
			evidence: 'examples-cases',
			file: 'reports-overloaded-when-five-minute-load-exceeds-the-limit.json'
		},
		[
			{
				name: 'five-minute load is above the overloaded per-core limit',
				input: { latest: sample, recent: [], now },
				output
			}
		]
	);
});

test('Reports busy for a disk under thirty GB free', () => {
	const sample = { ...healthy, disks: [{ mount: '/', total_gb: 500, free_gb: 25, free_pct: 5 }] };
	const output = trackerMachineStatus(sample, [], now);
	expect(output).toEqual({ status: 'busy', reasons: ['disk / 25 GB free (5%)'], age_s: 60 });
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-machine-status',
			symbol: 'trackerMachineStatus',
			state: 'reports-busy-for-a-disk-under-thirty-gb-free',
			evidence: 'examples-cases',
			file: 'reports-busy-for-a-disk-under-thirty-gb-free.json'
		},
		[
			{
				name: 'disk has less than thirty GB free',
				input: { latest: sample, recent: [], now },
				output
			}
		]
	);
});
