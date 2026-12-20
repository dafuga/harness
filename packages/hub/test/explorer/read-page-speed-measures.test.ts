import { readLiveProjectParts } from '../../src/lib/explorer/readLiveProjectParts';
import { explorerParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	readPageSpeedBudgets,
	readPageSpeedHistoryRows,
	readPageSpeedMeasures
} from '../../src/lib/explorer/readPageSpeedMeasures';

const tempDirs: string[] = [];
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

function makeTempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'pagespeed-reader-'));
	tempDirs.push(dir);
	return dir;
}

function historyLine(overrides: Record<string, unknown> = {}): string {
	return JSON.stringify({
		version: 1,
		runId: 'run-1',
		commit: SHA_A,
		pageId: 'ProjectsPage',
		device: 'desktop',
		width: 1440,
		height: 900,
		recordedAt: '2026-12-20T12:00:00Z',
		ttfbMs: 120,
		fcpMs: 700,
		lcpMs: 2800,
		interactionMs: 50,
		calls: [{ kind: 'factory', name: 'Projects.list', durationMs: 90 }],
		transferBytes: 420_000,
		decodedBytes: 900_000,
		requestCount: 22,
		...overrides
	});
}

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

test('reads valid history JSONL and budgets JSON and computes exceeded warnings', () => {
	const dir = makeTempDir();
	const budgetsFile = join(dir, 'budgets.json');
	writeFileSync(
		join(dir, 'run-1.jsonl'),
		[
			historyLine({ commit: SHA_A, recordedAt: '2026-12-20T10:00:00Z', transferBytes: 300_000 }),
			historyLine({ commit: SHA_B, recordedAt: '2026-12-20T12:00:00Z', transferBytes: 420_000 }),
			'not-json'
		].join('\n')
	);
	writeFileSync(
		budgetsFile,
		JSON.stringify({
			ProjectsPage: { transferBytes: 350_000, lcpMs: 2500, invalid: 'ignored', ttfbMs: -5 }
		})
	);
	const result = readPageSpeedMeasures({ historyDir: dir, budgetsFile });
	const page = result.get('ProjectsPage')!;
	expect(page.history?.map((p) => p.commit)).toEqual([SHA_A, SHA_B]);
	expect(page.budgets).toEqual({ transferBytes: 350_000, lcpMs: 2500 });
	expect(page.warnings?.map((w) => w.metric)).toEqual(['transferBytes', 'lcpMs']);
});

test('returns empty results when directory or budget file is missing or corrupt', () => {
	const dir = makeTempDir();
	expect(readPageSpeedHistoryRows({ historyDir: join(dir, 'missing') })).toEqual([]);
	expect(readPageSpeedBudgets(join(dir, 'missing.json')).size).toBe(0);
	const corrupt = join(dir, 'bad.json');
	writeFileSync(corrupt, '{bad');
	expect(readPageSpeedBudgets(corrupt).size).toBe(0);
});

test('refuses symlinked history directories, JSONL files and budget files', () => {
	const real = makeTempDir();
	const outside = makeTempDir();
	const realJsonl = join(outside, 'a.jsonl');
	const realBudgets = join(outside, 'b.json');
	writeFileSync(realJsonl, historyLine());
	writeFileSync(realBudgets, JSON.stringify({ ProjectsPage: { transferBytes: 100 } }));
	const linkDir = join(real, 'link-dir');
	symlinkSync(outside, linkDir);
	symlinkSync(realJsonl, join(real, 'link.jsonl'));
	const linkBudgets = join(real, 'link-budgets.json');
	symlinkSync(realBudgets, linkBudgets);
	expect(readPageSpeedHistoryRows({ historyDir: linkDir })).toEqual([]);
	expect(readPageSpeedHistoryRows({ historyDir: real })).toEqual([]);
	expect(readPageSpeedBudgets(linkBudgets).size).toBe(0);
});

test('enforces per-file and cumulative byte limits before reading oversized files', () => {
	const dir = makeTempDir();
	const small = historyLine({ commit: SHA_A, recordedAt: '2026-12-20T10:00:00Z' });
	const second = historyLine({ commit: SHA_B, recordedAt: '2026-12-20T11:00:00Z' });
	writeFileSync(join(dir, '01.jsonl'), small);
	writeFileSync(join(dir, '02.jsonl'), second);
	writeFileSync(join(dir, '03-big.jsonl'), second.repeat(4));
	const limited = readPageSpeedHistoryRows({
		historyDir: dir,
		maxFileBytes: Buffer.byteLength(small) + 10,
		maxTotalBytes: Buffer.byteLength(small) + Buffer.byteLength(second) + 5
	});
	expect(limited.map((r) => r.commit)).toEqual([SHA_A, SHA_B]);
});

