import type * as nodeChildProcess from 'node:child_process';
import type * as nodeFs from 'node:fs';
import { existsSync as nodeExistsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import type * as nodeOs from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	createFakeAgyHome,
	geminiQuotaScreen as screen,
	listQuotaTmuxPids,
	spawnOrphanTmux
} from './geminiQuotaSource.fixture';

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

const realTmuxBin = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux', '/usr/bin/tmux'].find(
	nodeExistsSync
);
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const now = Date.parse('2026-11-29T21:00:00Z');

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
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
		const [orphanServerPid, orphanChildPid] = await spawnOrphanTmux(realTmuxBin!);
		trackedPids.push(orphanServerPid, orphanChildPid);
		expect(isAlive(orphanServerPid)).toBe(true);
		await createGeminiQuotaSource()(now);
		trackedPids.push(Number((await readFile(pidFile, 'utf8')).trim()));
		expect(isAlive(orphanServerPid)).toBe(false);
		expect(isAlive(orphanChildPid)).toBe(false);
		expect(await listQuotaTmuxPids()).toEqual([]);
	});
});
