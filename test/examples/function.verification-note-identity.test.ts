import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { VerificationNote } from '../../src/core/git-source-history/historyTypes.types';
import type { VerificationRecord } from '../../src/core/verification-evidence/verificationTypes.types';
import { verificationNoteIdentity } from '../../src/utils/verification-evidence/verificationNoteIdentity';

const unitId = 'function.verification-note-identity';
const commit = '0123456789abcdef0123456789abcdef01234567';
const tree = '89abcdef0123456789abcdef0123456789abcdef';
const base = 'fedcba9876543210fedcba9876543210fedcba98';
const finishedAt = '2026-11-15T10:02:30.000Z';

const record: VerificationRecord = {
	schemaVersion: 1,
	componentSchemaVersion: 2,
	id: 'b3c6a8459212d194c9e93d5d92b29812ff325312f384fff5fec506ab5325f3af',
	repository: '/workspace/project',
	source: { commit, tree, base },
	profile: {
		id: 'darwin-arm64-node',
		platform: 'darwin',
		arch: 'arm64',
		cpu: 'Apple Silicon',
		cores: 8,
		memoryBytes: 17179869184,
		runtime: 'node'
	},
	startedAt: '2026-11-15T10:00:00.000Z',
	finishedAt,
	status: 'passed',
	components: [],
	measurements: [],
	impact: {
		runtime: 'module',
		expanded: false,
		changed: [],
		units: { direct: [], indirect: [], added: [], removed: [] },
		uncertain: []
	},
	tests: [],
	scenarios: [],
	budgets: { status: 'passed', findings: [] },
	reasons: { status: 'passed', missing: [] },
	gates: { tests: 'passed' },
	failures: []
};

const note: VerificationNote = {
	schemaVersion: 1,
	kind: 'verification',
	record: record.id,
	status: record.status,
	profile: record.profile.id,
	finishedAt,
	source: { commit, tree, base },
	evidence: {
		commit: 'fedcba9876543210fedcba9876543210fedcba98',
		path: `records/${commit}/${record.id}`,
		manifest: 'a'.repeat(64)
	}
};

test('Accepts a matching verification record', () => {
	const output = verificationNoteIdentity(record, note, tree);
	expect(output).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'verificationNoteIdentity',
			state: 'accepts-a-matching-verification-record',
			evidence: 'examples-cases',
			file: 'accepts-a-matching-verification-record.json'
		},
		[{ name: 'matching record, note and tree', input: { record, note, tree }, output }]
	);
});

test('Reports the exact field that changed', () => {
	const changedStatus: VerificationNote = { ...note, status: 'failed' };
	const statusOutput = verificationNoteIdentity(record, changedStatus, tree);
	const changedProfile: VerificationNote = { ...note, profile: 'linux-x64-node' };
	const profileOutput = verificationNoteIdentity(record, changedProfile, tree);
	const changedFinish: VerificationNote = { ...note, finishedAt: '2026-11-15T10:03:00.000Z' };
	const finishOutput = verificationNoteIdentity(record, changedFinish, tree);
	expect(statusOutput).toEqual(['record outcome differs from the note']);
	expect(profileOutput).toEqual(['note profile differs from the record']);
	expect(finishOutput).toEqual(['note finish time differs from the record']);
	recordExampleCases(
		{
			unitId,
			symbol: 'verificationNoteIdentity',
			state: 'reports-the-exact-field-that-changed',
			evidence: 'examples-cases',
			file: 'reports-the-exact-field-that-changed.json'
		},
		[
			{
				name: 'only note status changed',
				input: { record, note: changedStatus, tree },
				output: statusOutput
			},
			{
				name: 'only note profile changed',
				input: { record, note: changedProfile, tree },
				output: profileOutput
			},
			{
				name: 'only note finish time changed',
				input: { record, note: changedFinish, tree },
				output: finishOutput
			}
		]
	);
});

test('Reports commit tree or base contradictions together', () => {
	const contradictory: VerificationNote = {
		...note,
		source: {
			...note.source,
			commit: '1111111111111111111111111111111111111111',
			base: '2222222222222222222222222222222222222222'
		}
	};
	const passedTree = '3333333333333333333333333333333333333333';
	const output = verificationNoteIdentity(record, contradictory, passedTree);
	expect(output).toEqual([
		`record is for commit ${commit}, not ${contradictory.source.commit}`,
		'record tree does not match the commit tree',
		'note base differs from the record'
	]);
	recordExampleCases(
		{
			unitId,
			symbol: 'verificationNoteIdentity',
			state: 'reports-commit-tree-or-base-contradictions-together',
			evidence: 'examples-cases',
			file: 'reports-commit-tree-or-base-contradictions-together.json'
		},
		[
			{
				name: 'commit, supplied tree and base contradictions follow identity order',
				input: { record, note: contradictory, tree: passedTree },
				output
			}
		]
	);
});