test('strips prototype pollution keys from budget files', () => {
	const dir = makeTempDir();
	const file = join(dir, 'budgets.json');
	writeFileSync(
		file,
		'{"__proto__":{"transferBytes":1},"constructor":{"transferBytes":1},"Safe":{"transferBytes":100}}'
	);
	const budgets = readPageSpeedBudgets(file);
	expect([...budgets.keys()]).toEqual(['Safe']);
});

test('enforces positive limits, integer requestCount, and reads BuildBenchmarkBudgetsV1 format', () => {
	const dir = makeTempDir();
	const mapFile = join(dir, 'map-budgets.json');
	writeFileSync(
		mapFile,
		JSON.stringify({
			ProjectsPage: { transferBytes: 0, requestCount: 1.5, lcpMs: 2500 },
			IgnoredPage: { loadMs: 0, requestCount: 0 }
		})
	);
	const map = readPageSpeedBudgets(mapFile);
	expect(map.get('ProjectsPage')).toEqual({ lcpMs: 2500 });
	expect(map.has('IgnoredPage')).toBe(false);

	const v1File = join(dir, 'v1-budgets.json');
	writeFileSync(
		v1File,
		JSON.stringify({
			schemaVersion: 1,
			page: { transferBytes: 350_000, requestCount: 25, callMs: 0 }
		})
	);
	const v1 = readPageSpeedBudgets(v1File, undefined, 'ProjectsPage');
	expect(v1.get('ProjectsPage')).toEqual({ transferBytes: 350_000, requestCount: 25 });
	expect(readPageSpeedBudgets(v1File).size).toBe(0);
});

test('catalog passes measured history and build warnings only to the matching page through ProjectsFactory', () => {
	const historyDir = makeTempDir();
	const budgetsFile = join(historyDir, 'limits.json');
	const pageId = 'HubProjectFactoriesPage';
	writeFileSync(
		join(historyDir, 'run.jsonl'),
		historyLine({ pageId, loadMs: 910, renderMs: 600, bundleBytes: 600000 })
	);
	writeFileSync(
		budgetsFile,
		JSON.stringify({ schemaVersion: 1, page: { bundleBytes: 550000, loadMs: 900 } })
	);
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness', undefined, {
		historyDir,
		budgetsFile
	});
	const parts = explorerParts(JSON.parse(JSON.stringify(snapshot)));
	const measured = parts.filter((part) => part.pageSpeed?.current?.length);
	expect(measured.map((part) => part.id)).toEqual([pageId]);
	expect(measured[0].pageSpeed?.current?.[0]).toMatchObject({
		commit: SHA_A,
		loadMs: 910,
		renderMs: 600
	});
	expect(measured[0].pageSpeed?.warnings?.map((w) => w.metric).sort()).toEqual([
		'bundleBytes',
		'loadMs'
	]);
	expect(parts.filter((part) => part.category !== 'Pages').every((part) => !part.pageSpeed)).toBe(
		true
	);
});

test('TestFactory Hub routes map to catalog pages without mixing apps or losing recent runs', () => {
	const historyDir = makeTempDir();
	const sample = historyLine({ pageId: 'hub/projects/:id', commit: SHA_B });
	writeFileSync(join(historyDir, '2026-12-20T15-31-new.jsonl'), sample);
	writeFileSync(
		join(historyDir, '2026-12-19T15-31-old.jsonl'),
		historyLine({ pageId: 'hub/projects/:id' })
	);
	const result = readPageSpeedMeasures({
		historyDir,
		pageId: 'ProjectsPage',
		maxTotalBytes: Buffer.byteLength(sample)
	});
	expect(result.get('ProjectsPage')?.current?.[0].commit).toBe(SHA_B);
	writeFileSync(
		join(historyDir, 'routes.jsonl'),
		['hub/tasks', 'hub/home', 'hub/reminders', 'hub/platforms', 'hub/sign-in', 'another/tasks']
			.map((pageId) => historyLine({ pageId }))
			.join('\n')
	);
	const pages = readPageSpeedMeasures({ historyDir });
	expect(pages.get('TasksPage')?.current?.[0].samples).toBe(1);
	for (const name of ['HomePage', 'SchedulesPage', 'PlatformsPage', 'SignInPage'])
		expect(pages.has(name)).toBe(true);
});
