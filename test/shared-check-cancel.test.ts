import { existsSync, readFileSync, rmSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fixture, git, holdCheckWorker, runCheckCommand, submit } from './shared-checks.fixture';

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
