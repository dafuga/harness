// @harness-uid u_xojj3c74sr
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pair, configure } from './cloud-auth/client';
export { pair, configure };
async function run(command: string, args: string[], test: boolean) {
	const lease = await pair(
		(code) => process.stderr.write('Compare on iPhone: ' + code + '\n'),
		test
	);
	const directory = realpathSync(mkdtempSync(join(tmpdir(), 'cloud-auth-')));
	const cleanup = () => rmSync(directory, { recursive: true, force: true });
	process.once('exit', cleanup);
	try {
		const config = configure(directory, lease, test);
		const { loadTrackerNodeConfig } =
			await import('../src/services/projects-sessions/tracker-node-service/trackerNodeConfig');
		const { TrackerNodeService } =
			await import('../src/services/projects-sessions/TrackerNodeService');
		const owner = await new TrackerNodeService().start(loadTrackerNodeConfig(config));
		try {
			return await worker(config, command, args, lease.expiresAt);
		} finally {
			await owner.close();
		}
	} finally {
		process.off('exit', cleanup);
		cleanup();
	}
}

async function worker(config: string, command: string, args: string[], expiry: number) {
	const child = spawn(command, args, {
		stdio: 'inherit',
		env: { ...process.env, HARNESS_TRACKER_CONFIG: config }
	});
	const stop = () => {
		child.kill('SIGTERM');
	};
	const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
	for (const signal of signals) process.once(signal, stop);
	const timer = setTimeout(stop, Math.max(0, expiry - Date.now()));
	try {
		return await new Promise<number>((resolve, reject) => {
			child.once('error', reject);
			child.once('exit', (code) => resolve(code ?? 1));
		});
	} finally {
		clearTimeout(timer);
		for (const signal of signals) process.off(signal, stop);
	}
}

if (import.meta.main) {
	const test = process.argv[2] === '--test';
	const [separator, command, ...args] = process.argv.slice(test ? 3 : 2);
	if (separator !== '--' || !command) {
		console.error('Usage: bun scripts/cloud-auth.ts [--test] -- <command> [args...]');
		process.exitCode = 2;
	} else
		run(command, args, test)
			.then((code) => {
				process.exitCode = code;
			})
			.catch(() => {
				console.error('Cloud enrollment or spoke startup failed.');
				process.exitCode = 1;
			});
}
