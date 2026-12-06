// @harness-uid u_g5hbodhwzs
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ExpectedCliError } from '../src/core/errors';
import { cdpConnection } from './needs-you-canary/cdpConnection';
import type { HomeCheck, MonitorState, Notify } from './hub-home-monitor.types';

const browser = 'http://127.0.0.1:9333';
const hub = 'https://dafuga-harness.pages.dev';
const settleMs = 25_000;
const pollMs = 500;
const repeatMs = 120_000;
const unverifiedAlertReads = 3;
const trackerTimeoutMs = 12_000;
const statePath = join(homedir(), '.local/state/harness/hub-home-monitor.json');

const readPage = `(() => {
	if (location.origin !== ${JSON.stringify(hub)}) return 'unverified';
	const home = document.querySelector('[data-harness-component="hub-home"]');
	if (!home) return 'unverified';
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

async function sampleHome(
	send: (method: string, params?: object) => Promise<Record<string, unknown>>
): Promise<HomeCheck> {
	try {
		const response = await send('Runtime.evaluate', {
			expression: readPage,
			returnByValue: true
		});
		const value = (response.result as { value?: string } | undefined)?.value;
		return value === 'stale' || value === 'current' ? value : 'unverified';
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
		if (condition === 'current' || condition === 'stale') return condition;
		const remaining = deadline - Date.now();
		if (remaining <= 0) return 'unverified';
		await wait(Math.min(pollMs, remaining));
	}
}

/** Observe the signed-in production renderer using an owned tab and return only the condition. */
export async function readHubHome(): Promise<HomeCheck> {
	const reply = await fetch(`${browser}/json/new?about:blank`, {
		method: 'PUT',
		signal: AbortSignal.timeout(5000)
	});
	if (!reply.ok) return 'unverified';
	const tab = (await reply.json()) as { id: string; webSocketDebuggerUrl: string };
	try {
		const connection = await cdpConnection(tab.webSocketDebuggerUrl);
		try {
			await connection.send('Page.navigate', { url: hub });
			return await pollHome(connection.send);
		} finally {
			connection.close();
		}
	} finally {
		await fetch(`${browser}/json/close/${tab.id}`, { signal: AbortSignal.timeout(5000) }).catch(
			() => {}
		);
	}
}

/** Confirm stale Home by elapsed time and unverified Home by consecutive readings. */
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

async function notify(item: string, condition: Exclude<HomeCheck, 'current'>, since: number) {
	const detail =
		condition === 'stale'
			? 'Production Harness Hub Home says no linked computer answered on two consecutive checks.'
			: 'The signed-in production Harness Hub Home check could not verify a current reading on three consecutive checks.';
	// Tracker deduplicates identical messages. Keep retries stable and distinguish a recurrence.
	const message = `${detail} First observed at ${new Date(since).toISOString()}.`;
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
	const condition = await readHubHome().catch(() => 'unverified' as const);
	const previous = await readState();
	const state = await observeHome(previous, condition, Date.now(), (reason, since) =>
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
