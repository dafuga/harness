import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerHostWork } from '../../src/utils/projects-sessions/trackerHostWork';

const unitId = 'function.projects-sessions-tracker-host-work';
const symbol = 'trackerHostWork';
const lease = '123e4567-e89b-42d3-a456-426614174000';
const claim = { run: 1, lease, host: ' box ', kind: 'ssh' as const };
const row = { run: 2, host: 'box', expires_at: 1000 };

test('the lease lasts 150 seconds and renews every 30', () => {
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
			{ name: 'lease milliseconds', input: 'leaseMs', output: trackerHostWork.leaseMs },
			{ name: 'renew milliseconds', input: 'renewMs', output: trackerHostWork.renewMs }
		]
	);
});

test('a claim is strict and trims the host', () => {
	const parsed = trackerHostWork.claim.parse(claim);
	expect(parsed).toEqual({ ...claim, host: 'box' });
	expect(trackerHostWork.claim.parse({ ...claim, kind: 'colima' }).kind).toBe('colima');
	const rejected = [
		{ ...claim, extra: 1 },
		{ ...claim, run: 0 },
		{ ...claim, run: 1.5 },
		{ ...claim, lease: 'abc' },
		{ ...claim, host: '   ' },
		{ ...claim, host: 'h'.repeat(129) },
		{ ...claim, kind: 'docker' }
	];
	for (const input of rejected) {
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
			{ name: 'trims host on parse', input: claim, output: { ...claim, host: 'box' } },
			{
				name: 'colima kind parses',
				input: { ...claim, kind: 'colima' },
				output: { ...claim, kind: 'colima', host: 'box' }
			},
			{ name: 'unknown key rejected', input: { ...claim, extra: 1 }, output: false },
			{ name: 'run zero rejected', input: { ...claim, run: 0 }, output: false },
			{ name: 'fractional run rejected', input: { ...claim, run: 1.5 }, output: false },
			{ name: 'malformed lease rejected', input: { ...claim, lease: 'abc' }, output: false },
			{ name: 'blank host rejected', input: { ...claim, host: '   ' }, output: false },
			{ name: 'overlong host rejected', input: { ...claim, host: 'h'.repeat(129) }, output: false },
			{ name: 'unknown kind rejected', input: { ...claim, kind: 'docker' }, output: false }
		]
	);
});

test('a report lists at most 1500 run leases', () => {
	expect(trackerHostWork.report.parse([row])).toEqual([row]);
	expect(trackerHostWork.report.parse([])).toEqual([]);
	expect(trackerHostWork.report.safeParse(Array(1500).fill(row)).success).toBe(true);
	expect(trackerHostWork.report.safeParse(Array(1501).fill(row)).success).toBe(false);
	expect(trackerHostWork.report.safeParse([{ ...row, expires_at: 0 }]).success).toBe(false);
	expect(trackerHostWork.report.safeParse([{ ...row, host: '' }]).success).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'report-schema',
			evidence: 'examples-cases',
			file: 'report-schema.json'
		},
		[
			{ name: 'single row round-trips', input: [row], output: [row] },
			{ name: 'empty report parses', input: [], output: [] },
			{ name: '1500 rows accepted', input: 'Array(1500)', output: true },
			{ name: '1501 rows rejected', input: 'Array(1501)', output: false },
			{ name: 'zero expiry rejected', input: [{ ...row, expires_at: 0 }], output: false },
			{ name: 'empty host rejected', input: [{ ...row, host: '' }], output: false }
		]
	);
});
