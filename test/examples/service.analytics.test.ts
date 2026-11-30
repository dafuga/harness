import { resolve } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';

const m = vi.hoisted(() => {
	const allEvents = [
		{ id: 'e1', project: '/repo/a' },
		{ id: 'e2', project: '/repo/b' }
	];
	const snapshot = {
		summary: { events: 2 },
		loops: [],
		jev: [],
		models: [],
		tasks: [],
		benchmarks: [],
		events: [{ id: 'e1' }, { id: 'e2' }]
	};
	const syncMock = vi.fn(async () => {});
	const repo = { events: vi.fn(() => allEvents), close: vi.fn() };
	const ModuleTaskAnalyticsService = vi.fn(function () {
		return { sync: syncMock };
	});
	return {
		allEvents,
		snapshot,
		syncMock,
		repo,
		ModuleTaskAnalyticsService,
		importAnalytics: vi.fn(async () => 5),
		projectIdentity: vi.fn(async (p: string) => `/primary${p}`),
		openRepo: vi.fn(async () => repo),
		analyticsSnapshot: vi.fn(() => snapshot),
		analyticsHtml: vi.fn(() => '<html>report</html>'),
		sameSite: vi.fn((site: string, project: string) => project === site),
		writeFile: vi.fn(async () => {})
	};
});
vi.mock('../../src/workflows/reports-media/importAnalytics', () => ({
	importAnalytics: m.importAnalytics
}));
vi.mock('../../src/workflows/reports-media/analyticsRecord', () => ({
	projectIdentity: m.projectIdentity
}));
vi.mock('../../src/services/agents-providers/ModuleTaskAnalyticsService', () => ({
	ModuleTaskAnalyticsService: m.ModuleTaskAnalyticsService
}));
vi.mock('../../src/repositories/reports-media/AnalyticsRepository', () => ({
	AnalyticsRepository: { open: m.openRepo }
}));
vi.mock('../../src/cli/program/analyticsMetrics', () => ({
	analyticsSnapshot: m.analyticsSnapshot
}));
vi.mock('../../src/cli/program/analyticsHtml', () => ({ analyticsHtml: m.analyticsHtml }));
vi.mock('../../src/utils/accounts-access/repository-identity/repositoryIdentity', () => ({
	sameSite: m.sameSite
}));
vi.mock('node:fs/promises', () => ({ writeFile: m.writeFile }));

import { AnalyticsService, normalizeFilter } from '../../src/cli/program/AnalyticsService';
import { ExpectedCliError } from '../../src/core/errors';

let log: ReturnType<typeof vi.spyOn>;
let out: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	vi.clearAllMocks();
	log = vi.spyOn(console, 'log').mockImplementation(() => {});
	out = vi.spyOn(process.stdout, 'write').mockImplementation((_t, cb) => {
		if (typeof cb === 'function') cb();
		return true;
	});
});
afterEach(() => [log, out].forEach((spy) => spy.mockRestore()));
const rec = (state: string, input: unknown, output: unknown): void =>
	recordExampleCases(
		{
			unitId: 'service.analytics',
			symbol: 'AnalyticsService',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: state, input, output }]
	);
async function expectCliError(run: Promise<unknown>, message: string): Promise<void> {
	await expect(run).rejects.toThrow(ExpectedCliError);
	await expect(run).rejects.toThrow(message);
}

