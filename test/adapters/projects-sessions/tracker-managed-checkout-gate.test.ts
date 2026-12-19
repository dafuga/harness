import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { prepareTrackerWorkingDirectory } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedWorkingDirectory';
import * as trackerHostCommand from '../../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import type { TrackerHostStartRequest } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';
import { withTempRepo } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const signal = new AbortController().signal;

function deferred<T = void>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

function makeInput(repo: string, runId: number): TrackerHostStartRequest {
	return {
		node,
		runId,
		itemId: `seq000${runId}`,
		backend: 'native',
		repo,
		platform: 'macos',
		brief: '# Seq\n',
		key: JSON.stringify([`seq000${runId}`, 'tok', runId]),
		queuedAt: Date.now() - 1000,
		selection: { provider: 'codex', model: 'gpt-6.2-sol', intelligence: 'high' }
	};
}

test('two concurrent checkouts on one computer run sequentially, including when the first fails', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const stateDir = join(root, 'state');
		const attemptA = join(stateDir, 'attempt-a');
		const attemptB = join(stateDir, 'attempt-b');
		for (const dir of [attemptA, attemptB]) mkdirSync(dir, { recursive: true });

		const real = trackerHostCommand.runTrackerHostCommand;
		const enteredA = deferred();
		const releaseA = deferred();
		const events: string[] = [];
		const spy = vi
			.spyOn(trackerHostCommand, 'runTrackerHostCommand')
			.mockImplementation(async (executable, args, sig, options) => {
				if (args.includes('worktree') && args.includes('add')) {
					const target = args[args.indexOf('--detach') + 1];
					const label = target?.includes('attempt-a') ? 'A' : 'B';
					events.push(`start:${label}`);
					if (label === 'A') {
						enteredA.resolve();
						await releaseA.promise;
						events.push('fail:A');
						return { code: 1, stdout: '', stderr: 'simulated failure' };
					}
					const res = await real(executable, args, sig, options);
					events.push(`done:${label}`);
					return res;
				}
				return real(executable, args, sig, options);
			});

		try {
			const first = prepareTrackerWorkingDirectory(attemptA, makeInput(root, 1), signal);
			await enteredA.promise;
			const second = prepareTrackerWorkingDirectory(attemptB, makeInput(root, 2), signal);
			await new Promise((r) => setTimeout(r, 50));
			expect(events).toEqual(['start:A']);
			releaseA.resolve();
			const [resA, resB] = await Promise.all([first, second]);
			expect(resA).toEqual({ failure: expect.stringContaining('simulated failure') });
			expect(resB).toBe(join(attemptB, 'worktree'));
			expect(events).toEqual(['start:A', 'fail:A', 'start:B', 'done:B']);
		} finally {
			spy.mockRestore();
		}
	}));

test('cancelling an active checkout releases the gate for the next launch', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const stateDir = join(root, 'state');
		const cancelledAttempt = join(stateDir, 'attempt-cancel');
		const nextAttempt = join(stateDir, 'attempt-next');
		for (const dir of [cancelledAttempt, nextAttempt]) mkdirSync(dir, { recursive: true });

		const real = trackerHostCommand.runTrackerHostCommand;
		const cancelA = new AbortController();
		const enteredCancel = deferred();
		const spy = vi
			.spyOn(trackerHostCommand, 'runTrackerHostCommand')
			.mockImplementation(async (executable, args, sig, options) => {
				if (args.includes('ls-remote') && sig === cancelA.signal) {
					enteredCancel.resolve();
					return new Promise((_, reject) => {
						sig.addEventListener('abort', () => reject(sig.reason), { once: true });
					});
				}
				return real(executable, args, sig, options);
			});
		try {
			const pCancel = prepareTrackerWorkingDirectory(
				cancelledAttempt,
				makeInput(root, 3),
				cancelA.signal
			);
			await enteredCancel.promise;
			const pNext = prepareTrackerWorkingDirectory(nextAttempt, makeInput(root, 4), signal);
			cancelA.abort(new Error('cancelled'));
			await expect(pCancel).rejects.toThrow('cancelled');
			expect(await pNext).toBe(join(nextAttempt, 'worktree'));
		} finally {
			spy.mockRestore();
		}
	}));
