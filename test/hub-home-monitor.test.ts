import { afterEach, expect, test, vi } from 'vitest';
import { observeHome, readHubHome, shouldSkipCheck } from '../scripts/hub-home-monitor';
import type { HomeCheck } from '../scripts/hub-home-monitor.types';
import { automationChromeTab } from '../scripts/needs-you-canary/automationChromeTab';
import type * as CdpModule from '../scripts/needs-you-canary/cdpConnection';

const { sendMock, closeMock, openHiddenMock } = vi.hoisted(() => ({
	sendMock: vi.fn(),
	closeMock: vi.fn(async () => {}),
	openHiddenMock: vi.fn()
}));

vi.mock('../scripts/needs-you-canary/cdpConnection', async (importOriginal) => {
	const actual = await importOriginal<typeof CdpModule>();
	return {
		...actual,
		openHiddenTarget: openHiddenMock
	};
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	sendMock.mockReset();
	closeMock.mockReset();
	closeMock.mockImplementation(async () => {});
	openHiddenMock.mockReset();
});

function stubHiddenTarget(evaluate: (elapsedMs: number) => HomeCheck | Error) {
	vi.useFakeTimers();
	const start = Date.now();
	openHiddenMock.mockResolvedValue({ send: sendMock, close: closeMock });
	sendMock.mockImplementation(async (method: string) => {
		if (method === 'Page.navigate') return {};
		const outcome = evaluate(Date.now() - start);
		if (outcome instanceof Error) throw outcome;
		return { result: { value: outcome } };
	});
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

test('alerts once for signed-out Hub, backs off checks exponentially, and resets on recovery', async () => {
	const notify = vi.fn(async () => {});
	const start = Date.parse('2026-12-14T13:00:00Z');

	const first = await observeHome(undefined, 'signed-out', start, notify);
	expect(first.alerted).toBe(true);
	expect(first.backoffStep).toBe(1);
	expect(first.nextCheckAt).toBe(start + 10 * 60_000);
	expect(notify).toHaveBeenCalledExactlyOnceWith('signed-out', start);
	expect(shouldSkipCheck(first, start + 9 * 60_000)).toBe(true);
	expect(shouldSkipCheck(first, start + 10 * 60_000)).toBe(false);

	const secondAt = start + 10 * 60_000;
	const second = await observeHome(first, 'signed-out', secondAt, notify);
	expect(notify).toHaveBeenCalledTimes(1);
	expect(second.backoffStep).toBe(2);
	expect(second.nextCheckAt).toBe(secondAt + 30 * 60_000);

	const thirdAt = secondAt + 30 * 60_000;
	const third = await observeHome(second, 'signed-out', thirdAt, notify);
	expect(third.backoffStep).toBe(3);
	expect(third.nextCheckAt).toBe(thirdAt + 60 * 60_000);

	const recovered = await observeHome(third, 'current', thirdAt + 60 * 60_000, notify);
	expect(recovered.alerted).toBe(false);
	expect(recovered.nextCheckAt).toBeUndefined();
	expect(shouldSkipCheck(recovered, thirdAt + 60 * 60_000)).toBe(false);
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

test('polls until current using a hidden target and closes it without calling /json/new', async () => {
	stubHiddenTarget((elapsed) => {
		if (elapsed < 3_500) return 'unverified';
		if (elapsed >= 20_500 && elapsed < 23_000) return 'unverified';
		return 'current';
	});
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('current');
	expect(openHiddenMock).toHaveBeenCalledExactlyOnceWith('http://127.0.0.1:9333');
	expect(closeMock).toHaveBeenCalledTimes(1);
});

test('returns signed-out immediately without waiting for the settle deadline', async () => {
	stubHiddenTarget(() => 'signed-out');
	const result = await readHubHome();
	expect(result).toBe('signed-out');
	expect(closeMock).toHaveBeenCalledTimes(1);
});

test('returns stale once linked computers time out and the alert appears', async () => {
	stubHiddenTarget((elapsed) => (elapsed < 16_000 ? 'unverified' : 'stale'));
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('stale');
	expect(closeMock).toHaveBeenCalledTimes(1);
});

test('retries past transient navigation evaluation errors until settled', async () => {
	let calls = 0;
	stubHiddenTarget((elapsed) => {
		calls += 1;
		if (calls === 1) return new Error('Execution context was destroyed');
		return elapsed >= 1_500 ? 'current' : 'unverified';
	});
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(25_000)]);
	expect(result).toBe('current');
});

test('returns unverified after the settle deadline when Home never becomes ready', async () => {
	stubHiddenTarget(() => 'unverified');
	const [result] = await Promise.all([readHubHome(), vi.advanceTimersByTimeAsync(30_000)]);
	expect(result).toBe('unverified');
	expect(closeMock).toHaveBeenCalledTimes(1);
});

test('automationChromeTab opens a hidden target and closes it cleanly', async () => {
	vi.useFakeTimers();
	openHiddenMock.mockResolvedValue({ send: sendMock, close: closeMock });
	sendMock.mockResolvedValue({ result: { value: true } });
	const [web] = await Promise.all([
		automationChromeTab('http://127.0.0.1:9333', 'https://dafuga-harness.pages.dev'),
		vi.advanceTimersByTimeAsync(5_000)
	]);
	expect(openHiddenMock).toHaveBeenCalledExactlyOnceWith('http://127.0.0.1:9333');
	expect(await web.signedIn()).toBe(true);
	await web.close();
	expect(closeMock).toHaveBeenCalledTimes(1);
});
