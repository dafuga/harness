import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { runSuite } from '../scripts/contract-tester/runSuite';
import { callRow, cliRow, correct, mutants } from './support/contract-tester/mutants';
import { createTempDirectory } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = join(root, 'scripts/contract-tester.ts');
let dir: string;
beforeAll(async () => {
	dir = await createTempDirectory('contract-tester-mutation-');
});
afterAll(() => rm(dir, { recursive: true, force: true }));

async function judge(name: string, source: string, nodeTimeoutMs?: number) {
	const path = join(dir, `${name}.ts`);
	await writeFile(path, source);
	const [module] = await runSuite(
		root,
		[{ unit: 'fixture.greeter', cases: [callRow(path), cliRow(path)] }],
		entry,
		{ workers: 1, repeat: 1, nodeTimeoutMs }
	);
	return Object.fromEntries(module.cases.map(({ id, status }) => [id, status]));
}

test('the correct module passes the call row and the command-line row', async () => {
	await expect(judge('correct', correct)).resolves.toEqual({ greets: 'pass', prints: 'pass' });
}, 30_000);

test.each(mutants)(
	'the $lane lane refuses a module that $fault',
	async ({ name, lane, source }) => {
		const verdicts = await judge(name, source);
		expect(verdicts[lane === 'call' ? 'greets' : 'prints']).toBe('fail');
		expect(verdicts[lane === 'call' ? 'prints' : 'greets']).toBe('pass');
	},
	30_000
);

test('an endless loop in the module under test is a timeout, never a pass', async () => {
	const endless = `${correct}\nwhile (true) {}\n`;
	await expect(judge('endless', endless, 1_000)).resolves.toEqual({
		greets: 'timeout',
		prints: 'timeout'
	});
}, 30_000);
