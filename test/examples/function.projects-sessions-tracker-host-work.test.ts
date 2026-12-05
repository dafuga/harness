import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHostWork } from '../../src/utils/projects-sessions/trackerHostWork';

const unitId = 'function.projects-sessions-tracker-host-work';
const symbol = 'trackerHostWork';

const claim = {
	run: 1,
	lease: '123e4567-e89b-42d3-a456-426614174000',
	host: ' box ',
	kind: 'ssh'
};

const report = {
	run: 2,
	host: 'box',
	expires_at: 1000
};

test('lease timing is 150 seconds renewed every 30 seconds', () => {
	expect(trackerHostWork.leaseMs).toBe(150_000);
	expect(trackerHostWork.renewMs).toBe(30_000);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'lease-timing',
			evidence: 'examples-cases',
			file: 'lease-timing.json'
		},
		[
			{ name: 'lease duration in milliseconds', input: 'leaseMs', output: trackerHostWork.leaseMs },
			{
				name: 'renewal interval in milliseconds',
				input: 'renewMs',
				output: trackerHostWork.renewMs
			}
		]
	);
});

test('claim schema is strict and trims the host', () => {
	expect(trackerHostWork.claim.parse(claim)).toEqual({ ...claim, host: 'box' });
	expect(trackerHostWork.claim.parse({ ...claim, kind: 'colima' })).toEqual({
		...claim,
		host: 'box',
		kind: 'colima'
	});
	const rejected: Array<[string, unknown]> = [
		['unknown extra key', { ...claim, extra: 1 }],
		['run of zero', { ...claim, run: 0 }],
		['fractional run', { ...claim, run: 1.5 }],
		['lease that is not a uuid', { ...claim, lease: 'abc' }],
		['host that is only whitespace', { ...claim, host: '   ' }],
		['host of 129 characters', { ...claim, host: 'h'.repeat(129) }],
		['unsupported kind docker', { ...claim, kind: 'docker' }]
	];
	for (const [, input] of rejected) {
		expect(trackerHostWork.claim.safeParse(input).success).toBe(false);
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'claim-schema',
			evidence: 'examples-cases',
			file: 'claim-schema.json'
		},
		[
			{
				name: 'valid ssh claim trims the host',
				input: claim,
				output: { ...claim, host: 'box' }
			},
			{
				name: 'colima kind parses',
				input: { ...claim, kind: 'colima' },
				output: { ...claim, host: 'box', kind: 'colima' }
			},
			...rejected.map(([name, input]) => ({
				name: `rejects ${name}`,
				input,
				output: { success: false }
			}))
		]
	);
});

test('report schema lists at most 1500 run leases', () => {
	expect(trackerHostWork.report.parse([report])).toEqual([report]);
	expect(trackerHostWork.report.parse([])).toEqual([]);
	expect(trackerHostWork.report.safeParse(Array(1500).fill(report)).success).toBe(true);
	expect(trackerHostWork.report.safeParse(Array(1501).fill(report)).success).toBe(false);
	expect(trackerHostWork.report.safeParse([{ ...report, expires_at: 0 }]).success).toBe(false);
	expect(trackerHostWork.report.safeParse([{ ...report, host: '' }]).success).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'report-schema',
			evidence: 'examples-cases',
			file: 'report-schema.json'
		},
		[
			{ name: 'single lease row round-trips', input: [report], output: [report] },
			{ name: 'empty report round-trips', input: [], output: [] },
			{
				name: 'exactly 1500 rows is accepted',
				input: { length: 1500, row: report },
				output: { success: true }
			},
			{
				name: '1501 rows are rejected',
				input: { length: 1501, row: report },
				output: { success: false }
			},
			{
				name: 'expires_at of zero is rejected',
				input: [{ ...report, expires_at: 0 }],
				output: { success: false }
			},
			{
				name: 'empty host is rejected',
				input: [{ ...report, host: '' }],
				output: { success: false }
			}
		]
	);
});
