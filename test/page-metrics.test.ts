import type { BrowserContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parsePageSpeedHistoryJsonl } from '../packages/reports/src/lib/projects-sessions/hub-home/pageSpeedProjection';
import {
	pageMetricsArgs,
	pageMetricsTarget,
	savePageHistory
} from '../src/commands/execution-runtimes/e2e-runner/e2ePageHistory';
import { namePreviewRows } from '../src/commands/execution-runtimes/e2e-runner/namePreviewRows';
import { browserTestFiles } from '../src/templates/development-tooling/browserTest';
import { pageIdFor, pageMetricsRun, recordPageMetrics, routeName } from './support/pageMetrics';
import type { PageSample } from './support/pageMetrics.types';
import { withTempDir, withTempRepo } from './support/temporary';

const commit = 'a'.repeat(40);
const sample: PageSample = {
	load: 1,
	view: 0,
	page: null,
	unit: null,
	loadMs: 300,
	renderMs: 60,
	bundleBytes: 9000,
	path: '/projects/Secret-Name-42',
	width: 1280,
	height: 720,
	ttfbMs: 12,
	fcpMs: 80,
	lcpMs: 120,
	interactionMs: null,
	transferBytes: 5000,
	decodedBytes: 20000,
	requestCount: 9,
	calls: [{ path: '/api/projects/ada@example.com/plans', durationMs: 7 }]
};

/** A context that keeps the binding, so a test can report samples as a page would. */
function fakeContext(refuse = false) {
	const page = { evaluate: () => new Promise(() => {}) };
	let report: (source: { page: object }, value: PageSample) => void = () => {};
	const context = {
		exposeBinding: async (_name: string, binding: typeof report) => {
			if (refuse) throw new Error('closed');
			report = binding;
		},
		addInitScript: async () => {},
		pages: () => [page]
	} as unknown as BrowserContext;
	return {
		context,
		send: (value: PageSample, from: object = page) => report({ page: from }, value)
	};
}

test('keeps the last sample of every page load in the format the PageSpeed panel reads', async () => {
	await withTempDir('page-metrics-', async (directory) => {
		const file = join(directory, 'rows.jsonl');
		const { context, send } = fakeContext();
		const finish = await recordPageMetrics(context, { file, runId: 'run-1', commit, app: 'hub' });
		send({ ...sample, requestCount: 3, lcpMs: null });
		send(sample);
		send({ ...sample, load: 2, path: '/', width: 390, height: 844 });
		send({ ...sample, path: '/tasks', width: 820 }, {});
		await finish();
		const rows = parsePageSpeedHistoryJsonl(readFileSync(file, 'utf8'));
		expect(rows.map(({ pageId, device, requestCount }) => [pageId, device, requestCount])).toEqual([
			['hub/projects/:id', 'desktop', 9],
			['hub/home', 'mobile', 9],
			['hub/tasks', 'tablet', 9]
		]);
		expect(rows[0]).toMatchObject({
			runId: 'run-1',
			commit,
			loadMs: 300,
			renderMs: 60,
			bundleBytes: 9000,
			lcpMs: 120,
			interactionMs: null,
			transferBytes: 5000,
			calls: [{ kind: 'api', name: 'api/projects/:id/plans', durationMs: 7 }]
		});
		expect(readFileSync(file, 'utf8')).not.toMatch(/Secret|ada@/);
	});
});

test('stays off without the engine and never fails a test it cannot measure', async () => {
	expect(pageMetricsRun({ HARNESS_PAGE_METRICS_FILE: '/tmp/x' })).toBeUndefined();
	const off = fakeContext(true);
	await expect((await recordPageMetrics(off.context, undefined))()).resolves.toBeUndefined();
	const run = { file: '/nonexistent/rows.jsonl', runId: 'r', commit, app: 'hub' };
	await expect((await recordPageMetrics(off.context, run))()).resolves.toBeUndefined();
	const unwritable = fakeContext();
	const finish = await recordPageMetrics(unwritable.context, run);
	unwritable.send(sample);
	await expect(finish()).resolves.toBeUndefined();
});

