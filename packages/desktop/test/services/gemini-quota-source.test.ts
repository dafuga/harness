import type * as nodeChildProcess from 'node:child_process';
import { execFile as nodeExecFile } from 'node:child_process';
import type * as nodeFs from 'node:fs';
import { existsSync as nodeExistsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import type * as nodeOs from 'node:os';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';

const probeMock = vi.hoisted(() => ({
	home: null as string | null,
	failKillSession: false,
	realTmux: null as string | null
}));

vi.mock('node:os', async (importOriginal) => {
	const actual = await importOriginal<typeof nodeOs>();
	return { ...actual, homedir: () => probeMock.home ?? actual.homedir() };
});

vi.mock('node:fs', async (importOriginal) => {
	const actual = await importOriginal<typeof nodeFs>();
	return {
		...actual,
		existsSync: (path: Parameters<typeof actual.existsSync>[0]) =>
			probeMock.home && path === '/opt/homebrew/bin/tmux' && probeMock.realTmux
				? true
				: actual.existsSync(path)
	};
});

vi.mock('node:child_process', async (importOriginal) => {
	const actual = await importOriginal<typeof nodeChildProcess>();
	const { promisify: nodePromisify } = await import('node:util');
	const customExec = (
		actual.execFile as unknown as Record<symbol, (...args: unknown[]) => Promise<unknown>>
	)[nodePromisify.custom];
	const resolveFile = (file: string) =>
		probeMock.home && file === '/opt/homebrew/bin/tmux' && probeMock.realTmux
			? probeMock.realTmux
			: file;
	const isBlocked = (args?: readonly string[]) =>
		probeMock.failKillSession && Array.isArray(args) && args.includes('kill-session');
	const wrapped = ((file: string, args?: readonly string[], ...rest: unknown[]) => {
		const cb = rest[rest.length - 1];
		if (isBlocked(args))
			return typeof cb === 'function' ? cb(new Error('kill-session')) : undefined;
		return (actual.execFile as (...a: unknown[]) => unknown)(resolveFile(file), args, ...rest);
	}) as typeof actual.execFile;
	(wrapped as unknown as Record<symbol, unknown>)[nodePromisify.custom] = (
		file: string,
		args?: readonly string[],
		...rest: unknown[]
	) =>
		isBlocked(args)
			? Promise.reject(new Error('kill-session timed out'))
			: customExec(resolveFile(file), args, ...rest);
	return { ...actual, execFile: wrapped };
});

import { createGeminiQuotaSource } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/geminiQuotaSource';

const execAsync = promisify(nodeExecFile);
const realTmuxBin = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(
	nodeExistsSync
);
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const now = Date.parse('2026-11-29T21:00:00Z');
const screen = `Antigravity CLI 1.5.20
user@example.invalid (Google AI Ultra)
└ Models & Quota
Account: user@example.invalid
GEMINI MODELS
Models within this group: Gemini 4 Neon, Gemini 4 Carbon
  Weekly Limit Remaining
    [██████████████] 99.99%
    Refreshes in 6d 23h 58m
  Five Hour Limit Remaining
    [██████████████] 99.98%
    Refreshes in 4h 58m
CLAUDE AND GPT MODELS
Models within this group: Claude Opus 5.5, Claude Sonnet 5.5
Weekly Limit Remaining
[██████████████] 100.00%
Quota available
Five Hour Limit Remaining
[██████████████] 100.00%
Quota available`;

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function listQuotaTmuxPids(): Promise<number[]> {
	const { stdout } = await execAsync('ps', ['-eo', 'pid=,args=']);
	return stdout
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /tmux\b.*harness-gemini-quota-/.test(line))
		.map((line) => Number(line.split(/\s+/, 1)[0]))
		.filter((pid) => Number.isInteger(pid) && pid > 0);
}

async function createFakeAgyHome() {
	const home = await mkdtemp(join(await realpath(tmpdir()), 'gemini-quota-test-home-'));
	const pidFile = join(home, 'agy.pid');
	await mkdir(join(home, '.local', 'bin'), { recursive: true });
	const agyPath = join(home, '.local', 'bin', 'agy');
	const script = `#!/bin/sh
[ "$1" = "models" ] && exit 0
trap '' HUP
echo $$ > ${JSON.stringify(pidFile)}
printf 'Antigravity CLI 1.5.20\\nuser@example.invalid (Google AI Ultra)\\n? for shortcuts\\n'
while IFS= read -r line; do
  case "$line" in *"/usage"*) cat <<'EOF'
${screen}
EOF
  ;; esac
done
while true; do sleep 1; done
`;
	await writeFile(agyPath, script, 'utf8');
	await chmod(agyPath, 0o755);
	return { home, pidFile };
}

