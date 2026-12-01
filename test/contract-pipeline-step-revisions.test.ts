import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { storeRevisions, unbuilt } from '../scripts/contract-pipeline/stepRevisions';
import { failureSignature } from '../scripts/contract-pipeline/stepRowRepair';

const names = ['h12bs4 contract ok #sum', 'h12bs4 contract rejected #negative'];
const sum = { lane: 'node' as const, values: [3], throws: null };
const lockedRows = () => [
	{ title: 'Sum', arrange: 'two numbers', call: 'add(2, 2)', assert: 'returns 3', evidence: sum },
	{ title: 'Negative', arrange: 'a negative', call: 'add(-1, 2)', assert: 'throws RangeError' }
];
const revision = {
	verdict: 'row-corrected' as const,
	reason: 'add(2, 2) returns 4 in the source.',
	guidance: 'Call add with the shared constant.',
	before: {
		arrange: 'two numbers',
		call: 'add(2, 2)',
		assert: 'returns 3',
		values: [3],
		throws: null
	},
	after: {
		arrange: 'the numbers 2 and 2',
		call: 'add(2, 2)',
		assert: 'returns 4',
		values: [4],
		throws: null
	}
};
const directories: string[] = [];

afterEach(async () => {
	for (const directory of directories.splice(0)) await rm(directory, { recursive: true });
});

it('reads a failure signature only from a real run, never from a refused or missing body', () => {
	expect(failureSignature('locator.fill: Timeout 4000ms exceeded.\nCall log: waiting')).toBe(
		'not-drawn'
	);
	expect(failureSignature("AssertionError: expected 'POST' to be 'GET'\n at x")).toBe(
		"assert: expected 'POST' to be 'GET'"
	);
	expect(
		failureSignature('Rejected before running: The body asserts a count of 0')
	).toBeUndefined();
	expect(failureSignature('The reply did not contain the requested code (x).')).toBeUndefined();
	expect(failureSignature('ReferenceError: add is not defined')).toBeUndefined();
});

it('writes a corrected row back into the locked task input and shapes an unbuilt module result', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'step-revisions-'));
	directories.push(directory);
	const file = join(directory, 'task.json');
	const input = {
		module: 'm',
		instructions: 'Implement.\n' + JSON.stringify({ behavior: 'b', exampleTests: lockedRows() })
	};
	await writeFile(file, JSON.stringify(input));
	const outcome = { name: names[0], ok: false, attempts: 4, imports: [], body: '' };
	const stored = await storeRevisions({ input, file }, [
		{ ...outcome, revised: revision },
		{ ...outcome, name: names[1], ok: true }
	]);
	expect(stored).toEqual([{ name: names[0], ok: false, ...revision }]);
	const saved = JSON.parse(await readFile(file, 'utf8')) as typeof input;
	const details = JSON.parse(saved.instructions.slice(saved.instructions.indexOf('\n') + 1));
	expect(saved.instructions.startsWith('Implement.\n')).toBe(true);
	expect(details.behavior).toBe('b');
	expect(details.exampleTests[0]).toMatchObject({
		arrange: 'the numbers 2 and 2',
		assert: 'returns 4',
		evidence: { lane: 'node', values: [4], throws: null }
	});
	expect(details.exampleTests[1].assert).toBe('throws RangeError');
	expect(unbuilt('u', 'No locked task input')).toMatchObject({
		unit: 'u',
		nativePass: false,
		rows: 0
	});
});
