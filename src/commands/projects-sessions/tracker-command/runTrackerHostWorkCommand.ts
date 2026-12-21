// @harness-uid u_jlfurqdczj
import { spawn } from 'node:child_process';
import { constants } from 'node:os';
import { clearInterval, setInterval } from 'node:timers';
import { trackerHostWork } from '../../../utils/projects-sessions/trackerHostWork';
import type { HostWorkTiming } from './runTrackerHostWork.types';

export function isPermanentLeaseError(error: unknown): boolean {
	if (!error || typeof error !== 'object' || !('status' in error)) return false;
	const status = Number(error.status);
	return status >= 400 && status < 500;
}

export async function runCommand(
	[command, ...args]: string[],
	renew: () => Promise<void>,
	timing?: HostWorkTiming
) {
	const child = spawn(command, args, { stdio: 'inherit' });
	const renewMs = timing?.renewMs ?? trackerHostWork.renewMs;
	const leaseMs = timing?.leaseMs ?? trackerHostWork.leaseMs;
	let lastRenewedAt = Date.now();
	let renewing: Promise<void> | undefined;
	let renewalFailed = false;
	const terminate = () => child.kill('SIGTERM');
	const interrupt = () => child.kill('SIGINT');
	const hangup = () => child.kill('SIGHUP');
	process.on('SIGTERM', terminate);
	process.on('SIGINT', interrupt);
	process.on('SIGHUP', hangup);
	const timer = setInterval(() => {
		renewing ??= renew()
			.then(() => {
				lastRenewedAt = Date.now();
			})
			.catch((error: unknown) => {
				const expired = Date.now() - lastRenewedAt >= leaseMs;
				if (!isPermanentLeaseError(error) && !expired) return;
				const detail = error instanceof Error ? error.message : String(error);
				console.error(`tracker: host work lease could not be renewed (${detail}).`);
				renewalFailed = true;
				terminate();
			})
			.finally(() => {
				renewing = undefined;
			});
	}, renewMs);
	try {
		const status = await new Promise<number>((resolve, reject) => {
			child.once('error', reject);
			child.once('exit', (code, signal) =>
				resolve(code ?? (signal ? 128 + constants.signals[signal] : 1))
			);
		});
		return renewalFailed && status === 0 ? 1 : status;
	} finally {
		clearInterval(timer);
		process.off('SIGTERM', terminate);
		process.off('SIGINT', interrupt);
		process.off('SIGHUP', hangup);
		await renewing;
	}
}
