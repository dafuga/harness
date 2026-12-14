// @harness-uid u_e5xpgghmq4
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
export const geminiQuotaProbePrefix = 'harness-gemini-quota-';
const probeSocketPattern = /(?:^|\s)-S\s+(\S*harness-gemini-quota-[^/\s]+\/tmux)(?:\s|$)/;
const staleProbeSeconds = 60;

function parseElapsedSeconds(etime: string): number {
	const [daysPart, rest] = etime.includes('-') ? etime.split('-') : ['0', etime];
	const parts = rest.split(':').map(Number);
	if (parts.some((n) => !Number.isFinite(n))) return 0;
	const [h, m, s] = parts.length === 3 ? parts : [0, parts[0] ?? 0, parts[1] ?? 0];
	return Number(daysPart) * 86_400 + h * 3_600 + m * 60 + s;
}

async function listProcesses(env: NodeJS.ProcessEnv) {
	try {
		const { stdout } = await exec('ps', ['-eo', 'pid=,ppid=,etime=,args='], {
			env,
			timeout: 2_000
		});
		return stdout.split('\n').flatMap((line) => {
			const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
			if (!match) return [];
			return [
				{
					pid: Number(match[1]),
					ppid: Number(match[2]),
					elapsed: parseElapsedSeconds(match[3]),
					args: match[4]
				}
			];
		});
	} catch {
		return [];
	}
}

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

function signalGroup(servers: number[], children: number[], signal: NodeJS.Signals) {
	const send = (pid: number) => {
		try {
			process.kill(pid, signal);
		} catch {
			// already exited or inaccessible
		}
	};
	for (const pid of children) {
		send(-pid);
		send(pid);
	}
	for (const pid of servers) send(pid);
}

async function terminatePids(serverPids: number[], childPids: number[]) {
	const valid = (list: number[]) => [...new Set(list)].filter((p) => p > 1 && p !== process.pid);
	const servers = valid(serverPids);
	const children = valid(childPids);
	const all = [...new Set([...children, ...servers])];
	if (!all.length) return;
	signalGroup(servers, children, 'SIGTERM');
	for (let i = 0; i < 8 && all.some(isAlive); i++) await setTimeout(50);
	if (!all.some(isAlive)) return;
	signalGroup(servers, children, 'SIGKILL');
	for (let i = 0; i < 4 && all.some(isAlive); i++) await setTimeout(50);
}

async function reapStaleDirectories(rootDir: string) {
	const entries = await readdir(rootDir).catch(() => [] as string[]);
	const cutoff = Date.now() - staleProbeSeconds * 1_000;
	for (const entry of entries) {
		if (!entry.startsWith(geminiQuotaProbePrefix)) continue;
		const full = join(rootDir, entry);
		const info = await stat(full).catch(() => null);
		if (info && info.mtimeMs < cutoff)
			await rm(full, { recursive: true, force: true }).catch(() => {});
	}
}

/** Kills orphaned or stuck Gemini quota probe tmux servers and removes stale temp directories. */
export async function reapStaleGeminiQuotaProbes(
	rootDir: string,
	tmux: string,
	env: NodeJS.ProcessEnv
) {
	const rows = await listProcesses(env);
	for (const row of rows) {
		const socketPath = probeSocketPattern.exec(row.args)?.[1];
		if (!socketPath || (existsSync(socketPath) && row.elapsed < staleProbeSeconds)) continue;
		if (existsSync(socketPath)) {
			await exec(tmux, ['-f', '/dev/null', '-S', socketPath, 'kill-server'], {
				env,
				timeout: 2_000
			}).catch(() => {});
		}
		const children = rows.filter((p) => p.ppid === row.pid).map((p) => p.pid);
		await terminatePids([row.pid], children);
	}
	await reapStaleDirectories(rootDir);
}

/** Ensures the probe's detached tmux server and child process are terminated before removing the socket dir. */
export async function cleanupGeminiQuotaProbe(
	run: (args: string[]) => Promise<string>,
	socket: string,
	tracked: { serverPid: number; panePid: number },
	env: NodeJS.ProcessEnv
) {
	await run(['kill-server']).catch(() => {});
	const rows = await listProcesses(env);
	const serverPids = rows.filter((r) => r.args.includes(socket)).map((r) => r.pid);
	if (tracked.serverPid) serverPids.push(tracked.serverPid);
	const serverSet = new Set(serverPids);
	const childPids = rows.filter((r) => serverSet.has(r.ppid)).map((r) => r.pid);
	if (tracked.panePid) childPids.push(tracked.panePid);
	await terminatePids(serverPids, childPids);
}
