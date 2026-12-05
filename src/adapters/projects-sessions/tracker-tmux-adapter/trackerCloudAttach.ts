// @harness-uid u_fyf7e7kyi5
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerCloudReceipt } from './trackerManagedHostLauncher.types';
import { readCloudEvents } from './trackerCloudEvents';
import { hasManagedStartupEvidence, trackerManagedToken } from './trackerManagedLaunchReceipt';

export async function pollCloudSessionAttach(
	attemptDir: string,
	receipt: TrackerCloudReceipt,
	env: Record<string, string>,
	signal: AbortSignal
): Promise<boolean> {
	const events = readCloudEvents(attemptDir);
	if (!events.cloudSessionId) return false;
	const args = [
		'--cloud',
		events.cloudSessionId,
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		'--verbose'
	];
	const result = await runPollProcess(receipt.claude, args, { cwd: receipt.repo, env, signal });
	if (result.stdout) {
		const tmp = join(attemptDir, 'cloud-poll.jsonl.tmp');
		writeFileSync(tmp, result.stdout, { mode: 0o600 });
		renameSync(tmp, join(attemptDir, 'cloud-poll.jsonl'));
	}
	return hasResultLine(result.stdout);
}

function hasResultLine(stdout: string): boolean {
	return stdout.includes('"type":"result"') || stdout.includes('"type": "result"');
}

function runPollProcess(
	executable: string,
	args: string[],
	{ cwd, env, signal }: { cwd: string; env: Record<string, string>; signal: AbortSignal }
): Promise<{ code: number | null; stdout: string }> {
	return new Promise((resolve) => {
		const child = spawn(executable, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
		let stdout = '';
		const timer = setTimeout(() => child.stdin.end(), 2500);
		const killTimer = setTimeout(() => child.kill('SIGTERM'), 7000);
		const onAbort = () => child.kill('SIGTERM');
		signal.addEventListener('abort', onAbort, { once: true });
		child.stdout.on('data', (chunk: Buffer) => {
			stdout += chunk.toString('utf8');
			if (hasResultLine(stdout)) child.stdin.end();
		});
		const finish = (code: number | null) => {
			clearTimeout(timer);
			clearTimeout(killTimer);
			signal.removeEventListener('abort', onAbort);
			resolve({ code, stdout });
		};
		child.on('close', finish);
		child.on('error', () => finish(1));
	});
}

export async function stopCloudSession(
	directory: string,
	node: string,
	key: string
): Promise<boolean> {
	const attemptDir = join(directory, trackerManagedToken(node, key));
	const pid = readCloudPid(attemptDir);
	if (pid === undefined) return false;
	try {
		process.kill(pid, 'SIGTERM');
	} catch {
		return true;
	}
	for (let i = 0; i < 20; i++) {
		if (!isCloudPidAlive(pid)) return true;
		await delay(50);
	}
	try {
		process.kill(pid, 'SIGKILL');
	} catch {
		return true;
	}
	return true;
}

export function confirmCloudStartupAbsent(
	directory: string,
	run: TrackerRunReceipt,
	readReceipt: (dir: string) => TrackerCloudReceipt | undefined
): boolean {
	const key = attemptKey(run);
	const path = join(directory, trackerManagedToken(run.node, key));
	const receipt = readReceipt(path);
	if (receipt && (receipt.itemId !== run.item_id || receipt.runId !== run.id)) return false;
	return !hasManagedStartupEvidence(path);
}

export function readCloudExitCode(attemptDir: string): number | undefined {
	const file = join(attemptDir, 'exit');
	if (!existsSync(file)) return undefined;
	const raw = readFileSync(file, 'utf8').trim();
	return /^\d{1,3}$/.test(raw) ? Number(raw) : 1;
}

export function isCloudRunnerAlive(attemptDir: string): boolean {
	const pid = readCloudPid(attemptDir);
	return pid !== undefined && isCloudPidAlive(pid);
}

function readCloudPid(attemptDir: string): number | undefined {
	const file = join(attemptDir, 'pid');
	if (!existsSync(file)) return undefined;
	const pid = Number(readFileSync(file, 'utf8').trim());
	return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined;
}

function isCloudPidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}
