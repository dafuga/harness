// @harness-uid u_g5hbodhwzs
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ExpectedCliError } from '../src/core/errors';
import { openHiddenTarget } from './needs-you-canary/cdpConnection';
import type { HomeCheck, MonitorState, Notify } from './hub-home-monitor.types';

const browser = 'http://127.0.0.1:9333';
const hub = 'https://dafuga-harness.pages.dev';
const settleMs = 25_000;
const pollMs = 500;
const repeatMs = 120_000;
const unverifiedAlertReads = 3;
const trackerTimeoutMs = 12_000;
const signedOutBackoffStepsMs = [
	10 * 60_000,
	30 * 60_000,
	60 * 60_000,
	120 * 60_000,
	360 * 60_000
] as const;
const statePath = join(homedir(), '.local/state/harness/hub-home-monitor.json');

const readPage = `(async () => {
	if (location.origin !== ${JSON.stringify(hub)}) return 'unverified';
	const home = document.querySelector('[data-harness-component="hub-home"]');
	if (!home) {
		try {
			const reply = await fetch('/api/auth/status', { cache: 'no-store' });
			if (reply.ok) {
				const status = await reply.json();
				if (!status?.actor) return 'signed-out';
			}
		} catch {}
		return 'unverified';
	}
	const alerts = document.querySelector('[aria-label="System alerts"]')?.textContent ?? '';
	const freshness = document.querySelector('[aria-label="Home data freshness"]');
	// The dock is mounted once a snapshot is present. The freshness label becomes empty on a current read.
	const hasSnapshot = document.querySelector('.hd-launch') !== null;
	if (alerts.includes('No linked computer answered')) return 'stale';
	return hasSnapshot && freshness && !freshness.textContent?.trim() ? 'current' : 'unverified';
})()`;

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function signedOutBackoffMs(step: number): number {
	const index = Math.min(Math.max(step - 1, 0), signedOutBackoffStepsMs.length - 1);
	return signedOutBackoffStepsMs[index]!;
}

/** Return true when a signed-out monitor is still inside its backoff window. */
export function shouldSkipCheck(previous: MonitorState | undefined, now: number): boolean {
	return (
		previous?.condition === 'signed-out' &&
		typeof previous.nextCheckAt === 'number' &&
		now < previous.nextCheckAt
	);
}

async function sampleHome(
	send: (method: string, params?: object) => Promise<Record<string, unknown>>
): Promise<HomeCheck> {
	try {
		const response = await send('Runtime.evaluate', {
			expression: readPage,
			awaitPromise: true,
			returnByValue: true
		});
		const value = (response.result as { value?: string } | undefined)?.value;
		if (value === 'stale' || value === 'current' || value === 'signed-out') return value;
		return 'unverified';
	} catch {
		return 'unverified';
	}
}

async function pollHome(
	send: (method: string, params?: object) => Promise<Record<string, unknown>>
): Promise<HomeCheck> {
	const deadline = Date.now() + settleMs;
	while (true) {
		const condition = await sampleHome(send);
		if (condition !== 'unverified') return condition;
		const remaining = deadline - Date.now();
		if (remaining <= 0) return 'unverified';
		await wait(Math.min(pollMs, remaining));
	}
}

/** Observe the signed-in production renderer in a hidden CDP target and return only the condition. */
export async function readHubHome(): Promise<HomeCheck> {
	const target = await openHiddenTarget(browser).catch(() => undefined);
	if (!target) return 'unverified';
	try {
		await target.send('Page.navigate', { url: hub });
		return await pollHome(target.send);
	} finally {
		await target.close();
	}
}

/** Confirm stale Home by elapsed time, signed-out with backoff, and unverified by consecutive reads. */
export async function observeHome(
	previous: MonitorState | undefined,
	condition: HomeCheck,
	now: number,
	notify: Notify
): Promise<MonitorState> {
	const continuing = previous?.condition === condition && previous.since <= now;
	// Older state has no verified count. Retain delivered alerts, or start a fresh count.
	const episode: MonitorState =
		continuing && (condition !== 'unverified' || previous.alerted || previous.unverifiedReads)
			? previous
			: { condition, since: now, alerted: false };
	if (condition === 'signed-out') {
		if (episode.alerted) {
			const backoffStep = (episode.backoffStep ?? 1) + 1;
			return { ...episode, backoffStep, nextCheckAt: now + signedOutBackoffMs(backoffStep) };
		}
		await notify('signed-out', episode.since);
		return { ...episode, alerted: true, backoffStep: 1, nextCheckAt: now + signedOutBackoffMs(1) };
	}
	if (condition === 'current' || episode.alerted) return episode;
	if (condition === 'unverified') {
		const unverifiedReads = (episode.unverifiedReads ?? 0) + 1;
		if (unverifiedReads < unverifiedAlertReads) return { ...episode, unverifiedReads };
	} else if (now - episode.since < repeatMs) {
		return episode;
	}
	await notify(condition, episode.since);
	return { ...episode, alerted: true };
}

function alertDetail(condition: Exclude<HomeCheck, 'current'>): string {
	if (condition === 'stale') {
		return 'Production Harness Hub Home says no linked computer answered on two consecutive checks.';
	}
	if (condition === 'signed-out') {
		return `Production Harness Hub Home monitor is signed out in automation Chrome (127.0.0.1:9333). Fix: sign in to ${hub} in automation Chrome; backing off checks until signed back in.`;
	}
	return 'The signed-in production Harness Hub Home check could not verify a current reading on three consecutive checks.';
}

async function notify(item: string, condition: Exclude<HomeCheck, 'current'>, since: number) {
	// Tracker deduplicates identical messages. Keep retries stable and distinguish a recurrence.
	const message = `${alertDetail(condition)} First observed at ${new Date(since).toISOString()}.`;
	const process = Bun.spawn([join(homedir(), '.local/bin/tracker'), 'alert', item, message], {
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timer = setTimeout(() => process.kill(), trackerTimeoutMs);
	try {
		if ((await process.exited) !== 0)
			throw new ExpectedCliError('Chief of Staff alert was not recorded');
	} finally {
		clearTimeout(timer);
	}
}

async function readState(): Promise<MonitorState | undefined> {
	try {
		return JSON.parse(await readFile(statePath, 'utf8')) as MonitorState;
	} catch {
		return undefined;
	}
}

async function monitor(item: string) {
	const previous = await readState();
	const now = Date.now();
	if (shouldSkipCheck(previous, now)) {
		console.log(
			`Hub Home monitor: signed-out (backed off until ${new Date(previous!.nextCheckAt!).toISOString()})`
		);
		return;
	}
	const condition = await readHubHome().catch(() => 'unverified' as const);
	const state = await observeHome(previous, condition, now, (reason, since) =>
		notify(item, reason, since)
	);
	await mkdir(dirname(statePath), { recursive: true, mode: 0o700 });
	const temporary = statePath + '.tmp';
	await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
	await rename(temporary, statePath);
	console.log(`Hub Home monitor: ${condition}${state.alerted ? ' (alert recorded)' : ''}`);
}

if (import.meta.main) {
	const item = process.argv[2];
	if (!item || !/^[a-z0-9]{6,12}$/.test(item)) {
		console.error('Usage: bun scripts/hub-home-monitor.ts <Tracker item ID>');
		process.exitCode = 2;
	} else {
		try {
			await monitor(item);
		} catch {
			console.error('Hub Home monitor could not record its check.');
			process.exitCode = 1;
		}
	}
}
