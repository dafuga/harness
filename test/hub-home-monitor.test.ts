import { afterEach, expect, test, vi } from 'vitest';
import { observeHome, readHubHome } from '../scripts/hub-home-monitor';
import type { HomeCheck } from '../scripts/hub-home-monitor.types';

const { sendMock, closeMock } = vi.hoisted(() => ({
	sendMock: vi.fn(),
	closeMock: vi.fn()
}));

vi.mock('../scripts/needs-you-canary/cdpConnection', () => ({
	cdpConnection: vi.fn(async () => ({ send: sendMock, close: closeMock }))
}));

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	sendMock.mockReset();
	closeMock.mockReset();
});

function stubBrowser(evaluate: (elapsedMs: number) => HomeCheck | Error) {
	vi.useFakeTimers();
	const start = Date.now();
	const closed: string[] = [];
	vi.stubGlobal('Bun', {
		sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
	});
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string) => {
			if (input.includes('/json/new')) {
				return new Response(
					JSON.stringify({
						id: 'tab-1',
						webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/1'
					})
				);
			}
			closed.push(input);
			return new Response('Target is closing');
		})
	);
	sendMock.mockImplementation(async (method: string) => {
		if (method === 'Page.navigate') return {};
		const outcome = evaluate(Date.now() - start);
		if (outcome instanceof Error) throw outcome;
		return { result: { value: outcome } };
	});
	return { closed };
}

test('alerts Chief of Staff for a persistent stale read, once until recovery', async () => {
	const notify = vi.fn(async () => {});
	const start = Date.parse('2026-11-30T19:00:00Z');
	const firstCheck = await observeHome(undefined, 'stale', start, notify);
	expect(notify).not.toHaveBeenCalled();
	const confirmed = await observeHome(firstCheck, 'stale', start + 120_000, notify);
	expect(confirmed.alerted).toBe(true);
	expect(notify).toHaveBeenCalledExactlyOnceWith('stale', start);
	await observeHome(confirmed, 'stale', start + 240_000, notify);
	expect(notify).toHaveBeenCalledTimes(1);

	const recovered = await observeHome(confirmed, 'current', start + 360_000, notify);
	const recurrence = await observeHome(recovered, 'stale', start + 480_000, notify);
	expect(recurrence.alerted).toBe(false);
	await observeHome(recurrence, 'stale', start + 600_000, notify);
	expect(notify.mock.calls).toEqual([
		['stale', start],
		['stale', start + 480_000]
	]);
});

test('alerts after three consecutive unverified reads and retries undelivered alerts', async () => {
	const start = Date.parse('2026-11-30T19:00:00Z');
	const interval = 120_000;
	const notify = vi.fn().mockRejectedValueOnce(new Error('Tracker unavailable'));
	const first = await observeHome(undefined, 'unverified', start, notify);
	const second = await observeHome(first, 'unverified', start + interval, notify);
	expect(notify).not.toHaveBeenCalled();

	const recovered = await observeHome(second, 'current', start + 2 * interval, notify);
	const recurrence = await observeHome(recovered, 'unverified', start + 3 * interval, notify);
	const next = await observeHome(recurrence, 'unverified', start + 4 * interval, notify);
	expect(notify).not.toHaveBeenCalled();

	await expect(observeHome(next, 'unverified', start + 5 * interval, notify)).rejects.toThrow(
		'Tracker unavailable'
	);
	const alerted = await observeHome(next, 'unverified', start + 6 * interval, notify);
	expect(alerted.alerted).toBe(true);
	await observeHome(alerted, 'unverified', start + 7 * interval, notify);
	expect(notify.mock.calls).toEqual([
		['unverified', start + 3 * interval],
		['unverified', start + 3 * interval]
	]);

	const legacy = { condition: 'unverified', since: start - 10 * interval, alerted: false } as const;
	expect((await observeHome(legacy, 'unverified', start, notify)).alerted).toBe(false);
	expect(notify).toHaveBeenCalledTimes(2);
});

test('polls until current instead of sampling inside the 20s periodic refresh window', async () => {
	const { closed } = stubBrowser((elapsed) => {
		if (elapsed < 3_500) return 'unverified';
		if (elapsed >= 20_500 && elapsed < 23_000) return 'unverified';
		return 'current';
	});
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('current');
	expect(closeMock).toHaveBeenCalledTimes(1);
	expect(closed).toEqual(['http://127.0.0.1:9333/json/close/tab-1']);
});

test('returns stale once linked computers time out and the alert appears', async () => {
	const { closed } = stubBrowser((elapsed) => (elapsed < 16_000 ? 'unverified' : 'stale'));
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('stale');
	expect(closed).toHaveLength(1);
});

test('retries past transient navigation evaluation errors until settled', async () => {
	let calls = 0;
	stubBrowser((elapsed) => {
		calls += 1;
		if (calls === 1) return new Error('Execution context was destroyed');
		return elapsed >= 1_500 ? 'current' : 'unverified';
	});
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('current');
});

test('returns unverified after the settle deadline when Home never becomes ready', async () => {
	const { closed } = stubBrowser(() => 'unverified');
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(30_000)]);
	expect(result).toBe('unverified');
	expect(closed).toHaveLength(1);
});
