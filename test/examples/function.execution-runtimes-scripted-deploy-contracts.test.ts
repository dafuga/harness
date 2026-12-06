import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	canonical,
	hash,
	pathFromRoot
} from '../../src/core/execution-runtimes/scripted-deploy/contracts';

test('Sorts object keys recursively', () => {
	const input = { b: 1, a: [true, null, 'x', { d: 2, c: 3 }] };
	const output = canonical(input);
	expect(output).toBe('{"a":[true,null,"x",{"c":3,"d":2}],"b":1}');
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-contracts',
			symbol: 'canonical',
			state: 'sorts-object-keys-recursively',
			evidence: 'examples-cases',
			file: 'sorts-object-keys-recursively.json'
		},
		[{ name: 'nested objects preserve arrays while sorting keys', input, output }]
	);
});

test('Hashes reordered objects the same', () => {
	const first = { a: 1, b: 2 };
	const reordered = { b: 2, a: 1 };
	const changed = { a: 1, b: 3 };
	const firstHash = hash(first);
	const reorderedHash = hash(reordered);
	const changedHash = hash(changed);
	expect(firstHash).toBe(reorderedHash);
	expect(firstHash).toMatch(/^[0-9a-f]{64}$/);
	expect(firstHash).not.toBe(changedHash);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-contracts',
			symbol: 'hash',
			state: 'hashes-reordered-objects-the-same',
			evidence: 'examples-cases',
			file: 'hashes-reordered-objects-the-same.json'
		},
		[
			{ name: 'first key order', input: first, output: firstHash },
			{ name: 'reordered keys', input: reordered, output: reorderedHash },
			{ name: 'changed value', input: changed, output: changedHash }
		]
	);
});

test('Keeps scalars as json', () => {
	const stringOutput = canonical('x');
	const numberOutput = canonical(5);
	const nullOutput = canonical(null);
	const arrayOutput = canonical([]);
	expect([stringOutput, numberOutput, nullOutput, arrayOutput]).toEqual(['"x"', '5', 'null', '[]']);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-contracts',
			symbol: 'canonical',
			state: 'keeps-scalars-as-json',
			evidence: 'examples-cases',
			file: 'keeps-scalars-as-json.json'
		},
		[
			{ name: 'canonical JSON for string x', input: 'x', output: stringOutput },
			{ name: 'canonical JSON for number 5', input: 5, output: numberOutput },
			{ name: 'canonical JSON for null', input: null, output: nullOutput },
			{ name: 'canonical JSON for empty array', input: [], output: arrayOutput }
		]
	);
});

test('Refuses dot segments in paths from root', () => {
	const validPath = pathFromRoot.safeParse('src/app.ts').success;
	const parentPath = pathFromRoot.safeParse('a/../b').success;
	const currentPath = pathFromRoot.safeParse('./a').success;
	const absolutePath = pathFromRoot.safeParse('/abs').success;
	expect([validPath, parentPath, currentPath, absolutePath]).toEqual([true, false, false, false]);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-contracts',
			symbol: 'pathFromRoot',
			state: 'refuses-dot-segments-in-paths-from-root',
			evidence: 'examples-cases',
			file: 'refuses-dot-segments-in-paths-from-root.json'
		},
		[
			{ name: 'relative path under root', input: 'src/app.ts', output: { success: validPath } },
			{ name: 'parent dot segment', input: 'a/../b', output: { success: parentPath } },
			{ name: 'current dot segment', input: './a', output: { success: currentPath } },
			{ name: 'absolute path', input: '/abs', output: { success: absolutePath } }
		]
	);
});
