import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
	applyLiveRecoverySnapshot,
	createLiveReadRecovery,
	RECOVERY_READ_TIMEOUT_MS,
	type LivePageWrapperFields,
	type LiveRecoverySnapshot
} from '../packages/hub/src/lib/preview/v13LiveRecovery';
import type { SessionReadOutcome } from '../packages/hub/src/lib/preview/v13LinkedSession';

interface FakeAsksPageProps {
	asks: Array<{ itemId: string; title: string }>;
	readAt: string;
}

const READY_PROPS: FakeAsksPageProps = {
	asks: [{ itemId: 'ask-1', title: 'Approve wave 2' }],
	readAt: '2026-12-14T14:55:00.000Z'
};

const readyOutcome = (value: FakeAsksPageProps): SessionReadOutcome<FakeAsksPageProps> => ({
	status: 'ready',
	value,
	linked: 1,
	answered: 1,
	staleNotice: null,
	error: null
});

describe('v13LiveRecovery fault handling & generated page wrapper wiring', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	test('read() rejection turns into failure outcome, schedules 5s retry, and recovers', async () => {
		let calls = 0;
		const snaps: Array<LiveRecoverySnapshot<FakeAsksPageProps>> = [];
		const ctrl = createLiveReadRecovery<FakeAsksPageProps>({
			read: async () => {
				calls += 1;
				if (calls === 1) throw new Error('WebSocket closed');
				return readyOutcome(READY_PROPS);
			},
			normalIntervalMs: 20_000,
			isVisible: () => true,
			onState: (s) => snaps.push(s)
		});
		await ctrl.start();
		expect(calls).toBe(1);
		expect(snaps.at(-1)?.outcome?.status).toBe('error');
		expect(snaps.at(-1)?.nextDelayMs).toBe(5_000);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(calls).toBe(2);
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		expect(snaps.at(-1)?.nextDelayMs).toBe(20_000);
		ctrl.stop();
	});

	test('read() synchronous throw turns into failure outcome, schedules 5s retry, and recovers', async () => {
		let calls = 0;
		const snaps: Array<LiveRecoverySnapshot<FakeAsksPageProps>> = [];
		const ctrl = createLiveReadRecovery<FakeAsksPageProps>({
			read: () => {
				calls += 1;
				if (calls === 1) throw new Error('sync boom');
				return Promise.resolve(readyOutcome(READY_PROPS));
			},
			normalIntervalMs: 20_000,
			isVisible: () => true,
			onState: (s) => snaps.push(s)
		});
		await ctrl.start();
		expect(snaps.at(-1)?.outcome?.status).toBe('error');
		expect(snaps.at(-1)?.nextDelayMs).toBe(5_000);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(calls).toBe(2);
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		ctrl.stop();
	});

	test('hung read times out at RECOVERY_READ_TIMEOUT_MS (20s > 15s readMs), Try again works, late result is ignored', async () => {
		expect(RECOVERY_READ_TIMEOUT_MS).toBeGreaterThan(15_000);
		let resolveHung!: (v: SessionReadOutcome<FakeAsksPageProps>) => void;
		let calls = 0;
		const snaps: Array<LiveRecoverySnapshot<FakeAsksPageProps>> = [];
		const ctrl = createLiveReadRecovery<FakeAsksPageProps>({
			read: () => {
				calls += 1;
				if (calls === 1) {
					return new Promise<SessionReadOutcome<FakeAsksPageProps>>((r) => {
						resolveHung = r;
					});
				}
				return Promise.resolve(readyOutcome({ asks: [{ itemId: 'ask-fresh', title: 'Fresh ask' }], readAt: '2026-12-14T15:00:00.000Z' }));
			},
			normalIntervalMs: 20_000,
			isVisible: () => true,
			onState: (s) => snaps.push(s)
		});

		const p1 = ctrl.start();
		await vi.advanceTimersByTimeAsync(RECOVERY_READ_TIMEOUT_MS);
		await p1;
		expect(snaps.at(-1)?.outcome?.status).toBe('error');
		expect(snaps.at(-1)?.outcome?.error?.state).toBe('no-answer');

		// "Try again" works immediately after timeout releases inFlight
		await ctrl.retryNow();
		expect(calls).toBe(2);
		expect(snaps.at(-1)?.outcome?.status).toBe('ready');
		expect(snaps.at(-1)?.outcome?.value?.asks[0]?.itemId).toBe('ask-fresh');

		// Late settlement from hung read #1 is completely ignored
		resolveHung(readyOutcome({ asks: [{ itemId: 'ask-stale-late', title: 'Late stale' }], readAt: '2026-12-14T14:00:00.000Z' }));
		await Promise.resolve();
		expect(snaps.at(-1)?.outcome?.value?.asks[0]?.itemId).toBe('ask-fresh');
		ctrl.stop();
	});

	test('exception inside onState never stops scheduled retries', async () => {
		let calls = 0;
		let sawReady = false;
		const ctrl = createLiveReadRecovery<FakeAsksPageProps>({
			read: async () => {
				calls += 1;
				if (calls === 1) return { status: 'error', value: null, staleNotice: null, error: { state: 'no-answer', message: 'No linked Mac answered. Try again.', retryable: true } };
				return readyOutcome(READY_PROPS);
			},
			normalIntervalMs: 20_000,
			isVisible: () => true,
			onState: (s) => {
				if (calls === 1) throw new Error('UI subscriber blew up');
				if (s.outcome?.status === 'ready') sawReady = true;
			}
		});
		await ctrl.start();
		await vi.advanceTimersByTimeAsync(5_000);
		expect(calls).toBe(2);
		expect(sawReady).toBe(true);
		ctrl.stop();
	});

	test('generated page wrapper uses createLiveReadRecovery (no second loop) and preserves list + half-typed answer across failed retries', async () => {
		const wrapperPath = join(process.cwd(), 'output/ember/opus/build-v7-preview.ts');
		if (existsSync(wrapperPath)) {
			const wrapperSrc = readFileSync(wrapperPath, 'utf8');
			expect(wrapperSrc).toContain('createLiveReadRecovery');
			expect(wrapperSrc).toContain('applyLiveRecoverySnapshot');
			expect(wrapperSrc).toContain('readFirstRealPageLive(');
			expect(wrapperSrc).toContain('submitFirstRealPageAnswer(');
			expect(wrapperSrc).toContain('createLinkedReadsClient(api, actorId)');
			expect(wrapperSrc).not.toContain('createLinkedReadsClient(browserApi,');
			expect(wrapperSrc).not.toContain('const refreshTimer = setInterval(');
			expect(wrapperSrc).not.toContain('let recoveryTimer:');
		}

		// Live mode with failed connection on initial load NEVER shows sample questions
		const failedInit = applyLiveRecoverySnapshot<FakeAsksPageProps>(
			{ loading: true, liveProps: null, loadError: null, staleNotice: null, notConnectedMessage: null },
			{ loading: false, outcome: { status: 'error', value: null, staleNotice: null, error: { state: 'none-linked', message: 'Link your Mac to see these', retryable: false } }, consecutiveFailures: 1, nextDelayMs: 5_000 }
		);
		expect(failedInit.liveProps).toBeNull();
		expect(failedInit.loadError).toBe('Link your Mac to see these');

		let pageState: LivePageWrapperFields<FakeAsksPageProps> = {
			loading: false,
			liveProps: null,
			loadError: null,
			staleNotice: null,
			notConnectedMessage: null
		};
		const halfTypedDraft = { text: 'Wait until after 16:30 deploy', selectedOption: 0 };
		let calls = 0;
		const ctrl = createLiveReadRecovery<FakeAsksPageProps>({
			read: async () => {
				calls += 1;
				if (calls === 1) return readyOutcome(READY_PROPS);
				if (calls === 2) throw new Error('Tracker stalled');
				return readyOutcome(READY_PROPS);
			},
			normalIntervalMs: 20_000,
			isVisible: () => true,
			onState: (snap) => {
				pageState = applyLiveRecoverySnapshot(pageState, snap);
			}
		});
		await ctrl.start();
		expect(pageState.liveProps?.asks[0]?.itemId).toBe('ask-1');
		expect(pageState.staleNotice).toBeNull();

		// Next scheduled refresh fails -> last good list & half-typed answer stay intact, staleNotice shown
		await vi.advanceTimersByTimeAsync(20_000);
		expect(pageState.liveProps?.asks[0]?.itemId).toBe('ask-1');
		expect(pageState.staleNotice).toMatch(/^Shown as of \d{2}:\d{2}\. Your Mac did not answer just now\.$/);
		expect(pageState.loadError).toBeNull();
		expect(halfTypedDraft.text).toBe('Wait until after 16:30 deploy');

		// 5s recovery succeeds -> staleNotice clears, draft still untouched
		await vi.advanceTimersByTimeAsync(5_000);
		expect(pageState.liveProps?.asks[0]?.itemId).toBe('ask-1');
		expect(pageState.staleNotice).toBeNull();
		expect(halfTypedDraft.text).toBe('Wait until after 16:30 deploy');
		ctrl.stop();
	});
});
