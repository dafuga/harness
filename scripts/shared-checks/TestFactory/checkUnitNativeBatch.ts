import { spawn, type ChildProcess } from 'node:child_process';
import {
	processDescendants,
	signalProcesses
} from '../../../src/utils/development-tooling/processDescendants';
import { signalGroup } from '../../../src/utils/reports-media/groupTeardown';

/**
 * A test group gets a process group of its own, so everything it started is stopped with it:
 * after it ends, when it runs too long and when the engine itself is stopped. Nothing is ever
 * found by name. Windows has no process groups.
 */
const grouped = process.platform !== 'win32';

async function stopNative(child: ChildProcess) {
	if (process.platform === 'darwin' && child.pid) {
		// A child that left the group is still found by its parent while the coordinator lives.
		const tree = processDescendants(child.pid);
		child.once('exit', tree.closed);
		await tree.look();
		if (grouped) signalGroup(child, 'SIGKILL');
		await signalProcesses(await tree.survivors(), 'SIGKILL');
		return;
	}
	if (grouped) signalGroup(child, 'SIGKILL');
	else child.kill('SIGKILL');
}

/** Stops the group if this process is told to stop first; returns how to stop watching. */
function stopWithEngine(child: ChildProcess) {
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	const stop = (signal: NodeJS.Signals) => {
		signalGroup(child, 'SIGKILL');
		release();
		process.kill(process.pid, signal);
	};
	const release = () => signals.forEach((signal) => process.off(signal, stop));
	if (grouped) signals.forEach((signal) => process.on(signal, stop));
	return release;
}

export function runNativeBatch(
	cwd: string,
	args: string[],
	timeoutMs: number,
	env: Record<string, string> = {}
) {
	return new Promise<'timeout' | 'failed' | 'passed'>((resolve) => {
		const child = spawn('node', args, {
			cwd,
			detached: grouped,
			stdio: 'ignore',
			env: { ...process.env, ...env }
		});
		const release = stopWithEngine(child);
		let cleanup: Promise<void> | undefined;
		const timer = setTimeout(() => {
			cleanup = stopNative(child);
		}, timeoutMs);
		const done = () => {
			clearTimeout(timer);
			release();
		};
		child.once('error', () => {
			done();
			resolve('failed');
		});
		child.once('exit', (code) => {
			done();
			// Whatever the group left behind, a passing one included.
			if (grouped) signalGroup(child, 'SIGKILL');
			if (cleanup)
				void cleanup.then(
					() => resolve('timeout'),
					() => resolve('failed')
				);
			else resolve(code === 0 ? 'passed' : 'failed');
		});
	});
}
