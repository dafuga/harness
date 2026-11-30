import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from './verificationExpect';
import { moduleTaskFixture } from './support/moduleTaskFixture';
import { completionReceipt } from './completion-hooks.cases';

test('an unchanged module completion runs coverage once at the same source revision', async () => {
	const f = await moduleTaskFixture({
		checks: [],
		moduleVerification: ['bun', 'measure.ts', '{tests}']
	});
	try {
		const calls = join(f.root, 'coverage-calls');
		await writeFile(
			join(f.root, 'measure.ts'),
			`import { appendFileSync } from 'node:fs';
import { dirname } from 'node:path';
appendFileSync(${JSON.stringify(calls)}, 'coverage\\n');
const report = process.env.HARNESS_COMPLETION_LCOV;
const run = Bun.spawnSync(['bun', 'test', '--coverage', '--coverage-reporter=lcov',
	'--coverage-dir', dirname(report), ...process.argv.slice(2)], { stdout: 'inherit', stderr: 'inherit' });
process.exit(run.exitCode);`
		);
		await f.git.run(['add', 'measure.ts']);
		await f.git.run(['commit', '-qm', 'chore: install the real coverage fixture']);
		await f.feature();
		await writeFile(join(f.root, 'mode'), 'completion-no-change');
		await f.cli([
			'add',
			'--input',
			await f.input({ model: 'claude-haiku-5-5', verificationFiles: ['src/orders.test.ts'] })
		]);
		const worker = await f.cli(['worker', '--worker=owner', '--once', '--json']);
		const { result } = JSON.parse(worker.stdout);
		const receipt = await completionReceipt(result.text);
		expect(receipt.checks[0]).toMatchObject({
			disposition: 'unchanged',
			before: { testExitCode: 0 }
		});
		expect(receipt.checks[0].after).toEqual(receipt.checks[0].before);
		expect(await readFile(calls, 'utf8')).toBe('coverage\n');
	} finally {
		await f.dispose();
	}
}, 30000);

test('a passing declared check preserves the original when reduction measurement is unavailable', async () => {
	const f = await moduleTaskFixture({ checks: [] });
	try {
		await f.feature();
		await writeFile(join(f.root, 'mode'), 'completion-measurement-unavailable');
		const check = { argv: ['bun', 'test', 'src/orders.test.ts'] };
		await f.cli([
			'add',
			'--input',
			await f.input({ model: 'claude-haiku-5-5', verificationFiles: ['src/orders.test.ts'], check })
		]);
		const run = await f.cli(
			['worker', '--worker=owner', '--once', '--allow-task-checks', '--json'],
			false
		);
		expect(run.exitCode).toBe(0);
		const { status, result } = JSON.parse(run.stdout);
		expect(status).toBe('review');
		expect(result.checkRounds).toMatchObject([{ status: 'passed', exitCode: 0 }]);
		const receipt = await completionReceipt(result.text);
		expect(receipt.checks[0]).toMatchObject({
			name: 'reduce-module-bytes',
			disposition: 'discarded',
			reason: 'Module verification tests failed.',
			before: { testExitCode: 1 }
		});
		expect(receipt.checks[0].after).toBeUndefined();
		expect(await readFile(join(result.worktree, 'src/orders.ts'), 'utf8')).toContain('Comments');
	} finally {
		await f.dispose();
	}
}, 30000);

test('verification-only submissions retain their declared and independent checks without a reduction turn', async () => {
	const f = await moduleTaskFixture({
		checks: [{ name: 'security-review', scope: 'module', enabled: true }]
	});
	try {
		await f.feature();
		await writeFile(join(f.root, 'mode'), 'completion-measurement-unavailable');
		const file = 'src/orders.test.ts';
		const input = await f.input({
			verificationOnly: true,
			verificationFiles: [file],
			check: { argv: ['bun', 'test', file] },
			model: 'claude-haiku-5-5'
		});
		const added = JSON.parse((await f.cli(['add', '--input', input, '--json'])).stdout);
		expect(added.task.module.files).toEqual([file]);
		const worker = await f.cli([
			'worker',
			'--worker=owner',
			'--once',
			'--allow-task-checks',
			'--json'
		]);
		const { status, result } = JSON.parse(worker.stdout);
		expect(status).toBe('review');
		expect(result.checkRounds).toMatchObject([{ status: 'passed' }]);
		expect(result.changedFiles).toEqual([file]);
		const receipt = await completionReceipt(result.text);
		expect(receipt.checks).toMatchObject([
			{
				name: 'reduce-module-bytes',
				status: 'disabled',
				reason: expect.stringContaining('verification files')
			},
			{ name: 'security-review', status: 'failed', required: false }
		]);
		expect(receipt.checks[0].providerDurationMs).toBeUndefined();
		expect(receipt.checks[1]).toMatchObject({
			durationMs: expect.any(Number),
			providerDurationMs: expect.any(Number),
			usage: { reportedCostUsd: 0.002 }
		});
		const calls = await readFile(join(f.root, 'calls.ndjson'), 'utf8');
		expect(calls).not.toContain('Harness completion check: reduce-module-bytes');
		expect(calls).toContain('Harness completion check: security-review');
	} finally {
		await f.dispose();
	}
}, 30000);

test('verification-only tasks require a declared check and reject worker writes to module source', async () => {
	const f = await moduleTaskFixture();
	try {
		await f.feature();
		const file = 'src/orders.test.ts';
		const input = { verificationOnly: true, model: 'claude-haiku-5-5' };
		const check = { argv: ['bun', '--version'] };
		for (const fields of [{ check }, { verificationFiles: [file] }]) {
			const invalid = await f.cli(
				['add', '--input', await f.input({ ...input, ...fields })],
				false
			);
			expect(invalid.exitCode).toBe(1);
			expect(invalid.stderr).toContain('verificationFiles and a declared check');
		}
		await f.cli(['add', '--input', await f.input({ ...input, verificationFiles: [file], check })]);
		const worker = await f.cli(
			['worker', '--worker=owner', '--once', '--allow-task-checks', '--json'],
			false
		);
		const { status, result } = JSON.parse(worker.stdout);
		expect(status).toBe('failed');
		expect(result.error).toContain('outside the assigned module: src/orders.ts');
	} finally {
		await f.dispose();
	}
}, 30000);
