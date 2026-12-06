import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { verifiedEndedCheckRun } from '../scripts/shared-checks/checkClientWatch';
import { fixture, git, holdCheckWorker, submit } from './shared-checks.fixture';
import type { Fixture } from './shared-checks.test.types';

test('orphan cleanup requires a finished run on the local machine and no live owner', () => {
	const item = 'first1';
	const node = 'fixture-node';
	const finished = { id: 123, item_id: item, node, state: 'finished', ended_at: 1 };
	const verified = (rows: readonly object[]) =>
		verifiedEndedCheckRun(rows, item, finished.id, node);
	expect(verified([finished])).toBe(true);
	expect(verified([finished, { ...finished, id: 124, state: 'running', ended_at: null }])).toBe(
		false
	);
	expect(
		verified([finished, { ...finished, node: 'peer', state: 'running', ended_at: null }])
	).toBe(false);
	expect(verified([{ ...finished, node: 'different-node' }])).toBe(false);
	expect(verified([{ ...finished, state: 'finished', ended_at: null }])).toBe(false);
	expect(verified([{ ...finished, id: 124 }])).toBe(false);
	expect(verified([finished, {}])).toBe(false);
	expect(verified([])).toBe(false);
});

test('an adopted managed client exits while its exact request stays in the queue', async () => {
	const inputs = fixture();
	const { folder, repo, first } = inputs;
	const releaseWorker = holdCheckWorker(inputs);
	let pid: number | undefined;
	let released = false;
	try {
		const output = join(folder, 'client.log');
		pid = launchManagedOrphan(inputs, output);
		await expect
			.poll(() => readFileSync(output, 'utf8'), { timeout: 25_000 })
			.toContain('Exiting orphaned shared check client');
		await expect.poll(() => fixtureClientExited(pid!), { timeout: 5_000 }).toBe(true);
		pid = undefined;
		expect(git(repo, 'for-each-ref', '--format=%(objectname)', 'refs/harness/queued-checks')).toBe(
			first
		);
		releaseWorker();
		released = true;
		const resumed = await submit(inputs, first, 'first1', { exact: true });
		expect(resumed.result.status).toBe('passed');
		expect(readFileSync(inputs.notes, 'utf8').match(/Shared check passed/g)).toHaveLength(1);
	} finally {
		if (!released) releaseWorker();
		stopFixtureClient(pid);
		rmSync(folder, { recursive: true, force: true });
	}
}, 40_000);

function launchManagedOrphan({ folder, home, repo, first }: Fixture, output: string): number {
	const launcher = join(folder, 'launch.cjs');
	const bin = join(folder, '.local', 'bin');
	const run = {
		id: 123,
		item_id: 'first1bound',
		node: 'harbor-mbp-2',
		state: 'finished',
		ended_at: 1
	};
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, 'tracker'), `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify([run])}'\n`, {
		mode: 0o700
	});
	writeFileSync(
		launcher,
		`const { spawn } = require('node:child_process');
const fd = require('node:fs').openSync(${JSON.stringify(output)}, 'w');
const child = spawn('bun', ['run', 'check', '--commit', ${JSON.stringify(first)}, '--item', 'first1', '--exact'], {
  detached: true, stdio: ['ignore', fd, fd]
});
child.unref();
console.log(child.pid);
`
	);
	return Number(
		execFileSync(process.execPath, [launcher], {
			cwd: repo,
			encoding: 'utf8',
			env: {
				...process.env,
				HOME: folder,
				GITHUB_ACTIONS: undefined,
				PATH: `${resolve('node_modules/.bin')}:${process.env.PATH}`,
				HARNESS_PROOF_CHECK_QUEUE: join(home, 'checks'),
				HARNESS_RESOURCES_HOME: join(home, 'resources'),
				TRACKER_ITEM_ID: 'first1bound',
				TRACKER_RUN_ID: '123'
			}
		}).trim()
	);
}

function fixtureClientExited(pid: number): boolean {
	const state = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' });
	return !state.stdout.trim() || state.stdout.trim().startsWith('Z');
}

function stopFixtureClient(pid: number | undefined): void {
	if (!pid || !Number.isSafeInteger(pid)) return;
	try {
		process.kill(-pid, 'SIGTERM');
	} catch (error) {
		if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') throw error;
	}
}
