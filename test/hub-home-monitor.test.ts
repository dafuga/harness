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

test('labels missing browser or account proof separately and retries undelivered alerts', async () => {
	const start = Date.parse('2026-11-30T19:00:00Z');
	const notify = vi.fn().mockRejectedValueOnce(new Error('Tracker unavailable'));
	const firstCheck = await observeHome(undefined, 'unverified', start, notify);
	await expect(observeHome(firstCheck, 'unverified', start + 120_000, notify)).rejects.toThrow(
		'Tracker unavailable'
	);
	expect(firstCheck.alerted).toBe(false);
	expect((await observeHome(firstCheck, 'unverified', start + 240_000, notify)).alerted).toBe(true);
	expect(notify.mock.calls).toEqual([
		['unverified', start],
		['unverified', start]
	]);
});
