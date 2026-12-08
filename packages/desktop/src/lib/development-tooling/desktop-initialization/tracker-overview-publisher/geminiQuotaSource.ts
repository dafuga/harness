// @harness-uid u_t35qoqk7uk
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import type {
	HomeLimit,
	HomeSubscription
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { QuotaSource } from './codexQuotaSource.types';
import {
	cleanupGeminiQuotaProbe,
	geminiQuotaProbePrefix,
	reapStaleGeminiQuotaProbes
} from './geminiQuotaCleanup';

const exec = promisify(execFile);
const quotaTitle = 'Models & Quota';
const usageGroup = /^\s*CLAUDE AND GPT MODELS\s*$/m;
const timeUnit = { d: 86_400, h: 3_600, m: 60, s: 1 } as const;
const appEnv = () => ({
	HOME: homedir(),
	PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
	LANG: 'en_US.UTF-8'
});

function resetTime(line: string, now: number): string | null {
	if (!line.trim().startsWith('Refreshes in ')) return null;
	const units = line.matchAll(/\b(\d{1,3})([dhms])\b/g);
	let seconds = 0;
	for (const [, count, unit] of units)
		seconds += Number(count) * timeUnit[unit as keyof typeof timeUnit];
	return seconds ? new Date(now + seconds * 1_000).toISOString() : null;
}

function groupLimits(screen: string, now: number, other: boolean): HomeLimit[] {
	const reading =
		/^[ \t]*(Weekly|Five Hour) Limit Remaining[ \t]*\n[^\n]*? (\d{1,3}(?:\.\d+)?)%[ \t]*\n([^\n]*)/gm;
	return [...screen.matchAll(reading)].flatMap(([, period, percent, reset]) => {
		const left = Number(percent);
		if (left > 100) return [];
		const weekly = period === 'Weekly';
		return [
			{
				id: `${weekly ? 'weekly' : 'session'}${other ? '-claude-gpt' : ''}`,
				label: `${weekly ? 'Weekly' : '5-hour'}${other ? ' · Claude and GPT' : ' · Gemini'}`,
				left,
				resetsAt: resetTime(reset, now)
			}
		];
	});
}

/** Both windows of every group on screen, or null while the panel is still partly drawn. */
function quotaLimits(screen: string, now: number): HomeLimit[] | null {
	if (!screen.includes(quotaTitle)) return null;
	const [, groups] = screen.split(/^\s*GEMINI MODELS\s*$/m);
	if (!groups) return null;
	const [gemini, others = ''] = groups.split(usageGroup);
	const main = groupLimits(gemini, now, false);
	const extra = groupLimits(others, now, true);
	const complete = main.length === 2 && (!others || extra.length === 2);
	return complete ? [...main, ...extra] : null;
}

function geminiSubscription(screen: string, now: number): HomeSubscription | null {
	const limits = quotaLimits(screen, now);
	if (!limits) return null;
	return {
		id: 'gemini',
		provider: 'gemini',
		plan: /\((Google AI (?:Ultra|Pro|Plus))\)/.exec(screen)?.[1] ?? null,
		account: null,
		readAt: new Date(now).toISOString(),
		limits,
		credits: null,
		history: [],
		agents: []
	};
}

async function waitForScreen(
	run: (args: string[]) => Promise<string>,
	ready: (screen: string) => boolean
) {
	for (let attempt = 0; attempt < 20; attempt++) {
		const screen = await run(['capture-pane', '-p', '-t', 'quota']);
		if (ready(screen)) return screen;
		await setTimeout(250);
	}
	return '';
}

async function startQuotaSession(
	run: (args: string[]) => Promise<string>,
	directory: string,
	agy: string
) {
	const settings = JSON.stringify({
		useG1Credits: false,
		modelProvider: '',
		trustedWorkspaces: [directory]
	});
	const started = await run([
		'new-session',
		'-d',
		'-P',
		'-F',
		'#{pid} #{pane_pid}',
		'-x',
		'120',
		'-y',
		'44',
		'-s',
		'quota',
		'-c',
		directory,
		agy,
		'--settings',
		settings
	]);
	const [serverPid, panePid] = started.trim().split(/\s+/).map(Number);
	return {
		serverPid: Number.isInteger(serverPid) ? serverPid : 0,
		panePid: Number.isInteger(panePid) ? panePid : 0
	};
}

/** Reads the provider's own quota panel without sending a model prompt or reading Keychain values. */
async function readGeminiQuotaScreen(): Promise<string> {
	if (process.platform !== 'darwin') return '';
	const agy = join(homedir(), '.local', 'bin', 'agy');
	const tmux = ['/opt/homebrew/bin/tmux', '/usr/local/bin/tmux'].find(existsSync);
	if (!tmux || !existsSync(agy)) return '';
	const env = appEnv();
	const rootDir = await realpath(tmpdir());
	await reapStaleGeminiQuotaProbes(rootDir, tmux, env).catch(() => {});
	const directory = await mkdtemp(join(rootDir, geminiQuotaProbePrefix));
	const socket = join(directory, 'tmux');
	const tracked = { serverPid: 0, panePid: 0 };
	const run = (args: string[]) =>
		exec(tmux, ['-f', '/dev/null', '-S', socket, ...args], { env, timeout: 5_000 }).then(
			({ stdout }) => stdout
		);
	try {
		await exec(agy, ['models'], { cwd: directory, env, timeout: 8_000 });
		Object.assign(tracked, await startQuotaSession(run, directory, agy));
		const ready = await waitForScreen(
			run,
			(screen) => screen.includes('? for shortcuts') && /[^\s@]+@[^\s@]+\.[^\s@]+/.test(screen)
		);
		if (!ready) return '';
		await run(['send-keys', '-t', 'quota', '-l', '/usage']);
		await run(['send-keys', '-t', 'quota', 'Enter']);
		const panel = await waitForScreen(
			run,
			(screen) => geminiSubscription(screen, Date.now()) !== null
		);
		return panel ? `${ready}\n${panel}` : '';
	} finally {
		await cleanupGeminiQuotaProbe(run, socket, tracked, env);
		await rm(directory, { recursive: true, force: true }).catch(() => {});
	}
}

export function createGeminiQuotaSource(
	read: () => Promise<string> = readGeminiQuotaScreen
): QuotaSource {
	return async (now) => geminiSubscription(await read(), now);
}
