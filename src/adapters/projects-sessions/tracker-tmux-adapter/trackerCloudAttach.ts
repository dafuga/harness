// @harness-uid u_fyf7e7kyi5
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerCloudReceipt } from './trackerManagedHostLauncher.types';
import { readCloudEvents } from './trackerCloudEvents';
import {
	parseJsonObject,
	readTeleportedResult,
	type TeleportInit
} from './trackerCloudTeleport';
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
		'--teleport',
		events.cloudSessionId,
		'--print',
		'--output-format',
		'stream-json',
		'--verbose',
		'--tools',
		'',
		'--',
		'status'
	];
	const poll = await runTeleportPoll(receipt.claude, args, { cwd: receipt.repo, env, signal });
	const line =
		poll.resultLine ??
		readTeleportedResult(poll.init, events.cloudSessionId, {
			home: env.HOME ?? homedir(),
			fallbackCwd: receipt.repo
		});
	if (!line) return false;
	const tmp = join(attemptDir, 'cloud-poll.jsonl.tmp');
	writeFileSync(tmp, `${line}\n`, { mode: 0o600 });
	renameSync(tmp, join(attemptDir, 'cloud-poll.jsonl'));
	return true;
}

function runTeleportPoll(
	executable: string,
	args: string[],
	{ cwd, env, signal }: { cwd: string; env: Record<string, string>; signal: AbortSignal }
): Promise<{ resultLine?: string; init?: TeleportInit }> {
	return new Promise((resolve) => {
		const child = spawn(executable, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
		let buffer = '';
		const found: { resultLine?: string; init?: TeleportInit } = {};
		let stopped = false;
		const stopChild = () => {
			if (stopped) return;
			stopped = true;
			try {
				child.kill('SIGTERM');
			} catch {
				// Process already exited.
			}
		};
		const killTimer = setTimeout(stopChild, 15_000);
		signal.addEventListener('abort', stopChild, { once: true });
		child.stdout.on('data', (chunk: Buffer) => {
			buffer = consumePollLines(buffer + chunk.toString('utf8'), found, stopChild);
		});
		const finish = () => {
			clearTimeout(killTimer);
			signal.removeEventListener('abort', stopChild);
			resolve(found);
		};
		child.on('close', finish);
		child.on('error', finish);
	});
}

function consumePollLines(
	text: string,
	found: { resultLine?: string; init?: TeleportInit },
	stopChild: () => void
): string {
	const parts = text.split('\n');
	const remainder = parts.pop() ?? '';
	for (const raw of parts) {
		const parsed = parseJsonObject(raw);
		if (!parsed) continue;
		if (parsed.type === 'result') {
			found.resultLine = raw.trim();
			stopChild();
		} else if (
			parsed.type === 'system' &&
			parsed.subtype === 'init' &&
			typeof parsed.session_id === 'string'
		) {
			found.init = {
				sessionId: parsed.session_id,
				cwd: typeof parsed.cwd === 'string' ? parsed.cwd : undefined
			};
			stopChild();
		}
	}
	return remainder;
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
