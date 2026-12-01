import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const root = fileURLToPath(new URL('../', import.meta.url));

/** A handle the run never closes, as the esbuild service of a closed Vite server can be. */
const OPEN_HANDLE = 'setInterval(() => undefined, 1_000_000);\n';

function runWithOpenHandle(args: string[]) {
	const dir = mkdtempSync(join(tmpdir(), 'contract-tester-exit-'));
	try {
		const preload = join(dir, 'open-handle.ts');
		writeFileSync(preload, OPEN_HANDLE);
		const cli = ['--preload', preload, 'scripts/contract-tester.ts', '--experimental'];
		const started = Date.now();
		const done = spawnSync('bun', [...cli, ...args.map((arg) => (arg === '<dir>' ? dir : arg))], {
			cwd: root,
			encoding: 'utf8',
			timeout: 20_000
		});
		return { ...done, ms: Date.now() - started };
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('a finished shadow run exits with its verdicts although a handle is still open', () => {
	const done = runWithOpenHandle(['--shadow', '<dir>', '--units', 'none.at-all']);
	expect(done.signal).toBeNull();
	expect(done.status).toBe(0);
	expect(JSON.parse(done.stdout)).toEqual([]);
	expect(done.ms).toBeLessThan(15_000);
}, 30_000);

test('a refused command line exits with its error although a handle is still open', () => {
	const done = runWithOpenHandle(['--shadow']);
	expect(done.signal).toBeNull();
	expect(done.status).toBe(2);
	expect(done.stderr).not.toBe('');
}, 30_000);
