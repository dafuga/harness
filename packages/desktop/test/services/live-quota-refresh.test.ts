import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { startQuotaRefresh } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/liveQuotaSources';

const fiveMinutes = 5 * 60_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('reads quota at start and every five minutes without anyone opening Home', async () => {
	const source = vi.fn(async () => null);
	const stop = startQuotaRefresh([source]);
	await vi.advanceTimersByTimeAsync(0);
	expect(source).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(fiveMinutes * 2);
	expect(source).toHaveBeenCalledTimes(3);
	stop();
	await vi.advanceTimersByTimeAsync(fiveMinutes);
	expect(source).toHaveBeenCalledTimes(3);
});

test('keeps refreshing after a failure and never overlaps a slow reading', async () => {
	const failing = vi.fn(async () => Promise.reject(new Error('offline')));
	let release = () => {};
	const slow = vi.fn(() => new Promise<null>((resolve) => (release = () => resolve(null))));
	const stop = startQuotaRefresh([failing, slow]);
	await vi.advanceTimersByTimeAsync(fiveMinutes);
	expect(slow).toHaveBeenCalledTimes(1);
	release();
	await vi.advanceTimersByTimeAsync(fiveMinutes);
	expect(slow).toHaveBeenCalledTimes(2);
	expect(failing).toHaveBeenCalledTimes(3);
	stop();
});
