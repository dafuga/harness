import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

import { checkTypeConfig, typeCheckArguments } from '../scripts/shared-checks/checkScheduling';

const root = resolve(import.meta.dirname, '..');
const hub = join(root, 'packages/hub');

/** Run the scoped type check the queue runs for these workspace files. */
function scopedTypeCheck(cwd: string, files: string[]) {
	const config = checkTypeConfig(root, cwd, files);
	try {
		const [command, ...args] = typeCheckArguments(cwd, config);
		return spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 120_000 });
	} finally {
		unlinkSync(config);
	}
}

test('a Svelte test importing a component module export passes the scoped type check', () => {
	const result = scopedTypeCheck(hub, ['test/components/shared-primitives/sidebar.test.ts']);
	expect(`${result.stdout}${result.stderr}`).not.toMatch(/TS2614|ERROR/);
	expect(result.status).toBe(0);
}, 120_000);

test('a workspace without Svelte keeps the plain TypeScript check', () => {
	const plain = mkdtempSync(join(tmpdir(), 'scoped-types-'));
	try {
		expect(typeCheckArguments(plain, join(plain, 'types.json'))).toEqual([
			'bun',
			'x',
			'--no-install',
			'tsc',
			'--noEmit',
			'-p',
			join(plain, 'types.json')
		]);
	} finally {
		rmSync(plain, { recursive: true, force: true });
	}
});
