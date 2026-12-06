import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { planningConvert } from '../../packages/desktop/src/utils/projects-sessions/planning-reads/planningConvert';
import type { PlanDetail } from '../../packages/planning/src/models/planning-collaboration/PlanSummary.types';

const contractHash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function planDetail(): PlanDetail {
	return {
		unitId: 'desktop.function.planning-convert',
		category: 'function',
		slug: 'planning-convert',
		title: 'Convert stored planning details',
		goal: 'Convert stored planning records for desktop display.',
		createdAt: '2026-10-25T10:30:00.000Z',
		createdBy: { kind: 'person', name: 'Reviewer' },
		baseRevision: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
		path: 'packages/desktop/src/utils/projects-sessions',
		commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
		lifecycle: 'draft',
		registered: true,
		verified: false,
		latestVersion: null,
		contract: {
			responsibility: 'Convert a stored planning contract.',
			inputs: [
				{ name: 'projectId', type: 'string' },
				{ name: 'revision', type: 'CommitId' }
			],
			outputs: [{ name: 'plan', type: 'PlanDetail' }],
			errors: ['PlanMissing', 'RevisionInvalid'],
			states: ['draft'],
			viewports: ['diagram']
		},
		contractHash,
		approval: null,
		versionCount: 0,
		threadCount: 0,
		versions: [],
		approvals: [],
		threads: []
	};
}

test('Carries typed inputs outputs and the contract hash', () => {
	const input = planDetail();
	const output = planningConvert(input);

	expect(output).toEqual({
		inputs: [
			{ name: 'projectId', type: 'string' },
			{ name: 'revision', type: 'CommitId' }
		],
		outputs: [{ name: 'plan', type: 'PlanDetail' }],
		errors: [
			{ name: 'PlanMissing', type: 'error' },
			{ name: 'RevisionInvalid', type: 'error' }
		],
		hash: contractHash
	});
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-convert',
			symbol: 'planningConvert',
			state: 'carries-typed-inputs-outputs-and-the-contract-hash',
			evidence: 'examples-cases',
			file: 'carries-typed-inputs-outputs-and-the-contract-hash.json'
		},
		[{ name: 'typed contract fields and hash', input, output }]
	);
});

test('Expands planning error names into error descriptors', () => {
	const input = planDetail();
	const output = planningConvert(input);
	const emptyErrors = { ...input, contract: { ...input.contract, errors: [] } };
	const emptyOutput = planningConvert(emptyErrors);

	expect(output.errors).toEqual([
		{ name: 'PlanMissing', type: 'error' },
		{ name: 'RevisionInvalid', type: 'error' }
	]);
	expect(emptyOutput.errors).toEqual([]);
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-convert',
			symbol: 'planningConvert',
			state: 'expands-planning-error-names-into-error-descriptors',
			evidence: 'examples-cases',
			file: 'expands-planning-error-names-into-error-descriptors.json'
		},
		[
			{ name: 'preserves error order', input, output },
			{ name: 'empty error list stays empty', input: emptyErrors, output: emptyOutput }
		]
	);
});

test('Does not copy unrelated planning fields', () => {
	const input = { ...planDetail(), title: 'Unrelated planning heading' };
	const output = planningConvert(input);

	expect(output).toEqual({
		inputs: input.contract.inputs,
		outputs: input.contract.outputs,
		errors: input.contract.errors.map((name) => ({ name, type: 'error' })),
		hash: contractHash
	});
	expect(Object.keys(output).sort()).toEqual(['errors', 'hash', 'inputs', 'outputs']);
	recordExampleCases(
		{
			unitId: 'desktop.function.planning-convert',
			symbol: 'planningConvert',
			state: 'does-not-copy-unrelated-planning-fields',
			evidence: 'examples-cases',
			file: 'does-not-copy-unrelated-planning-fields.json'
		},
		[{ name: 'only contract projection fields are returned', input, output }]
	);
});
