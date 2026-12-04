import { test } from 'vitest';
import { revisionSummary } from '../../src/utils/development-tooling/revisionSummary';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
const evidence = {
	commit: '3b7f0e2c9a1d4865e0b3f7c2a9d1e6f84c0b5a27',
	path: 'records/profile/record',
	manifest: 'c49e27a1d0b5f3862e9a4d70b1c5f8e26a3d9b04f7c1e8a52d6b0f93e4a7c1d5'
};
const id = '7a3f0c91e5d2b84a6f19c0e3d7b25a48c1f6e09b3d2a7c5e8f14b06d9a2c3e71';
const view = {
	id,
	profile: '5c1e8a0b9d2f4e61',
	finishedAt: '2026-11-14T18:22:07.412Z',
	source: {
		commit: '9e2d7c41b0a38f65d1e4c9b27a0f83d6c5e1b924',
		tree: '0c71f5a2e9d4b83f16a07c5e2d9b4f81a3e6c750',
		base: '4b8e1f0a92c7d35e61f0b8a4c2d9e7f3a6b1c05d',
		baseRecord: 'e5b19d0a4c7f2836b0d9e4a1c75f28d3a6b0e9c14f7d2a58c3e0b96d1f47a2c8'
	}
};

function record(
	name: string,
	records: Array<{
		record: string;
		status: 'passed' | 'failed';
		valid: boolean;
		problems: string[];
		evidence: typeof evidence;
	}>,
	views: (typeof view)[]
) {
	const input = { status: { records }, views };
	return { name, input, output: revisionSummary(input.status, input.views) };
}

function save(state: string, file: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'function.revision-summary',
			symbol: 'revisionSummary',
			state,
			evidence: 'examples-cases',
			file
		},
		cases
	);
}

test('Reports an unverified commit when records are absent', () => {
	const example = record('an empty attachment list has an explicit gap', [], []);
	expect(example.output).toEqual({
		coverage: 'unverified',
		gaps: ['no verification record is attached to this commit'],
		records: []
	});
	save(
		'reports-an-unverified-commit-when-records-are-absent',
		'reports-an-unverified-commit-when-records-are-absent.json',
		[example]
	);
});

test('A usable passing record verifies the commit', () => {
	const invalidId = 'b04d7e19c3a25f8e61d0b7c94a2e5f38d1c6a0e7b92f4d58a3c1e6f07b9d2a44';
	const example = record(
		'a valid pass verifies while an invalid attachment keeps its reason',
		[
			{ record: id, status: 'passed', valid: true, problems: [], evidence },
			{
				record: invalidId,
				status: 'passed',
				valid: false,
				problems: ['note finish time differs from the record'],
				evidence
			}
		],
		[view]
	);
	expect(example.output.coverage).toBe('verified');
	expect(example.output.records[0]).toMatchObject({
		profile: view.profile,
		finishedAt: view.finishedAt,
		base: view.source.base
	});
	expect(example.output.gaps).toEqual([
		'record b04d7e19c3a2: note finish time differs from the record'
	]);
	save(
		'a-usable-passing-record-verifies-the-commit',
		'a-usable-passing-record-verifies-the-commit.json',
		[example]
	);
});

test('Distinguishes valid failures from unusable attachments', () => {
	const failedId = 'a12d7e19c3a25f8e61d0b7c94a2e5f38d1c6a0e7b92f4d58a3c1e6f07b9d2a44';
	const invalidId = 'b04d7e19c3a25f8e61d0b7c94a2e5f38d1c6a0e7b92f4d58a3c1e6f07b9d2a44';
	const failed = record(
		'a usable failed record yields failed coverage',
		[{ record: failedId, status: 'failed', valid: true, problems: [], evidence }],
		[]
	);
	const invalid = record(
		'an unusable record yields invalid coverage and unknown view fields',
		[
			{
				record: invalidId,
				status: 'passed',
				valid: false,
				problems: ['record could not be read'],
				evidence
			}
		],
		[]
	);
	expect(failed.output.coverage).toBe('failed');
	expect(invalid.output.coverage).toBe('invalid');
	expect(invalid.output.gaps).toEqual(['record b04d7e19c3a2: record could not be read']);
	expect(invalid.output.records[0]).toMatchObject({
		profile: 'unknown',
		finishedAt: 'unknown',
		base: null
	});
	save(
		'distinguishes-valid-failures-from-unusable-attachments',
		'distinguishes-valid-failures-from-unusable-attachments.json',
		[failed, invalid]
	);
});
