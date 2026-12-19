import * as childProcess from 'node:child_process';
import { PassThrough } from 'node:stream';
import { expect, vi } from 'vitest';
import { runTrackerHostCommand } from '../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import {
	extractTrackerHostDiagnostic,
	formatTrackerHostDiagnostic
} from '../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostDiagnostic';

export async function proveDistinctHostCauses(path: string) {
	const spawnMock = vi.mocked(childProcess.spawn);
	vi.useFakeTimers();
	try {
		await proveSpawnAndCancel(path, spawnMock);
		await provePipesAndOutputLimit(path, spawnMock);
		expect(
			formatTrackerHostDiagnostic({ phase: 'not-allowed' as never, cause: 'raw-stderr' as never })
		).toBe('');
		expect(extractTrackerHostDiagnostic('bad [phase=evil cause=leak]')).toBeUndefined();
	} finally {
		spawnMock.mockReset();
		vi.useRealTimers();
	}
}

async function proveSpawnAndCancel(
	path: string,
	spawnMock: ReturnType<typeof vi.mocked<typeof childProcess.spawn>>
) {
	const spawnChild = new childProcess.ChildProcess();
	vi.spyOn(spawnChild, 'kill').mockReturnValue(true);
	spawnMock.mockReturnValueOnce(spawnChild);
	const spawnPending = runTrackerHostCommand(
		path,
		['--secret-arg=1'],
		new AbortController().signal,
		{
			phase: 'tmux-launch'
		}
	).catch((error) => error);
	spawnChild.emit('error', new Error('ENOENT /secret/path'));
	const spawnError = await spawnPending;
	expect(spawnError).toMatchObject({
		message: 'Tracker host command did not complete',
		phase: 'tmux-launch',
		causeCode: 'spawn'
	});
	expect(spawnError.message).not.toContain('secret');

	const cancelChild = new childProcess.ChildProcess();
	vi.spyOn(cancelChild, 'kill').mockReturnValue(true);
	spawnMock.mockReturnValueOnce(cancelChild);
	const controller = new AbortController();
	const cancelPending = runTrackerHostCommand(path, [], controller.signal, {
		phase: 'provider-check'
	}).catch((error) => error);
	controller.abort();
	expect(await cancelPending).toMatchObject({ phase: 'provider-check', causeCode: 'cancelled' });
}

async function provePipesAndOutputLimit(
	path: string,
	spawnMock: ReturnType<typeof vi.mocked<typeof childProcess.spawn>>
) {
	const pipeChild = new childProcess.ChildProcess();
	Object.assign(pipeChild, { stdout: new PassThrough(), stderr: new PassThrough() });
	vi.spyOn(pipeChild, 'kill').mockReturnValue(true);
	spawnMock.mockReturnValueOnce(pipeChild);
	const pipePending = runTrackerHostCommand(path, [], new AbortController().signal, {
		phase: 'checkout'
	}).catch((error) => error);
	pipeChild.emit('exit', 0, null);
	await vi.advanceTimersByTimeAsync(250);
	expect(await pipePending).toMatchObject({ phase: 'checkout', causeCode: 'open-pipes' });

	const limitChild = new childProcess.ChildProcess();
	const stdout = new PassThrough();
	Object.assign(limitChild, { stdout, stderr: new PassThrough() });
	vi.spyOn(limitChild, 'kill').mockReturnValue(true);
	spawnMock.mockReturnValueOnce(limitChild);
	const limitPending = runTrackerHostCommand(path, [], new AbortController().signal, {
		phase: 'tmux-probe',
		maxBuffer: 8
	}).catch((error) => error);
	stdout.write('SECRET_RAW_OUTPUT_EXCEEDING_LIMIT');
	const limitError = await limitPending;
	expect(limitError).toMatchObject({ phase: 'tmux-probe', causeCode: 'output-limit' });
	expect(limitError.message).not.toContain('SECRET_RAW_OUTPUT');
}