async function spawnOrphanTmux() {
	const dir = await mkdtemp(join(await realpath(tmpdir()), 'harness-gemini-quota-'));
	const args = ['-f', '/dev/null', '-S', join(dir, 'tmux'), 'new-session', '-d', '-P', '-F'];
	const cmd = ['#{pid} #{pane_pid}', '-s', 'quota', 'sh', '-c', "trap '' HUP; sleep 60"];
	const { stdout } = await execAsync(realTmuxBin!, [...args, ...cmd]);
	await rm(dir, { recursive: true, force: true });
	return stdout.trim().split(/\s+/).map(Number) as [number, number];
}

const tempDirs: string[] = [];
const trackedPids: number[] = [];

async function setupProbeEnv() {
	const { home, pidFile } = await createFakeAgyHome();
	tempDirs.push(home);
	probeMock.home = home;
	probeMock.realTmux = realTmuxBin ?? null;
	Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
	return pidFile;
}

async function teardownProbeEnv() {
	probeMock.home = null;
	probeMock.failKillSession = false;
	probeMock.realTmux = null;
	if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform);
	const lingering = await listQuotaTmuxPids().catch(() => []);
	for (const pid of new Set([...trackedPids.splice(0), ...lingering])) {
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			// already exited
		}
	}
	while (tempDirs.length) await rm(tempDirs.pop()!, { recursive: true, force: true });
}

describe('Gemini quota source', () => {
	it('projects both reported model groups without exporting the account identity', async () => {
		const read = createGeminiQuotaSource(async () => screen);
		await expect(read(now)).resolves.toMatchObject({
			id: 'gemini',
			provider: 'gemini',
			account: null,
			plan: 'Google AI Ultra',
			readAt: '2026-11-29T21:00:00.000Z',
			limits: [
				{ id: 'weekly', left: 99.99, resetsAt: '2026-12-06T20:58:00.000Z' },
				{ id: 'session', left: 99.98, resetsAt: '2026-11-30T01:58:00.000Z' },
				{ id: 'weekly-claude-gpt', left: 100, resetsAt: null },
				{ id: 'session-claude-gpt', left: 100, resetsAt: null }
			]
		});
	});

	it('reports no reading when the quota panel is unavailable or malformed', async () => {
		await expect(
			createGeminiQuotaSource(async () => 'select an authentication method')(now)
		).resolves.toBeNull();
		await expect(
			createGeminiQuotaSource(async () => screen.replaceAll('%', ' credits'))(now)
		).resolves.toBeNull();
	});
});

describe.runIf(Boolean(realTmuxBin))('Gemini quota probe tmux lifecycle', () => {
	afterEach(teardownProbeEnv);

	it('kills its tmux server and SIGHUP-ignoring agy child when the probe finishes', async () => {
		const pidFile = await setupProbeEnv();
		expect(await createGeminiQuotaSource()(now)).toMatchObject({ id: 'gemini' });
		const agyPid = Number((await readFile(pidFile, 'utf8')).trim());
		trackedPids.push(agyPid);
		expect(await listQuotaTmuxPids()).toEqual([]);
		expect(isAlive(agyPid)).toBe(false);
	});

	it('kills its tmux server and agy child even when kill-session fails', async () => {
		const pidFile = await setupProbeEnv();
		probeMock.failKillSession = true;
		expect(await createGeminiQuotaSource()(now)).toMatchObject({ id: 'gemini' });
		const agyPid = Number((await readFile(pidFile, 'utf8')).trim());
		trackedPids.push(agyPid);
		expect(await listQuotaTmuxPids()).toEqual([]);
		expect(isAlive(agyPid)).toBe(false);
	});

	it('reaps orphaned harness-gemini-quota tmux servers and children with deleted sockets', async () => {
		const pidFile = await setupProbeEnv();
		const [orphanServerPid, orphanChildPid] = await spawnOrphanTmux();
		trackedPids.push(orphanServerPid, orphanChildPid);
		expect(isAlive(orphanServerPid)).toBe(true);
		await createGeminiQuotaSource()(now);
		trackedPids.push(Number((await readFile(pidFile, 'utf8')).trim()));
		expect(isAlive(orphanServerPid)).toBe(false);
		expect(isAlive(orphanChildPid)).toBe(false);
		expect(await listQuotaTmuxPids()).toEqual([]);
	});
});
