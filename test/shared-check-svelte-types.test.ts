import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { typeCheckArguments } from '../scripts/shared-checks/checkInvocation';
import { checkTypeConfig, isSvelteKitTypeConfig } from '../scripts/shared-checks/checkScheduling';

test('typeCheckArguments uses svelte-check for SvelteKit packages and tsc otherwise', () => {
	const root = mkdtempSync(join(tmpdir(), 'harness-svelte-types-'));
	try {
		const svelte = join(root, 'packages', 'app');
		const plain = join(root, 'packages', 'lib');
		mkdirSync(svelte, { recursive: true });
		mkdirSync(plain, { recursive: true });
		writeFileSync(join(svelte, 'package.json'), '{}');
		writeFileSync(
			join(svelte, 'tsconfig.json'),
			JSON.stringify({ extends: './.svelte-kit/tsconfig.json' })
		);
		writeFileSync(join(plain, 'package.json'), '{}');
		writeFileSync(join(plain, 'tsconfig.json'), JSON.stringify({ compilerOptions: {} }));

		expect(isSvelteKitTypeConfig(svelte)).toBe(true);
		expect(isSvelteKitTypeConfig(plain)).toBe(false);
		expect(typeCheckArguments(svelte, '/tmp/cfg.json')).toEqual([
			'bun',
			'x',
			'--no-install',
			'svelte-check',
			'--tsconfig',
			'/tmp/cfg.json'
		]);
		expect(typeCheckArguments(plain, '/tmp/cfg.json')).toEqual([
			'bun',
			'x',
			'--no-install',
			'tsc',
			'--noEmit',
			'-p',
			'/tmp/cfg.json'
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('packages/reports static type check passes named .svelte exports and e2e specs', () => {
	const root = resolve('.');
	const reports = resolve('packages/reports');
	if (!existsSync(join(reports, '.svelte-kit', 'ambient.d.ts'))) return;
	const configPath = checkTypeConfig(root, reports, [
		'test/components/prototype-hub-pages.test.ts',
		'tests/e2e/hub-platforms-design.spec.ts'
	]);
	try {
		const [command, ...args] = typeCheckArguments(reports, configPath);
		execFileSync(command, args, { cwd: reports, encoding: 'utf8' });
	} finally {
		unlinkSync(configPath);
	}
}, 30_000);
