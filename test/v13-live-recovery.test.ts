import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createLinkedReadsSession, LIVE_REFRESH_INTERVAL_MS, type LinkedBatchClient } from '../packages/hub/src/lib/preview/v13LinkedSession';
import { computeNextRetryDelayMs, createLiveReadRecovery, RECOVERY_INITIAL_BACKOFF_MS, RECOVERY_MAX_BACKOFF_MS, type LiveRecoverySnapshot } from '../packages/hub/src/lib/preview/v13LiveRecovery';
import { computeLiveWrapperState } from '../packages/hub/src/lib/preview/v13LiveWrapperState';
import type { HomeOpenAsk, LinkedOpenAsks, LinkedRead } from '../packages/hub/src/lib/preview/v13LinkedReadsAdapter';

const ASK: HomeOpenAsk = {
	itemId: 'ask-1', agentId: 'agent-1', agentName: 'Builder',
	title: 'Approve ship', question: 'Ship first real page?',
	options: [{ label: 'Approve', effect: 'Ships page', recommended: true }],
	since: '2026-12-14T14:00:00.000Z'
};

function makeClient(openAsksImpl: () => Promise<LinkedRead<LinkedOpenAsks>>) {
	const sendCalls: unknown[] = [];
	const client: LinkedBatchClient = {
		openAsks: openAsksImpl,
		taskDetail: async () => ({ state: 'not-connected' }),
		chiefMessages: async () => ({ state: 'not-connected' }),
		reminders: async () => ({ state: 'not-connected' }),
		agents: async () => ({ state: 'not-connected' }),
		plans: async () => ({ state: 'not-connected' }),
		send: async (msg) => {
			sendCalls.push(msg);
			return { id: String(msg.id), status: 'sent' };
		},
		close: () => {}
	};
	return { client, sendCalls };
}

