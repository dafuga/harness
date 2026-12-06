import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerMachineSummary } from '../../src/services/projects-sessions/tracker-machine-service/trackerMachineSummary';
import type {
	TrackerMachineRow,
	TrackerResourceSample
} from '../../src/utils/projects-sessions/trackerMachine.types';

const unitId = 'service.projects-sessions-tracker-machine-service-tracker-machine-summary';
const symbol = 'trackerMachineSummary';
const evidence = 'examples-cases';

const sample: TrackerResourceSample = {
	at: 't',
	platform: 'darwin',
	cores: 10,
	load: [1, 2, 3],
	cpu_busy_pct: 42.4,
	ram: { total_mb: 16384, used_mb: 12288, available_mb: 4096, available_pct: 25 },
	swap: { total_mb: 0, used_mb: 0 },
	disks: [],
	agents: { claude: 1, codex: 0, test_runners: 0, browsers: 0 },
	top_cpu: [],
	top_rss: []
};

test('Keeps only the row fields when there is no sample', () => {
	const row: TrackerMachineRow = {
		node: 'mac',
		role: 'primary',
		status: 'ok',
		reasons: [],
		age_s: 3,
		sample: null,
		remote_runs: 1,
		remote_run_refs: []
	};
	const result = trackerMachineSummary(row);

	expect(result).toEqual({
		node: 'mac',
		role: 'primary',
		status: 'ok',
		reasons: [],
		age_s: 3,
		remote_runs: 1,
		remote_run_refs: []
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'no-sample-keeps-row-fields-only',
			evidence,
			file: 'no-sample-keeps-row-fields-only.json'
		},
		[
			{
				name: 'a row without a sample returns only its own fields',
				input: { row },
				output: result
			}
		]
	);
});

test('Adds resources and actual and target utilization for an online computer', () => {
	const row: TrackerMachineRow = {
		node: 'mac',
		role: 'primary',
		status: 'ok',
		reasons: [],
		age_s: 3,
		sample,
		remote_runs: 1,
		remote_run_refs: []
	};
	const result = trackerMachineSummary(row);

	expect(result.cores).toBe(10);
	expect(result.utilization).toEqual({
		actual: { cpu: 42, ram: 75 },
		target: { cpu: 80, ram: 75 }
	});
	expect(result.load).toEqual([1, 2, 3]);
	expect(result.agents).toEqual(sample.agents);
	expect('top_cpu' in result).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'online-sample-adds-utilization',
			evidence,
			file: 'online-sample-adds-utilization.json'
		},
		[
			{
				name: 'an online primary computer reports cores, actual and target utilization and agents',
				input: { row },
				output: result
			}
		]
	);
});

test('Leaves out utilization for an offline computer', () => {
	const row: TrackerMachineRow = {
		node: 'mac',
		role: 'primary',
		status: 'offline',
		reasons: [],
		age_s: 3,
		sample,
		remote_runs: 1,
		remote_run_refs: []
	};
	const result = trackerMachineSummary(row);

	expect(result.cores).toBe(10);
	expect(result.ram).toEqual(sample.ram);
	expect('utilization' in result).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'offline-sample-has-no-utilization',
			evidence,
			file: 'offline-sample-has-no-utilization.json'
		},
		[
			{
				name: 'an offline computer keeps its resources but reports no utilization',
				input: { row },
				output: result
			}
		]
	);
});
