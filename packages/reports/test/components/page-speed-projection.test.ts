import { expect, test } from 'vitest';
import {
	aggregatePageSpeedHistory,
	parsePageSpeedHistoryJsonl,
	parsePageSpeedHistoryRow
} from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection';
import type { PageSpeedHistoryRow } from '../../src/lib/projects-sessions/hub-home/pageSpeedProjection.types';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_64 = 'c'.repeat(64);

function makeRow(overrides: Partial<PageSpeedHistoryRow> = {}): PageSpeedHistoryRow {
	return {
		version: 1,
		runId: 'run-1',
		commit: SHA_A,
		pageId: 'ProjectsPage',
		device: 'desktop',
		width: 1440,
		height: 900,
		recordedAt: '2026-12-20T12:00:00Z',
		ttfbMs: 120,
		fcpMs: 600,
		lcpMs: 1400,
		interactionMs: 45,
		calls: [{ kind: 'factory', name: 'ProjectsFactory.list', durationMs: 80 }],
		transferBytes: 240_000,
		decodedBytes: 620_000,
		requestCount: 18,
		...overrides
	};
}

test('parses valid E2E history v1 rows including 64-char SHA and empty calls', () => {
	const parsed = parsePageSpeedHistoryRow(makeRow({ commit: SHA_64, calls: [] }));
	expect(parsed?.commit).toBe(SHA_64);
	expect(parsed?.calls).toEqual([]);
	expect(parsed?.lcpMs).toBe(1400);
});

test('rejects wrong version, short SHA, bad timestamp, bad device and invalid viewport', () => {
	const cases = [
		{ ...makeRow(), version: 2 },
		{ ...makeRow(), commit: 'abc1234' },
		{ ...makeRow(), commit: 'z'.repeat(40) },
		{ ...makeRow(), recordedAt: '2026-12-20T12:00:00+08:00' },
		{ ...makeRow(), recordedAt: 'not-a-date' },
		{ ...makeRow(), device: 'watch' },
		{ ...makeRow(), width: 0 },
		{ ...makeRow(), height: -10 },
		{ ...makeRow(), calls: 'bad' }
	];
	for (const candidate of cases) {
		expect(parsePageSpeedHistoryRow(candidate)).toBeNull();
	}
});

test('rejects raw URLs, credentials and prototype pollution keys in ids and call names', () => {
	for (const unsafe of [
		'https://secret.example.com/path',
		'api/items?token=abc',
		'api/items#fragment',
		'user:pass@host',
		'/Users/daniel/private',
		'__proto__',
		'constructor',
		'prototype',
		'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
	]) {
		expect(parsePageSpeedHistoryRow(makeRow({ pageId: unsafe }))).toBeNull();
		expect(parsePageSpeedHistoryRow(makeRow({ runId: unsafe }))).toBeNull();
		const sanitized = parsePageSpeedHistoryRow(
			makeRow({
				calls: [
					{ kind: 'api', name: unsafe, durationMs: 50 },
					{ kind: 'factory', name: 'safe.op', durationMs: 25 }
				]
			})
		);
		expect(sanitized?.calls).toEqual([{ kind: 'factory', name: 'safe.op', durationMs: 25 }]);
	}
});

test('coerces negative, NaN and Infinity metrics to null without substituting zero', () => {
	const parsed = parsePageSpeedHistoryRow(
		makeRow({
			ttfbMs: -1,
			fcpMs: Number.NaN,
			lcpMs: Number.POSITIVE_INFINITY,
			interactionMs: null,
			transferBytes: -50,
			decodedBytes: 0,
			requestCount: Number.NaN,
			calls: [{ kind: 'factory', name: 'op', durationMs: -5 }]
		})
	);
	expect(parsed?.ttfbMs).toBeNull();
	expect(parsed?.fcpMs).toBeNull();
	expect(parsed?.lcpMs).toBeNull();
	expect(parsed?.interactionMs).toBeNull();
	expect(parsed?.transferBytes).toBeNull();
	expect(parsed?.decodedBytes).toBe(0);
	expect(parsed?.requestCount).toBeNull();
	expect(parsed?.calls).toEqual([{ kind: 'factory', name: 'op', durationMs: null }]);
});

test('parsePageSpeedHistoryJsonl skips malformed lines and filters by pageId', () => {
	const jsonl = [
		JSON.stringify(makeRow({ pageId: 'HomePage' })),
		'{broken json',
		'',
		JSON.stringify(makeRow({ pageId: 'ProjectsPage', commit: SHA_B })),
		JSON.stringify({ version: 99, pageId: 'ProjectsPage' })
	].join('\n');
	const rows = parsePageSpeedHistoryJsonl(jsonl, 'ProjectsPage');
	expect(rows.map((r) => r.commit)).toEqual([SHA_B]);
});

test('aggregates repeats by pageId, device and commit using medians and keeps loadMs null', () => {
	const rows = [
		makeRow({
			runId: 'r1',
			commit: SHA_A,
			recordedAt: '2026-12-20T10:00:00Z',
			transferBytes: 100_000,
			lcpMs: 1000,
			calls: [{ kind: 'factory', name: 'Projects.read', durationMs: 40 }]
		}),
		makeRow({
			runId: 'r2',
			commit: SHA_A,
			recordedAt: '2026-12-20T10:05:00Z',
			transferBytes: 200_000,
			lcpMs: 1400,
			calls: [{ kind: 'factory', name: 'Projects.read', durationMs: 110 }]
		}),
		makeRow({
			runId: 'r3',
			recordedAt: '2026-12-20T10:10:00Z',
			transferBytes: 900_000,
			lcpMs: 2200
		}),
		makeRow({
			runId: 'r4',
			commit: SHA_B,
			device: 'mobile',
			width: 390,
			height: 844,
			recordedAt: '2026-12-20T11:00:00Z',
			transferBytes: 310_000,
			lcpMs: 2600
		})
	];
	const map = aggregatePageSpeedHistory(rows);
	const page = map.get('ProjectsPage')!;
	expect(page.history).toHaveLength(2);
	expect(page.history[0].commit).toBe(SHA_A);
	expect(page.history[0].samples).toBe(3);
	expect(page.history[0].transferBytes).toBe(200_000);
	expect(page.history[0].lcpMs).toBe(1400);
	expect(page.history[0].loadMs).toBeNull();
	expect(page.history[0].maxCallMs).toBe(110);
	expect(page.current.map((d) => d.device)).toEqual(['desktop', 'mobile']);
	expect(page.current[0].calls[0].durationMs).toBe(110);
});
