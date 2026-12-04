import { test } from 'vitest';
import { readTreeTexts } from '../../src/utils/development-tooling/readTreeTexts';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.read-tree-texts';
const symbol = 'readTreeTexts';
const evidence = 'examples-cases';

test('Does no work when the path list is empty', async () => {
	const reads: string[] = [];
	const tree = {
		read: async (path: string) => {
			reads.push(path);
			return `text:${path}`;
		}
	};
	const paths: string[] = [];
	const output = await readTreeTexts(tree, paths);
	expect(output).toEqual([]);
	expect(reads).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'does-no-work-when-the-path-list-is-empty',
			evidence,
			file: 'does-no-work-when-the-path-list-is-empty.json'
		},
		[{ name: 'empty paths', input: { paths, reads }, output }]
	);
});

test('Keeps requested order across asynchronous results', async () => {
	const paths = ['first.ts', 'second.ts'];
	const resolvers = new Map<string, (text: string) => void>();
	const tree = {
		read: (path: string) =>
			new Promise<string>((resolve) => {
				resolvers.set(path, resolve);
			})
	};
	const result = readTreeTexts(tree, paths);
	resolvers.get('second.ts')?.('second text');
	resolvers.get('first.ts')?.('first text');
	const output = await result;
	expect(output).toEqual(['first text', 'second text']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'keeps-requested-order-across-asynchronous-results',
			evidence,
			file: 'keeps-requested-order-across-asynchronous-results.json'
		},
		[
			{
				name: 'second read resolves first',
				input: { paths, completionOrder: [...paths].reverse() },
				output
			}
		]
	);
});

test('Caps an active group at 64 paths', async () => {
	const paths = Array.from({ length: 65 }, (_, index) => `file-${index + 1}.ts`);
	const resolvers = new Map<string, (text: string) => void>();
	const reads: string[] = [];
	let markFinalReadStarted: () => void = () => {};
	const finalReadStarted = new Promise<void>((resolve) => {
		markFinalReadStarted = resolve;
	});
	const tree = {
		read: (path: string) => {
			reads.push(path);
			if (path === paths[64]) markFinalReadStarted();
			return new Promise<string>((resolve) => {
				resolvers.set(path, resolve);
			});
		}
	};
	const result = readTreeTexts(tree, paths);
	expect(reads).toHaveLength(64);
	expect(reads).toEqual(paths.slice(0, 64));
	for (const path of paths.slice(0, 64)) resolvers.get(path)?.(`text:${path}`);
	await finalReadStarted;
	expect(reads).toHaveLength(65);
	expect(reads[64]).toBe(paths[64]);
	resolvers.get(paths[64])?.(`text:${paths[64]}`);
	const output = await result;
	expect(output).toEqual(paths.map((path) => `text:${path}`));
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'caps-an-active-group-at-64-paths',
			evidence,
			file: 'caps-an-active-group-at-64-paths.json'
		},
		[{ name: '65 paths in two bounded groups', input: { paths, firstGroupSize: 64 }, output }]
	);
});
