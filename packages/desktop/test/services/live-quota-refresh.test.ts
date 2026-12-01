import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mockedSources = vi.hoisted(() => ({
	gemini: vi.fn<
		(now: number) => Promise<{
			id: string;
			provider: 'gemini';
			plan: string | null;
			account: string | null;
			readAt: string;
			limits: { id: string; label: string; left: number; resetsAt: string | null }[];
			credits: null;
			history: [];
			agents: [];
		} | null>
	>(async () => null)
}));

vi.mock(
	'../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/claudeQuotaSource',
	() => ({ createClaudeQuotaSource: () => vi.fn(async () => null) })
);
vi.mock(
	'../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/codexQuotaSource',
	() => ({ createCodexQuotaSource: () => vi.fn(async () => null) })
);
vi.mock(
	'../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/geminiQuotaSource',
	() => ({ createGeminiQuotaSource: () => mockedSources.gemini })
);

import {
	liveQuotaSources,
	startQuotaRefresh
} from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/liveQuotaSources';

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

test('caches the full Gemini quota reading alongside tracker pressure without account identity', async () => {
	vi.useRealTimers();
	const home = await mkdtemp(join(tmpdir(), 'harness-live-quota-'));
	vi.stubEnv('HOME', home);
	const now = 1_796_158_973_000;
	mockedSources.gemini.mockResolvedValueOnce({
		id: 'gemini',
		provider: 'gemini',
		plan: 'Google AI Ultra',
		account: null,
		readAt: new Date(now).toISOString(),
		limits: [
			{ id: 'weekly', label: 'Weekly · Gemini', left: 62.45, resetsAt: '2026-12-08T06:12:00.000Z' },
			{
				id: 'session',
				label: '5-hour · Gemini',
				left: 54.43,
				resetsAt: '2026-12-01T21:12:00.000Z'
			},
			{ id: 'weekly-claude-gpt', label: 'Weekly · Claude and GPT', left: 100, resetsAt: null }
		],
		credits: null,
		history: [],
		agents: []
	});
	try {
		const [, , gemini] = liveQuotaSources();
		await gemini(now);
		const quotaDir = join(home, '.cache', 'harness', 'tracker-quota');
		const pressure = JSON.parse(await readFile(join(quotaDir, 'gemini.json'), 'utf8'));
		const detailed = JSON.parse(await readFile(join(quotaDir, 'gemini-rate-limits.json'), 'utf8'));
		expect(pressure).toEqual([now, 54.43]);
		expect(detailed).toEqual({
			at: now,
			plan: 'Google AI Ultra',
			readAt: new Date(now).toISOString(),
			limits: [
				{
					id: 'weekly',
					label: 'Weekly · Gemini',
					left: 62.45,
					resetsAt: '2026-12-08T06:12:00.000Z'
				},
				{
					id: 'session',
					label: '5-hour · Gemini',
					left: 54.43,
					resetsAt: '2026-12-01T21:12:00.000Z'
				},
				{ id: 'weekly-claude-gpt', label: 'Weekly · Claude and GPT', left: 100, resetsAt: null }
			]
		});
		expect(detailed).not.toHaveProperty('account');
	} finally {
		vi.unstubAllEnvs();
		await rm(home, { recursive: true, force: true });
	}
});
