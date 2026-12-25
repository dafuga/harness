import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { connect } from 'node:net';
import { join } from 'node:path';
import type { VaultDevice } from '../../src/repositories/accounts-access/VaultDeviceRepository.types';
import type { ProtectedBrowserContainer } from '../../src/services/execution-runtimes/PrivateBrowserUnlockService.types';

/**
 * The image's own encrypted profile keeper as a local process, without Chrome or Docker. `home`
 * is the decrypted profile while open, and `archive` is everything the saved volume holds.
 */
export function protectedProfileContainer(root: string, broker: string, name: string, reopen = 0) {
	const store = join(root, 'store');
	mkdirSync(store, { recursive: true });
	let child: ChildProcess | undefined;
	let work = '';
	let starts = 0;
	let connections = 0;
	const alive = () => child?.exitCode === null && child.signalCode === null;
	const container: ProtectedBrowserContainer = {
		name,
		async start(approver: VaultDevice) {
			work = join(root, String(starts++));
			mkdirSync(work);
			child = keeperProcess(approver, { store, work, name, broker, reopen: String(reopen) });
			child.stdin!.on('error', () => undefined);
			for (let attempt = 0; attempt < 200; attempt++) {
				if (existsSync(join(work, 'phone.sock'))) return;
				if (!alive()) break;
				await new Promise((done) => setTimeout(done, 50));
			}
			throw new Error('The profile keeper did not start.');
		},
		connect() {
			connections += 1;
			return connect(join(work, 'phone.sock'));
		},
		running: async () => alive(),
		async stop() {
			if (!child) return false;
			const stopping = child;
			const unlocked = existsSync(join(work, 'home'));
			if (alive()) {
				const exited = once(stopping, 'exit');
				if (unlocked) stopping.stdin!.end('save\n');
				else stopping.kill();
				await exited;
			}
			child = undefined;
			return unlocked && stopping.exitCode === 0;
		}
	};
	return {
		container,
		archive: join(store, 'profile.enc'),
		store,
		home: () => join(work, 'home'),
		connections: () => connections,
		crash: async () => {
			const exited = once(child!, 'exit');
			child!.kill('SIGKILL');
			await exited;
		}
	};
}

function keeperProcess(
	approver: VaultDevice,
	{
		store,
		work,
		name,
		broker,
		reopen
	}: Record<'store' | 'work' | 'name' | 'broker' | 'reopen', string>
): ChildProcess {
	const script = 'test/support/protectedChromeProfile.py';
	const keeper = 'deploy/container-browser/protected-profile.py';
	return spawn('python3', [script, keeper, store, work, name], {
		stdio: ['pipe', 'ignore', 'ignore'],
		env: {
			PATH: process.env.PATH,
			PROFILE_REOPEN: reopen,
			PROFILE_BROWSER: 'full',
			PROFILE_VERSION: '158.0.8127.88',
			PROFILE_DEVICE: approver.id,
			PROFILE_BROKER: broker,
			PROFILE_APPROVER: approver.signingKey,
			PROFILE_DECISION_KEY: approver.decisionKey ?? approver.signingKey
		}
	});
}
