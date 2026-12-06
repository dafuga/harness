import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { createHomeProviderReader } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/homeProviderReader';
import type { QuotaSource } from '../../packages/desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/codexQuotaSource.types';
import type { HomeSubscription } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';

const unitId =
	'desktop.module.development-tooling-desktop-initialization-tracker-overview-publisher-home-provider-reader';
const symbol = 'createHomeProviderReader';
const evidence = 'examples-cases';
const T = Date.parse('2026-11-29T12:00:00Z');

const reading: HomeSubscription = {
	id: 'codex',
	provider: 'codex',
	plan: 'Pro',
	account: null,
	readAt: '2026-11-29T12:00:00.000Z',
	limits: [],
	credits: null,
	history: [],
	agents: []
};

test('Answers no providers without a file or sources', async () => {
	const read = createHomeProviderReader();
	const result = await read(T);
	expect(result).toEqual({ routines: null, quota: null });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'answers-no-providers-without-a-file-or-sources',
			evidence,
			file: 'answers-no-providers-without-a-file-or-sources.json'
		},
		[{ name: 'read without file or sources', input: { now: T }, output: result }]
	);
});

test('Adds a live source reading to quota', async () => {
	const source = vi.fn<QuotaSource>(async () => reading);
	const read = createHomeProviderReader(undefined, [source]);
	const result = await read(T);
	expect(result).toEqual({ routines: null, quota: [reading] });
	expect(source).toHaveBeenCalledWith(T);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'adds-a-live-source-reading-to-quota',
			evidence,
			file: 'adds-a-live-source-reading-to-quota.json'
		},
		[
			{ name: 'read with one live source', input: { now: T }, output: result },
			{ name: 'source arguments', input: { calls: 1 }, output: source.mock.calls }
		]
	);
});

test('Reuses the cached reading for five minutes', async () => {
	const source = vi.fn<QuotaSource>(async () => reading);
	const read = createHomeProviderReader(undefined, [source]);
	const first = await read(T);
	const soon = await read(T + 60_000);
	expect(source).toHaveBeenCalledTimes(1);
	expect(soon).toBe(first);
	const later = await read(T + 300_000);
	expect(source).toHaveBeenCalledTimes(2);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'reuses-the-cached-reading-for-five-minutes',
			evidence,
			file: 'reuses-the-cached-reading-for-five-minutes.json'
		},
		[
			{ name: 'first read', input: { now: T }, output: first },
			{ name: 'read one minute later', input: { now: T + 60_000 }, output: soon },
			{ name: 'read five minutes later', input: { now: T + 300_000 }, output: later },
			{
				name: 'source calls after five minutes',
				input: { now: T + 300_000 },
				output: source.mock.calls.length
			}
		]
	);
});

test('Keeps the last good reading when a source fails', async () => {
	const source = vi
		.fn<QuotaSource>()
		.mockResolvedValueOnce(reading)
		.mockRejectedValue(new Error('down'));
	const read = createHomeProviderReader(undefined, [source]);
	const first = await read(T);
	const second = await read(T + 300_000);
	expect(first).toEqual({ routines: null, quota: [reading] });
	expect(second).toEqual({ routines: null, quota: [reading] });
	expect(source).toHaveBeenCalledTimes(2);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'keeps-the-last-good-reading-when-a-source-fails',
			evidence,
			file: 'keeps-the-last-good-reading-when-a-source-fails.json'
		},
		[
			{ name: 'first read with a good source', input: { now: T }, output: first },
			{ name: 'read after the source fails', input: { now: T + 300_000 }, output: second }
		]
	);
});
