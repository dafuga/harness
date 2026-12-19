import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';

const exec = promisify(execFile);

async function runCli(args: string[]) {
	const result = await exec('bun', ['src/index.ts', ...args], {
		cwd: process.cwd(),
		maxBuffer: 8 * 1024 * 1024,
		env: { ...process.env, HARNESS_BUILD_MOCK: '1' }
	});
	return { stdout: result.stdout.trim(), stderr: result.stderr.trim() };
}

test('harness build ui and legacy page alias return identical receipts with one-line alias hint', async () => {
	const uiRun = await runCli([
		'build',
		'ui',
		'DemoScreen',
		'--goal',
		'Test UI alias',
		'--mock',
		'--dry-run'
	]);
	const pageRun = await runCli([
		'build',
		'page',
		'DemoScreen',
		'--goal',
		'Test UI alias',
		'--mock',
		'--dry-run'
	]);

	const uiReceipt = JSON.parse(uiRun.stdout) as { kind: string; name: string; mode: string };
	const pageReceipt = JSON.parse(pageRun.stdout) as { kind: string; name: string; mode: string };
	expect(uiReceipt).toEqual(pageReceipt);
	expect(uiReceipt.kind).toBe('page');
	expect(uiReceipt.name).toBe('DemoScreen');

	expect(uiRun.stderr).not.toContain('is an alias for');
	const hints = pageRun.stderr.split('\n').filter((line) => line.includes('is an alias for'));
	expect(hints).toEqual([
		'Hint: `harness build page <name>` is an alias for `harness build ui <name>`.'
	]);
}, 30_000);

test('harness info build documents the ui form first', async () => {
	const info = await runCli(['info', 'build']);
	expect(info.stdout).toContain('harness design ui <name>');
	expect(info.stdout).toContain('harness plan ui <name>');
	expect(info.stdout).toContain('harness build ui <name>');
	expect(info.stdout.indexOf('harness design ui')).toBeLessThan(
		info.stdout.indexOf('page, component and feature remain aliases')
	);
}, 30_000);
