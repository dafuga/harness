import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { CheckResult } from '../scripts/shared-checks/sharedCheck.types';
import { fixture, git, holdCheckWorker, runCheckCommand, submit } from './shared-checks.fixture';

function executed(result: CheckResult) {
	return result.checks.filter((check) => check.source === 'executed').map((check) => check.id);
}

async function expectTestOnlyPlan(inputs: ReturnType<typeof fixture>) {
	const { repo } = inputs;
	writeFileSync(join(repo, 'test/unrelated.test.ts'), 'await import(process.env.UNKNOWN);');
	writeFileSync(join(repo, 'test/edited.test.js'), '// baseline\n');
	git(repo, 'add', 'test');
	git(repo, 'commit', '-qm', 'Add an unrelated computed import');
	git(repo, 'switch', '-qc', 'edit-test');
	writeFileSync(join(repo, 'test/edited.test.js'), '// updated test\n');
	writeFileSync(join(repo, 'notes.md'), 'Documentation\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'Edit an existing test and add documentation');
	const testOnly = await submit(inputs, git(repo, 'rev-parse', 'HEAD'), undefined);
	expect(testOnly.result.checks.map(({ id }) => id)).not.toContain('test/unrelated.test.ts');
	expect(testOnly.code, JSON.stringify(testOnly)).toBe(0);
}

test('independent check sessions batch one candidate tree, select affected tests and skip all checks on rerun', async () => {
	const inputs = fixture({ browser: true });
	try {
		const first = await Promise.all([
			submit(inputs, inputs.first, 'first1'),
			submit(inputs, inputs.second, 'second2')
		]);
		const codes = first.map(({ code }) => code);
		expect(codes, JSON.stringify(first)).toEqual([0, 0]);
		const combined = first[0].result;
		expect(first[1].result).toEqual({ ...combined, commit: inputs.second });
		expect(git(inputs.repo, 'show', `${combined.tree}:src/utils/values.js`)).toContain(
			'export const bottom = 2'
		);
		expect(combined.batch).toHaveLength(2);
		expect(combined.mode).toBe('focused');
		expect(combined.checks.map(({ id }) => id)).toEqual(
			expect.arrayContaining(['test/affected.test.ts', 'smoke:git'])
		);
		expect(combined.checks.map(({ id }) => id)).not.toContain('test/unrelated.test.ts');
		expect(executed(combined)).toHaveLength(combined.checks.length);
		const again = await Promise.all([
			submit(inputs, inputs.first, 'first1'),
			submit(inputs, inputs.second, 'second2')
		]);
		expect(again.map(({ code }) => code)).toEqual([0, 0]);
		expect(again[0].result.tree).toBe(combined.tree);
		expect(executed(again[0].result)).toEqual([]);
		expect(again[0].result.checks.every(({ source }) => source === 'local-cache')).toBe(true);
		expect(readFileSync(inputs.notes, 'utf8')).toContain(`Tree ${combined.tree}`);
		expect(git(inputs.repo, 'status', '--porcelain')).toBe('');
		expect(
			readdirSync(join(inputs.home, 'checks')).filter((name) => name.startsWith('snapshot-'))
		).toEqual([]);
		const serialOptions = { home: join(inputs.folder, 'serial') };
		const serial = await submit(inputs, inputs.first, undefined, serialOptions);
		const serialSecond = await submit(inputs, inputs.second, undefined, serialOptions);
		expect([serial.code, serialSecond.code]).toEqual([0, 0]);
		console.info('Shared queue fixture measurements', {
			combinedMs: Math.max(...first.map(({ wallMs }) => wallMs)),
			cacheMs: Math.max(...again.map(({ wallMs }) => wallMs)),
			serialMs: serial.wallMs + serialSecond.wallMs,
			workerRssMiB: Math.round((combined.workerRssBytes ?? 0) / 1048576),
			executed: executed(combined).length
		});
		await expectTestOnlyPlan(inputs);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

test('a failed combined test is split and each Tracker item receives the verdict of its own candidate', async () => {
	const inputs = fixture();
	try {
		const [good, bad] = await Promise.all([
			submit(inputs, inputs.first, 'first1'),
			submit(inputs, inputs.failing, 'fail01')
		]);
		expect(good.code, JSON.stringify(good)).toBe(0);
		expect(bad.code).toBe(1);
		expect(good.result.batch).toEqual([inputs.first]);
		expect(bad.result.batch).toEqual([inputs.failing]);
		expect(bad.result.detail).toContain('test/affected.test.ts failed');
		expect(good.result.detail).toContain('Combined batch of 2 failed');
		expect(readFileSync(inputs.notes, 'utf8')).toMatch(/note fail01 Shared check failed/);
		const exact = await submit(inputs, inputs.first, undefined, { exact: true });
		expect(exact.code).toBe(0);
		expect(exact.result.testedCommit).toBe(inputs.first);
		expect(exact.result.tree).toBe(good.result.tree);
		expect(executed(exact.result)).toEqual([]);
		git(inputs.repo, 'switch', '--detach', inputs.first);
		git(inputs.repo, 'rm', 'src/utils/values.js');
		git(inputs.repo, 'commit', '-qm', 'Remove a module still imported by a test');
		const broken = await submit(inputs, git(inputs.repo, 'rev-parse', 'HEAD'), undefined, {
			exact: true
		});
		expect(broken.code).toBe(1);
		expect(broken.result.detail).toContain(
			'Unresolved imports: test/affected.test.ts → ../src/utils/values.js'
		);
		expect(broken.result.checks).toEqual([]);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

test('cancelling an active batch member stops its process and keeps the other request', async () => {
	const inputs = fixture({ pauseCombined: true });
	const release = holdCheckWorker(inputs);
	const submissions = Promise.all([
		submit(inputs, inputs.first, 'first1'),
		submit(inputs, inputs.second, 'second2')
	]);
	const completed = Promise.allSettled([submissions]);
	try {
		try {
			await expect
				.poll(
					() =>
						Boolean(requestId(inputs.repo, inputs.first) && requestId(inputs.repo, inputs.second)),
					{ timeout: 10_000 }
				)
				.toBe(true);
		} finally {
			release();
		}
		await expect.poll(() => existsSync(inputs.started), { timeout: 30_000 }).toBe(true);
		const pid = Number(readFileSync(inputs.started, 'utf8'));
		const id = requestId(inputs.repo, inputs.first);
		const cancel = await runCheckCommand(inputs, inputs.home, ['--cancel', id]);
		expect(cancel.code).toBe(0);
		expect(cancel.result.status).toBe('cancelled');
		await expect.poll(() => isRunning(pid), { timeout: 8_000 }).toBe(false);
		const [cancelled, survivor] = await submissions;
		expect(cancelled.result.status).toBe('cancelled');
		expect(survivor.result.status).toBe('passed');
		expect(survivor.result.batch).toEqual([inputs.second]);
		expect(readFileSync(inputs.notes, 'utf8')).toContain('note first1 Shared check cancelled');
		expect(requestId(inputs.repo, inputs.first)).toBe('');
		console.info('Running check cancellation (client wall ms)', cancel.wallMs);
	} finally {
		await completed;
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

test('supersession atomically cancels a queued request and submits its replacement', async () => {
	const inputs = fixture();
	const original = submit(inputs, inputs.failing, 'same01');
	const completed = Promise.allSettled([original]);
	try {
		await expect
			.poll(() => requestId(inputs.repo, inputs.failing), { timeout: 5_000 })
			.not.toBe('');
		const id = requestId(inputs.repo, inputs.failing);
		const replacement = await submit(inputs, inputs.first, 'same01', { supersede: id });
		expect(replacement.result.status).toBe('passed');
		const cancelled = await original;
		expect(cancelled.result.status).toBe('cancelled');
		expect(cancelled.result.detail).toMatch(/^Superseded by request /);
		expect(replacement.result.batch).toEqual([inputs.first]);
		expect(requestId(inputs.repo, inputs.failing)).toBe('');
	} finally {
		await completed;
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

test('two requests on one failing tree execute it once', async () => {
	const inputs = fixture();
	try {
		const sameTree = git(
			inputs.repo,
			'commit-tree',
			`${inputs.failing}^{tree}`,
			'-p',
			inputs.failing,
			'-m',
			'Same source tree'
		);
		const outcomes = await Promise.all([
			submit(inputs, inputs.failing, 'first1'),
			submit(inputs, sameTree, 'second2')
		]);
		expect(outcomes.map(({ result }) => result.status)).toEqual(['failed', 'failed']);
		expect(outcomes[0].result.tree).toBe(outcomes[1].result.tree);
		expect(outcomes[0].result.checks).toEqual(outcomes[1].result.checks);
		const logs = readdirSync(join(inputs.home, 'checks', 'logs')).map((file) =>
			readFileSync(join(inputs.home, 'checks', 'logs', file), 'utf8')
		);
		expect(logs).toHaveLength(outcomes[0].result.checks.length);
		console.info(
			'Duplicate failing tree (client wall ms)',
			Math.max(...outcomes.map(({ wallMs }) => wallMs))
		);
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);

function requestId(repo: string, commit: string): string {
	const rows = git(
		repo,
		'for-each-ref',
		'--format=%(objectname) %(refname:strip=3)',
		'refs/harness/queued-checks'
	);
	const row = rows.split('\n').find((entry) => entry.startsWith(`${commit} `));
	return row?.split(' ')[1] ?? '';
}

function isRunning(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false;
		throw error;
	}
}