test('a page is named by what it shows, and never by an unsafe value', () => {
	const name = (over: Partial<PageSample>) => pageIdFor('hub', { ...sample, path: '/', ...over });
	expect(name({ page: 'tasks' })).toBe('hub/tasks');
	expect(name({ page: 'tasks', path: '/tasks/70v4h3' })).toBe('hub/tasks/:id');
	expect(name({ page: 'Ada Example' })).toBe('hub/home');
	expect(name({ unit: 'reports.component.footer' })).toBe('hub/unit/reports.component.footer');
	expect(name({ unit: '../ada@example.com?x=1' })).toBe('hub/home');
});

test('previews are named by their registered component and unknown ones are dropped', async () => {
	await withTempDir('page-units-', async (root) => {
		const units = join(root, 'specification/units');
		mkdirSync(units, { recursive: true });
		const add = (id: string, source: string) =>
			writeFileSync(join(units, id + '.json'), JSON.stringify({ id, owns: { source: [source] } }));
		add('reports.component.home-footer', 'src/HubFooter.svelte');
		add('reports.component.a-modal', 'src/a/Modal.svelte');
		add('reports.component.b-modal', 'src/b/Modal.svelte');
		add('hub.page.root', 'src/routes/+page.svelte');
		const ids = ['home', 'unit/reports.component.home-footer', 'unit/reports.component.a-modal'];
		const rows = [...ids, 'unit/hub.page.root', 'unit/reports.component.unknown']
			.map((id) => JSON.stringify({ pageId: `reports/${id}` }))
			.join('\n');
		const named = namePreviewRows(rows, root).trim().split('\n');
		expect(named.map((row) => JSON.parse(row).pageId)).toEqual([
			'reports/home',
			'reports/modules/hub-footer',
			'reports/modules/reports-component-a-modal',
			'reports/modules/hub-page-root'
		]);
	});
});

test('route names hide IDs, names and addresses', () => {
	expect(routeName('/')).toBe('home');
	expect(routeName('/tasks/70v4h3')).toBe('tasks/:id');
	expect(routeName('/Ada/a%20b')).toBe(':id/:id');
});

test('only a clean commit is measured, and each run keeps its own file', async () => {
	await withTempRepo(async (repository) => {
		const root = repository.root;
		writeFileSync(join(root, 'a.txt'), 'one');
		execFileSync('git', ['add', '.'], { cwd: root });
		execFileSync(
			'git',
			['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'one', '--no-verify'],
			{ cwd: root }
		);
		const target = pageMetricsTarget(root, 'hub-web', 'run-1')!;
		expect(target).toMatchObject({ runId: 'run-1', app: 'hub' });
		expect(pageMetricsArgs(target)).toContain(`HARNESS_PAGE_METRICS_COMMIT=${target.commit}`);
		writeFileSync(join(root, 'a.txt'), 'two');
		expect(pageMetricsTarget(root, 'hub-web', 'run-1')).toBeUndefined();
		expect(pageMetricsArgs(undefined)).toEqual([]);
		const store = join(root, 'store');
		expect(await savePageHistory(root, target, store)).toBeUndefined();
		writeFileSync(join(root, 'page-metrics.jsonl'), '{"version":1}\n');
		await savePageHistory(root, target, store, new Date(0));
		await savePageHistory(root, { ...target, runId: 'run-2' }, store, new Date(1));
		expect(readdirSync(store)).toHaveLength(2);
		expect(await savePageHistory(root, undefined, store)).toBeUndefined();
	});
});

test('generated projects receive the same recorder', () => {
	for (const name of [
		'pageMetrics.ts',
		'pageMetrics.types.ts',
		'pageMetricsScripts.ts',
		'browserTest.ts'
	])
		expect(browserTestFiles().find(({ path }) => path.endsWith('/' + name))?.contents).toBe(
			readFileSync(join('test/support', name), 'utf8')
		);
});
