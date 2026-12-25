import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { scrubFailure, writeTestRuns } from '../../../scripts/shared-checks/TestFactory.testRuns';
import { saveBuildDesignReports } from '../../../src/commands/development-tooling/factory-command/UIBuildFactory.designReports';

const root = mkdtempSync(join(tmpdir(), 'records-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const jobs = [
	{
		id: 'shot-a',
		files: [],
		shot: {
			id: 'shot-a',
			part: 'ExamplePage',
			kind: 'page' as const,
			route: 'example',
			viewport: 'phone' as const,
			state: 'ready'
		}
	},
	{ id: 'factory-a', files: [], factory: 'ExampleFactory' },
	{ id: 'plain', files: [], testFile: 'test/plain.test.ts' }
];
const read = (part: string) =>
	JSON.parse(readFileSync(join(root, '.cache/harness/test-runs', part + '.json'), 'utf8'));

test('each part gets its own rows, and only what was measured', () => {
	writeTestRuns(root, 'a'.repeat(40), jobs, [
		{ id: 'shot-a', elapsedMs: 0, match: 91, designTarget: 90 },
		{ id: 'factory-a', elapsedMs: 12, error: 'broke in ' + root + '/src/x.ts' },
		{ id: 'plain', elapsedMs: 3 }
	]);
	expect(read('ExamplePage').rows).toEqual([
		expect.objectContaining({ result: 'ok', durationMs: null, matchPercent: 91 })
	]);
	expect(read('ExampleFactory').rows[0]).toMatchObject({
		result: 'fail',
		durationMs: 12,
		failure: 'broke in ./src/x.ts'
	});
});

test('a state outside the prototype is neither ok nor a failure', () => {
	const gap = { kind: 'not-in-prototype' as const, reason: 'The picture is a copy of default' };
	writeTestRuns(root, 'c'.repeat(40), jobs, [{ id: 'shot-a', elapsedMs: 1, gap }]);
	expect(read('ExamplePage').rows).toEqual([
		expect.objectContaining({ result: 'not-in-prototype', gapReason: gap.reason, failure: null })
	]);
});

test('a later commit replaces the rows of an earlier one', () => {
	writeTestRuns(root, 'b'.repeat(40), jobs, [{ id: 'factory-a', elapsedMs: 1 }]);
	expect(read('ExampleFactory')).toMatchObject({ commitSha: 'b'.repeat(40) });
	expect(read('ExampleFactory').rows).toHaveLength(1);
});

test('failures lose paths, names, addresses and secrets', () => {
	const scrubbed = scrubFailure(
		'/Users/someone/private/app.ts host box-1 a@b.example API_TOKEN=abc123 Bearer xyz',
		root,
		['box-1']
	);
	expect(scrubbed).toBe('[path] host [name] [email] API_TOKEN=[redacted] Bearer [redacted]');
});

test('parts of one build share an id and the plan title', () => {
	writeFileSync(join(root, 'plan.json'), '{"name":"ExamplePlan"}');
	const report = (part: string) => ({
		part,
		target: 'web',
		model: 'mock',
		targetPercent: 90,
		maxRounds: 1,
		status: 'matched' as const,
		finalMatchPercent: 95,
		totalElapsedMs: 1,
		recordedAt: '2026-01-01T00:00:00.000Z',
		rounds: []
	});
	const reports = [report('One'), report('Two')];
	saveBuildDesignReports({ root, outDir: join(root, 'out') }, root, reports);
	const saved = JSON.parse(
		readFileSync(join(root, '.cache/harness/design-match/index.json'), 'utf8')
	);
	expect(saved.parts.One.planTitle).toBe('ExamplePlan');
	expect(saved.parts.One.buildId).toMatch(/^[a-f0-9]{12}$/);
	expect(saved.parts.Two.buildId).toBe(saved.parts.One.buildId);
});
