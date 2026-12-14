import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));

/** A handle the run never closes, as a module under test can leave one. */
const OPEN_HANDLE = 'setInterval(() => undefined, 1_000_000);\n';

const SUITE = {
	schemaVersion: 1,
	modules: [
		{
			unit: 'function.case',
			cases: [
				{
					id: 'kebab',
					kind: 'call',
					target: { source: 'src/helpers/strings/case.ts', export: 'toKebabCase' },
					input: { args: [{ value: 'Hello world' }] },
					expect: { value: 'hello-world' }
				}
			]
		}
	]
};

function runWithOpenHandle(args: string[]) {
	return withTempDir('contract-tester-exit-', (dir) => {
		const preload = join(dir, 'open-handle.ts');
		const suite = join(dir, 'suite.json');
		writeFileSync(preload, OPEN_HANDLE);
		writeFileSync(suite, JSON.stringify(SUITE));
		const cli = ['--preload', preload, 'scripts/contract-tester.ts', '--experimental'];
		const started = Date.now();
		const done = spawnSync(
			'bun',
			[...cli, ...args.map((arg) => (arg === '<suite>' ? suite : arg))],
			{
				cwd: root,
				encoding: 'utf8',
				timeout: 20_000
			}
		);
		return { ...done, ms: Date.now() - started };
	});
}

test('a finished run of one unit exits with its verdicts although a handle is still open', async () => {
	const done = await runWithOpenHandle(['<suite>']);
	expect(done.signal).toBeNull();
	expect(done.status).toBe(0);
	expect(JSON.parse(done.stdout).counts).toEqual({ pass: 1, fail: 0, invalid: 0, timeout: 0 });
	expect(done.ms).toBeLessThan(15_000);
}, 30_000);

test('a refused command line exits with its error although a handle is still open', async () => {
	const done = await runWithOpenHandle([]);
	expect(done.signal).toBeNull();
	expect(done.status).toBe(2);
	expect(done.stderr).toContain('exactly one case suite');
}, 30_000);
