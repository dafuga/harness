import { expect, test, vi } from 'vitest';
import { observeHome } from '../scripts/hub-home-monitor';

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
