import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

test('bundled CLI parses and executes --version without SyntaxError', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-cli-bundle-'));
	try {
		const out = join(dir, 'index.js');
		const build = spawnSync(
			'bun',
			[
				'build',
				resolve('src/cli/index.ts'),
				'--target',
				'bun',
				'--external',
				'playwright-core',
				'--outfile',
				out
			],
			{ encoding: 'utf8', timeout: 30_000 }
		);
		expect(build.status, build.stderr).toBe(0);
		const run = spawnSync('bun', [out, '--version'], { encoding: 'utf8', timeout: 15_000 });
		expect(run.status, run.stderr).toBe(0);
		expect(run.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 45_000);