test('The import operation without --root fails before touching anything', async () => {
	await expectCliError(new AnalyticsService().execute('import', {}), '--root is required.');
	expect(m.importAnalytics).not.toHaveBeenCalled();
	expect(log).not.toHaveBeenCalled();
	rec('import-requires-a-root', { op: 'import' }, '--root is required.');
});
test('The import operation scans the root and prints a one-line JSON result', async () => {
	await new AnalyticsService().execute('import', { root: '/data/root' });
	expect(m.importAnalytics).toHaveBeenCalledTimes(1);
	expect(m.importAnalytics).toHaveBeenCalledWith('/data/root');
	expect(log).toHaveBeenCalledTimes(1);
	expect(log).toHaveBeenCalledWith('{"scannedEvents":5,"duplicatesIgnored":true}');
	expect(m.ModuleTaskAnalyticsService).not.toHaveBeenCalled();
	expect(m.openRepo).not.toHaveBeenCalled();
	expect(m.analyticsSnapshot).not.toHaveBeenCalled();
	rec('import-prints-the-scanned-count', '/data/root', { scannedEvents: 5 });
});
test('normalizeFilter copies project, loop, task, model, since and until when set and drops everything else', async () => {
	const kept = { loop: 'l1', task: 't1', model: 'm1' };
	expect(await normalizeFilter(kept)).toEqual(kept);
	const extra = { loop: '', task: undefined, json: true, site: '/x', output: 'o' } as never;
	expect(await normalizeFilter(extra)).toEqual({});
	expect(m.projectIdentity).not.toHaveBeenCalled();
	rec('normalize-filter-keeps-only-known-truthy-keys', kept, kept);
});
test('The project is resolved to its primary checkout and dates become ISO strings, with an inclusive end date', async () => {
	expect(await normalizeFilter({ project: '/repo/a' })).toEqual({ project: '/primary/repo/a' });
	expect(m.projectIdentity).toHaveBeenCalledWith('/repo/a');
	const since = await normalizeFilter({ since: '2026-10-06' });
	const until = await normalizeFilter({ until: '2026-10-06' });
	const exact = await normalizeFilter({ until: '2026-10-06T12:00:00Z' });
	expect(since).toEqual({ since: '2026-10-06T00:00:00.000Z' });
	expect(until).toEqual({ until: '2026-10-06T23:59:59.999Z' });
	expect(exact).toEqual({ until: '2026-10-06T12:00:00.000Z' });
	rec('normalize-filter-resolves-the-project-and-dates', '/repo/a', '/primary/repo/a');
});
test('An unparseable since or until throws an ExpectedCliError naming the flag', async () => {
	await expectCliError(normalizeFilter({ since: 'invalid' }), 'Invalid --since date.');
	await expectCliError(normalizeFilter({ until: 'nope' }), 'Invalid --until date.');
	rec('normalize-filter-rejects-invalid-dates', 'invalid', 'ExpectedCliError');
});
test('Before reading, module tasks are synced for the site, else the project, else the working directory', async () => {
	const service = new AnalyticsService();
	for (const [opts, target] of [
		[{ site: '/repo/a', project: '/repo/b' }, '/repo/a'],
		[{ project: '/repo/b' }, '/repo/b'],
		[{}, process.cwd()]
	] as const) {
		vi.clearAllMocks();
		await service.execute('summary', { ...opts });
		expect(m.syncMock).toHaveBeenCalledTimes(1);
		expect(m.syncMock).toHaveBeenCalledWith(target);
		expect(m.openRepo).toHaveBeenCalledTimes(1);
		expect(m.repo.close).toHaveBeenCalledTimes(1);
	}
	rec('analytics-syncs-module-tasks-for-site-project-or-cwd', 'site>project>cwd', true);
});
test("A site filter passes only that site's events to the snapshot; otherwise all events", async () => {
	const service = new AnalyticsService();
	await service.execute('summary', { site: '/repo/a' });
	expect(m.sameSite).toHaveBeenNthCalledWith(1, '/repo/a', '/repo/a');
	expect(m.sameSite).toHaveBeenNthCalledWith(2, '/repo/a', '/repo/b');
	expect(m.analyticsSnapshot).toHaveBeenCalledWith([{ id: 'e1', project: '/repo/a' }], {}, false);
	expect(m.repo.close).toHaveBeenCalledTimes(1);
	vi.clearAllMocks();
	await service.execute('tasks', { project: '/repo/b' });
	const filter = { project: '/primary/repo/b' };
	expect(m.analyticsSnapshot).toHaveBeenCalledWith(m.allEvents, filter, true);
	expect(m.sameSite).not.toHaveBeenCalled();
	expect(m.repo.close).toHaveBeenCalledTimes(1);
	rec('site-option-limits-events-to-that-site', '/repo/a', 1);
});
test('If building the snapshot throws, the repository is still closed and the error propagates', async () => {
	m.analyticsSnapshot.mockImplementationOnce(() => {
		throw new Error('bad events');
	});
	await expect(new AnalyticsService().execute('summary', {})).rejects.toThrow('bad events');
	expect(m.repo.close).toHaveBeenCalledTimes(1);
	expect(out).not.toHaveBeenCalled();
	rec('repository-is-closed-when-the-snapshot-fails', 'summary', 'bad events');
});
test('The export operation writes the HTML report with mode 0600 and prints the path and event count', async () => {
	const output = resolve('reports/out.html');
	await new AnalyticsService().execute('export', { output: 'reports/out.html' });
	expect(m.analyticsHtml).toHaveBeenCalledWith(m.snapshot);
	expect(m.writeFile).toHaveBeenCalledTimes(1);
	expect(m.writeFile).toHaveBeenCalledWith(output, '<html>report</html>', { mode: 0o600 });
	expect(log).toHaveBeenCalledTimes(1);
	expect(log).toHaveBeenCalledWith(JSON.stringify({ output, events: 2 }));
	expect(out).not.toHaveBeenCalled();
	rec('export-writes-a-private-html-report', 'reports/out.html', { output, events: 2 });
});
test('Export without --output fails after the snapshot is built and writes nothing', async () => {
	await expectCliError(new AnalyticsService().execute('export', {}), '--output is required.');
	expect(m.writeFile).not.toHaveBeenCalled();
	expect(m.repo.close).toHaveBeenCalledTimes(1);
	rec('export-requires-an-output-path', 'export', '--output is required.');
});
test('A report operation prints its own section as JSON, with a heading line unless --json is given', async () => {
	const service = new AnalyticsService();
	const jsonLine = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
	const body = jsonLine({ summary: { events: 2 } });
	await service.execute('summary', {});
	expect(out).toHaveBeenCalledTimes(1);
	expect(out).toHaveBeenCalledWith(`SUMMARY\n${body}`, expect.any(Function));
	out.mockClear();
	await service.execute('summary', { json: true });
	expect(out).toHaveBeenCalledWith(body, expect.any(Function));
	for (const op of ['loops', 'jev', 'models', 'tasks', 'benchmarks'] as const) {
		out.mockClear();
		await service.execute(op, { json: true });
		expect(out).toHaveBeenCalledWith(jsonLine({ [op]: m.snapshot[op] }), expect.any(Function));
	}
	out.mockClear();
	await service.execute('events', { json: true });
	expect(out).toHaveBeenCalledWith(jsonLine(m.snapshot), expect.any(Function));
	expect(log).not.toHaveBeenCalled();
	rec('result-operations-print-their-section-to-stdout', 'summary', body);
});
test('If writing to stdout reports an error, execute rejects with that error', async () => {
	out.mockImplementationOnce((_t, cb) => {
		if (typeof cb === 'function') cb(new Error('EPIPE'));
		return false;
	});
	await expect(new AnalyticsService().execute('summary', {})).rejects.toThrow('EPIPE');
	rec('stdout-write-failure-rejects', 'summary', 'EPIPE');
});