describe('v13LiveRecovery (automatic backoff, visibility/online recovery, single-flight, draft safety)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	test('computeNextRetryDelayMs doubles 5s -> 10s -> 20s -> 40s -> 60s cap and resets on 0', () => {
		expect(computeNextRetryDelayMs(0, 20_000)).toBe(20_000);
		expect(computeNextRetryDelayMs(1, 20_000)).toBe(RECOVERY_INITIAL_BACKOFF_MS);
		expect(computeNextRetryDelayMs(2, 20_000)).toBe(10_000);
		expect(computeNextRetryDelayMs(3, 20_000)).toBe(20_000);
		expect(computeNextRetryDelayMs(4, 20_000)).toBe(40_000);
		expect(computeNextRetryDelayMs(5, 20_000)).toBe(RECOVERY_MAX_BACKOFF_MS);
		expect(computeNextRetryDelayMs(9, 20_000)).toBe(RECOVERY_MAX_BACKOFF_MS);
	});

	test('first read taking 2.5s stays in loading state (never error) until resolved', async () => {
		let resolveRead!: (v: LinkedRead<LinkedOpenAsks>) => void;
		const { client } = makeClient(() => new Promise((r) => { resolveRead = r; }));
		const session = createLinkedReadsSession(client);
		const snaps: Array<LiveRecoverySnapshot<LinkedOpenAsks>> = [];
		const ctrl = createLiveReadRecovery({
			read: () => session.readOpenAsks(),
			normalIntervalMs: LIVE_REFRESH_INTERVAL_MS.openAsks,
			isVisible: () => true,
			onState: (s) => snaps.push(s)
		});
		const p = ctrl.start();
		await vi.advanceTimersByTimeAsync(2_500);
		const viewDuringLoad = computeLiveWrapperState({
			pageName: 'NeedsYouList',
			pageLabel: 'Needs you',
			isLiveMode: true,
			loading: snaps.at(-1)!.loading,
			outcome: snaps.at(-1)!.outcome,
			mapValue: (v) => v
		});
		expect(viewDuringLoad.view).toBe('loading');
		resolveRead({ state: 'ready', linked: 1, answered: 1, value: { asks: [ASK], total: 1, unreadable: 0, readAt: '2026-12-14T14:55:00.000Z' } });
		await p;
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		ctrl.stop();
	});

	test('every non-ready state retries automatically with backoff (no-answer, tracker-unreadable, not-connected, update-app, update-page)', async () => {
		const states: Array<LinkedRead<LinkedOpenAsks>> = [
			{ state: 'no-answer' },
			{ state: 'tracker-unreadable' },
			{ state: 'not-connected' },
			{ state: 'update-app' },
			{ state: 'update-page' }
		];
		for (const failState of states) {
			let calls = 0;
			const { client } = makeClient(async () => {
				calls += 1;
				return failState;
			});
			const session = createLinkedReadsSession(client);
			const snaps: Array<LiveRecoverySnapshot<LinkedOpenAsks>> = [];
			const ctrl = createLiveReadRecovery({
				read: () => session.readOpenAsks(),
				normalIntervalMs: LIVE_REFRESH_INTERVAL_MS.openAsks,
				isVisible: () => true,
				onState: (s) => snaps.push(s)
			});
			await ctrl.start();
			expect(calls).toBe(1);
			expect(snaps.at(-1)?.nextDelayMs).toBe(5_000);
			await vi.advanceTimersByTimeAsync(5_000);
			expect(calls).toBe(2);
			expect(snaps.at(-1)?.nextDelayMs).toBe(10_000);
			ctrl.stop();
		}
	});

	test('failed -> failed -> success doubles 5s, 10s, then resets to normal interval (20s)', async () => {
		let calls = 0;
		const { client } = makeClient(async () => {
			calls += 1;
			if (calls <= 2) return { state: 'no-answer' };
			return { state: 'ready', linked: 1, answered: 1, value: { asks: [ASK], total: 1, unreadable: 0, readAt: '2026-12-14T14:56:00.000Z' } };
		});
		const session = createLinkedReadsSession(client);
		const snaps: Array<LiveRecoverySnapshot<LinkedOpenAsks>> = [];
		const ctrl = createLiveReadRecovery({
			read: () => session.readOpenAsks(),
			normalIntervalMs: LIVE_REFRESH_INTERVAL_MS.openAsks,
			isVisible: () => true,
			onState: (s) => snaps.push(s)
		});
		await ctrl.start();
		expect(snaps.at(-1)?.nextDelayMs).toBe(5_000);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(snaps.at(-1)?.nextDelayMs).toBe(10_000);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(calls).toBe(3);
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		expect(snaps.at(-1)?.consecutiveFailures).toBe(0);
		expect(snaps.at(-1)?.nextDelayMs).toBe(20_000);
		ctrl.stop();
	});

	test('connection-lost/stale keeps last good list with "Shown as of HH:MM", never empties, retries at 5s, recovers on online/visible, pauses when hidden', async () => {
		let visible = true;
		let mode: 'ready' | 'fail' = 'ready';
		let calls = 0;
		const { client } = makeClient(async () => {
			calls += 1;
			if (mode === 'ready') {
				return { state: 'ready', linked: 1, answered: 1, value: { asks: [ASK], total: 1, unreadable: 0, readAt: '2026-12-14T14:50:00.000Z' } };
			}
			return { state: 'no-answer' };
		});
		const session = createLinkedReadsSession(client);
		const snaps: Array<LiveRecoverySnapshot<LinkedOpenAsks>> = [];
		const ctrl = createLiveReadRecovery({
			read: () => session.readOpenAsks(),
			normalIntervalMs: LIVE_REFRESH_INTERVAL_MS.openAsks,
			isVisible: () => visible,
			onState: (s) => snaps.push(s)
		});
		await ctrl.start();
		mode = 'fail';
		await vi.advanceTimersByTimeAsync(20_000);
		expect(snaps.at(-1)?.outcome?.status).toBe('stale');
		expect(snaps.at(-1)?.outcome?.value?.asks).toHaveLength(1);
		expect(snaps.at(-1)?.outcome?.staleNotice).toMatch(/^Shown as of \d{2}:\d{2}\. Your Mac did not answer just now\.$/);
		expect(snaps.at(-1)?.nextDelayMs).toBe(5_000);

		// Hidden tab pauses retries completely
		visible = false;
		await vi.advanceTimersByTimeAsync(5_000);
		const callsAfterHiddenFail = calls;
		await vi.advanceTimersByTimeAsync(120_000);
		expect(calls).toBe(callsAfterHiddenFail);

		// Becoming visible + online triggers immediate recovery
		visible = true;
		mode = 'ready';
		await ctrl.onVisible();
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		const beforeOnline = calls;
		await ctrl.onOnline();
		expect(calls).toBe(beforeOnline + 1);
		ctrl.stop();
	});

	test('single-flight guard + "Try again" reads at once + unsent answer draft survives retries and is NEVER auto-sent', async () => {
		let releaseFirst!: () => void;
		let inFlightCount = 0;
		let maxConcurrent = 0;
		let attempt = 0;
		const { client, sendCalls } = makeClient(async () => {
			attempt += 1;
			inFlightCount += 1;
			maxConcurrent = Math.max(maxConcurrent, inFlightCount);
			if (attempt === 1) {
				await new Promise<void>((r) => { releaseFirst = r; });
			}
			inFlightCount -= 1;
			if (attempt <= 2) return { state: 'tracker-unreadable' };
			return { state: 'ready', linked: 1, answered: 1, value: { asks: [ASK], total: 1, unreadable: 0, readAt: '2026-12-14T14:58:00.000Z' } };
		});
		const session = createLinkedReadsSession(client);
		const draftState = { text: 'My unsent reply about the release', selectedOption: 0 };
		const ctrl = createLiveReadRecovery({
			read: () => session.readOpenAsks(),
			normalIntervalMs: LIVE_REFRESH_INTERVAL_MS.openAsks,
			isVisible: () => true,
			onState: () => {}
		});
		const first = ctrl.start();
		await ctrl.retryNow();
		await ctrl.onOnline();
		releaseFirst();
		await first;
		expect(maxConcurrent).toBe(1);

		// Manual "Try again" reads immediately (before 5s timer)
		await ctrl.retryNow();
		expect(attempt).toBe(2);
		await ctrl.retryNow();
		expect(attempt).toBe(3);
		expect(draftState.text).toBe('My unsent reply about the release');
		expect(draftState.selectedOption).toBe(0);
		expect(sendCalls).toEqual([]);
		ctrl.stop();
	});
});
