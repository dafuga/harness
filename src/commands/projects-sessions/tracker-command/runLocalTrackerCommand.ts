// @harness-uid u_tli3kgnifh
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';
import { isLocalBackupCommand, runLocalTrackerBackup } from './runLocalTrackerBackup';
import { runTrackerHostWork } from './runTrackerHostWork';
import { runLocalTrackerWebPush } from './runLocalTrackerWebPush';

/** Local administration and managed-run commands that own their request lifecycle. */
export function runLocalTrackerCommand(args: string[], config: TrackerNodeConfig) {
	if (args[0] === 'confidential') return runConfidentialLease(args.slice(1));
	if (isLocalBackupCommand(args)) return runLocalTrackerBackup(args.slice(1), config);
	if (args[0] === 'host-work') return runTrackerHostWork(args.slice(1), config);
	if (args[0] === 'web-push') return runLocalTrackerWebPush(args.slice(1), config);
	return undefined;
}

async function runConfidentialLease(args: string[]): Promise<number> {
	const [mode, lease] = args;
	if (
		!/^[a-z0-9][a-z0-9-]{0,62}$/.test(lease ?? '') ||
		!((mode === 'check' && args.length === 3) || (mode === 'reconcile' && args.length === 2))
	) {
		console.error('usage: tracker confidential check LEASE BUNDLE | reconcile LEASE');
		return 1;
	}
	if (process.platform !== 'darwin') {
		console.error('tracker: confidential checks require the enrolled Mac controller');
		return 1;
	}
	const home = homedir();
	const executable = join(home, '.local/libexec/harness/confidential/manage.py');
	return new Promise((resolve) => {
		const child = spawn('/usr/bin/python3', ['-I', executable, ...args], {
			stdio: ['ignore', 'inherit', 'inherit'],
			env: { HOME: home, PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin' }
		});
		child.once('error', () => resolve(1));
		child.once('close', (code) => resolve(code ?? 1));
	});
}
