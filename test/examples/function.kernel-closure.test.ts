import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { kernelClosure } from '../../src/utils/execution-runtimes/impact-kernel/kernelClosure';
import type { ImpactInput } from '../../src/core/execution-runtimes/kernelTypes.types';

test('Produces no impact when there are no changed seeds', () => {
	const input: ImpactInput = {
		base: { nodes: ['source', 'dependent'], edges: [[1, 0]] },
		head: { nodes: ['source', 'dependent'], edges: [[1, 0]] },
		changed: [],
		uncertain: ['source'],
		sinks: ['dependent']
	};
	const output = kernelClosure(input);
	expect(output.affected).toEqual([]);
	expect(output.uncovered).toEqual([]);
	expect(output.unknown).toEqual([]);
	recordExampleCases(
		{
			unitId: 'function.kernel-closure',
			symbol: 'kernelClosure',
			state: 'produces-no-impact-when-there-are-no-changed-seeds',
			evidence: 'examples-cases',
			file: 'produces-no-impact-when-there-are-no-changed-seeds.json'
		},
		[{ name: 'uncertain is ignored without changed seeds', input, output }]
	);
});

test('Finds transitive dependents and earliest distances', () => {
	const graph = {
		nodes: ['a', 'b', 'c'],
		edges: [
			[1, 0],
			[2, 1]
		] as Array<[number, number]>
	};
	const input: ImpactInput = {
		base: graph,
		head: graph,
		changed: ['a'],
		uncertain: [],
		sinks: ['c']
	};
	const output = kernelClosure(input);
	expect(output).toEqual({
		affected: [
			{ id: 'a', distance: 0, via: 'both', presence: 'both', seed: 'changed' },
			{ id: 'b', distance: 1, via: 'both', presence: 'both', seed: null },
			{ id: 'c', distance: 2, via: 'both', presence: 'both', seed: null }
		],
		uncovered: [],
		unknown: []
	});
	recordExampleCases(
		{
			unitId: 'function.kernel-closure',
			symbol: 'kernelClosure',
			state: 'finds-transitive-dependents-and-earliest-distances',
			evidence: 'examples-cases',
			file: 'finds-transitive-dependents-and-earliest-distances.json'
		},
		[{ name: 'dependent chain has earliest distances', input, output }]
	);
});

test('Reports presence changes and uncovered or unknown seeds', () => {
	const input: ImpactInput = {
		base: {
			nodes: ['type', 'dependent', 'removed', 'sink'],
			edges: [
				[1, 0],
				[2, 0],
				[3, 1]
			]
		},
		head: {
			nodes: ['type', 'dependent', 'sink', 'added'],
			edges: [
				[1, 0],
				[2, 1],
				[3, 1]
			]
		},
		changed: ['type', 'added', 'missing'],
		uncertain: ['removed'],
		sinks: ['sink']
	};
	const output = kernelClosure(input);
	expect(output).toEqual({
		affected: [
			{ id: 'type', distance: 0, via: 'both', presence: 'both', seed: 'changed' },
			{ id: 'dependent', distance: 1, via: 'both', presence: 'both', seed: null },
			{ id: 'sink', distance: 2, via: 'both', presence: 'both', seed: null },
			{ id: 'added', distance: 0, via: 'head', presence: 'added', seed: 'changed' },
			{ id: 'removed', distance: 0, via: 'base', presence: 'removed', seed: 'uncertain' }
		],
		uncovered: ['added'],
		unknown: ['missing']
	});
	recordExampleCases(
		{
			unitId: 'function.kernel-closure',
			symbol: 'kernelClosure',
			state: 'reports-presence-changes-and-uncovered-or-unknown-seeds',
			evidence: 'examples-cases',
			file: 'reports-presence-changes-and-uncovered-or-unknown-seeds.json'
		},
		[{ name: 'added removed uncovered and unknown seeds', input, output }]
	);
});
