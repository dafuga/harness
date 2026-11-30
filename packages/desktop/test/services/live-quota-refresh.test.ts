import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { HomeSubscription } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { createHomeSnapshotReader } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeSnapshotReader';
import { startQuotaRefresh } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/liveQuotaSources';

const fiveMinutes = 5 * 60_000;

vi.mock('$reports/lib/projects-sessions/project-overview/projectOverviewTracker', () => ({
	readTrackerSources: async () => ({ items: [], runs: [], machines: [] })
}));
vi.mock('$reports/lib/projects-sessions/project-overview/readTrackerQuotaUsage', () => ({
	readTrackerQuotaUsage: async () => null
}));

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

test('Home keeps all last-good quota through a failed probe and a slow refresh', async () => {
	const readAt = new Date().toISOString();
	const [claude, codex, gemini] = (['claude', 'codex', 'gemini'] as const).map(
		(provider): HomeSubscription => ({
			id: provider,
			provider,
			readAt,
			plan: null,
			account: null,
			limits: [
				{ id: 'weekly', label: 'Weekly', left: 18, resetsAt: null },
				{ id: 'session', label: '5-hour window', left: 81, resetsAt: null }
			],
			credits: provider === 'codex' ? '12.5' : null,
			history: [],
			agents: []
		})
	);
	let quota: HomeSubscription[] = [];
	let release = () => {};
	const claudeSource = vi
		.fn()
		.mockResolvedValueOnce(claude)
		.mockRejectedValue(new Error('offline'));
	const codexSource = vi.fn().mockResolvedValue(codex);
	const geminiSource = vi
		.fn()
		.mockResolvedValueOnce(gemini)
		.mockImplementation(() => new Promise<null>((resolve) => (release = () => resolve(null))));
	const stop = startQuotaRefresh([claudeSource, codexSource, geminiSource], (readings) => {
		quota = readings;
	});
	const home = createHomeSnapshotReader(undefined, [], () => quota);
	try {
		await vi.advanceTimersByTimeAsync(0);
		expect((await home()).providers.quota).toEqual([claude, codex, gemini]);
		await vi.advanceTimersByTimeAsync(fiveMinutes * 2);
		expect(geminiSource).toHaveBeenCalledTimes(2);
		expect(claudeSource).toHaveBeenCalledTimes(3);
		expect((await home()).providers.quota).toEqual([claude, codex, gemini]);
		release();
		await vi.advanceTimersByTimeAsync(fiveMinutes);
		expect(geminiSource).toHaveBeenCalledTimes(3);
	} finally {
		stop();
	}
});
