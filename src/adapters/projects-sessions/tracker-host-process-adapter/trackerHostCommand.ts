// @harness-uid u_ucbos7kmyv
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Readable } from 'node:stream';
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { TrackerHostProcessError } from './TrackerHostProcessError';

export function controlledTrackerExecutable(path: string): string {
	if (!isAbsolute(path)) throw new TypeError('Tracker host driver path must be absolute');
	const executable = realpathSync(path);
	const file = statSync(executable);
	if (
		!file.isFile() ||
		(file.uid !== 0 && file.uid !== process.getuid?.()) ||
		(file.mode & 0o022) !== 0 ||
		(file.mode & 0o100) === 0
	)
		throw new TypeError('Tracker host driver must be an owner-controlled executable');
	return executable;
}

export async function runTrackerHostCommand(
	executable: string,
	args: string[],
	signal: AbortSignal,
	options: { input?: string; environment?: Record<string, string>; maxBuffer?: number } = {}
): Promise<{ stdout: string; stderr: string; code: number }> {
	signal.throwIfAborted();
	const child = spawn(executable, args, {
		env: { PATH: '/usr/bin:/bin', LANG: 'C', TZ: 'UTC', ...options.environment },
		cwd: '/',
		stdio: 'pipe'
	});
	return settleHostCommand(child, signal, options);
}

function settleHostCommand(
	child: ChildProcessWithoutNullStreams,
	signal: AbortSignal,
	{ input, maxBuffer }: { input?: string; maxBuffer?: number }
): Promise<{ stdout: string; stderr: string; code: number }> {
	return new Promise((resolve, reject) => {
		const limit = maxBuffer ?? 4 * 1024 * 1024;
		const stdout = captureHostOutput(child.stdout, limit, interrupt);
		const stderr = captureHostOutput(child.stderr, limit, interrupt);
		let drainDeadline: ReturnType<typeof setTimeout> | undefined;
		let settled = false;
		let exited = false;
		const deadline = setTimeout(() => interrupt('30-second host command deadline expired'), 30_000);
		const cancel = () => interrupt('host command cancelled');

		function finish(code: number | null) {
			if (settled) return;
			if (code === null) interrupt('host command exited on a signal');
			else {
				cleanup();
				resolve({ code, stdout: stdout(), stderr: stderr() });
			}
		}
		function cleanup() {
			settled = true;
			clearTimeout(deadline);
			clearTimeout(drainDeadline);
			signal.removeEventListener('abort', cancel);
		}
		function interrupt(reason: string) {
			if (settled) return;
			cleanup();
			reject(hostCommandFailure(reason));
			if (!exited) child.kill('SIGKILL');
			child.stdin?.destroy();
			child.stdout?.destroy();
			child.stderr?.destroy();
		}

		child.on('error', () => interrupt('host process error'));
		child.once('close', finish);
		child.once('exit', (code) => {
			exited = true;
			if (!settled)
				drainDeadline = drainAfterExit(
					child,
					() => finish(code),
					() => interrupt('host command pipes remained open after exit')
				);
		});
		signal.addEventListener('abort', cancel, { once: true });
		child.stdin?.on('error', () => interrupt('host stdin error'));
		if (signal.aborted) cancel();
		else child.stdin?.end(input);
	});
}

// An exit event means the runtime reaped the child. Let its pipes finish if close is missing.
function drainAfterExit(
	{ stdout, stderr }: { stdout: Readable | null; stderr: Readable | null },
	finish: () => void,
	interrupt: () => void
) {
	return setTimeout(() => {
		if (stdout?.readableEnded === false || stderr?.readableEnded === false) interrupt();
		else finish();
	}, 250);
}

function captureHostOutput(
	stream: Readable | null,
	limit: number,
	interrupt: (reason: string) => void
) {
	const chunks: Buffer[] = [];
	let bytes = 0;
	stream?.on('data', (chunk: Buffer) => {
		bytes += chunk.length;
		if (bytes > limit) interrupt('host command output exceeded its limit');
		else chunks.push(chunk);
	});
	stream?.on('error', () => interrupt('host command output stream error'));
	return () => Buffer.concat(chunks, bytes).toString('utf8');
}

function hostCommandFailure(reason: string) {
	return new TrackerHostProcessError('Tracker host command did not complete', {
		cause: new Error(reason)
	});
}
